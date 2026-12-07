package tera.inventorysystemv2.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationRunner;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.domain.UserStatus;
import tera.inventorysystemv2.repository.AppUserRepository;

/**
 * 최초 관리자 계정 생성 — 빈 DB 로 처음 기동할 때 딱 한 번.
 *
 * <p>왜 필요한가: 사용자를 만들려면 로그인해야 하고, 로그인하려면 사용자가 있어야 한다.
 * 빈 DB 에서는 이 고리를 끊을 방법이 없어서, 사용자가 0명일 때만 관리자 1명을 넣어 준다.
 *
 * <p>안전장치 셋. 하나라도 걸리면 아무것도 하지 않는다.
 * <ul>
 *   <li>{@code enabled=false} 면 끔.</li>
 *   <li>사용자가 1명이라도 있으면 건너뜀 — 운영 DB 를 덮어쓸 일이 없다.</li>
 *   <li>비밀번호가 비어 있으면 건너뜀 — 설정에 기본값을 두지 않으므로, 환경변수를
 *       넣지 않은 채 기동하면 계정이 생기지 않는다.</li>
 * </ul>
 *
 * <p>비밀번호는 {@code application.yaml} 에 적지 않는다. 기본값을 두면 그 값이 곧
 * 저장소에 공개된 관리자 비밀번호가 된다. 커밋되지 않는 {@code .env} 의
 * {@code BOOTSTRAP_ADMIN_PASSWORD} 로만 주입한다. 자세한 절차는 {@code docs/인수인계.md}.
 *
 * <p>로그에 비밀번호는 절대 찍지 않는다. 생성 여부와 계정 ID 만 남긴다.
 */
@Configuration
public class AppUserBootstrapConfig {

    private static final Logger log = LoggerFactory.getLogger(AppUserBootstrapConfig.class);

    @Bean
    public ApplicationRunner bootstrapAdminUser(
            AppUserRepository appUserRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.bootstrap-admin.enabled:true}") boolean enabled,
            @Value("${app.bootstrap-admin.login-id:admin}") String loginId,
            @Value("${app.bootstrap-admin.password:}") String password,
            @Value("${app.bootstrap-admin.user-name:시스템관리자}") String userName,
            @Value("${app.bootstrap-admin.job-title:관리자}") String jobTitle,
            @Value("${app.bootstrap-admin.initial-code:ADMIN}") String initialCode
    ) {
        return args -> {
            if (!enabled) {
                log.info("[최초 관리자] BOOTSTRAP_ADMIN_ENABLED=false — 생성하지 않음");
                return;
            }
            if (appUserRepository.count() > 0) {
                // 정상 상황. 운영에서는 매 기동마다 여기로 빠진다.
                log.debug("[최초 관리자] 이미 사용자가 있어 건너뜀");
                return;
            }
            if (password == null || password.isBlank()) {
                // 여기서 조용히 끝내면 "로그인이 안 되는데 원인을 모르는" 상태가 된다.
                // 인수인계받은 사람이 바로 알아채도록 경고로 남긴다.
                log.warn("[최초 관리자] 사용자가 0명인데 BOOTSTRAP_ADMIN_PASSWORD 가 비어 있어 계정을 만들지 않았습니다. "
                        + ".env 에 값을 넣고 다시 기동하세요. (docs/인수인계.md 참고)");
                return;
            }

            AppUser admin = new AppUser();
            admin.setLoginId(loginId.trim());
            admin.setPasswordHash(passwordEncoder.encode(password));
            admin.setUserName(userName.trim());
            admin.setJobTitle(jobTitle.trim());
            admin.setRole(UserRole.ADMIN);
            admin.setInitialCode(initialCode.trim());
            admin.setStatus(UserStatus.ACTIVE);
            appUserRepository.save(admin);

            log.warn("[최초 관리자] 계정 '{}' 을 생성했습니다. 첫 로그인 후 반드시 비밀번호를 바꾸세요.", admin.getLoginId());
        };
    }
}
