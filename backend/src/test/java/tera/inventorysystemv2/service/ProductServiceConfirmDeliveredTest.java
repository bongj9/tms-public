package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductStatus;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.ProductPartRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;

/**
 * "조기 배정 납품완료" 경로 단위 테스트 — confirmDelivered 가 IN_DELIVERY 뿐 아니라
 * QC대기(PENDING) 단계에서도 주 담당자(deliveredByUser)가 있으면 완료를 허용하고,
 * 담당자가 없으면 거부하는지 검증한다.
 */
@ExtendWith(MockitoExtension.class)
class ProductServiceConfirmDeliveredTest {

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

    @BeforeEach
    void setUp() {
        // ADMIN 으로 인증 컨텍스트를 구성 — 담당자 본인 체크는 우회하고 상태/담당자 가드만 검증.
        AppUser admin = new AppUser();
        admin.setId(99L);
        admin.setRole(UserRole.ADMIN);
        var auth = new UsernamePasswordAuthenticationToken(
                new AppUserPrincipal(admin), null, List.of());
        SecurityContextHolder.getContext().setAuthentication(auth);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void confirmsDeliveredFromPendingWhenAssigned() {
        AppUser assignee = new AppUser();
        assignee.setId(7L);
        assignee.setRole(UserRole.ENGINEER);

        Product product = new Product();
        product.setId(1L);
        product.setStatus(ProductStatus.PENDING); // QC대기
        product.setDeliveredByUser(assignee);      // 담당자 미리 지정됨(조기 배정)

        when(productRepository.findById(1L)).thenReturn(java.util.Optional.of(product));
        when(productRepository.save(product)).thenReturn(product);

        productService.confirmDelivered(1L);

        assertThat(product.getStatus()).isEqualTo(ProductStatus.DELIVERED);
        assertThat(product.getDeliveredAt()).isNotNull();
        // QC 미기록 조기 완료 → 완료 처리자(ADMIN id=99)가 QC 확인자로 기록되고 시각도 세팅.
        assertThat(product.getQcUser()).isNotNull();
        assertThat(product.getQcUser().getId()).isEqualTo(99L);
        assertThat(product.getQcConfirmedAt()).isNotNull();
    }

    @Test
    void keepsExistingQcRecordOnEarlyConfirm() {
        AppUser assignee = new AppUser();
        assignee.setId(7L);
        AppUser existingQc = new AppUser();
        existingQc.setId(5L);
        java.time.LocalDateTime qcAt = java.time.LocalDateTime.of(2026, 1, 1, 9, 0);

        Product product = new Product();
        product.setId(3L);
        product.setStatus(ProductStatus.COMPLETED); // QC완료 — QC 기록 이미 있음
        product.setDeliveredByUser(assignee);
        product.setQcUser(existingQc);
        product.setQcConfirmedAt(qcAt);

        when(productRepository.findById(3L)).thenReturn(java.util.Optional.of(product));
        when(productRepository.save(product)).thenReturn(product);

        productService.confirmDelivered(3L);

        assertThat(product.getStatus()).isEqualTo(ProductStatus.DELIVERED);
        assertThat(product.getQcUser().getId()).isEqualTo(5L); // 덮어쓰지 않음
        assertThat(product.getQcConfirmedAt()).isEqualTo(qcAt);
    }

    @Test
    void rejectsConfirmFromPendingWhenNoAssignee() {
        Product product = new Product();
        product.setId(2L);
        product.setStatus(ProductStatus.PENDING); // QC대기, 담당자 없음
        product.setDeliveredByUser(null);

        when(productRepository.findById(2L)).thenReturn(java.util.Optional.of(product));

        assertThatThrownBy(() -> productService.confirmDelivered(2L))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("담당자를 먼저 지정");

        assertThat(product.getStatus()).isEqualTo(ProductStatus.PENDING); // 전이 없음
    }
}
