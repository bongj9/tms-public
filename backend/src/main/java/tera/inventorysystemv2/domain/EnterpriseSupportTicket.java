package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/**
 * 기술지원 티켓(장애/요청 하나). id 가 곧 티켓 번호(#12). TeraEnt·Teratec 이 같은 표·번호를 쓰고 scope 로 구분한다.
 * 조치는 EnterpriseAsRequest.ticket / AsRequest.ticket 으로 묶이며, 상태는 저장하지 않고 조치 상태에서 계산한다.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "enterprise_support_ticket")
public class EnterpriseSupportTicket {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 첫 접수 증상 요약. */
    @Column(name = "title", nullable = false, length = 500)
    private String title;

    /** 첫 접수 사업명(요청 사업명 또는 서버 최신 리비전 사업명). */
    @Column(name = "project_name", length = 255)
    private String projectName;

    /** 티켓 도입 이전 기록을 묶어 발행한 이관 티켓. */
    @Column(name = "is_legacy", nullable = false)
    private boolean legacy;

    @Enumerated(EnumType.STRING)
    @Column(name = "scope", nullable = false, length = 16)
    private SupportTicketScope scope = SupportTicketScope.ENTERPRISE;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_created_by_user_id")
    private AppUser createdBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
