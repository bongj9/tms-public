package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.IssueRequestAttachment;

public interface IssueRequestAttachmentRepository extends JpaRepository<IssueRequestAttachment, Long> {

    List<IssueRequestAttachment> findByIssueRequestIdOrderByCreatedAtDesc(Long issueRequestId);
}
