package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.domain.UserStatus;

/**
 * 사용자별 로그인 요약 응답 DTO(읽기 전용). 프론트 types/inventory.ts 와 거울.
 *
 * <p>app_user 전체를 기준으로 login_log 를 집계한다. 한 번도 로그인하지 않은
 * 사용자도 포함되며, 이 경우 {@code lastLoginAt} 은 null, {@code loginCount} 는 0 이다.
 *
 * <p>role/status 는 app_user 의 {@code @Enumerated(STRING)} 컬럼에서 그대로 매핑되는
 * enum 값이다(문자열 변환 위험 없음).
 */
public record LoginUserSummaryDto(
        Long userId,
        String loginId,
        String userName,
        UserRole role,
        UserStatus status,
        LocalDateTime lastLoginAt,
        long loginCount
) {
}
