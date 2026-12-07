package tera.inventorysystemv2.dto;

import java.time.LocalDate;

public record DashboardRecentDeliveryDto(
        Long productId,
        String productCode,
        String productName,
        String customerName,
        String manufacturerName,
        LocalDate orderDate,
        Integer orderQty,
        String status,
        String siteName,
        String siteRegion,
        // 납품 담당자 (건당 1명). 미지정이면 둘 다 null.
        Long deliveredById,
        String deliveredByName
) {
}
