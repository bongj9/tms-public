package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

/**
 * 엔터프라이즈 A/S(EnterpriseAsRequest) 수정 이력(감사 로그).
 * update() 에서 실제로 바뀐 필드가 있을 때만 1행 기록한다.
 * changeSummary 는 바뀐 필드별 한글 요약 라인을 줄바꿈으로 합친 사람이 읽는 텍스트.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "enterprise_as_request_modification_log",
        indexes = {
                @Index(name = "idx_enterprise_as_modlog_request", columnList = "fk_enterprise_as_request_id, created_at")
        }
)
public class EnterpriseAsRequestModificationLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_enterprise_as_request_id", nullable = false)
    private EnterpriseAsRequest enterpriseAsRequest;

    /** 수정자. 비로그인/시스템 동작 대비 NULL 허용. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_modified_by_user_id")
    private AppUser modifiedByUser;

    @Column(name = "change_summary", nullable = false, length = 1000)
    private String changeSummary;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}
