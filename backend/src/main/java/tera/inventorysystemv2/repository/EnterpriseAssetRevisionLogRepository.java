package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.EnterpriseAssetRevisionLog;

public interface EnterpriseAssetRevisionLogRepository extends JpaRepository<EnterpriseAssetRevisionLog, Long> {
    List<EnterpriseAssetRevisionLog> findByOriginIdOrderByRevisionIdDescCreatedAtDesc(Long originId);
}
