package tera.inventorysystemv2.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.ProductPdf;

public interface ProductPdfRepository extends JpaRepository<ProductPdf, Long> {
}
