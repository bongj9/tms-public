package tera.inventorysystemv2.domain;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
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
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.annotations.UpdateTimestamp;

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "product",
        indexes = {
                @Index(name = "idx_product_name",      columnList = "product_name"),
                @Index(name = "idx_product_customer",  columnList = "fk_customer_id"),
                @Index(name = "idx_product_end_user",  columnList = "fk_end_user_id"),
                @Index(name = "idx_product_site",      columnList = "fk_site_id"),
                @Index(name = "idx_product_sales",     columnList = "fk_sales_user_id"),
                @Index(name = "idx_product_assemble",  columnList = "fk_assemble_user_id"),
                @Index(name = "idx_product_qc",        columnList = "fk_qc_user_id"),
                @Index(name = "idx_product_delivered_by", columnList = "fk_delivered_by_user_id"),
                @Index(name = "idx_product_delivery_assignee", columnList = "fk_delivery_assignee_id"),
                @Index(name = "idx_product_delivery_scheduled", columnList = "delivery_scheduled_date"),
                @Index(name = "idx_product_document",  columnList = "document_no"),
                @Index(name = "idx_product_asset_tag", columnList = "company_asset_tag"),
                @Index(name = "idx_product_is_latest", columnList = "is_latest"),
                @Index(name = "idx_product_status",    columnList = "status"),
                @Index(name = "idx_product_delivery_type", columnList = "delivery_type, bmt_status")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_product_code",       columnNames = "product_code"),
                @UniqueConstraint(name = "uk_product_asset_tag",  columnNames = "company_asset_tag")
        }
)
// 소프트 삭제 필터: CANCELED 제품은 기본 조회에서 제외 (Hibernate 6)
@SQLRestriction("status <> 'CANCELED'")
// 저장/수정/삭제 시 캘린더 SSE 갱신 초인종을 발행 (CalendarChangedEvent)
@EntityListeners(ProductCalendarChangeListener.class)
public class Product {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // ── 레거시 컬럼 ──────────────────────────────────────────
    @Column(name = "product_code", length = 100)
    private String productCode;

    @Column(name = "product_name", nullable = false, length = 150)
    private String productName;

    @Column(name = "manufacturer_name", length = 150)
    private String manufacturerName = "";

    @Column(name = "ship_date")
    private LocalDate shipDate;

    @Column(name = "maintenance_period_months")
    private Integer maintenancePeriodMonths;

    @Column(name = "maintenance_end_date")
    private LocalDate maintenanceEndDate;

    @Column(name = "product_qty", nullable = false)
    private Integer productQty = 1;

    @Column(name = "system_serial_no", length = 150)
    private String systemSerialNo;

    @Column(name = "qc_confirmed_at")
    private LocalDateTime qcConfirmedAt;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    // ── 신규 자산/개정 관리 ─────────────────────────────────
    @Column(name = "document_no", length = 100)
    private String documentNo;

    @Column(name = "company_asset_tag", length = 100)
    private String companyAssetTag;

    @Column(name = "revision_id", nullable = false)
    private Integer revisionId = 0;

    @Column(name = "is_latest", nullable = false, length = 1)
    private String isLatest = "Y";

    // ── Phase 2.5 핵심 3종 ───────────────────────────────────
    @Column(name = "mainboard_serial_no", length = 150)
    private String mainboardSerialNo;

    @Column(name = "system_uuid", length = 150)
    private String systemUuid;

    @Column(name = "source_file_name", length = 200)
    private String sourceFileName;

    // ── 수집 사양(collectedSpec) ─────────────────────────────
    // 납품이력 서버 상세에서 하드웨어 스펙 txt 를 드롭하면 프론트가 파싱한 사양(CPU/RAM/디스크/NIC/GPU/RAID)을
    // JSON 문자열로 그대로 저장한다(백엔드는 파싱하지 않음). 식별 시리얼 경로와 독립. 상태머신과 무관.
    @Column(name = "collected_spec", columnDefinition = "TEXT")
    private String collectedSpec;

