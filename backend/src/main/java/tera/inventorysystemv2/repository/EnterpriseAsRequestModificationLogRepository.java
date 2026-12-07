package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.EnterpriseAsRequestModificationLog;

public interface EnterpriseAsRequestModificationLogRepository extends JpaRepository<EnterpriseAsRequestModificationLog, Long> {
    List<EnterpriseAsRequestModificationLog> findByEnterpriseAsRequest_IdOrderByCreatedAtDesc(Long enterpriseAsRequestId);
}
