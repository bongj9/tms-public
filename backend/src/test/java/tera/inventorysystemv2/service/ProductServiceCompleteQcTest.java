package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductStatus;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.ProductPartRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;

/**
 * completeQc 단위 테스트 — QC 기록과 상태 전이의 분리를 검증한다.
 *
 * <p>주간 보드는 상태와 무관한 마일스톤 뷰(qcDone = qcConfirmedAt != null)인데,
 * 예전 구현은 PENDING 이 아니면 통째로 스킵해 상태가 먼저 지나간 건은 체크가
 * 영영 안 찍혔다(200 인데 화면 반영 안 되던 버그). 그 회귀를 막는다.
 */
@ExtendWith(MockitoExtension.class)
class ProductServiceCompleteQcTest {

    @Mock private ProductRepository productRepository;
    @Mock private PartRepository partRepository;
    @Mock private CustomerRepository customerRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private ProductPartRepository productPartRepository;
    @Mock private SiteRepository siteRepository;
    @Mock private LabelService labelService;
    @Mock private ActivityLogService activityLogService;

    @InjectMocks
    private ProductService productService;

    private AppUser me;

    @BeforeEach
    void setUp() {
        me = new AppUser();
        me.setId(7L);
        me.setUserName("김생산");
        when(appUserRepository.findById(7L)).thenReturn(Optional.of(me));
    }

    private Product product(long id, ProductStatus status) {
        Product p = new Product();
        p.setId(id);
        p.setStatus(status);
        return p;
    }

    @Test
    void QC대기_건은_기록하고_배정대기로_전이한다() {
        Product p = product(1L, ProductStatus.PENDING);
        when(productRepository.findAllById(List.of(1L))).thenReturn(List.of(p));

        int updated = productService.completeQc(List.of(1L), 7L);

        assertThat(updated).isEqualTo(1);
        assertThat(p.getQcConfirmedAt()).isNotNull();
        assertThat(p.getQcUser()).isSameAs(me);
        assertThat(p.getStatus()).isEqualTo(ProductStatus.DELIVERY_PENDING);
    }

    @Test
    void 상태가_지나간_건도_기록은_찍히고_상태는_그대로다() {
        // 버그 재현 시나리오 — 납품완료(DELIVERED)까지 간 건을 보드에서 체크.
        Product p = product(2L, ProductStatus.DELIVERED);
        when(productRepository.findAllById(List.of(2L))).thenReturn(List.of(p));

        int updated = productService.completeQc(List.of(2L), 7L);

        assertThat(updated).isEqualTo(1);
        assertThat(p.getQcConfirmedAt()).isNotNull();
        assertThat(p.getStatus()).isEqualTo(ProductStatus.DELIVERED); // 전이 없음
    }

    @Test
    void 이미_기록된_건은_덮어쓰지_않는다() {
        Product p = product(3L, ProductStatus.PENDING);
        LocalDateTime original = LocalDateTime.of(2026, 8, 1, 9, 0);
        p.setQcConfirmedAt(original);
        when(productRepository.findAllById(List.of(3L))).thenReturn(List.of(p));

        int updated = productService.completeQc(List.of(3L), 7L);

        assertThat(updated).isZero();
        assertThat(p.getQcConfirmedAt()).isEqualTo(original); // 원기록 보존
        assertThat(p.getQcUser()).isNull();
    }

    @Test
    void 취소된_건은_기록하지_않는다() {
        Product p = product(4L, ProductStatus.CANCELED);
        when(productRepository.findAllById(List.of(4L))).thenReturn(List.of(p));

        int updated = productService.completeQc(List.of(4L), 7L);

        assertThat(updated).isZero();
        assertThat(p.getQcConfirmedAt()).isNull();
    }

    @Test
    void 반환값은_전이가_아니라_기록_건수다() {
        // PENDING 1 + DELIVERED 1 + 이미 기록 1 → 기록 2건 (예전 구현이라면 1건).
        Product pending = product(5L, ProductStatus.PENDING);
        Product delivered = product(6L, ProductStatus.DELIVERED);
        Product done = product(7L, ProductStatus.PENDING);
        done.setQcConfirmedAt(LocalDateTime.of(2026, 8, 1, 9, 0));
        when(productRepository.findAllById(List.of(5L, 6L, 7L)))
                .thenReturn(List.of(pending, delivered, done));

        assertThat(productService.completeQc(List.of(5L, 6L, 7L), 7L)).isEqualTo(2);
    }
}
