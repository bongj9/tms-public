package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * 로그인 이력(B안) — 성공한 로그인마다 한 행씩 누적한다.
 *
 * <p>user_id 는 app_user(id) 를 참조(FK)하지만, 이력 보존이 목적이라
 * login_id/user_name 은 비정규화로 함께 저장한다("당시" 스냅샷). 사용자가 이후
 * 개명/소프트삭제되어도 기록 시점의 값이 보존된다.
 *
 * <p>login_at 은 기록 시점 값으로 채운다(스키마의 DEFAULT CURRENT_TIMESTAMP 는 안전망).
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "login_log",
        indexes = {
                @Index(name = "idx_login_log_user", columnList = "user_id"),
                @Index(name = "idx_login_log_login_at", columnList = "login_at")
        }
)
public class LoginLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "login_id", nullable = false, length = 100)
    private String loginId;

    @Column(name = "user_name", nullable = false, length = 100)
    private String userName;

    @Column(name = "login_at", nullable = false)
    private LocalDateTime loginAt;
}
