package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.Size;

/** 티켓 제목/사업명 수정. null 이면 변경 안 함, 사업명 빈 문자열이면 비움. */
public record EnterpriseSupportTicketUpdateRequest(
        @Size(max = 500) String title,
        @Size(max = 255) String projectName
) {
}
