package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.IssueRequestModificationLog;

public interface IssueRequestModificationLogRepository extends JpaRepository<IssueRequestModificationLog, Long> {
    List<IssueRequestModificationLog> findByIssueRequest_IdOrderByCreatedAtDesc(Long issueRequestId);
}
