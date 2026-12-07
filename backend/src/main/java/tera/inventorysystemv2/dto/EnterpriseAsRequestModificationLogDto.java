package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

/**
 * 엔터프라이즈 A/S 수정 이력 1건. createdAt 은 다른 DTO 와 동일하게 LocalDateTime 직렬화.
 * modifiedByUserId/Name 은 수정자가 삭제(SET NULL)되거나 시스템 동작이면 null 일 수 있다.
 */
public record EnterpriseAsRequestModificationLogDto(
        Long id,
        Long modifiedByUserId,
        String modifiedByUserName,
        String changeSummary,
        LocalDateTime createdAt
) {
}
