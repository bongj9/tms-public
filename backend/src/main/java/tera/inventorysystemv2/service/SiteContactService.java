package tera.inventorysystemv2.service;

import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.Site;
import tera.inventorysystemv2.domain.SiteContact;
import tera.inventorysystemv2.dto.SiteContactDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.SiteContactRepository;
import tera.inventorysystemv2.repository.SiteRepository;

@Service
@Transactional(readOnly = true)
public class SiteContactService {

    private final SiteContactRepository siteContactRepository;
    private final SiteRepository siteRepository;

    public SiteContactService(SiteContactRepository siteContactRepository, SiteRepository siteRepository) {
        this.siteContactRepository = siteContactRepository;
        this.siteRepository = siteRepository;
    }

    public List<SiteContactDto> findBySite(Long siteId) {
        return siteContactRepository.findBySite_IdOrderByIsPrimaryDescIdAsc(siteId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    public SiteContactDto findById(Long id) {
        return toDto(require(id));
    }

    @Transactional
    public SiteContactDto create(SiteContactDto dto) {
        SiteContact entity = new SiteContact();
        apply(entity, dto);
        enforceSinglePrimary(entity);
        return toDto(siteContactRepository.save(entity));
    }

    @Transactional
    public SiteContactDto update(Long id, SiteContactDto dto) {
        SiteContact entity = require(id);
        apply(entity, dto);
        enforceSinglePrimary(entity);
        return toDto(siteContactRepository.save(entity));
    }

    @Transactional
    public void delete(Long id) {
        if (!siteContactRepository.existsById(id)) {
            throw new ResourceNotFoundException("SiteContact", id);
        }
        siteContactRepository.deleteById(id);
    }

    private SiteContact require(Long id) {
        return siteContactRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("SiteContact", id));
    }

    private Site requireSite(Long siteId) {
        if (siteId == null) {
            throw new IllegalArgumentException("siteId is required");
        }
        return siteRepository.findById(siteId)
                .orElseThrow(() -> new ResourceNotFoundException("Site", siteId));
    }

    private void apply(SiteContact entity, SiteContactDto dto) {
        entity.setSite(requireSite(dto.siteId()));
        entity.setContactName(trim(dto.contactName()));
        entity.setPhoneNumber(trim(dto.phoneNumber()));
        entity.setPosition(normalize(dto.position()));
        entity.setIsPrimary("Y".equalsIgnoreCase(dto.isPrimary()) ? "Y" : "N");
    }

    /** 주 담당자는 사이트당 1명만: 새 primary가 들어오면 나머지는 'N'으로 내린다. */
    private void enforceSinglePrimary(SiteContact entity) {
        if (!"Y".equals(entity.getIsPrimary())) return;
        Long siteId = entity.getSite().getId();
        List<SiteContact> existing = siteContactRepository.findBySite_IdAndIsPrimary(siteId, "Y");
        for (SiteContact other : existing) {
            if (!other.getId().equals(entity.getId())) {
                other.setIsPrimary("N");
                siteContactRepository.save(other);
            }
        }
    }

    private SiteContactDto toDto(SiteContact c) {
        return new SiteContactDto(
                c.getId(),
                c.getSite() != null ? c.getSite().getId() : null,
                c.getContactName(),
                c.getPhoneNumber(),
                c.getPosition(),
                c.getIsPrimary(),
                c.getCreatedAt(),
                c.getUpdatedAt()
        );
    }

    private static String trim(String v) {
        return v == null ? "" : v.trim();
    }

    private static String normalize(String v) {
        if (v == null) return null;
        String t = v.trim();
        return t.isEmpty() ? null : t;
    }
}
