package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import tera.inventorysystemv2.domain.CalendarMemo;

/**
 * 캘린더 날짜 메모 응답 DTO(프론트 types/inventory.ts 와 거울).
 *
 * @param authorUserId 작성자 app_user.id. 탈퇴 등으로 null 일 수 있음.
 * @param authorName   작성자 이름. author null 이면 null.
 */
public record CalendarMemoDto(
        Long id,
        LocalDate memoDate,
        String content,
        Long authorUserId,
        String authorName,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static CalendarMemoDto from(CalendarMemo m) {
        var author = m.getAuthor();
        return new CalendarMemoDto(
                m.getId(),
                m.getMemoDate(),
                m.getContent(),
                author != null ? author.getId() : null,
                author != null ? author.getUserName() : null,
                m.getCreatedAt(),
                m.getUpdatedAt()
        );
    }
}