    @Column(name = "collected_spec_at")
    private LocalDateTime collectedSpecAt;

    // 수집 사양 원본 txt(collectedSpecRaw) — 드롭한 스펙 txt 의 원본 전체 텍스트를 verbatim 보관.
    // 파싱 JSON(collectedSpec)과 별개로 "원본 보기"용. 원문은 길 수 있어 LONGTEXT(V056). 상태머신과 무관.
    @Column(name = "collected_spec_raw", columnDefinition = "LONGTEXT")
    private String collectedSpecRaw;

    // ── 상태 & 취소 사유 ─────────────────────────────────────
    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private ProductStatus status = ProductStatus.PENDING;

    @Column(name = "cancel_reason", length = 200)
    private String cancelReason;

    // ── 납품 유형 & BMT 상태 ─────────────────────────────────
    // deliveryType: 판매(SALE) / BMT(회수 대상). 등록 시 선택.
    // BMT 인 제품만 bmtStatus(납품중/회수) 와 bmtRecoveredDate(회수일) 가 의미를 가진다.
    // 회수는 보통 같은 납품 그룹 전체를 한 번에 처리하지만, 필드는 행(=장비) 단위로 저장해
    // 필요 시 일부만 회수하는 것도 데이터상 가능하게 둔다.
    @Enumerated(EnumType.STRING)
    @Column(name = "delivery_type", nullable = false, length = 20)
    private DeliveryType deliveryType = DeliveryType.SALE;

    @Enumerated(EnumType.STRING)
    @Column(name = "bmt_status", length = 20)
    private BmtStatus bmtStatus;

    @Column(name = "bmt_recovered_date")
    private LocalDate bmtRecoveredDate;

    // ── 완본체 시스템 ─────────────────────────────────────────
    // true 이면 BOM(parts) 대신 finishedUnitPdf 의 PDF 한 장이 사양을 대체한다.
    // 같은 라벨 그룹 N대 product 가 모두 같은 ProductPdf 행을 가리킨다 → 그룹당 PDF 1장 공유.
    @Column(name = "is_finished_unit", nullable = false)
    private boolean isFinishedUnit = false;

    // ── 추가 납품 ────────────────────────────────────────────
    // 같은 그룹에 후속으로 SN 이 추가됐을 때 true 로 마킹된다.
    // 기존 SN 범위(labelStart~labelEnd) 외부의 행을 한눈에 구분하기 위함.
    @Column(name = "is_additional", nullable = false)
    private boolean isAdditional = false;

    // ── 직접 납품 ────────────────────────────────────────────
    // true 이면 시스템 시리얼넘버(systemSerialNo)와 라벨(productCode)을 갖지 않는다(QC 대상 아님).
    // 라벨이 없으면 QC 문서 드롭이 타깃을 못 잡으므로 시리얼이 원천 차단된다.
    // is_additional(V032) 매핑 컨벤션을 그대로 미러. 기본 false.
    @Column(name = "is_direct_delivery", nullable = false)
    private boolean directDelivery = false;

