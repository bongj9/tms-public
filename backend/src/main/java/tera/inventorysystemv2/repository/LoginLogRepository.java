package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import tera.inventorysystemv2.domain.LoginLog;
import tera.inventorysystemv2.dto.LoginUserSummaryDto;

public interface LoginLogRepository extends JpaRepository<LoginLog, Long> {

    /** 최근순(login_at DESC) 페이지 조회 — 전체 로그인 이력 화면용. */
    Page<LoginLog> findAllByOrderByLoginAtDesc(Pageable pageable);

    /** 특정 사용자의 로그인 이력만 최근순(login_at DESC) 페이지 조회. */
    Page<LoginLog> findByUserIdOrderByLoginAtDesc(Long userId, Pageable pageable);

    /**
     * 사용자별 마지막 로그인 요약. app_user 전체를 기준으로 login_log 를 LEFT JOIN 집계한다.
     *
     * <p>login_log 는 app_user 와 JPA 연관관계가 아니라 user_id(Long) 비정규화 컬럼만
     * 가지므로, 명시적 ON 조건(l.userId = u.id)으로 비연관 LEFT JOIN 한다. 한 번도
     * 로그인하지 않은 사용자도 포함되며 이 경우 lastLoginAt=null, loginCount=0 이다.
     *
     * <p>정렬: 마지막 로그인 내림차순(최근이 위), 미로그인(NULL)은 맨 아래, 동률이면 userName 오름차순.
     * role/status 는 @Enumerated(STRING) enum 으로 그대로 매핑된다.
     */
    @Query("""
            SELECT new tera.inventorysystemv2.dto.LoginUserSummaryDto(
                u.id, u.loginId, u.userName, u.role, u.status,
                MAX(l.loginAt), COUNT(l.id))
            FROM AppUser u
            LEFT JOIN LoginLog l ON l.userId = u.id
            GROUP BY u.id, u.loginId, u.userName, u.role, u.status
            ORDER BY MAX(l.loginAt) DESC NULLS LAST, u.userName ASC
            """)
    List<LoginUserSummaryDto> findUserLoginSummaries();
}
