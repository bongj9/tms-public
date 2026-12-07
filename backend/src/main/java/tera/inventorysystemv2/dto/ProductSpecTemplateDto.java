package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 사양 템플릿 응답 DTO.
 * "MODEL-1000 표준 사양" 처럼 자주 등록되는 BOM 을 묶어둔 형태.
 */
public record ProductSpecTemplateDto(
        Long id,
        String templateName,
        String productName,
        String manufacturerName,
        String notes,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        List<TemplatePartDto> parts
) {
    public record TemplatePartDto(
            Long id,
            Long partId,
            String partName,
            String category,
            Integer requiredQty
    ) {
    }
}
