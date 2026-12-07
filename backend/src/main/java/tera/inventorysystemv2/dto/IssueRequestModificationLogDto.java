package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

/**
 * 이슈 수정 이력 1건. modifiedByUserId/Name 은 수정자가 삭제(SET NULL)되거나 시스템 동작이면 null 일 수 있다.
 */
public record IssueRequestModificationLogDto(
        Long id,
        Long modifiedByUserId,
        String modifiedByUserName,
        String changeSummary,
        LocalDateTime createdAt
) {
}
