package tera.inventorysystemv2.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.Site;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser(username = "admin", roles = {"ADMIN"})
class CustomerControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private SiteRepository siteRepository;

    @Test
    void customerCrudFlowShouldWork() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/customers")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerName\": \"ABC Cloud\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.customerName").value("ABC Cloud"))
                .andReturn();

        String idStr = com.jayway.jsonpath.JsonPath.read(
                created.getResponse().getContentAsString(), "$.id").toString();
        long id = Long.parseLong(idStr);

        mockMvc.perform(get("/api/customers/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customerName").value("ABC Cloud"));

        mockMvc.perform(put("/api/customers/{id}", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerName\": \"ABC Cloud Updated\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customerName").value("ABC Cloud Updated"));

        mockMvc.perform(delete("/api/customers/{id}", id))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/customers/{id}", id))
                .andExpect(status().isNotFound());
    }

    @Test
    void customerSummaryShouldReturnCountsWithoutProductPayload() throws Exception {
        Customer customer = new Customer();
        customer.setCustomerName("Summary Target");
        customer = customerRepository.save(customer);

        Site site = new Site();
        site.setCustomer(customer);
        site.setSiteName("Main IDC");
        siteRepository.save(site);

        Product product = new Product();
        product.setCustomer(customer);
        product.setEndUser(customer);
        product.setProductCode("SUM-001");
        product.setProductName("Summary Server");
        productRepository.save(product);

        mockMvc.perform(get("/api/customers/summary")
                        .param("q", "Summary Target")
                        .param("page", "0")
                        .param("size", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].customerName").value("Summary Target"))
                .andExpect(jsonPath("$.content[0].siteCount").value(1))
                .andExpect(jsonPath("$.content[0].systemCount").value(1))
                .andExpect(jsonPath("$.content[0].parts").doesNotExist());
    }
}
