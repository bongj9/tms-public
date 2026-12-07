package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

public record CustomerSummaryDto(
        Long id,
        String customerCode,
        String industryCategory,
        String facilityCategory,
        String customerName,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        long siteCount,
        long systemCount
) {
}
