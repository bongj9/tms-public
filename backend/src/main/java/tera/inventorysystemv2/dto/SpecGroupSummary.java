package tera.inventorysystemv2.dto;

import java.util.List;

public record SpecGroupSummary(
        Integer specGroupNo,
        Long quantity,
        String labelStart,
        String labelEnd,
        List<BomPartInfo> bom
) {}
