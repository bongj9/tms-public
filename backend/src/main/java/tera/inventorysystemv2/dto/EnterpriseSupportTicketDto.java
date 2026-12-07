package tera.inventorysystemv2.dto;

import java.util.List;

/** 티켓 상세 = 요약 필드 + 조치 목록(날짜 오름차순). */
public record EnterpriseSupportTicketDto(
        Long id,
        String title,
        String projectName,
        String status,
        int entryCount,
        int openEntryCount,
        String firstDate,
        String lastActivityDate,
        List<String> serials,
        String ownerName,
        String createdByName,
        String createdAt,
        boolean legacy,
        List<String> sites,
        List<EnterpriseAsRequestDto> entries
) {
}
