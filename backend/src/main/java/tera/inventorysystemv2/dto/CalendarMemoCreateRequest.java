package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/**
 * 캘린더 날짜 메모 생성 요청 DTO.
 *
 * @param memoDate 메모 대상 날짜(필수).
 * @param content  메모 본문(필수, 1~2000자).
 */
public record CalendarMemoCreateRequest(
        @NotNull(message = "메모 날짜는 필수입니다.")
        LocalDate memoDate,

        @NotBlank(message = "메모 내용을 입력해 주세요.")
        @Size(max = 2000, message = "메모는 2000자 이내로 입력해 주세요.")
        String content
) {
}
