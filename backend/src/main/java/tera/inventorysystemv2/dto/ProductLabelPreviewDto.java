package tera.inventorysystemv2.dto;

import java.util.List;

public record ProductLabelPreviewDto(
        String shipDate,
        int quantity,
        int startSequence,
        int endSequence,
        String productCode,
        List<String> labels
) {}
