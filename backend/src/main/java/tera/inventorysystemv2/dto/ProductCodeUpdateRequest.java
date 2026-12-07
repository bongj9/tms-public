package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 납품 제품의 SN(productCode) 변경 요청.
 *
 * 납품 상세 수정 화면에서 SN(예: 20260528-7)을 다른 번호로 교체할 때 사용한다.
 * 단일 제품 행의 식별자(product_code)만 바꾸는 작업이므로 라벨 그룹/BOM 과는 무관하다.
 *
 * 사용처: PATCH /api/products/{id}/code
 */
public record ProductCodeUpdateRequest(
        @NotBlank @Size(max = 100) String productCode
) {
}
