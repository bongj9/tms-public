package tera.inventorysystemv2.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.PartCategoryDef;

public interface PartCategoryDefRepository extends JpaRepository<PartCategoryDef, Long> {
    Optional<PartCategoryDef> findByCode(String code);

    List<PartCategoryDef> findAllByOrderByDisplayOrderAscIdAsc();
}
