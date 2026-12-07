package tera.inventorysystemv2.service;

import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Site;
import tera.inventorysystemv2.dto.SiteDeliveryCountDto;
import tera.inventorysystemv2.dto.SiteDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;

@Service
@Transactional(readOnly = true)
public class SiteService {

    private final SiteRepository siteRepository;
    private final CustomerRepository customerRepository;
    private final ProductRepository productRepository;

    public SiteService(SiteRepository siteRepository, CustomerRepository customerRepository, ProductRepository productRepository) {
        this.siteRepository = siteRepository;
        this.customerRepository = customerRepository;
        this.productRepository = productRepository;
    }

    public List<SiteDto> search(String query) {
        return siteRepository.search(query == null ? "" : query.trim())
                .stream()
                .map(this::toDto)
                .toList();
    }

    public List<SiteDto> findByCustomer(Long customerId) {
        return siteRepository.findByCustomerIdAndActiveTrueOrderBySiteNameAsc(customerId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    public SiteDto findById(Long id) {
        return toDto(requireSite(id));
    }

    /**
     * 고객사 모달용 — 해당 고객사 사이트별 납품 건수 집계.
     * GROUP BY 단일 쿼리(사이트별 N+1 금지)이며 CANCELED 제품은 @SQLRestriction 으로 자동 제외된다.
     */
    public List<SiteDeliveryCountDto> deliveryCountsByCustomer(Long customerId) {
        return productRepository.countDeliveriesBySiteForCustomer(customerId);
    }

    @Transactional
    public SiteDto create(SiteDto dto) {
        // 같은 고객사에 같은 이름(대소문자 무시)의 사이트가 이미 있으면 새로 만들지 않고 재사용한다.
        // (uk_site_customer_name UNIQUE 위반을 막기 위함 — 프론트가 "백엔드가 기존 사이트 재사용"을
        //  전제로 동작하므로 여기서 보장한다.) siteName 은 비교/저장 전에 trim 한다.
        Long customerId = dto.customerId();
        String trimmedName = dto.siteName() == null ? "" : dto.siteName().trim();
        if (customerId != null && !trimmedName.isEmpty()) {
            Site existing = siteRepository
                    .findByCustomerIdAndSiteNameIgnoreCase(customerId, trimmedName)
                    .orElse(null);
            if (existing != null) {
                // 비활성(active=false) 사이트였다면 다시 활성화해서 반환한다.
                // 사용자가 같은 이름으로 재등록을 시도한다는 것은 그 사이트를 다시 쓰겠다는 의도이고,
                // 비활성 상태로 두면 findByCustomer(active=true) 목록에 안 떠서 혼란을 준다.
                if (!Boolean.TRUE.equals(existing.getActive())) {
                    existing.setActive(true);
                    existing = siteRepository.save(existing);
                }
                return toDto(existing);
            }
        }

        Site site = new Site();
        apply(site, dto);
        return toDto(siteRepository.save(site));
    }

    @Transactional
    public SiteDto update(Long id, SiteDto dto) {
        Site site = requireSite(id);
        apply(site, dto);
        return toDto(siteRepository.save(site));
    }

    @Transactional
    public void delete(Long id) {
        Site site = requireSite(id);
        long linkedProductCount = productRepository.countAllBySiteIdIncludingCanceled(id);
        if (linkedProductCount == 0) {
            siteRepository.delete(site);
            return;
        }
        site.setActive(false);
        siteRepository.save(site);
    }

    private Site requireSite(Long id) {
        return siteRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Site", id));
    }

    private Customer requireCustomer(Long customerId) {
        if (customerId == null) {
            throw new IllegalArgumentException("customerId is required");
        }
        return customerRepository.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", customerId));
    }

    private void apply(Site entity, SiteDto dto) {
        entity.setCustomer(requireCustomer(dto.customerId()));
        entity.setSiteName(dto.siteName() == null ? "" : dto.siteName().trim());
        entity.setRegion(normalize(dto.region()));
        entity.setAddress(normalize(dto.address()));
        entity.setMemo(dto.memo());
        entity.setActive(dto.active() != null ? dto.active() : Boolean.TRUE);
    }

    private SiteDto toDto(Site site) {
        Customer customer = site.getCustomer();
        return new SiteDto(
                site.getId(),
                customer != null ? customer.getId() : null,
                customer != null ? customer.getCustomerName() : null,
                site.getSiteName(),
                site.getRegion(),
                site.getAddress(),
                site.getMemo(),
                site.getActive(),
                site.getCreatedAt(),
                site.getUpdatedAt()
        );
    }

    private String normalize(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
