package tera.inventorysystemv2.service;

import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.Part;
import tera.inventorysystemv2.domain.ProductSpecTemplate;
import tera.inventorysystemv2.domain.ProductSpecTemplatePart;
import tera.inventorysystemv2.dto.ProductSpecTemplateDto;
import tera.inventorysystemv2.dto.ProductSpecTemplateUpsertRequest;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.ProductSpecTemplateRepository;

@Service
@RequiredArgsConstructor
public class ProductSpecTemplateService {

    private final ProductSpecTemplateRepository templateRepository;
    private final PartRepository partRepository;

    @Transactional(readOnly = true)
    public List<ProductSpecTemplateDto> listAll() {
        return templateRepository.findAllWithParts().stream()
                .map(ProductSpecTemplateService::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public ProductSpecTemplateDto get(Long id) {
        return toDto(templateRepository.findWithPartsById(id)
                .orElseThrow(() -> new ResourceNotFoundException("사양 템플릿을 찾을 수 없습니다: " + id)));
    }

    @Transactional
    public ProductSpecTemplateDto create(ProductSpecTemplateUpsertRequest request) {
        if (templateRepository.existsByTemplateName(request.templateName().trim())) {
            throw new IllegalArgumentException("이미 같은 이름의 사양 템플릿이 있습니다: " + request.templateName());
        }
        ProductSpecTemplate template = new ProductSpecTemplate();
        applyRequest(template, request);
        return toDto(templateRepository.save(template));
    }

    @Transactional
    public ProductSpecTemplateDto update(Long id, ProductSpecTemplateUpsertRequest request) {
        ProductSpecTemplate template = templateRepository.findWithPartsById(id)
                .orElseThrow(() -> new ResourceNotFoundException("사양 템플릿을 찾을 수 없습니다: " + id));
        // 이름이 변경됐고 다른 템플릿이 이미 그 이름을 쓰면 차단.
        if (!template.getTemplateName().equals(request.templateName().trim())
                && templateRepository.existsByTemplateName(request.templateName().trim())) {
            throw new IllegalArgumentException("이미 같은 이름의 사양 템플릿이 있습니다: " + request.templateName());
        }
        applyRequest(template, request);
        return toDto(templateRepository.save(template));
    }

    @Transactional
    public void delete(Long id) {
        if (!templateRepository.existsById(id)) {
            throw new ResourceNotFoundException("사양 템플릿을 찾을 수 없습니다: " + id);
        }
        templateRepository.deleteById(id);
    }

    // 부품 목록 교체. orphanRemoval=true 이므로 clear → add 패턴이 안전하다.
    private void applyRequest(ProductSpecTemplate template, ProductSpecTemplateUpsertRequest request) {
        template.setTemplateName(request.templateName().trim());
        template.setProductName(request.productName().trim());
        template.setManufacturerName(Optional.ofNullable(request.manufacturerName())
                .map(String::trim).filter(s -> !s.isEmpty()).orElse(null));
        template.setNotes(Optional.ofNullable(request.notes())
                .map(String::trim).filter(s -> !s.isEmpty()).orElse(null));

        template.getParts().clear();
        List<ProductSpecTemplateUpsertRequest.PartItem> items = request.parts() == null ? List.of() : request.parts();
        for (var item : items) {
            Part part = partRepository.findById(item.partId())
                    .orElseThrow(() -> new ResourceNotFoundException("부품을 찾을 수 없습니다: " + item.partId()));
            ProductSpecTemplatePart row = new ProductSpecTemplatePart();
            row.setTemplate(template);
            row.setPart(part);
            row.setRequiredQty(item.requiredQty());
            row.setPartNameSnapshot(part.getPartName());
            row.setCategorySnapshot(part.getCategory());
            template.getParts().add(row);
        }
    }

    private static ProductSpecTemplateDto toDto(ProductSpecTemplate template) {
        List<ProductSpecTemplateDto.TemplatePartDto> partDtos = template.getParts().stream()
                .map(row -> new ProductSpecTemplateDto.TemplatePartDto(
                        row.getId(),
                        row.getPart().getId(),
                        row.getPartNameSnapshot(),
                        row.getCategorySnapshot(),
                        row.getRequiredQty()))
                .toList();
        return new ProductSpecTemplateDto(
                template.getId(),
                template.getTemplateName(),
                template.getProductName(),
                template.getManufacturerName(),
                template.getNotes(),
                template.getCreatedAt(),
                template.getUpdatedAt(),
                partDtos);
    }
}
