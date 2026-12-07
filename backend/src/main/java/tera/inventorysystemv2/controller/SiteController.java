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
import tera.inventorysystemv2.dto.SiteDeliveryCountDto;
import tera.inventorysystemv2.dto.SiteDto;
import tera.inventorysystemv2.service.SiteService;

@RestController
@RequestMapping("/api/sites")
@Tag(name = "Sites", description = "납품 사이트(납품지역) 관리 API")
public class SiteController {

    private final SiteService siteService;

    public SiteController(SiteService siteService) {
        this.siteService = siteService;
    }

    @GetMapping
    @Operation(summary = "사이트 목록 검색", description = "사이트명, 고객사명, 지역으로 검색합니다. customerId 가 주어지면 해당 고객사 사이트만 반환.")
    public List<SiteDto> search(
            @RequestParam(value = "q", defaultValue = "") String query,
            @RequestParam(value = "customerId", required = false) Long customerId
    ) {
        if (customerId != null) {
            return siteService.findByCustomer(customerId);
        }
        return siteService.search(query);
    }

    @GetMapping("/delivery-counts")
    @Operation(summary = "사이트별 납품 건수", description = "고객사 모달용 — 해당 고객사 각 사이트의 납품(제품) 건수 집계. CANCELED 제품은 제외.")
    public List<SiteDeliveryCountDto> deliveryCounts(@RequestParam("customerId") Long customerId) {
        return siteService.deliveryCountsByCustomer(customerId);
    }

    @GetMapping("/{id}")
    @Operation(summary = "사이트 상세")
    public SiteDto findById(@PathVariable Long id) {
        return siteService.findById(id);
    }

    @PostMapping
    @Operation(summary = "사이트 생성")
    public ResponseEntity<SiteDto> create(@Valid @RequestBody SiteDto dto) {
        return ResponseEntity.ok(siteService.create(dto));
    }

    @PutMapping("/{id}")
    @Operation(summary = "사이트 수정")
    public SiteDto update(@PathVariable Long id, @Valid @RequestBody SiteDto dto) {
        return siteService.update(id, dto);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "사이트 삭제")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        siteService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
