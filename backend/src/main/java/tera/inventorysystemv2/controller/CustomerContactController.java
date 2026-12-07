package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.CustomerContactDto;
import tera.inventorysystemv2.service.CustomerContactService;

/**
 * 고객사 소속 담당자 관리. 목록/추가는 고객사 하위 경로(/api/customers/{id}/contacts),
 * 수정/삭제는 담당자 id 단위(/api/customer-contacts/{id}) — SiteContact 컨트롤러 패턴을 따른다.
 */
@RestController
@Tag(name = "CustomerContacts", description = "고객사 담당자 관리 API")
public class CustomerContactController {

    private final CustomerContactService service;

    public CustomerContactController(CustomerContactService service) {
        this.service = service;
    }

    @GetMapping("/api/customers/{customerId}/contacts")
    @Operation(summary = "특정 고객사의 담당자 목록")
    public List<CustomerContactDto> findByCustomer(@PathVariable Long customerId) {
        return service.findByCustomer(customerId);
    }

    @PostMapping("/api/customers/{customerId}/contacts")
    @Operation(summary = "고객사 담당자 추가")
    public ResponseEntity<CustomerContactDto> create(
            @PathVariable Long customerId,
            @Valid @RequestBody CustomerContactDto dto
    ) {
        return ResponseEntity.ok(service.create(customerId, dto));
    }

    @GetMapping("/api/customer-contacts/{id}")
    @Operation(summary = "고객사 담당자 단건 조회")
    public CustomerContactDto findById(@PathVariable Long id) {
        return service.findById(id);
    }

    @PutMapping("/api/customer-contacts/{id}")
    @Operation(summary = "고객사 담당자 수정")
    public CustomerContactDto update(@PathVariable Long id, @Valid @RequestBody CustomerContactDto dto) {
        return service.update(id, dto);
    }

    @DeleteMapping("/api/customer-contacts/{id}")
    @Operation(summary = "고객사 담당자 삭제")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
