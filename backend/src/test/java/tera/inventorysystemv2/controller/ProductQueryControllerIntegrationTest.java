package tera.inventorysystemv2.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductStatus;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.domain.UserStatus;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.ProductRepository;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser(username = "admin", roles = {"ADMIN"})
class ProductQueryControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private AppUserRepository appUserRepository;

    private Long abcCustomerId;
    private Long xyzCustomerId;
    private AppUser salesUser;

    @BeforeEach
    void setUp() {
        productRepository.deleteAll();
        appUserRepository.deleteAll();
        customerRepository.deleteAll();

        abcCustomerId = saveCustomer("ABC Cloud");
        xyzCustomerId = saveCustomer("XYZ Systems");
        salesUser = saveUser("hong", "홍길동");

        saveProduct("SRV-001", "2U Dual Xeon Standard", abcCustomerId, LocalDate.of(2026, 3, 1), ProductStatus.COMPLETED);
        saveProduct("SRV-002", "4U GPU Server", abcCustomerId, LocalDate.of(2026, 3, 15), ProductStatus.PENDING);
        saveProduct("SRV-003", "1U Single Xeon", xyzCustomerId, LocalDate.of(2026, 4, 1), ProductStatus.PENDING);
    }

    @Test
    void searchShouldReturnAllWhenNoParams() throws Exception {
        mockMvc.perform(get("/api/products/search"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.content.length()").value(3));
    }

    @Test
    void searchShouldReturnEmptyWhenNoMatch() throws Exception {
        mockMvc.perform(get("/api/products/search").param("q", "없는제품명XYZ"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.content").isEmpty());
    }

    @Test
    void searchShouldFilterByCustomerId() throws Exception {
        mockMvc.perform(get("/api/products/search")
                        .param("customerId", String.valueOf(abcCustomerId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].customerName").value("ABC Cloud"));
    }

    @Test
    void searchShouldFilterByEndUserName() throws Exception {
        Long resellerId = saveCustomer("파람테크");
        Long endUserId = saveCustomer("한국정보원");
        saveProductWithEndUser(
                "SRV-004",
                "2U Storage Server",
                resellerId,
                endUserId,
                LocalDate.of(2026, 4, 20),
                ProductStatus.PENDING
        );

        mockMvc.perform(get("/api/products/search").param("q", "한국정보원"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].customerName").value("파람테크"))
                .andExpect(jsonPath("$.content[0].productName").value("2U Storage Server"));
    }

    @Test
    void searchShouldFilterBySelectedEndUserCustomerId() throws Exception {
        Long resellerId = saveCustomer("파람테크");
        Long endUserId = saveCustomer("한국정보원");
        saveProductWithEndUser(
                "SRV-004",
                "2U Storage Server",
                resellerId,
                endUserId,
                LocalDate.of(2026, 4, 20),
                ProductStatus.PENDING
        );

        mockMvc.perform(get("/api/products/search")
                        .param("customerId", String.valueOf(endUserId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].customerName").value("파람테크"))
                .andExpect(jsonPath("$.content[0].productName").value("2U Storage Server"));
    }

    @Test
    void searchShouldFilterByProductName() throws Exception {
        mockMvc.perform(get("/api/products/search").param("q", "Xeon"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2));
    }

    @Test
    void searchShouldFilterByDateRange() throws Exception {
        mockMvc.perform(get("/api/products/search")
                        .param("startDate", "2026-03-10")
                        .param("endDate", "2026-03-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].productName").value("4U GPU Server"));
    }

    @Test
    void searchShouldFilterByStatus() throws Exception {
        mockMvc.perform(get("/api/products/search").param("status", "COMPLETED"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].productName").value("2U Dual Xeon Standard"));
    }

    @Test
    void searchShouldSupportPaging() throws Exception {
        mockMvc.perform(get("/api/products/search")
                        .param("page", "0")
                        .param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.content.length()").value(2));
    }

    @Test
    void suggestShouldReturnCustomerAndProduct() throws Exception {
        mockMvc.perform(get("/api/products/suggest").param("q", "ABC"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].type").value("CUSTOMER"))
                .andExpect(jsonPath("$[0].label").value("ABC Cloud"));
    }

    @Test
    void suggestShouldReturnProductSuggestion() throws Exception {
        mockMvc.perform(get("/api/products/suggest").param("q", "GPU"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].type").value("PRODUCT"))
                .andExpect(jsonPath("$[0].label").value("4U GPU Server"));
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private Long saveCustomer(String name) {
        Customer c = new Customer();
        c.setCustomerName(name);
        return customerRepository.save(c).getId();
    }

    private AppUser saveUser(String loginId, String userName) {
        AppUser u = new AppUser();
        u.setLoginId(loginId);
        u.setPasswordHash("encoded");
        u.setUserName(userName);
        u.setRole(UserRole.SALES);
        u.setStatus(UserStatus.ACTIVE);
        u.setInitialCode("HGD");
        return appUserRepository.save(u);
    }

    private void saveProduct(String code, String name, Long customerId, LocalDate shipDate, ProductStatus status) {
        Customer customer = customerRepository.findById(customerId).orElseThrow();
        Product p = new Product();
        p.setProductCode(code);
        p.setProductName(name);
        p.setManufacturerName("TERA");
        p.setCustomer(customer);
        p.setSalesOwner(salesUser);
        p.setShipDate(shipDate);
        p.setStatus(status);
        productRepository.save(p);
    }

    private void saveProductWithEndUser(
            String code,
            String name,
            Long customerId,
            Long endUserId,
            LocalDate shipDate,
            ProductStatus status
    ) {
        Customer customer = customerRepository.findById(customerId).orElseThrow();
        Customer endUser = customerRepository.findById(endUserId).orElseThrow();
        Product p = new Product();
        p.setProductCode(code);
        p.setProductName(name);
        p.setManufacturerName("TERA");
        p.setCustomer(customer);
        p.setEndUser(endUser);
        p.setSalesOwner(salesUser);
        p.setShipDate(shipDate);
        p.setStatus(status);
        productRepository.save(p);
    }
}
