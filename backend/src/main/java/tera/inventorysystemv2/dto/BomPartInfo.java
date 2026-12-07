package tera.inventorysystemv2.dto;

public record BomPartInfo(
        Long productPartId,
        Long partId,
        String category,
        String partName,
        Integer quantity
) {}
