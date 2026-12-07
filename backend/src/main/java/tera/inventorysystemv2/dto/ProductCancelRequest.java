package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 제품 취소 (soft delete) 요청 DTO.
 * PATCH /api/products/{id}/cancel
 */
public record ProductCancelRequest(
        @NotBlank @Size(max = 200) String cancelReason
) {
}
