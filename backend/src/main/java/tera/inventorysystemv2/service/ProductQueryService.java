package tera.inventorysystemv2.service;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.dto.ProductGroupDetail;
import tera.inventorysystemv2.dto.ProductGroupRow;
import tera.inventorysystemv2.dto.ProductSearchPageResponse;
import tera.inventorysystemv2.dto.ProductSearchRequest;
import tera.inventorysystemv2.dto.ProductSuggestionDto;
import tera.inventorysystemv2.dto.QcPendingGroupDto;
import tera.inventorysystemv2.dto.SystemDetail;
import tera.inventorysystemv2.dto.WeeklyBoardGroupDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.ProductRepository;

@Service
@Transactional(readOnly = true)
public class ProductQueryService {

    private static final int DEFAULT_LIMIT_PER_TYPE = 5;

    private final ProductRepository productRepository;

    // 그룹 수(count) 캐시 — 무필터/페이징 시 비싼 GROUP BY count 패스(product 풀스캔)를 반복하지 않도록
    // 필터 시그니처별로 짧게 캐싱한다. 등록/회수/수정 후 최대 TTL(60초) 동안 총건수 반영이 늦을 수 있음(허용).
    private final Cache<String, Long> groupCountCache = Caffeine.newBuilder()
            .maximumSize(500)
            .expireAfterWrite(Duration.ofSeconds(60))
            .build();

    // 시스템 총 대수(SUM(productQty)) 캐시 — count 와 동일하게 무필터/대량 시 product 풀스캔(~0.2s)이라
    // 매 검색마다 반복하지 않도록 필터 시그니처별로 짧게 캐싱(상태 변경 후 같은 필터 재검색이 즉시 끝나게).
    private final Cache<String, Long> systemQtyCache = Caffeine.newBuilder()
            .maximumSize(500)
            .expireAfterWrite(Duration.ofSeconds(60))
            .build();

    public ProductQueryService(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    public ProductSearchPageResponse search(ProductSearchRequest request) {
        Pageable pageable = toPageable(request);
        List<ProductGroupRow> content = productRepository.searchContent(request, pageable);
        long total = groupCountCache.get(countCacheKey(request), key -> productRepository.countGroups(request));
        // 검색 결과 전체 시스템 총 대수 — 현재 페이지가 아닌 매칭 전체의 SUM(productQty).
        // count 와 동일하게 필터 시그니처로 캐싱(풀스캔 SUM 반복 방지).
        long totalSystemCount = systemQtyCache.get(countCacheKey(request), key -> productRepository.sumSystemQty(request));
        int totalPages = (int) Math.ceil((double) total / Math.max(1, request.size()));
        return new ProductSearchPageResponse(
                content, request.page(), request.size(), total, totalPages, totalSystemCount);
    }

    // page/size/sort 는 총건수에 영향이 없으므로 제외하고 필터 조건만으로 캐시 키를 만든다.
    private static String countCacheKey(ProductSearchRequest r) {
        return String.join("|",
                String.valueOf(r.q()),
                String.valueOf(r.customerId()),
                String.valueOf(r.siteId()),
                String.valueOf(r.productId()),
                String.valueOf(r.startDate()),
                String.valueOf(r.endDate()),
                String.valueOf(r.status()),
                String.valueOf(r.deliveryType()),
                String.valueOf(r.bmtStatus()),
                String.valueOf(r.deliveredById()));
    }

    public List<ProductSuggestionDto> suggest(String query, int limitPerType) {
        if (query == null || query.isBlank()) return List.of();
        int limit = limitPerType < 1 ? DEFAULT_LIMIT_PER_TYPE : Math.min(limitPerType, 20);
        return productRepository.suggest(query.trim(), limit);
    }

    public ProductGroupDetail getGroupDetail(Long customerId, java.time.LocalDate shipDate, String productName, Long siteId,
                                             java.time.LocalDate deliveryScheduledDate) {
        return productRepository.findGroupDetail(customerId, shipDate, productName, siteId, deliveryScheduledDate)
                .orElseThrow(() -> new ResourceNotFoundException("Group not found"));
    }

    public SystemDetail getSystemDetail(Long productId) {
        return productRepository.findSystemDetail(productId)
                .orElseThrow(() -> new ResourceNotFoundException("Product not found: " + productId));
    }

    /**
     * 생산팀 대시보드 "이번 주 QC 확인할 건들" — status = PENDING(QC대기) 이면서 shipDate(생산일) 가
     * 이번 주에 속하는 제품을 묶음 단위로 반환한다.
     * 이번 주 = [이번 주 월요일, 다음 주 월요일) — 월요일 시작, 다음 주 월요일 직전까지(반열림 구간).
     */
    public List<QcPendingGroupDto> getQcPendingGroups() {
        LocalDate weekStart = LocalDate.now().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate weekEnd = weekStart.plusDays(7);
        return productRepository.findQcPendingGroups(weekStart, weekEnd);
    }

    /**
     * 생산팀 "내 업무" 조립자 셀프 클레임 "이번 주 조립할 건" — 조립자(assembleUser) 가 미지정이면서
     * shipDate(생산일) 가 이번 주에 속하는 제품을 묶음 단위로 반환한다. QC대기와 동일한 주 계산·DTO 를 쓴다.
     * 이번 주 = [이번 주 월요일, 다음 주 월요일) — 월요일 시작, 다음 주 월요일 직전까지(반열림 구간).
     */
    public List<QcPendingGroupDto> getAssemblePendingGroups() {
        LocalDate weekStart = LocalDate.now().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate weekEnd = weekStart.plusDays(7);
        return productRepository.findAssemblePendingGroups(weekStart, weekEnd);
    }

    /**
     * 생산팀 주간 작업 보드 — 지정한 주(shipDate) 에 속하는 시스템 묶음을 SN별 조립/QC 마일스톤 상태와 함께 반환한다.
     * 상태(ProductStatus)와 무관한 독립 마일스톤 뷰이며, getQcPendingGroups 와 동일한 주(월요일 기준) 계산을 쓴다.
     * 주 구간 = [해당 주 월요일, 다음 주 월요일) — 월요일 시작, 다음 주 월요일 직전까지(반열림 구간).
     *
     * @param anchor 보고 싶은 주에 속한 임의의 날짜. null 이면 오늘(이번 주)을 기준으로 한다.
     *               전달된 날짜는 항상 그 주의 월요일로 정규화하므로 프론트가 어떤 요일을 보내도 같은 주를 본다.
     */
    public List<WeeklyBoardGroupDto> getWeeklyBoardGroups(LocalDate anchor) {
        LocalDate base = anchor != null ? anchor : LocalDate.now();
        LocalDate weekStart = base.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate weekEnd = weekStart.plusDays(7);
        return productRepository.findWeeklyBoardGroups(weekStart, weekEnd);
    }

    private Pageable toPageable(ProductSearchRequest request) {
        String[] parts = request.sort().split(",");
        String field = parts[0].trim();
        Sort.Direction direction = parts.length > 1 && "asc".equalsIgnoreCase(parts[1].trim())
                ? Sort.Direction.ASC
                : Sort.Direction.DESC;
        return PageRequest.of(request.page(), request.size(), Sort.by(direction, field));
    }
}
