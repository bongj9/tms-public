package tera.inventorysystemv2.service;

import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import tera.inventorysystemv2.domain.Manufacturer;
import tera.inventorysystemv2.domain.Part;
import tera.inventorysystemv2.dto.PartDto;
import tera.inventorysystemv2.repository.ManufacturerRepository;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.ProductPartRepository;

@Service
public class PartService extends AbstractSimpleCrudService<Part, PartDto> {

    private final PartRepository partRepository;
    private final ManufacturerRepository manufacturerRepository;
    private final ProductPartRepository productPartRepository;

    public PartService(PartRepository partRepository,
                       ManufacturerRepository manufacturerRepository,
                       ProductPartRepository productPartRepository) {
        super(partRepository);
        this.partRepository = partRepository;
        this.manufacturerRepository = manufacturerRepository;
        this.productPartRepository = productPartRepository;
    }

    // 사용 중 부품은 hard delete 차단 — 어떤 시스템 BOM 에라도 들어있으면 FK 무결성 깨짐.
    // 운영자는 화면에서 명확한 안내(IllegalStateException 메시지)를 받고 그 부품을 사용한
    // 시스템들을 먼저 정리하거나, 부품 마스터 자체는 보존(소프트 비활성)하는 다른 경로 사용.
    @Override
    public void delete(Long id) {
        if (productPartRepository.existsByPart_Id(id)) {
            throw new IllegalStateException(
                    "이 부품을 사용 중인 시스템 BOM 이 있어 삭제할 수 없습니다. (id=" + id + ")");
        }
        super.delete(id);
    }

    // 레거시 마이그레이션 부품은 신규 BOM 작업 시 검색/자동완성에 노출하지 않음.
    @Override
    public List<PartDto> findAll() {
        return partRepository.findByLegacyFalse().stream()
                .map(this::toDto)
                .toList();
    }

    @Override
    protected String resourceName() {
        return "Part";
    }

    @Override
    protected Part newEntity() {
        return new Part();
    }

    @Override
    protected void apply(Part entity, PartDto dto) {
        entity.setCategory(hasText(dto.category()) ? dto.category().trim().toLowerCase() : "other");
        entity.setPartCode(hasText(dto.partCode()) ? dto.partCode().trim() : null);
        entity.setPartName(dto.partName().trim());
        entity.setManufacturer(resolveManufacturer(dto.manufacturer()));
    }

    @Override
    protected PartDto toDto(Part entity) {
        return new PartDto(
                entity.getId(),
                entity.getCategory(),
                entity.getPartCode(),
                entity.getPartName(),
                entity.getManufacturer() != null ? entity.getManufacturer().getName() : null,
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    // 제조사명 입력이 비어 있으면 null. 정규화명(공백 압축 + UPPER) 기준으로
    // 기존 manufacturer 행을 재사용하고, 없으면 새로 생성해 동시에 마스터를 보강한다.
    // V016 의 uk_manufacturer_norm UNIQUE 와 동일한 비교 규칙을 코드에도 맞춰
    // 'Samsung' / 'samsung' / ' SAMSUNG ' 가 모두 같은 행으로 매핑되게 한다.
    //
    // 두 사용자가 동시에 같은 신규 제조사 부품을 등록하면 양쪽 모두 findBy 가 empty 를 받고
    // 양쪽 모두 INSERT 시도 → 한쪽이 UNIQUE 위반. 이를 사용자에게 노출하지 않도록
    // DataIntegrityViolationException 을 잡아 재조회로 복구한다.
    private Manufacturer resolveManufacturer(String rawName) {
        if (!hasText(rawName)) {
            return null;
        }
        String displayName = rawName.trim();
        String normalized = displayName.toUpperCase().replaceAll("\\s+", " ");
        return manufacturerRepository.findByNormalizedName(normalized)
                .orElseGet(() -> {
                    try {
                        Manufacturer created = new Manufacturer();
                        created.setName(displayName);
                        created.setNormalizedName(normalized);
                        return manufacturerRepository.saveAndFlush(created);
                    } catch (DataIntegrityViolationException race) {
                        // 다른 트랜잭션이 먼저 INSERT 함 — 재조회로 그 행을 재사용.
                        return manufacturerRepository.findByNormalizedName(normalized)
                                .orElseThrow(() -> race);
                    }
                });
    }

    private boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }
}
