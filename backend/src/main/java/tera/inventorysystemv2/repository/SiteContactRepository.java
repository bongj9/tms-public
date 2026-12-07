package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.SiteContact;

public interface SiteContactRepository extends JpaRepository<SiteContact, Long> {

    List<SiteContact> findBySite_IdOrderByIsPrimaryDescIdAsc(Long siteId);

    List<SiteContact> findBySite_IdAndIsPrimary(Long siteId, String isPrimary);
}
