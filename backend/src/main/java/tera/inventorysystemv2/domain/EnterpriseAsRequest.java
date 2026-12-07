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
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.LocalDateTime;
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
        name = "enterprise_as_request",
        indexes = {
                @Index(name = "idx_enterprise_as_asset", columnList = "fk_enterprise_asset_id"),
                @Index(name = "idx_enterprise_as_status", columnList = "status"),
                @Index(name = "idx_enterprise_as_created", columnList = "created_at")
        }
)
public class EnterpriseAsRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /**
     * 대상 시스템(엔터프라이즈 자산). 접수 시점에 자산을 특정할 수 없는 경우 null 허용.
     * 이 경우 freeAssetInfo 에 자유 텍스트(호스트명/시리얼/메모)로 기록한다.
     * 나중에 수정에서 실제 자산으로 교체할 수 있다.
     */
    @ManyToOne(optional = true, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_enterprise_asset_id", nullable = true)
    private EnterpriseAsset asset;

    /**
     * 대상 시스템(자산)을 모를 때 적는 자유 텍스트(호스트명/시리얼/메모).
     * asset 이 null 일 때 의미를 가지며, 추후 실제 자산으로 교체되어도 참고용으로 남는다.
     */
    @Column(name = "free_asset_info", length = 255)
    private String freeAssetInfo;

    /**
     * 사업명. 서버를 모르는 자유 접수 건도 사업 단위로 묶기 위해 요청 자체에 둔다.
     * 비어 있으면 DTO 에서 연결 서버(asset)의 projectName 으로 대신 채운다.
     */
    @Column(name = "project_name", length = 255)
    private String projectName;

    /** 소속 기술지원 티켓. 티켓 도입 이전 기록은 null. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_ticket_id")
    private EnterpriseSupportTicket ticket;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_handler_user_id")
    private AppUser handledBy;

    @Enumerated(EnumType.STRING)
    @Column(name = "service_type", nullable = false, length = 30)
    private AsServiceType serviceType = AsServiceType.INBOUND;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private AsStatus status = AsStatus.RECEIVED;

    @Column(name = "issue_summary", nullable = false, length = 500)
    private String issueSummary;

    @Column(name = "contact_name", length = 100)
    private String contactName;

    @Column(name = "contact_phone", length = 50)
    private String contactPhone;

    @Column(name = "contact_position", length = 100)
    private String contactPosition;

    @Column(name = "inbound_at")
    private LocalDateTime inboundAt;

    @Column(name = "visit_date")
    private LocalDate visitDate;

    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    @Column(name = "work_report", columnDefinition = "TEXT")
    private String workReport;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
