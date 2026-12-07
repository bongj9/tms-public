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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.SiteContactDto;
import tera.inventorysystemv2.service.SiteContactService;

@RestController
@RequestMapping("/api/site-contacts")
@Tag(name = "SiteContacts", description = "납품 현장 담당자 관리 API")
public class SiteContactController {

    private final SiteContactService service;

    public SiteContactController(SiteContactService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "특정 사이트의 담당자 목록", description = "siteId 쿼리 파라미터 필수.")
    public List<SiteContactDto> findBySite(@RequestParam("siteId") Long siteId) {
        return service.findBySite(siteId);
    }

    @GetMapping("/{id}")
    public SiteContactDto findById(@PathVariable Long id) {
        return service.findById(id);
    }

    @PostMapping
    public ResponseEntity<SiteContactDto> create(@Valid @RequestBody SiteContactDto dto) {
        return ResponseEntity.ok(service.create(dto));
    }

    @PutMapping("/{id}")
    public SiteContactDto update(@PathVariable Long id, @Valid @RequestBody SiteContactDto dto) {
        return service.update(id, dto);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
