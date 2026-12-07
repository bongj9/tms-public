package tera.inventorysystemv2.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.EnterpriseAssetImportFile;

public interface EnterpriseAssetImportFileRepository extends JpaRepository<EnterpriseAssetImportFile, Long> {
}
