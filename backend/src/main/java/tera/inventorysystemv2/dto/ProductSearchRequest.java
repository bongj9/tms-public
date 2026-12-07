package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;
import tera.inventorysystemv2.domain.BmtStatus;
import tera.inventorysystemv2.domain.DeliveryType;
import tera.inventorysystemv2.domain.ProductStatus;

public record ProductSearchRequest(
        String q,
        Long customerId,
        Long siteId,
        Long productId,
        // 생산일(shipDate) 범위 필터 — 기존 동작 유지.
        LocalDate startDate,
        LocalDate endDate,
        // 납품일(deliveryScheduledDate) 범위 필터 — endDate inclusive.
        LocalDate deliveryStartDate,
        LocalDate deliveryEndDate,
        // 등록일(createdAt) 범위 필터 — endDate inclusive(쿼리는 +1일 미만 처리). "오늘 등록한 서버" 드릴다운용.
        LocalDate registeredStartDate,
        LocalDate registeredEndDate,
        ProductStatus status,
        // 다중 상태 필터(IN). 비어있지 않으면 status 단일값보다 우선. "내업무: 지정된 건은 상태 무관" 용.
        List<ProductStatus> statuses,
        DeliveryType deliveryType,
        BmtStatus bmtStatus,
        // 납품 담당자(deliveredByUser) 필터 — null 이면 미적용("내 납품" 서버측 필터용). 행 단위 필드.
        Long deliveredById,
        int page,
        int size,
        String sort
) {
    public ProductSearchRequest {
        if (page < 0) page = 0;
        // 상한 초과 시 기본값(20)으로 리셋하면 "더 받으려다 더 적게 받는" 함정이 되므로,
        // 하한 1 / 상한 100 으로 clamp 한다(size=200 → 100). 기본값/하한 동작은 유지.
        size = Math.min(Math.max(size, 1), 100);
        if (sort == null || sort.isBlank()) sort = "shipDate,desc";
    }
}
