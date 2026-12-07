package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

/** 티켓 없는 기존 기술지원 건들을 묶어 티켓 발행. projectName 없으면 가장 이른 조치의 사업명. */
public record EnterpriseSupportTicketCreateRequest(
        @NotBlank @Size(max = 500) String title,
        @Size(max = 255) String projectName,
        // 레거시 이관 티켓이면 true(화면에 '이관' 칩).
        Boolean legacy,
        @NotEmpty List<Long> entryIds
) {
}
