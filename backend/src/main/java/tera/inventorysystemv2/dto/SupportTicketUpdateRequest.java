package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.Size;

/** Teratec 케이스 제목 수정. null·빈 값이면 변경 안 함. */
public record SupportTicketUpdateRequest(
        @Size(max = 500) String title
) {
}
