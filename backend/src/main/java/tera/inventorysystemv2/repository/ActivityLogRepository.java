package tera.inventorysystemv2.repository;

import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.ActivityAction;
import tera.inventorysystemv2.domain.ActivityLog;

public interface ActivityLogRepository extends JpaRepository<ActivityLog, Long> {

    /**
     * 최근순(created_at DESC) 페이지 조회. 세 필터 모두 옵션(null 이면 미적용).
     * from/to 는 서비스에서 [from, to) 반열린 구간 LocalDateTime 으로 변환해 넘긴다.
     */
    @Query("""
            SELECT a FROM ActivityLog a
            WHERE (:actorId IS NULL OR a.actor.id = :actorId)
              AND (:from IS NULL OR a.createdAt >= :from)
              AND (:to IS NULL OR a.createdAt < :to)
            ORDER BY a.createdAt DESC
            """)
    Page<ActivityLog> search(
            @Param("actorId") Long actorId,
            @Param("from") LocalDateTime from,
            @Param("to") LocalDateTime to,
            Pageable pageable);

    /**
     * 위 {@link #search} 에 동작 종류(a.action IN :actions) 조건을 더한 것.
     *
     * <p>":actions IS NULL OR a.action IN :actions" 로 한 쿼리에 합치지 않고 메서드를 나눴다.
     * JPQL 의 IN 절은 null/빈 컬렉션 바인딩을 안정적으로 다루지 못해, 서비스에서 actions 유무로
     * 두 메서드를 갈라 부르는 편이 단순하고 안전하다. actions 는 항상 비어있지 않게 넘긴다.
     */
    @Query("""
            SELECT a FROM ActivityLog a
            WHERE (:actorId IS NULL OR a.actor.id = :actorId)
              AND (:from IS NULL OR a.createdAt >= :from)
              AND (:to IS NULL OR a.createdAt < :to)
              AND a.action IN :actions
            ORDER BY a.createdAt DESC
            """)
    Page<ActivityLog> searchByActions(
            @Param("actorId") Long actorId,
            @Param("from") LocalDateTime from,
            @Param("to") LocalDateTime to,
            @Param("actions") List<ActivityAction> actions,
            Pageable pageable);
}