    // ── 배송 납품 ────────────────────────────────────────────
    // true 이면 기술지원팀 지정·납품중 단계를 건너뛰고 택배(배송)로 바로 납품완료(DELIVERED)된 건.
    // "배송 처리"(PATCH /api/products/group/ship-delivered) 로만 마킹된다.
    // is_additional(V032) 매핑 컨벤션을 그대로 미러. 기본 false.
    @Column(name = "delivered_by_shipping", nullable = false)
    private boolean deliveredByShipping = false;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "finished_unit_pdf_id")
    private ProductPdf finishedUnitPdf;

    // ── FK (DB 컬럼은 fk_ 접두어, Java 필드는 깔끔하게) ─────
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_customer_id")
    private Customer customer;

    // 최종 실사용 고객사 (유통업자 경유 납품 시 사용).
    // null 또는 customer 와 동일하면 직거래로 간주.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_end_user_id")
    private Customer endUser;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_site_id")
    private Site site;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_sales_user_id")
    private AppUser salesOwner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_assemble_user_id")
    private AppUser assembleUser;

    // 조립 시점 — assembleUser 가 지정될 때 함께 기록되는 타임스탬프(해제 시 null).
    // qcConfirmedAt(qc_confirmed_at) 매핑 방식을 그대로 미러. 상태(ProductStatus)와 무관한 독립 마일스톤.
    @Column(name = "assembled_at")
    private LocalDateTime assembledAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_qc_user_id")
    private AppUser qcUser;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_modifier_user_id")
    private AppUser modifierUser;

    // 납품 담당자 — "이 장비를 실제로 납품 나간 사람" 1명. 건(=행) 단위로 단일 기록.
    // PATCH /api/products/{id}/delivered-by 로 지정/해제(null) 한다.
    // 주 담당자("맨 처음 담당자")이며, 함께 나간 추가 담당자는 아래 additionalDeliveryAssignees 로 다중 연결한다.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_delivered_by_user_id")
    private AppUser deliveredByUser;

    // 납품완료(DELIVERED) 전이를 실제로 누른 사람(actor) — 감사용. deliveredByUser(실제 납품 나간 사람)와
    // 별개로, 부장/상무/소장 등 상급자가 팀원 건을 대신 승인(대리 납품완료)한 경우 "누가 승인했는지"를 남긴다.
    // deliveredByUser 와 같으면 본인 완료, 다르면 대리 승인. confirmDelivered 에서 항상 현재 actor 로 set.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_delivered_confirmed_by_user_id")
    private AppUser deliveredConfirmedByUser;

    /**
     * 추가 납품 담당자 (여러 명). 주 담당자(deliveredByUser)와 별개로, 함께 납품에 참여한 등록 직원(AppUser)들을
     * 다중으로 연결한다. A/S 추가 담당자(AsRequest.additionalHandlers / as_request_handlers, V044)와 동일한 미러 설계.
     * 조인 테이블 product_delivery_assignees 사용(복합 PK: fk_product_id + fk_app_user_id → 중복 방지).
     * Set 으로 두어 검색 쿼리의 컬렉션 fetch 충돌(MultipleBagFetchException)을 피하고, 매핑은 per-entity LAZY 로 한다.
     * LinkedHashSet 으로 삽입 순서를 보존한다.
     */
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "product_delivery_assignees",
            joinColumns = @JoinColumn(name = "fk_product_id"),
            inverseJoinColumns = @JoinColumn(name = "fk_app_user_id"),
            indexes = {
                    @Index(name = "idx_pda_product", columnList = "fk_product_id"),
                    @Index(name = "idx_pda_user", columnList = "fk_app_user_id")
            }
    )
    private Set<AppUser> additionalDeliveryAssignees = new LinkedHashSet<>();

    // ── 5단계 상태 머신: 납품 예정 담당자 & 일정 ──────────────
    // deliveryAssignee 는 "납품을 맡을 예정 담당자"(엔지니어). deliveredByUser(실제 납품 나간 사람)와
    // 구분된다. COMPLETED 상태에서 부장급이 담당자+예정일을 지정하면 DELIVERY_PENDING 으로 전이된다.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_delivery_assignee_id")
    private AppUser deliveryAssignee;

    // 납품 예정일 — 엔지니어 달력/일정 표시용. 담당자 지정 시 함께 기록.
    @Column(name = "delivery_scheduled_date")
    private LocalDate deliveryScheduledDate;

    // 상태 전이 시각 기록 — 감사/대시보드 정렬용. 각 전이가 일어난 시점만 채워진다(역전이 시 보존).
    @Column(name = "delivery_assigned_at")
    private LocalDateTime deliveryAssignedAt;

    @Column(name = "delivered_at")
    private LocalDateTime deliveredAt;

    @Column(name = "done_at")
    private LocalDateTime doneAt;

    // ── 감사 컬럼 ────────────────────────────────────────────
    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    // ── 연관 엔티티 ──────────────────────────────────────────
    @OneToMany(mappedBy = "product", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ProductPart> parts = new ArrayList<>();
}
