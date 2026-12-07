package tera.inventorysystemv2.dto;

public record ProductImportPartPreviewDto(
        String category,
        String partName,
        Integer quantity,
        Long matchedPartId
) {
}
