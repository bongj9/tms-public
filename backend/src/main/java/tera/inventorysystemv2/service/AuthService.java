package tera.inventorysystemv2.service;

import java.time.LocalDateTime;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.LoginLog;
import tera.inventorysystemv2.dto.AppUserDto;
import tera.inventorysystemv2.dto.LoginRequestDto;
import tera.inventorysystemv2.dto.LoginResponseDto;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.LoginLogRepository;
import tera.inventorysystemv2.security.JwtService;

@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final AppUserRepository appUserRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final LoginLogRepository loginLogRepository;

    public AuthService(
            AppUserRepository appUserRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            LoginLogRepository loginLogRepository
    ) {
        this.appUserRepository = appUserRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.loginLogRepository = loginLogRepository;
    }

    public LoginResponseDto login(LoginRequestDto request) {
        AppUser user = appUserRepository.findByLoginIdIgnoreCase(request.loginId().trim())
                .orElseThrow(() -> new IllegalArgumentException("아이디 또는 비밀번호가 올바르지 않습니다."));

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new IllegalArgumentException("아이디 또는 비밀번호가 올바르지 않습니다.");
        }

        if (user.getStatus() == null || !"ACTIVE".equals(user.getStatus().name())) {
            throw new IllegalStateException("비활성화된 계정입니다.");
        }

        recordLoginHistory(user);

        return new LoginResponseDto(jwtService.generateToken(user), toDto(user));
    }

    /**
     * 성공 로그인 이력을 한 행 적재한다(B안). login_id/user_name 은 당시 스냅샷.
     *
     * <p>이력 기록 실패가 로그인 자체를 막지 않도록 예외를 삼키고 경고만 남긴다 —
     * 감사 로그는 부가 기능이므로 본 흐름(인증/JWT 발급)을 우선한다.
     */
    private void recordLoginHistory(AppUser user) {
        try {
            LoginLog entry = new LoginLog();
            entry.setUserId(user.getId());
            entry.setLoginId(user.getLoginId());
            entry.setUserName(user.getUserName());
            entry.setLoginAt(LocalDateTime.now());
            loginLogRepository.save(entry);
        } catch (RuntimeException ex) {
            log.warn("로그인 이력 기록 실패(userId={}): {}", user.getId(), ex.getMessage());
        }
    }

    /**
     * 본인 비밀번호 변경. 현재 비밀번호가 맞아야만 새 비밀번호로 교체한다.
     * userId 는 컨트롤러가 인증 정보(Authentication)에서 넘기므로 남의 계정은 대상이 될 수 없다.
     */
    @Transactional
    public void changePassword(Long userId, String currentPassword, String newPassword) {
        AppUser user = appUserRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("사용자를 찾을 수 없습니다."));

        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new IllegalArgumentException("현재 비밀번호가 올바르지 않습니다.");
        }

        // trim 금지: "  ab " 가 @Size(min=4) 를 통과한 뒤 2자로 저장되는 우회를 막고,
        // 로그인(matches)도 trim 하지 않으므로 입력한 그대로 저장해야 대칭이 맞는다.
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        appUserRepository.save(user);
    }

    public AppUserDto toDto(AppUser user) {
        return new AppUserDto(
                user.getId(),
                user.getLoginId(),
                null,
                user.getUserName(),
                user.getJobTitle(),
                user.getRole(),
                user.getInitialCode(),
                user.getStatus(),
                user.getCreatedAt(),
                user.getUpdatedAt()
        );
    }
}
