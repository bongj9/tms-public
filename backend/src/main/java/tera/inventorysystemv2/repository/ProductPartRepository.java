package tera.inventorysystemv2.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.ProductPart;

public interface ProductPartRepository extends JpaRepository<ProductPart, Long> {
    /** 어떤 시스템의 BOM 에 이 Part 가 한 줄이라도 들어있는지 — Part 삭제 가드용. */
    boolean existsByPart_Id(Long partId);
}
