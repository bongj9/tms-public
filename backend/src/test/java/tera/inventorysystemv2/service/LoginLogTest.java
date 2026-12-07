package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.LoginLog;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.domain.UserStatus;
import tera.inventorysystemv2.dto.LoginLogDto;
import tera.inventorysystemv2.dto.LoginRequestDto;
import tera.inventorysystemv2.dto.LoginUserSummaryDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.LoginLogRepository;
import tera.inventorysystemv2.security.JwtService;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * 로그인 이력(B안) 단위 테스트.
 *  * 성공 로그인 시 LoginLog 한 건이 당시 스냅샷(loginId/userName)과 함께 적재되는지.
 *  * 조회 서비스가 최근순(login_at DESC) 페이지를 DTO 로 매핑해 반환하는지.
 */
@ExtendWith(MockitoExtension.class)
class LoginLogTest {

    @Mock private AppUserRepository appUserRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtService jwtService;
    @Mock private LoginLogRepository loginLogRepository;

    @InjectMocks private AuthService authService;

    private AppUser activeUser() {
        AppUser user = new AppUser();
        user.setId(42L);
        user.setLoginId("hong");
        user.setUserName("홍길동");
        user.setPasswordHash("hashed");
        user.setRole(UserRole.SALES);
        user.setStatus(UserStatus.ACTIVE);
        return user;
    }

    @Test
    void successfulLoginRecordsOneLoginLogWithSnapshot() {
        AppUser user = activeUser();
        when(appUserRepository.findByLoginIdIgnoreCase("hong")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("pw", "hashed")).thenReturn(true);
        when(jwtService.generateToken(user)).thenReturn("jwt-token");

        authService.login(new LoginRequestDto("hong", "pw"));

        ArgumentCaptor<LoginLog> captor = ArgumentCaptor.forClass(LoginLog.class);
        verify(loginLogRepository).save(captor.capture());
        LoginLog saved = captor.getValue();
        assertThat(saved.getUserId()).isEqualTo(42L);
        assertThat(saved.getLoginId()).isEqualTo("hong");
        assertThat(saved.getUserName()).isEqualTo("홍길동");
        assertThat(saved.getLoginAt()).isNotNull();
    }

    @Test
    void loginLogServiceReturnsRecentOrderedDtos() {
        LoginLogService service = new LoginLogService(loginLogRepository);

        LoginLog newer = new LoginLog();
        newer.setId(2L);
        newer.setUserId(42L);
        newer.setLoginId("hong");
        newer.setUserName("홍길동");
        newer.setLoginAt(LocalDateTime.of(2026, 6, 25, 10, 0));

        LoginLog older = new LoginLog();
        older.setId(1L);
        older.setUserId(7L);
        older.setLoginId("kim");
        older.setUserName("김철수");
        older.setLoginAt(LocalDateTime.of(2026, 6, 24, 9, 0));

        Pageable pageable = PageRequest.of(0, 20);
        when(loginLogRepository.findAllByOrderByLoginAtDesc(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(newer, older), pageable, 2));

        PageResponse<LoginLogDto> result = service.findRecent(null, 0, 20);

        assertThat(result.totalElements()).isEqualTo(2);
        assertThat(result.content()).extracting(LoginLogDto::id).containsExactly(2L, 1L);
        assertThat(result.content().get(0).loginId()).isEqualTo("hong");
        assertThat(result.content().get(0).userName()).isEqualTo("홍길동");
    }

    @Test
    void loginLogServiceFiltersByUserIdWhenProvided() {
        LoginLogService service = new LoginLogService(loginLogRepository);

        LoginLog newer = new LoginLog();
        newer.setId(5L);
        newer.setUserId(42L);
        newer.setLoginId("hong");
        newer.setUserName("홍길동");
        newer.setLoginAt(LocalDateTime.of(2026, 6, 25, 12, 0));

        LoginLog older = new LoginLog();
        older.setId(3L);
        older.setUserId(42L);
        older.setLoginId("hong");
        older.setUserName("홍길동");
        older.setLoginAt(LocalDateTime.of(2026, 6, 24, 8, 0));

        Pageable pageable = PageRequest.of(0, 20);
        when(loginLogRepository.findByUserIdOrderByLoginAtDesc(eq(42L), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(newer, older), pageable, 2));

        PageResponse<LoginLogDto> result = service.findRecent(42L, 0, 20);

        // userId 분기: 전체 조회가 아니라 사용자 필터 쿼리를 호출
        verify(loginLogRepository).findByUserIdOrderByLoginAtDesc(eq(42L), any(Pageable.class));
        assertThat(result.totalElements()).isEqualTo(2);
        assertThat(result.content()).extracting(LoginLogDto::id).containsExactly(5L, 3L);
        assertThat(result.content()).extracting(LoginLogDto::userId).containsOnly(42L);
    }

    @Test
    void loginLogServiceReturnsUserSummariesFromRepository() {
        LoginLogService service = new LoginLogService(loginLogRepository);

        // 리포지토리(집계 JPQL)가 이미 정렬·집계된 결과를 반환한다고 가정한 위임 검증.
        // 미로그인 사용자(lastLoginAt=null, loginCount=0)가 맨 아래에 포함되는 형태.
        LoginUserSummaryDto loggedIn = new LoginUserSummaryDto(
                42L, "hong", "홍길동", UserRole.SALES, UserStatus.ACTIVE,
                LocalDateTime.of(2026, 6, 25, 10, 0), 3L);
        LoginUserSummaryDto neverLoggedIn = new LoginUserSummaryDto(
                7L, "kim", "김철수", UserRole.ENGINEER, UserStatus.INACTIVE,
                null, 0L);
        when(loginLogRepository.findUserLoginSummaries())
                .thenReturn(List.of(loggedIn, neverLoggedIn));

        List<LoginUserSummaryDto> result = service.findUserSummaries();

        verify(loginLogRepository).findUserLoginSummaries();
        assertThat(result).extracting(LoginUserSummaryDto::userId).containsExactly(42L, 7L);
        assertThat(result.get(0).lastLoginAt()).isEqualTo(LocalDateTime.of(2026, 6, 25, 10, 0));
        assertThat(result.get(0).loginCount()).isEqualTo(3L);
        // 미로그인 사용자도 포함되고 맨 아래에 위치
        assertThat(result.get(1).lastLoginAt()).isNull();
        assertThat(result.get(1).loginCount()).isEqualTo(0L);
        assertThat(result.get(1).status()).isEqualTo(UserStatus.INACTIVE);
    }
}
