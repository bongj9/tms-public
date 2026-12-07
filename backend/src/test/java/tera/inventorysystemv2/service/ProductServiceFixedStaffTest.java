package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.lenient;

import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductStatus;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.ProductPartRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;

/** 가람정보기술 등록 시 QC=김가람, 조립=이나래 자동 지정. 빈 칸만 채우고 다른 고객사는 손대지 않는다. */
@ExtendWith(MockitoExtension.class)
class ProductServiceFixedStaffTest {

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

    private final AppUser qcStaff = user(1L, "김가람");
    private final AppUser assembleStaff = user(2L, "이나래");

    @BeforeEach
    void setUp() {
        lenient().when(appUserRepository.findByUserNameIgnoreCase("김가람")).thenReturn(Optional.of(qcStaff));
        lenient().when(appUserRepository.findByUserNameIgnoreCase("이나래")).thenReturn(Optional.of(assembleStaff));
    }

    @Test
    void fillsEmptyStaffForFixedCustomer() {
        Product p = product("가람정보기술");

        productService.fillFixedStaff(p);

        assertThat(p.getQcUser()).isSameAs(qcStaff);
        assertThat(p.getQcConfirmedAt()).isNotNull();
        assertThat(p.getAssembleUser()).isSameAs(assembleStaff);
        assertThat(p.getAssembledAt()).isNotNull();
        // 두 담당자가 찼으니 QC대기에 머물지 않고 배정 대기로 넘어간다(등록 시 기존 규칙과 동일).
        assertThat(p.getStatus()).isEqualTo(ProductStatus.DELIVERY_PENDING);
    }

    @Test
    void keepsChosenStaffForFixedCustomer() {
        AppUser other = user(3L, "다른사람");
        Product p = product("가람정보기술");
        p.setQcUser(other);

        productService.fillFixedStaff(p);

        assertThat(p.getQcUser()).isSameAs(other);
        assertThat(p.getAssembleUser()).isSameAs(assembleStaff);
    }

    @Test
    void ignoresOtherCustomers() {
        Product p = product("타래시스템");

        productService.fillFixedStaff(p);

        assertThat(p.getQcUser()).isNull();
        assertThat(p.getAssembleUser()).isNull();
    }

    private static Product product(String customerName) {
        Customer c = new Customer();
        c.setCustomerName(customerName);
        Product p = new Product();
        p.setCustomer(c);
        return p;
    }

    private static AppUser user(Long id, String name) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setUserName(name);
        return u;
    }
}
