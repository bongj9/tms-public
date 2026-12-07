package tera.inventorysystemv2.dto;

import java.util.List;

/** Teratec 기술지원 케이스 상세 = 요약 + 지원 건(최근 날짜 먼저). */
public record SupportTicketDto(
        Long id,
        String title,
        String status,
        int entryCount,
        int openEntryCount,
        String firstDate,
        String lastActivityDate,
        String customerName,
        String siteName,
        List<String> serials,
        String createdByName,
        String createdAt,
        boolean legacy,
        List<AsRequestDto> entries
) {
}
