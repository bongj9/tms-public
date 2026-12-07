package tera.inventorysystemv2.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.Site;

public interface SiteRepository extends JpaRepository<Site, Long> {

    List<Site> findByCustomerIdAndActiveTrueOrderBySiteNameAsc(Long customerId);

    Optional<Site> findByCustomerIdAndSiteNameIgnoreCase(Long customerId, String siteName);

    @Query("""
            SELECT s FROM Site s
            JOIN FETCH s.customer c
            WHERE s.active = true
              AND (:q IS NULL OR :q = ''
                   OR LOWER(s.siteName) LIKE LOWER(CONCAT('%', :q, '%'))
                   OR LOWER(c.customerName) LIKE LOWER(CONCAT('%', :q, '%'))
                   OR LOWER(s.region) LIKE LOWER(CONCAT('%', :q, '%')))
            ORDER BY c.customerName ASC, s.siteName ASC
            """)
    List<Site> search(@Param("q") String query);
}
