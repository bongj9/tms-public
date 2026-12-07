package tera.inventorysystemv2.service;

import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.CustomerContact;
import tera.inventorysystemv2.dto.CustomerContactDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.CustomerContactRepository;
import tera.inventorysystemv2.repository.CustomerRepository;

/**
 * 고객사 소속 담당자(CustomerContact) CRUD. SiteContactService 와 같은 형태지만 소속이 customer 다.
 * 목록은 고객사별(customerId)로 조회한다.
 */
@Service
@Transactional(readOnly = true)
public class CustomerContactService {

    private final CustomerContactRepository customerContactRepository;
    private final CustomerRepository customerRepository;

    public CustomerContactService(CustomerContactRepository customerContactRepository,
                                  CustomerRepository customerRepository) {
        this.customerContactRepository = customerContactRepository;
        this.customerRepository = customerRepository;
    }

    public List<CustomerContactDto> findByCustomer(Long customerId) {
        return customerContactRepository.findByCustomer_IdOrderByIdAsc(customerId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    public CustomerContactDto findById(Long id) {
        return toDto(require(id));
    }

    /** 고객사 하위 담당자 추가. URL 의 customerId 를 권위 있는 소속으로 사용한다. */
    @Transactional
    public CustomerContactDto create(Long customerId, CustomerContactDto dto) {
        CustomerContact entity = new CustomerContact();
        entity.setCustomer(requireCustomer(customerId));
        applyFields(entity, dto);
        return toDto(customerContactRepository.save(entity));
    }

    /** 담당자 수정. 소속(customer)은 변경하지 않고 이름/연락처/직책만 갱신한다. */
    @Transactional
    public CustomerContactDto update(Long id, CustomerContactDto dto) {
        CustomerContact entity = require(id);
        applyFields(entity, dto);
        return toDto(customerContactRepository.save(entity));
    }

    @Transactional
    public void delete(Long id) {
        if (!customerContactRepository.existsById(id)) {
            throw new ResourceNotFoundException("CustomerContact", id);
        }
        customerContactRepository.deleteById(id);
    }

    private CustomerContact require(Long id) {
        return customerContactRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("CustomerContact", id));
    }

    private Customer requireCustomer(Long customerId) {
        if (customerId == null) {
            throw new IllegalArgumentException("customerId is required");
        }
        return customerRepository.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", customerId));
    }

    private void applyFields(CustomerContact entity, CustomerContactDto dto) {
        entity.setContactName(trim(dto.contactName()));
        entity.setPhoneNumber(normalize(dto.phoneNumber()));
        entity.setPosition(normalize(dto.position()));
        entity.setEmail(normalize(dto.email()));
    }

    private CustomerContactDto toDto(CustomerContact c) {
        return new CustomerContactDto(
                c.getId(),
                c.getCustomer() != null ? c.getCustomer().getId() : null,
                c.getContactName(),
                c.getPhoneNumber(),
                c.getPosition(),
                c.getEmail(),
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
