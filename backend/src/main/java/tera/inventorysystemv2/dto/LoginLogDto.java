package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;
import tera.inventorysystemv2.domain.LoginLog;

/**
 * 로그인 이력 응답 DTO(읽기 전용). 프론트 types/inventory.ts 와 거울.
 *
 * <p>id/userId/loginAt 은 항상 채워진다(엔티티 NOT NULL).
 * loginId/userName 은 기록 당시 스냅샷이며 NOT NULL 이라 항상 채워진다.
 */
public record LoginLogDto(
        Long id,
        Long userId,
        String loginId,
        String userName,
        LocalDateTime loginAt
) {
    public static LoginLogDto from(LoginLog log) {
        return new LoginLogDto(
                log.getId(),
                log.getUserId(),
                log.getLoginId(),
                log.getUserName(),
                log.getLoginAt()
        );
    }
}
