package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Phase 3: quantity → requiredQty 명칭 통일 (DB 컬럼 required_qty 와 일치).
 * V019 이후 category 는 part_category.code 와 매칭되는 자유 문자열.
 */
public record ProductPartDto(
        Long id,
        Long productId,
        @NotNull Long partId,
        String category,
        String partName,
        Integer requiredQty,
        LocalDateTime createdAt,
        List<ProductPartSerialDto> serials
) {
}
