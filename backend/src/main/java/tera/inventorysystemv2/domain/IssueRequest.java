package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashSet;
import java.util.Set;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/**
 * 이슈관리(Issue Management) 엔티티. A/S(AsRequest) 와 동일 패턴으로 구축하되 차이점 반영:
 *   * status: 2단계(OPEN=활성/DONE=해결) — A/S 의 RECEIVED/COMPLETED 대체.
 *   * category: 이슈 분류(HARDWARE/SOFTWARE/BIOS/NETWORK/ETC, nullable) 추가.
 *   * serviceType(INBOUND/FIELD_VISIT) 및 inboundAt/visitDate 제거 — 이슈엔 처리 유형 개념이 없음.
 *   * resolvedAt 유지 — DONE 전환 시각 기록용.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "issue_request",
        indexes = {
                @Index(name = "idx_issue_product", columnList = "fk_product_id"),
                @Index(name = "idx_issue_status",  columnList = "status"),
                @Index(name = "idx_issue_handler", columnList = "fk_handler_user_id"),
                @Index(name = "idx_issue_sales_user", columnList = "fk_sales_user_id"),
                @Index(name = "idx_issue_customer_contact", columnList = "fk_customer_contact_id"),
                @Index(name = "idx_issue_created", columnList = "created_at")
        }
)
public class IssueRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /**
     * 대상 제품. 접수 시점에 제품(시리얼)을 특정할 수 없는 경우 null 허용.
     * 이 경우 freeProductInfo 에 자유 텍스트(제품명/시리얼/메모)로 기록한다.
     * 나중에 수정에서 실제 제품으로 교체할 수 있다.
     */
    @ManyToOne(optional = true, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_product_id", nullable = true)
    private Product product;

    /**
     * 대상 제품을 모를 때 적는 자유 텍스트(제품명/시리얼/메모).
     * product 가 null 일 때 의미를 가지며, 추후 실제 제품으로 교체되어도 참고용으로 남는다.
     */
    @Column(name = "free_product_info", length = 255)
    private String freeProductInfo;

    /** 이슈 처리 담당자(주담당). 이름은 AppUser 에서 조회. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_handler_user_id")
    private AppUser handledBy;

    // 작성자 — 이 이슈를 등록한 사람(접수 시점의 로그인 사용자). 담당자(handledBy)와 별개다.
    // V076 에서 추가하며 활동 기록(V072, 2026-07-20 도입)으로 백필했다.
    // 그 이전 건은 작성자가 어디에도 남아 있지 않아 null 이며, 화면에서 직접 지정한다.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_created_by_user_id")
    private AppUser createdBy;

    /**
     * 추가 담당자 (여러 명). 주 담당자(handledBy)와 별개로, 함께 처리에 참여한 등록 직원(AppUser)들을 다중으로 연결한다.
     * 조인 테이블 issue_request_handlers 사용(복합 PK: fk_issue_request_id + fk_app_user_id → 중복 방지).
     * Set 으로 두어 search 쿼리의 LEFT JOIN FETCH 컬렉션 충돌(MultipleBagFetchException)을 피하고,
     * toDto 에서 per-entity LAZY 로딩으로 매핑한다(목록은 페이징이 아닌 bounded list 라 안전).
     * LinkedHashSet 으로 삽입 순서를 보존한다.
     */
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "issue_request_handlers",
            joinColumns = @JoinColumn(name = "fk_issue_request_id"),
            inverseJoinColumns = @JoinColumn(name = "fk_app_user_id"),
            indexes = {
                    @Index(name = "idx_issue_handlers_request", columnList = "fk_issue_request_id"),
                    @Index(name = "idx_issue_handlers_user", columnList = "fk_app_user_id")
            }
    )
    private Set<AppUser> additionalHandlers = new LinkedHashSet<>();

    /** 이슈 건의 영업담당자 (등록 직원). 처리 담당자(handledBy)와 별개. nullable. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_sales_user_id")
    private AppUser salesUser;

    /** 현장 담당자(SiteContact). nullable. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_site_contact_id")
    private SiteContact siteContact;

    /**
     * 접수 시 선택한 고객사 담당자(CustomerContact). nullable.
     * 선택해서 접수하면 저장, 자유입력이면 null. 현장 담당자 스냅샷(site_contact_*_snapshot)이 항상 진실이며,
     * 이 연결은 어떤 고객사 담당자에서 골랐는지 추적(연결 보존)용이다.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_customer_contact_id")
    private CustomerContact customerContact;

    /** 이슈 당시 현장 담당자 이름 스냅샷. 직접 입력 담당자도 여기에 저장한다. */
    @Column(name = "site_contact_name_snapshot", length = 100)
    private String siteContactNameSnapshot;

    /** 이슈 당시 현장 담당자 연락처 스냅샷. */
    @Column(name = "site_contact_phone_snapshot", length = 50)
    private String siteContactPhoneSnapshot;

    /** 이슈 당시 현장 담당자 직책/메모 스냅샷. */
    @Column(name = "site_contact_position_snapshot", length = 100)
    private String siteContactPositionSnapshot;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private IssueStatus status = IssueStatus.OPEN;

    /** 이슈 분류(선택). 미지정(null) 허용. */
    @Enumerated(EnumType.STRING)
    @Column(name = "category", length = 30)
    private IssueCategory category;

    /**
     * 화면 "등록일"로 표시/사용하는 사용자 지정 날짜. 시스템 감사용 createdAt(@CreationTimestamp)과 별개로,
     * 등록/수정 시 사용자가 직접 지정한다. 미지정 시 서비스에서 생성일(오늘)로 채운다(항상 표시 보장). nullable.
     */
    @Column(name = "issue_date")
    private LocalDate issueDate;

    /** 조치 완료 시각(DONE 전환 시 기록). */
    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    /** 이슈 메인 내용(증상/요약). */
    @Column(name = "issue_summary", nullable = false, length = 500)
    private String issueSummary;

    /** 처리 작업 보고서. */
    @Column(name = "work_report", columnDefinition = "TEXT")
    private String workReport;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
