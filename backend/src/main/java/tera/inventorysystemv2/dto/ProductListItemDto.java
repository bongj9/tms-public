package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import tera.inventorysystemv2.domain.ProductStatus;

public record ProductListItemDto(
        Long id,
        String productCode,
        String productName,
        Long customerId,
        String customerName,
        Long siteId,
        String siteName,
        String salesOwnerName,
        LocalDate shipDate,
        Integer productQty,
        ProductStatus status,
        String firstLabelCode,
        String lastLabelCode
) {
}
