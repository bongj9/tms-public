package tera.inventorysystemv2.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import tera.inventorysystemv2.domain.ProductSpecTemplate;

public interface ProductSpecTemplateRepository extends JpaRepository<ProductSpecTemplate, Long> {

    @EntityGraph(attributePaths = {"parts", "parts.part"})
    @Query("SELECT t FROM ProductSpecTemplate t ORDER BY t.templateName ASC")
    List<ProductSpecTemplate> findAllWithParts();

    @EntityGraph(attributePaths = {"parts", "parts.part"})
    Optional<ProductSpecTemplate> findWithPartsById(Long id);

    boolean existsByTemplateName(String templateName);
}
