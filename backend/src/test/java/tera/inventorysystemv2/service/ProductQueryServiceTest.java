package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;
import tera.inventorysystemv2.dto.LabelInfo;
import tera.inventorysystemv2.dto.ProductGroupDetail;
import tera.inventorysystemv2.dto.ProductGroupRow;
import tera.inventorysystemv2.dto.ProductSearchPageResponse;
import tera.inventorysystemv2.dto.ProductSearchRequest;
import tera.inventorysystemv2.dto.ProductSuggestionDto;
import tera.inventorysystemv2.dto.ProductSuggestionDto.SuggestionType;
import tera.inventorysystemv2.repository.ProductRepository;

@ExtendWith(MockitoExtension.class)
class ProductQueryServiceTest {

    @Mock
    private ProductRepository productRepository;

    private ProductQueryService productQueryService;

    @BeforeEach
    void setUp() {
        productQueryService = new ProductQueryService(productRepository);
    }

    // ── 시나리오 E: 진입 직후 전체 조회 ────────────────────────────────────

    @Test
    void searchShouldReturnGroupedPageResponse() {
        ProductGroupRow row = new ProductGroupRow(
                142L, "2U Dual Xeon", 12L, "나래소프트", null, null,
                LocalDate.of(2026, 3, 30), LocalDate.of(2026, 4, 2), 3L, 3L,
                "20260330-1", "20260330-3", "COMPLETED",
                false, 0L, null, null,
                null, null, null, null, null,
                null, null,  // deliveredConfirmedById/Name (납품완료 대리 승인자)
                List.of()    // additionalAssignees (추가 납품 담당자)
        );
        when(productRepository.searchContent(any(ProductSearchRequest.class), any(Pageable.class)))
                .thenReturn(List.of(row));
        when(productRepository.countGroups(any(ProductSearchRequest.class))).thenReturn(1L);
        when(productRepository.sumSystemQty(any(ProductSearchRequest.class))).thenReturn(3L);

        ProductSearchRequest request = new ProductSearchRequest(
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, 0, 20, "shipDate,desc"
        );
        ProductSearchPageResponse result = productQueryService.search(request);

        assertThat(result.content()).hasSize(1);
        assertThat(result.content().get(0).totalQty()).isEqualTo(3L);
        assertThat(result.content().get(0).labelStart()).isEqualTo("20260330-1");
        assertThat(result.content().get(0).labelEnd()).isEqualTo("20260330-3");
        assertThat(result.totalElements()).isEqualTo(1L);
        assertThat(result.totalSystemCount()).isEqualTo(3L);
    }

    // ── 시나리오 F: 같은 고객+날짜+모델 → 그룹 1건 ─────────────────────────

    @Test
    void searchShouldReturnEmptyWhenNoResults() {
        when(productRepository.searchContent(any(ProductSearchRequest.class), any(Pageable.class)))
                .thenReturn(List.of());
        when(productRepository.countGroups(any(ProductSearchRequest.class))).thenReturn(0L);
        when(productRepository.sumSystemQty(any(ProductSearchRequest.class))).thenReturn(0L);

        ProductSearchRequest request = new ProductSearchRequest(
                "없는검색어", null, null, null, null, null, null, null, null, null, null, null, null, null, null, 0, 20, "shipDate,desc"
        );
        ProductSearchPageResponse result = productQueryService.search(request);

        assertThat(result.content()).isEmpty();
        assertThat(result.totalElements()).isEqualTo(0);
    }

    // ── 시나리오 G: 그룹 상세 — 라벨 목록 확인 ─────────────────────────────

    @Test
    void getGroupDetailShouldReturnBomAndLabels() {
        List<LabelInfo> labels = List.of(
                new LabelInfo(142L, "20260330-1", "SYS-A001", 1, false, false, false),
                new LabelInfo(143L, "20260330-2", "SYS-A002", 1, false, false, false),
                new LabelInfo(144L, "20260330-3", "SYS-A003", 1, false, false, false)
        );
        ProductGroupDetail detail = new ProductGroupDetail(
                "2U Dual Xeon", "TERA", 12L, "나래소프트", null, null, null,
                LocalDate.of(2026, 3, 30), LocalDate.of(2026, 4, 2), 3L, 21L, "김영업", 31L, "박QC",
                null,                           // qcConfirmedAt (QC확인 시점)
                null, null, null, null, null,   // assembleUserId/Name/assembledAt, deliveredById/Name
                null, null,               // deliveredConfirmedById/Name (납품완료 대리 승인자)
                List.of(),                // additionalAssignees (추가 납품 담당자)
                "우선 납품", false, 1, List.of(), List.of(), labels,
                false, null, null,
                false                    // deliveredByShipping
        );
        when(productRepository.findGroupDetail(any(), any(), anyString(), any(), any()))
                .thenReturn(Optional.of(detail));

        ProductGroupDetail result = productQueryService.getGroupDetail(12L, LocalDate.of(2026, 3, 30), "2U Dual Xeon", null, null);

        assertThat(result.labels()).hasSize(3);
        assertThat(result.labels().get(0).systemSerialNo()).isEqualTo("SYS-A001");
        assertThat(result.labels().get(2).productCode()).isEqualTo("20260330-3");
    }

    // ── 자동완성 기존 테스트 ────────────────────────────────────────────────

    @Test
    void suggestShouldReturnSuggestions() {
        List<ProductSuggestionDto> suggestions = List.of(
                new ProductSuggestionDto(SuggestionType.CUSTOMER, 1L, "ABC Cloud", null, null, null),
                new ProductSuggestionDto(SuggestionType.PRODUCT, 10L, "ABC-2U Standard", "ABC Cloud", null, null),
                new ProductSuggestionDto(SuggestionType.LABEL, 142L, "20260330-1", "2U Dual Xeon · 나래소프트", "20260330-1", "SYS-A001")
        );
        when(productRepository.suggest(anyString(), anyInt())).thenReturn(suggestions);

        List<ProductSuggestionDto> result = productQueryService.suggest("ABC", 5);

        assertThat(result).hasSize(3);
        assertThat(result.get(0).type()).isEqualTo(SuggestionType.CUSTOMER);
        assertThat(result.get(2).type()).isEqualTo(SuggestionType.LABEL);
        assertThat(result.get(2).subLabel()).contains("나래소프트");
    }

    @Test
    void suggestShouldReturnEmptyWhenQueryIsBlank() {
        List<ProductSuggestionDto> result = productQueryService.suggest("  ", 5);

        assertThat(result).isEmpty();
        verify(productRepository, never()).suggest(anyString(), anyInt());
    }

    @Test
    void suggestShouldCapLimitAt20() {
        when(productRepository.suggest(anyString(), anyInt())).thenReturn(List.of());
        productQueryService.suggest("test", 999);
        verify(productRepository).suggest("test", 20);
    }
}
