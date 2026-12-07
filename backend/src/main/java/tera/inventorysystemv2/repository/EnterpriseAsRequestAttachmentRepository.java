package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.EnterpriseAsRequestAttachment;

public interface EnterpriseAsRequestAttachmentRepository extends JpaRepository<EnterpriseAsRequestAttachment, Long> {
    List<EnterpriseAsRequestAttachment> findByAsRequestIdOrderByCreatedAtDesc(Long asRequestId);
}
