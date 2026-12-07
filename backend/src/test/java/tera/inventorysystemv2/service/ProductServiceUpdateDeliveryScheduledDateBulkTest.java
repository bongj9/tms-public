package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductStatus;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.dto.ProductDeliveryScheduledDateBulkUpdateRequest;
import tera.inventorysystemv2.dto.ProductDeliveryScheduledDateBulkUpdateResult;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.ProductPartRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;
import tera.inventorysystemv2.security.AppUserPrincipal;

/**
 * 캘린더 납품예정일 분할/일괄 이동(updateDeliveryScheduledDateBulk) 단위 테스트.
 * qa 명세 5종: 분할 이동·전체 이동·DELIVERED 스킵·newDate null·권한 없음.
 */
@ExtendWith(MockitoExtension.class)
class ProductServiceUpdateDeliveryScheduledDateBulkTest {

    @Mock private ProductRepository productRepository;
    @Mock private PartRepository partRepository;
    @Mock private CustomerRepository customerRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private ProductPartRepository productPartRepository;
    @Mock private SiteRepository siteRepository;
    @Mock private LabelService labelService;

    @InjectMocks
    private ProductService productService;

    private static final LocalDate OLD_DATE = LocalDate.of(2026, 7, 1);
    private static final LocalDate NEW_DATE = LocalDate.of(2026, 8, 1);
    private static final Long CUSTOMER_ID = 100L;

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    /** 납품 담당자 지정 권한이 있는 사용자(부장, rank 50)로 인증 컨텍스트 구성. */
    private void authAsAssigner() {
        AppUser u = new AppUser();
        u.setId(50L);
        u.setUserName("부장님");
        u.setJobTitle("부장");
        u.setRole(UserRole.ENGINEER);
        authenticate(u);
    }

