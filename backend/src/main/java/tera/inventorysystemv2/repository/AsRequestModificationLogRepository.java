package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.AsRequestModificationLog;

public interface AsRequestModificationLogRepository extends JpaRepository<AsRequestModificationLog, Long> {
    List<AsRequestModificationLog> findByAsRequest_IdOrderByCreatedAtDesc(Long asRequestId);

    /**
     * 처리자(주 담당) 변경 이력 배치 조회 — A/S 목록에 "이전 → 새 담당" 표시용.
     * changeSummary 는 우리가 만든 정형 라인("처리자: A → B")이라 LIKE 매칭이 안전하다.
     * 표시 기간 제한은 상태로 건다(완료 건 제외) — 서비스 쪽 responsibility.
     */
    @org.springframework.data.jpa.repository.Query("""
            SELECT l FROM AsRequestModificationLog l
            WHERE l.asRequest.id IN :asIds
              AND l.changeSummary LIKE '%처리자:%'
            ORDER BY l.createdAt DESC
            """)
    List<AsRequestModificationLog> findHandlerChanges(
            @org.springframework.data.repository.query.Param("asIds") java.util.Collection<Long> asIds);
}
