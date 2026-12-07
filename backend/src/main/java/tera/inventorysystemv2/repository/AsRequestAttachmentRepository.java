package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.AsRequestAttachment;

public interface AsRequestAttachmentRepository extends JpaRepository<AsRequestAttachment, Long> {

    List<AsRequestAttachment> findByAsRequestIdOrderByCreatedAtDesc(Long asRequestId);
}
