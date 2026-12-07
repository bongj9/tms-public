package tera.inventorysystemv2.service;

import java.time.LocalDateTime;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.PartCategoryDef;
import tera.inventorysystemv2.dto.PartCategoryDefDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.PartCategoryDefRepository;

@Service
@Transactional(readOnly = true)
public class PartCategoryDefService {

    private final PartCategoryDefRepository repository;

    public PartCategoryDefService(PartCategoryDefRepository repository) {
        this.repository = repository;
    }

    /** 화면 노출용 — 활성(deleted_at=NULL) 카테고리만, display_order 순. */
    public List<PartCategoryDefDto> findActive() {
        return repository.findAllByOrderByDisplayOrderAscIdAsc().stream()
                .filter(c -> c.getDeletedAt() == null)
                .map(this::toDto)
                .toList();
    }

    /** 관리 화면용 — 삭제된 항목까지 포함. */
    public List<PartCategoryDefDto> findAllIncludingDeleted() {
        return repository.findAllByOrderByDisplayOrderAscIdAsc().stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public PartCategoryDefDto create(PartCategoryDefDto dto) {
        // 값은 소문자로 통일 — part.category / product_part.category_snapshot 와 표기 동일.
        String code = dto.code().trim().toLowerCase();
        repository.findByCode(code).ifPresent(existing -> {
            throw new IllegalArgumentException("이미 존재하는 카테고리 코드입니다: " + code);
        });
        PartCategoryDef entity = new PartCategoryDef();
        entity.setCode(code);
        applyMutable(entity, dto);
        return toDto(repository.save(entity));
    }

    /** 수정 — code 는 변경 불가(데이터 무결성). label/순서/색상/케이블플래그만 허용. */
    @Transactional
    public PartCategoryDefDto update(Long id, PartCategoryDefDto dto) {
        PartCategoryDef entity = getEntity(id);
        applyMutable(entity, dto);
        return toDto(repository.save(entity));
    }

    @Transactional
    public void softDelete(Long id) {
        PartCategoryDef entity = getEntity(id);
        if (entity.getDeletedAt() == null) {
            entity.setDeletedAt(LocalDateTime.now());
            repository.save(entity);
        }
    }

    /**
     * 드래그-드롭으로 바뀐 카테고리 순서를 일괄 반영. orderedIds 순서대로 display_order 를
     * 0, 1, 2, ... 로 다시 부여한다. 비활성(삭제된) 카테고리도 ID 만 정확히 들어오면 갱신됨.
     */
    @Transactional
    public void reorder(List<Long> orderedIds) {
        if (orderedIds == null || orderedIds.isEmpty()) {
            return;
        }
        for (int i = 0; i < orderedIds.size(); i++) {
            Long id = orderedIds.get(i);
            PartCategoryDef entity = repository.findById(id)
                    .orElseThrow(() -> new ResourceNotFoundException("PartCategory", id));
            entity.setDisplayOrder(i);
        }
        repository.flush();
    }

    @Transactional
    public void restore(Long id) {
        PartCategoryDef entity = getEntity(id);
        if (entity.getDeletedAt() != null) {
            entity.setDeletedAt(null);
            repository.save(entity);
        }
    }

    private void applyMutable(PartCategoryDef entity, PartCategoryDefDto dto) {
        entity.setLabel(dto.label().trim());
        entity.setDisplayOrder(dto.displayOrder() != null ? dto.displayOrder() : 0);
        entity.setColorToken(emptyToNull(dto.colorToken()));
        entity.setCableSubtype(dto.cableSubtype());
    }

    private PartCategoryDef getEntity(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("PartCategory", id));
    }

    private PartCategoryDefDto toDto(PartCategoryDef e) {
        return new PartCategoryDefDto(
                e.getId(),
                e.getCode(),
                e.getLabel(),
                e.getDisplayOrder(),
                e.getColorToken(),
                e.isCableSubtype(),
                e.getDeletedAt(),
                e.getCreatedAt(),
                e.getUpdatedAt()
        );
    }

    private String emptyToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
