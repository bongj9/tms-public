package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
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
        name = "app_user",
        indexes = {
                @Index(name = "idx_app_user_role", columnList = "role"),
                @Index(name = "idx_app_user_status", columnList = "status"),
                @Index(name = "idx_app_user_name", columnList = "user_name")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_app_user_login_id", columnNames = "login_id"),
                @UniqueConstraint(name = "uk_app_user_initial_code", columnNames = "initial_code")
        }
)
public class AppUser {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "login_id", nullable = false, length = 100)
    private String loginId;

    @Column(name = "password_hash", nullable = false, length = 255)
    private String passwordHash;

    @Column(name = "user_name", nullable = false, length = 100)
    private String userName;

    @Column(name = "job_title", length = 100)
    private String jobTitle;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 30)
    private UserRole role = UserRole.SALES;

    @Column(name = "initial_code", length = 20)
    private String initialCode;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private UserStatus status = UserStatus.ACTIVE;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    // 알림 "모두 읽음" watermark — 이 시각 이전에 발생한 합성 알림(납품임박·TimeTree)은 읽음으로 본다.
    // null 이면 아직 '모두 읽음'을 누른 적 없음.
    @Column(name = "notifications_read_at")
    private LocalDateTime notificationsReadAt;
}
