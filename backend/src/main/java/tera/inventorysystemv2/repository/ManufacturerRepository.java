package tera.inventorysystemv2.repository;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.Manufacturer;

public interface ManufacturerRepository extends JpaRepository<Manufacturer, Long> {
    Optional<Manufacturer> findByNormalizedName(String normalizedName);
}
