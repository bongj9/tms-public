package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.CustomerDto;
import tera.inventorysystemv2.dto.CustomerSummaryDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.service.CrudFacade;
import tera.inventorysystemv2.service.CustomerService;

@RestController
@RequestMapping("/api/customers")
@Tag(name = "Customers", description = "고객사 조회 및 관리 API")
public class CustomerController extends AbstractCrudController<CustomerDto> {

    private final CustomerService customerService;

    public CustomerController(CustomerService customerService) {
        this.customerService = customerService;
    }

    @Override
    protected CrudFacade<CustomerDto> service() {
        return customerService;
    }

    @GetMapping("/summary")
    public PageResponse<CustomerSummaryDto> summaries(
            @RequestParam(value = "q", defaultValue = "") String query,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return customerService.findSummaries(query, page, size);
    }
}
