package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.ProductSpecTemplateDto;
import tera.inventorysystemv2.dto.ProductSpecTemplateUpsertRequest;
import tera.inventorysystemv2.service.ProductSpecTemplateService;

@Tag(name = "사양 템플릿", description = "MODEL-1000 처럼 고정된 BOM 을 미리 등록해두고 시스템 등록 시 불러와 사용")
@RestController
@RequestMapping("/api/spec-templates")
@RequiredArgsConstructor
public class ProductSpecTemplateController {

    private final ProductSpecTemplateService templateService;

    @Operation(summary = "사양 템플릿 목록 조회")
    @GetMapping
    public ResponseEntity<List<ProductSpecTemplateDto>> list() {
        return ResponseEntity.ok(templateService.listAll());
    }

    @Operation(summary = "사양 템플릿 단건 조회")
    @GetMapping("/{id}")
    public ResponseEntity<ProductSpecTemplateDto> get(@PathVariable Long id) {
        return ResponseEntity.ok(templateService.get(id));
    }

    @Operation(summary = "사양 템플릿 등록")
    @PostMapping
    public ResponseEntity<ProductSpecTemplateDto> create(@Valid @RequestBody ProductSpecTemplateUpsertRequest request) {
        return ResponseEntity.ok(templateService.create(request));
    }

    @Operation(summary = "사양 템플릿 수정")
    @PutMapping("/{id}")
    public ResponseEntity<ProductSpecTemplateDto> update(
            @PathVariable Long id,
            @Valid @RequestBody ProductSpecTemplateUpsertRequest request) {
        return ResponseEntity.ok(templateService.update(id, request));
    }

    @Operation(summary = "사양 템플릿 삭제")
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        templateService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
