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
import jakarta.persistence.OrderBy;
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

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "as_request",
        indexes = {
                @Index(name = "idx_as_product", columnList = "fk_product_id"),
                @Index(name = "idx_as_status",  columnList = "status"),
                @Index(name = "idx_as_handler", columnList = "fk_handler_user_id"),
                @Index(name = "idx_as_sales_user", columnList = "fk_sales_user_id"),
                @Index(name = "idx_as_customer_contact", columnList = "fk_customer_contact_id"),
                @Index(name = "idx_as_created", columnList = "created_at")
        }
)
public class AsRequest {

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
     * 동일 증상으로 함께 접수된 납품 서버들.
     * 기존 fk_product_id 는 대표 제품/하위 호환용으로 유지하고, 새 연결은 이 조인 테이블에 저장한다.
     */
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "as_request_products",
            joinColumns = @JoinColumn(name = "fk_as_request_id"),
            inverseJoinColumns = @JoinColumn(name = "fk_product_id"),
            indexes = {
                    @Index(name = "idx_as_products_request", columnList = "fk_as_request_id"),
                    @Index(name = "idx_as_products_product", columnList = "fk_product_id")
            }
    )
    @OrderBy("id ASC")
    private Set<Product> linkedProducts = new LinkedHashSet<>();

    /**
     * 대상 제품을 모를 때 적는 자유 텍스트(제품명/시리얼/메모).
     * product 가 null 일 때 의미를 가지며, 추후 실제 제품으로 교체되어도 참고용으로 남는다.
     */
    @Column(name = "free_product_info", length = 255)
    private String freeProductInfo;

    /**
     * A/S 접수 당시의 작업 위치 스냅샷.
     * 연결된 제품에 납품 사이트가 있으면 접수 시 자동으로 채우고, 없으면 사용자가 직접 적는다.
     * 이후 제품의 사이트 정보가 바뀌어도 당시 출장/입고 위치를 보존하기 위해 제품에서 파생하지 않는다.
     */
    @Column(name = "delivery_location_snapshot", length = 200)
    private String deliveryLocationSnapshot;

    /** 기술지원 케이스(scope=TERATEC). V085 이후 모든 건이 케이스에 묶인다. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_ticket_id")
    private EnterpriseSupportTicket ticket;

    /** A/S 처리 담당자 (엔지니어). Phase3: handled_by_name 컬럼은 제거되었으므로 이름은 AppUser 에서 조회. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_handler_user_id")
    private AppUser handledBy;

    // 작성자 — 이 A/S 를 접수한 사람(접수 시점의 로그인 사용자). 담당자(handledBy)와 별개다.
    // V076 에서 추가하며 활동 기록(V072, 2026-07-20 도입)으로 백필했다.
    // 그 이전 건은 작성자가 어디에도 남아 있지 않아 null 이며, 화면에서 직접 지정한다.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_created_by_user_id")
    private AppUser createdBy;

    /**
     * 추가 담당자 (여러 명). 주 담당자(handledBy)와 별개로, 함께 처리에 참여한 등록 직원(AppUser)들을 다중으로 연결한다.
     * 조인 테이블 as_request_handlers 사용(복합 PK: fk_as_request_id + fk_app_user_id → 중복 방지).
     * Set 으로 두어 search 쿼리의 LEFT JOIN FETCH 컬렉션 충돌(MultipleBagFetchException)을 피하고,
     * toDto 에서 per-entity LAZY 로딩으로 매핑한다(목록은 페이징이 아닌 bounded list 라 안전).
     * LinkedHashSet 으로 삽입 순서를 보존한다.
     */
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "as_request_handlers",
            joinColumns = @JoinColumn(name = "fk_as_request_id"),
            inverseJoinColumns = @JoinColumn(name = "fk_app_user_id"),
            indexes = {
                    @Index(name = "idx_as_handlers_request", columnList = "fk_as_request_id"),
                    @Index(name = "idx_as_handlers_user", columnList = "fk_app_user_id")
            }
    )
    private Set<AppUser> additionalHandlers = new LinkedHashSet<>();

    /** A/S 건의 영업담당자 (등록 직원). 처리 담당자(handledBy)와 별개. nullable. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_sales_user_id")
    private AppUser salesUser;

    /** 현장 담당자 (FIELD_VISIT 케이스). */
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

    /** A/S 당시 현장 담당자 이름 스냅샷. 직접 입력 담당자도 여기에 저장한다. */
    @Column(name = "site_contact_name_snapshot", length = 100)
    private String siteContactNameSnapshot;

    /** A/S 당시 현장 담당자 연락처 스냅샷. */
    @Column(name = "site_contact_phone_snapshot", length = 50)
    private String siteContactPhoneSnapshot;

    /** A/S 당시 현장 담당자 직책/메모 스냅샷. */
    @Column(name = "site_contact_position_snapshot", length = 100)
    private String siteContactPositionSnapshot;

    @Enumerated(EnumType.STRING)
    @Column(name = "service_type", nullable = false, length = 30)
    private AsServiceType serviceType = AsServiceType.INBOUND;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private AsStatus status = AsStatus.RECEIVED;

    /** 입고 시각 (INBOUND 전용). */
    @Column(name = "inbound_at")
    private LocalDateTime inboundAt;

    /** 출장일 (FIELD_VISIT 전용). */
    @Column(name = "visit_date")
    private LocalDate visitDate;

    /** 처리 완료 시각. */
    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    @Column(name = "issue_summary", nullable = false, length = 500)
    private String issueSummary;

    /** 엔지니어 작업 보고서. Phase3: 기존 memo 통합. */
    @Column(name = "work_report", columnDefinition = "TEXT")
    private String workReport;

    /**
     * 출처 TimeTree 이벤트 uuid. TimeTree 일정에서 prefill 접수된 건만 값을 가진다(수동 접수는 null).
     * TimeTreeService.getMyPending 이 이 값을 모아 내 일정(미처리) 목록에서 처리완료된 일정을 제외한다.
     */
    @Column(name = "timetree_event_uuid", length = 64)
    private String timetreeEventUuid;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
