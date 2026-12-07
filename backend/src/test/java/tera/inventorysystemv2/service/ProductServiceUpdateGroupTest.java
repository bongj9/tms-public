package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.dto.ProductGroupUpdateRequest;
import tera.inventorysystemv2.dto.ProductLabelPreviewDto;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.ProductPartRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;

/**
 * "수량 증가 시 신규 SN" 핵심 동작 단위 테스트.
 *
 * 검증 포인트:
 *   * labelService.preview 가 그룹 생산일(shipDate) 로 호출되는지(자동 채번은 서류 날짜 기준)
 *   * 새 Product 행의 shipDate 는 그룹 원본 출고일을 유지하는지
 *   * 새 행에 is_additional=true 가 세팅되는지
 *   * 기존 행은 productQty=1 로 정규화되는지
 */
@ExtendWith(MockitoExtension.class)
class ProductServiceUpdateGroupTest {

    @Mock private ProductRepository productRepository;
    @Mock private PartRepository partRepository;
    @Mock private CustomerRepository customerRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private ProductPartRepository productPartRepository;
    @Mock private SiteRepository siteRepository;
    @Mock private LabelService labelService;

    @InjectMocks
    private ProductService productService;

    private Product existingRow1;
    private Product existingRow2;
    private static final LocalDate GROUP_SHIP_DATE = LocalDate.of(2026, 4, 30);

    @BeforeEach
    void setUp() {
        existingRow1 = new Product();
        existingRow1.setId(1L);
        existingRow1.setProductCode("20260430-1");
        existingRow1.setProductName("SYS-A");
        existingRow1.setShipDate(GROUP_SHIP_DATE);
        existingRow1.setProductQty(1);

        existingRow2 = new Product();
        existingRow2.setId(2L);
        existingRow2.setProductCode("20260430-2");
        existingRow2.setProductName("SYS-A");
        existingRow2.setShipDate(GROUP_SHIP_DATE);
        existingRow2.setProductQty(1);
    }

    @Test
    void shouldGenerateAdditionalSerialUsingGroupShipDate() {
        // arrange: 2-행 그룹에서 수량 3 으로 증가 요청
        when(productRepository.findAllById(List.of(1L, 2L)))
                .thenReturn(new ArrayList<>(List.of(existingRow1, existingRow2)));

        String todaySn = LocalDate.now().toString().replace("-", "") + "-99";
        when(labelService.preview(any(LocalDate.class), anyInt()))
                .thenReturn(new ProductLabelPreviewDto(
                        LocalDate.now().toString(), 1, 99, 99,
                        todaySn, List.of(todaySn)));

        when(productRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        ProductGroupUpdateRequest request = new ProductGroupUpdateRequest(
                List.of(1L, 2L), null, null, null, null,
                null,        // shipDate 미지정 → 원본(GROUP_SHIP_DATE) 사용
                null, false, // deliveryScheduledDate 미지정, updateDeliveryScheduledDate=false → 스킵
                3,           // 수량 2 → 3
                null, false, // notes 미지정, updateNotes=false → 스킵
                null, null, null,
                null,        // deliveredByUserId 미지정 → 기존 값 유지
                null,        // deliveryType 미지정 → 기존 값 유지
                null,        // isDirectDelivery 미지정 → 기존 값 유지
                null,        // isFinishedUnit 미지정 → 기존 값 유지
                false, null,
                null);       // newUnitCodes 미지정 → 그룹 생산일 기준 자동 채번

        // act
        productService.updateGroup(request);

        // assert: labelService.preview 가 "그룹 생산일(shipDate)" 로 호출됐는지
        ArgumentCaptor<LocalDate> dateCaptor = ArgumentCaptor.forClass(LocalDate.class);
        ArgumentCaptor<Integer> countCaptor = ArgumentCaptor.forClass(Integer.class);
        verify(labelService).preview(dateCaptor.capture(), countCaptor.capture());
        assertThat(dateCaptor.getValue()).isEqualTo(GROUP_SHIP_DATE);
        assertThat(dateCaptor.getValue()).isNotEqualTo(LocalDate.now());
        assertThat(countCaptor.getValue()).isEqualTo(1);

        // assert: saveAll 에 들어간 3개 행 검증 (기존 2 + 신규 1)
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Product>> saveCaptor = ArgumentCaptor.forClass(List.class);
        verify(productRepository).saveAll(saveCaptor.capture());
        List<Product> saved = saveCaptor.getValue();
        assertThat(saved).hasSize(3);

        Product newRow = saved.get(2);
        assertThat(newRow.getProductCode()).isEqualTo(todaySn);
        assertThat(newRow.getShipDate()).isEqualTo(GROUP_SHIP_DATE);  // 그룹 출고일 유지
        assertThat(newRow.isAdditional()).isTrue();
        assertThat(newRow.getProductQty()).isEqualTo(1);
        assertThat(newRow.getProductName()).isEqualTo("SYS-A");

        // 기존 행은 productQty=1 로 정규화돼야 함
        assertThat(existingRow1.getProductQty()).isEqualTo(1);
        assertThat(existingRow2.getProductQty()).isEqualTo(1);
    }

    @Test
    void shouldNotCreateRowsWhenQuantityNotIncreased() {
        when(productRepository.findAllById(List.of(1L, 2L)))
                .thenReturn(new ArrayList<>(List.of(existingRow1, existingRow2)));
        when(productRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        ProductGroupUpdateRequest request = new ProductGroupUpdateRequest(
                List.of(1L, 2L), null, null, null, null,
                null,        // shipDate 미지정
                null, false, // deliveryScheduledDate 미지정, updateDeliveryScheduledDate=false → 스킵
                2,           // 동일 수량
                null, false, // notes 미지정, updateNotes=false → 스킵
                null, null, null,
                null,     // deliveredByUserId 미지정
                null,     // deliveryType 미지정 → 기존 값 유지
                null,     // isDirectDelivery 미지정 → 기존 값 유지
                null,     // isFinishedUnit 미지정 → 기존 값 유지
                false, null,
                null);    // newUnitCodes 미지정

        productService.updateGroup(request);

        verify(labelService, never()).preview(any(LocalDate.class), anyInt());
        verify(productRepository, times(1)).saveAll(any());
    }
}
