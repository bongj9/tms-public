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
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

/**
 * 활동 기록(ActivityLog) — 핵심 액션이 일어난 시점에 한 행씩 남기는 감사 로그.
 * ADMIN 전용 조회 API 로만 노출한다.
 *
 * <p>actor 는 그 행동을 한 사람이다. 비대화형 경로(TXT import 등 SecurityContext 가 없는 흐름)에서는
 * null 일 수 있어 nullable 로 둔다. summary 는 대상 요약 한 줄(예: "가람정보기술 · TS-2400"),
 * linkType/linkRef 는 {@link Notification} 과 같은 의미로 프론트가 관련 페이지로 이동할 때 쓴다.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "activity_log",
        indexes = {
                @Index(name = "idx_activity_log_created_at", columnList = "created_at"),
                @Index(name = "idx_activity_log_actor", columnList = "fk_actor_user_id")
        }
)
public class ActivityLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 행동 주체. 비대화형 경로에서는 null. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_actor_user_id")
    private AppUser actor;

    @Enumerated(EnumType.STRING)
    @Column(name = "action", nullable = false, length = 40)
    private ActivityAction action;

    /** 대상 요약 한 줄(예: "제품 등록 — TS-2400 (가람정보기술)"). */
    @Column(name = "summary", nullable = false, length = 500)
    private String summary;

    /** 클릭 시 이동 힌트(예: 'my_tasks'). nullable. */
    @Column(name = "link_type", length = 40)
    private String linkType;

    /** 이동 참조키(예: productId/asId 문자열). nullable. */
    @Column(name = "link_ref", length = 100)
    private String linkRef;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}
