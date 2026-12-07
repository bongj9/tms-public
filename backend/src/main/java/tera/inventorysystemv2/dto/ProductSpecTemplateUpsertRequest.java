package tera.inventorysystemv2.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;

/**
 * 사양 템플릿 등록/수정 요청. parts 가 null 이면 빈 BOM, 비어있으면 부품 없는 템플릿.
 */
public record ProductSpecTemplateUpsertRequest(
        @NotBlank String templateName,
        @NotBlank String productName,
        String manufacturerName,
        String notes,
        @Valid List<PartItem> parts
) {
    public record PartItem(
            @NotNull Long partId,
            @NotNull @Min(1) Integer requiredQty
    ) {
    }
}
