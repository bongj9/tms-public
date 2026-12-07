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
import tera.inventorysystemv2.dto.PartCategoryDefDto;
import tera.inventorysystemv2.service.PartCategoryDefService;

@RestController
@RequestMapping("/api/part-categories")
@Tag(name = "Part Categories", description = "부품 카테고리 마스터 CRUD")
public class PartCategoryDefController {

    private final PartCategoryDefService service;

    public PartCategoryDefController(PartCategoryDefService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "활성 카테고리 목록 (display_order 정렬)")
    public List<PartCategoryDefDto> findAll(
            @RequestParam(name = "includeDeleted", defaultValue = "false") boolean includeDeleted
    ) {
        return includeDeleted ? service.findAllIncludingDeleted() : service.findActive();
    }

    @PostMapping
    @Operation(summary = "카테고리 추가")
    public ResponseEntity<PartCategoryDefDto> create(@Valid @RequestBody PartCategoryDefDto dto) {
        return ResponseEntity.ok(service.create(dto));
    }

    @PutMapping("/{id:[0-9]+}")
    @Operation(summary = "카테고리 수정 (code 변경 불가)")
    public PartCategoryDefDto update(@PathVariable Long id, @Valid @RequestBody PartCategoryDefDto dto) {
        return service.update(id, dto);
    }

    @DeleteMapping("/{id:[0-9]+}")
    @Operation(summary = "카테고리 비활성화 (soft delete)")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.softDelete(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id:[0-9]+}/restore")
    @Operation(summary = "비활성화 취소")
    public ResponseEntity<Void> restore(@PathVariable Long id) {
        service.restore(id);
        return ResponseEntity.noContent().build();
    }

    public record ReorderRequest(java.util.List<Long> orderedIds) {}

    @PostMapping("/reorder")
    @Operation(summary = "전체 카테고리 순서 일괄 변경",
            description = "orderedIds 배열 순서대로 display_order 를 0,1,2,... 로 부여한다.")
    public ResponseEntity<Void> reorder(@RequestBody ReorderRequest request) {
        service.reorder(request.orderedIds());
        return ResponseEntity.noContent().build();
    }
}
