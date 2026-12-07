package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.domain.BmtStatus;
import tera.inventorysystemv2.domain.DeliveryType;
import tera.inventorysystemv2.domain.ProductStatus;
import tera.inventorysystemv2.dto.ProductGroupDetail;
import tera.inventorysystemv2.dto.ProductSearchPageResponse;
import tera.inventorysystemv2.dto.ProductSearchRequest;
import tera.inventorysystemv2.dto.ProductSuggestionDto;
import tera.inventorysystemv2.dto.SystemDetail;
import tera.inventorysystemv2.service.ProductQueryService;

@RestController
@Tag(name = "Product Query", description = "제품 검색 및 자동완성 API")
public class ProductQueryController {

    private final ProductQueryService productQueryService;

    public ProductQueryController(ProductQueryService productQueryService) {
        this.productQueryService = productQueryService;
    }

    @GetMapping("/api/products/search")
    @Operation(summary = "그룹 단위 검색", description = "조건 기반 그룹 페이징 검색 + 매칭 전체 SUM(productQty)")
    public ProductSearchPageResponse search(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) Long siteId,
            @RequestParam(required = false) Long productId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate deliveryStartDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate deliveryEndDate,
            // 등록일(createdAt) 범위 — endDate inclusive. "오늘 등록한 서버" 드릴다운용.
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate registeredStartDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate registeredEndDate,
            @RequestParam(required = false) ProductStatus status,
            // 다중 상태 필터 — status=PENDING,DELIVERY_PENDING 콤마 또는 반복 파라미터 모두 Spring 이 List 로 바인딩.
            @RequestParam(required = false) java.util.List<ProductStatus> statuses,
            @RequestParam(required = false) DeliveryType deliveryType,
            @RequestParam(required = false) BmtStatus bmtStatus,
            // 납품 담당자 필터 — "내 납품" 서버측 필터용. 미지정이면 전체.
            @RequestParam(required = false) Long deliveredById,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "shipDate,desc") String sort
    ) {
        ProductSearchRequest request = new ProductSearchRequest(
                q, customerId, siteId, productId, startDate, endDate,
                deliveryStartDate, deliveryEndDate,
                registeredStartDate, registeredEndDate, status, statuses,
                deliveryType, bmtStatus, deliveredById, page, size, sort
        );
        return productQueryService.search(request);
    }

    @GetMapping("/api/products/suggest")
    @Operation(summary = "업체/제품/라벨 자동완성", description = "검색어 기반 추천 목록 반환")
    public List<ProductSuggestionDto> suggest(
            @RequestParam String q,
            @RequestParam(defaultValue = "5") int limit
    ) {
        return productQueryService.suggest(q, limit);
    }

    @GetMapping("/api/product-groups/detail")
    @Operation(summary = "그룹 상세 조회 (2단계)", description = "BOM + 라벨 목록 반환")
    public ProductGroupDetail groupDetail(
            @RequestParam Long customerId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate shipDate,
            @RequestParam String productName,
            @RequestParam(required = false) Long siteId,
            // 전달 시 상세를 이 납품예정일 묶음까지로 좁힌다(분할 이동 후 칩 단위 조회). 미전달 시 기존 동작.
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate deliveryScheduledDate
    ) {
        return productQueryService.getGroupDetail(customerId, shipDate, productName, siteId, deliveryScheduledDate);
    }

    @GetMapping("/api/products/{productId}/system-detail")
    @Operation(summary = "시스템 상세 조회 (3단계)", description = "시스템 시리얼 + 부품 시리얼 반환")
    public SystemDetail systemDetail(@PathVariable Long productId) {
        return productQueryService.getSystemDetail(productId);
    }
}
