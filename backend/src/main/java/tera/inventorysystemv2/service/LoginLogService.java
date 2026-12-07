package tera.inventorysystemv2.service;

import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.dto.LoginLogDto;
import tera.inventorysystemv2.dto.LoginUserSummaryDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.repository.LoginLogRepository;

/**
 * 로그인 이력 조회 서비스(읽기 전용). 적재는 AuthService.login() 에서 수행한다.
 */
@Service
public class LoginLogService {

    private final LoginLogRepository loginLogRepository;

    public LoginLogService(LoginLogRepository loginLogRepository) {
        this.loginLogRepository = loginLogRepository;
    }

    /**
     * 최근순(login_at DESC) 페이지 조회. userId 가 주어지면 해당 사용자 건만,
     * null 이면 전체 이력을 반환한다(하위호환).
     */
    @Transactional(readOnly = true)
    public PageResponse<LoginLogDto> findRecent(Long userId, int page, int size) {
        Pageable pageable = PageRequest.of(page, size);
        Page<LoginLogDto> result = (userId == null
                ? loginLogRepository.findAllByOrderByLoginAtDesc(pageable)
                : loginLogRepository.findByUserIdOrderByLoginAtDesc(userId, pageable))
                .map(LoginLogDto::from);
        return PageResponse.from(result);
    }

    /**
     * 사용자별 마지막 로그인 요약 조회(전체 사용자, 페이지네이션 없음).
     * 미로그인 사용자 포함, 마지막 로그인 내림차순(NULL 맨 아래)·동률 시 userName 오름차순.
     */
    @Transactional(readOnly = true)
    public List<LoginUserSummaryDto> findUserSummaries() {
        return loginLogRepository.findUserLoginSummaries();
    }
}