    private void authenticate(AppUser u) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new AppUserPrincipal(u), null, List.of()));
    }

    private Product product(Long id, ProductStatus status) {
        Customer c = new Customer();
        c.setId(CUSTOMER_ID);
        Product p = new Product();
        p.setId(id);
        p.setProductName("SYS-A");
        p.setStatus(status);
        p.setCustomer(c);
        p.setDeliveryScheduledDate(OLD_DATE);
        return p;
    }

    @Test
    void splitMovesSubsetAndAppendsNotes() {
        authAsAssigner();
        Product p1 = product(1L, ProductStatus.DELIVERY_PENDING);
        Product p2 = product(2L, ProductStatus.DELIVERY_PENDING);
        Product p3 = product(3L, ProductStatus.DELIVERY_PENDING);
        Product p4 = product(4L, ProductStatus.DELIVERY_PENDING);
        Product p5 = product(5L, ProductStatus.DELIVERY_PENDING);

        when(productRepository.findAllById(List.of(1L, 2L, 3L))).thenReturn(List.of(p1, p2, p3));
        when(productRepository.findGroupByDeliveryScheduledDate(eq(CUSTOMER_ID), eq(OLD_DATE), eq("SYS-A"), any()))
                .thenReturn(List.of(p1, p2, p3, p4, p5));
        when(productRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        ProductDeliveryScheduledDateBulkUpdateResult result = productService.updateDeliveryScheduledDateBulk(
                new ProductDeliveryScheduledDateBulkUpdateRequest(List.of(1L, 2L, 3L), NEW_DATE));

        assertThat(result.movedCount()).isEqualTo(3);
        assertThat(result.skippedCount()).isZero();
        // 이동분: 예정일 변경 + "5대 중 3대" 이동 메모
        assertThat(p1.getDeliveryScheduledDate()).isEqualTo(NEW_DATE);
        assertThat(p1.getNotes()).contains("5대 중 3대");
        // 잔여분: 예정일 불변 + "분할" 메모
        assertThat(p4.getDeliveryScheduledDate()).isEqualTo(OLD_DATE);
        assertThat(p4.getNotes()).contains("분할");
    }

    @Test
    void fullMoveLeavesNoRemainingNote() {
        authAsAssigner();
        Product p1 = product(1L, ProductStatus.DELIVERY_PENDING);
        Product p2 = product(2L, ProductStatus.DELIVERY_PENDING);
        Product p3 = product(3L, ProductStatus.DELIVERY_PENDING);
        Product p4 = product(4L, ProductStatus.DELIVERY_PENDING);
        Product p5 = product(5L, ProductStatus.DELIVERY_PENDING);
        List<Product> all = List.of(p1, p2, p3, p4, p5);

        when(productRepository.findAllById(List.of(1L, 2L, 3L, 4L, 5L))).thenReturn(all);
        when(productRepository.findGroupByDeliveryScheduledDate(eq(CUSTOMER_ID), eq(OLD_DATE), eq("SYS-A"), any()))
                .thenReturn(all);
        when(productRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        ProductDeliveryScheduledDateBulkUpdateResult result = productService.updateDeliveryScheduledDateBulk(
                new ProductDeliveryScheduledDateBulkUpdateRequest(List.of(1L, 2L, 3L, 4L, 5L), NEW_DATE));

        assertThat(result.movedCount()).isEqualTo(5);
        assertThat(result.skippedCount()).isZero();
        for (Product p : all) {
            assertThat(p.getDeliveryScheduledDate()).isEqualTo(NEW_DATE);
            assertThat(p.getNotes()).contains("5대 전체").doesNotContain("분할");
        }
    }

    @Test
    void skipsCanceledAndMovesDelivered() {
        authAsAssigner();
        Product p1 = product(1L, ProductStatus.DELIVERY_PENDING);
        Product delivered = product(2L, ProductStatus.DELIVERED);
        Product canceled = product(6L, ProductStatus.CANCELED);

        when(productRepository.findAllById(List.of(1L, 2L, 6L))).thenReturn(List.of(p1, delivered, canceled));
        // 이동 그룹은 p1,delivered — 납품완료도 달력에 남으므로 예정일 이동 허용. 취소만 skip.
        when(productRepository.findGroupByDeliveryScheduledDate(eq(CUSTOMER_ID), eq(OLD_DATE), eq("SYS-A"), any()))
                .thenReturn(List.of(p1, delivered));
        when(productRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        ProductDeliveryScheduledDateBulkUpdateResult result = productService.updateDeliveryScheduledDateBulk(
                new ProductDeliveryScheduledDateBulkUpdateRequest(List.of(1L, 2L, 6L), NEW_DATE));

        assertThat(result.movedCount()).isEqualTo(2);
        assertThat(result.skippedCount()).isEqualTo(1);
        assertThat(p1.getDeliveryScheduledDate()).isEqualTo(NEW_DATE);
        // 납품완료 건도 이동된다(실납품 시각 deliveredAt 기록은 별개 필드라 불변).
        assertThat(delivered.getDeliveryScheduledDate()).isEqualTo(NEW_DATE);
        // 취소 건은 예정일 불변
        assertThat(canceled.getDeliveryScheduledDate()).isEqualTo(OLD_DATE);
    }

    @Test
    void rejectsNullNewDate() {
        authAsAssigner();
        assertThatThrownBy(() -> productService.updateDeliveryScheduledDateBulk(
                new ProductDeliveryScheduledDateBulkUpdateRequest(List.of(1L), null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsUnauthorizedUser() {
        AppUser lowRank = new AppUser();
        lowRank.setId(9L);
        lowRank.setUserName("사원");
        lowRank.setJobTitle("사원"); // rank 10 < 50
        lowRank.setRole(UserRole.ENGINEER);
        authenticate(lowRank);

        // 권한 게이트가 findAllById 호출 전에 막으므로 stub 은 lenient.
        lenient().when(productRepository.findAllById(any())).thenReturn(List.of());

        assertThatThrownBy(() -> productService.updateDeliveryScheduledDateBulk(
                new ProductDeliveryScheduledDateBulkUpdateRequest(List.of(1L), NEW_DATE)))
                .isInstanceOf(AccessDeniedException.class);
    }
}
