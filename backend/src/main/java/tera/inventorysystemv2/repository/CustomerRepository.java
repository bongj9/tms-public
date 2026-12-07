package tera.inventorysystemv2.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.Customer;

public interface CustomerRepository extends JpaRepository<Customer, Long> {
    // 동명(대소문자 무시) 고객사가 prod 에 존재할 수 있어 단건 조회는 NonUniqueResultException 으로 터진다.
    // id 오름차순 첫 건만 반환해 안전화(가장 오래된=원본일 가능성 높은 행 채택).
    Optional<Customer> findFirstByCustomerNameIgnoreCaseOrderByIdAsc(String customerName);

    List<Customer> findByLegacyFalse();
}
