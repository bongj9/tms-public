package tera.inventorysystemv2.service;

import jakarta.persistence.EntityManager;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.dto.CustomerDto;
import tera.inventorysystemv2.dto.CustomerSummaryDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.ProductRepository;

@Service
public class CustomerService extends AbstractSimpleCrudService<Customer, CustomerDto> {

    private final CustomerRepository customerRepository;
    private final ProductRepository productRepository;
    private final AppUserRepository appUserRepository;
    private final EntityManager entityManager;

    public CustomerService(CustomerRepository customerRepository,
                           ProductRepository productRepository,
                           AppUserRepository appUserRepository,
                           EntityManager entityManager) {
        super(customerRepository);
        this.customerRepository = customerRepository;
        this.productRepository = productRepository;
        this.appUserRepository = appUserRepository;
        this.entityManager = entityManager;
    }

    // 매출처 또는 최종설치처로 사용 중인 시스템이 있으면 hard delete 차단.
    // 화면에 명시적 안내를 띄워 운영자가 시스템을 먼저 정리하거나 legacy 처리하도록 유도.
    @Override
    public void delete(Long id) {
        if (productRepository.existsByCustomerIdOrEndUserId(id)) {
            throw new IllegalStateException(
                    "이 고객사를 매출처/최종설치처로 사용 중인 시스템이 있어 삭제할 수 없습니다. (id=" + id + ")");
        }
        super.delete(id);
    }

    // 레거시 마이그레이션 고객사는 신규 등록/선택 화면에 노출하지 않음.
    // (시스템 등록의 매출처/최종설치처 dropdown, 고객사 관리 리스트 모두 이 메서드를 통해 조회)
    @Override
    public List<CustomerDto> findAll() {
        return customerRepository.findByLegacyFalse().stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public PageResponse<CustomerSummaryDto> findSummaries(String query, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 50);
        String normalizedQuery = query == null ? "" : query.trim().toLowerCase();
        boolean hasQuery = !normalizedQuery.isBlank();

        String where = """
                WHERE c.legacy = false
                  AND (:hasQuery = false
                       OR LOWER(c.customerName) LIKE :q
                       OR LOWER(c.customerCode) LIKE :q
                       OR LOWER(c.industryCategory) LIKE :q
                       OR LOWER(c.facilityCategory) LIKE :q)
                """;

        Long total = entityManager.createQuery("SELECT COUNT(c.id) FROM Customer c " + where, Long.class)
                .setParameter("hasQuery", hasQuery)
                .setParameter("q", "%" + normalizedQuery + "%")
                .getSingleResult();

        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createQuery("""
                SELECT c.id,
                       c.customerCode,
                       c.industryCategory,
                       c.facilityCategory,
                       c.customerName,
                       c.createdAt,
                       c.updatedAt,
                       COUNT(DISTINCT s.id),
                       COUNT(DISTINCT p.id)
                FROM Customer c
                LEFT JOIN Site s ON s.customer = c AND s.active = true
                LEFT JOIN Product p ON (p.customer = c OR p.endUser = c)
                """ + where + """
                GROUP BY c.id, c.customerCode, c.industryCategory, c.facilityCategory,
                         c.customerName, c.createdAt, c.updatedAt
                ORDER BY c.customerName ASC, c.id ASC
                """)
                .setParameter("hasQuery", hasQuery)
                .setParameter("q", "%" + normalizedQuery + "%")
                .setFirstResult(safePage * safeSize)
                .setMaxResults(safeSize)
                .getResultList();

        List<CustomerSummaryDto> content = rows.stream()
                .map(row -> new CustomerSummaryDto(
                        ((Number) row[0]).longValue(),
                        (String) row[1],
                        (String) row[2],
                        (String) row[3],
                        (String) row[4],
                        (LocalDateTime) row[5],
                        (LocalDateTime) row[6],
                        ((Number) row[7]).longValue(),
                        ((Number) row[8]).longValue()
                ))
                .toList();

        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);
        return new PageResponse<>(content, safePage, safeSize, total, totalPages);
    }

    @Override
    protected String resourceName() {
        return "Customer";
    }

    @Override
    protected Customer newEntity() {
        return new Customer();
    }

    @Override
    protected void apply(Customer entity, CustomerDto dto) {
        entity.setCustomerName(dto.customerName());
        entity.setCustomerCode(normalize(dto.customerCode()));
        entity.setIndustryCategory(normalize(dto.industryCategory()));
        entity.setFacilityCategory(normalize(dto.facilityCategory()));
        // 영업담당자: id 가 오면 해당 직원으로 연결, null 이면 미지정(해제). 응답 전용 salesOwnerName 은 무시.
        entity.setSalesOwner(resolveSalesOwner(dto.salesOwnerId()));
    }

    @Override
    protected CustomerDto toDto(Customer entity) {
        AppUser salesOwner = entity.getSalesOwner();
        return new CustomerDto(
                entity.getId(),
                entity.getCustomerCode(),
                entity.getIndustryCategory(),
                entity.getFacilityCategory(),
                entity.getCustomerName(),
                salesOwner != null ? salesOwner.getId() : null,
                salesOwner != null ? salesOwner.getUserName() : null,
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    /** 영업담당자 id → AppUser. null 이면 미지정(null), 미존재 id 면 404. */
    private AppUser resolveSalesOwner(Long salesOwnerId) {
        if (salesOwnerId == null) {
            return null;
        }
        return appUserRepository.findById(salesOwnerId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + salesOwnerId));
    }

    private static String normalize(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
