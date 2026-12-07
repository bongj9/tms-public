package tera.inventorysystemv2.dto;

public record ProductMetaPatch(
        String productName,
        String manufacturerName,
        String notes
) {}
