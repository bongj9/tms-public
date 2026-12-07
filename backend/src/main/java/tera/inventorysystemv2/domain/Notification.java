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
 * 알림(종 아이콘) — 이벤트 시점에 생성되는 영속 알림.
 * <p>저장 대상은 {@link NotificationType} 의 모든 값(배정/신규접수/상태변경)이다.
 * 납품일 임박(DELIVERY_DUE)은 조회 시 실시간 합성하므로 이 엔티티로 저장하지 않는다.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
// 저장/수정 시 수신자에게 실시간 초인종(SSE) — 어느 서비스가 save 하든 자동 발행.
@jakarta.persistence.EntityListeners(NotificationChangeListener.class)
@Table(
        name = "notification",
        indexes = {
                @Index(name = "idx_notification_recipient", columnList = "fk_recipient_user_id"),
                @Index(name = "idx_notification_recipient_unread", columnList = "fk_recipient_user_id, is_read")
        }
)
public class Notification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 수신자. 이 알림을 받을 직원. */
    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_recipient_user_id", nullable = false)
    private AppUser recipient;

    /** actor. 이 알림을 유발한 사람(등록자/상태변경자). 상급자 브로드캐스트만 채운다. nullable. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_actor_user_id")
    private AppUser actor;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 40)
    private NotificationType type;

    @Column(name = "title", nullable = false, length = 200)
    private String title;

    @Column(name = "message", nullable = false, length = 500)
    private String message;

    /** 클릭 시 이동 힌트(예: 'my_tasks'). nullable. */
    @Column(name = "link_type", length = 40)
    private String linkType;

    /** 이동 참조키(예: productId/asId 문자열). nullable. */
    @Column(name = "link_ref", length = 100)
    private String linkRef;

    @Column(name = "is_read", nullable = false)
    private boolean isRead = false;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}
