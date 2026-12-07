package tera.inventorysystemv2.repository;

import java.util.List;
import java.util.Set;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.AsRequest;

public interface AsRequestRepository extends JpaRepository<AsRequest, Long> {

    // 자유 텍스트 접수 건(product = null)도 목록에 보여야 하므로 product/customer 를 LEFT JOIN 으로 둔다.
    //   * 이전엔 product/customer 를 INNER JOIN 했는데, 그러면 product 가 null 인 행이 조용히 누락된다.
    //   * 검색어는 product/customer/site 가 null 이면 해당 LIKE 가 매칭 안 될 뿐이라(NULL → false) 안전하다.
    //   * 자유 입력 메모(a.freeProductInfo)도 검색 대상에 포함한다.
    @Query("""
            SELECT DISTINCT a FROM AsRequest a
            LEFT JOIN FETCH a.product p
            LEFT JOIN FETCH p.customer c
            LEFT JOIN FETCH p.site s
            LEFT JOIN a.linkedProducts linkedProduct
            LEFT JOIN linkedProduct.customer linkedCustomer
            LEFT JOIN linkedProduct.site linkedSite
            JOIN FETCH a.handledBy u
            WHERE (
                :query IS NULL OR :query = ''
                OR LOWER(p.productName)   LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(p.productCode)   LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(p.systemSerialNo) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(c.customerName)  LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(s.siteName)      LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(s.region)        LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(u.userName)                LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(a.siteContactNameSnapshot) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(a.issueSummary)            LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(a.freeProductInfo)         LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(linkedProduct.productName) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(linkedProduct.productCode) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(linkedProduct.systemSerialNo) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(linkedCustomer.customerName) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(linkedSite.siteName) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(linkedSite.region) LIKE LOWER(CONCAT('%', :query, '%'))
            )
            AND (:siteId IS NULL OR s.id = :siteId)
            AND (:handledById IS NULL OR u.id = :handledById)
            ORDER BY a.createdAt DESC
            """)
    List<AsRequest> search(@Param("query") String query, @Param("siteId") Long siteId, @Param("handledById") Long handledById);

    @Query("""
            SELECT DISTINCT a FROM AsRequest a
            JOIN FETCH a.product p
            JOIN FETCH p.customer c
            LEFT JOIN FETCH p.site s
            JOIN FETCH a.handledBy u
            LEFT JOIN a.linkedProducts linkedProduct
            WHERE p.id = :productId OR linkedProduct.id = :productId
            ORDER BY a.createdAt DESC
            """)
    List<AsRequest> findByProductId(@Param("productId") Long productId);

    @Query("""
            SELECT DISTINCT a FROM AsRequest a
            JOIN FETCH a.product p
            JOIN FETCH p.customer c
            LEFT JOIN FETCH p.site s
            JOIN FETCH a.handledBy u
            LEFT JOIN a.linkedProducts linkedProduct
            WHERE p.id IN :productIds OR linkedProduct.id IN :productIds
            ORDER BY a.createdAt DESC
            """)
    List<AsRequest> findByProductIds(@Param("productIds") List<Long> productIds);

    /** AS접수에 이미 사용된 TimeTree 이벤트 uuid 전체. 내 일정(미처리) 목록에서 처리완료된 일정 제외에 사용. */
    @Query("select a.timetreeEventUuid from AsRequest a where a.timetreeEventUuid is not null")
    Set<String> findUsedTimetreeEventUuids();

    /** 케이스별 지원 건. 요약 계산에 쓰는 제품·고객사·사이트를 한 번에 읽는다(N+1 방지). */
    @Query("""
            SELECT DISTINCT a FROM AsRequest a
            LEFT JOIN FETCH a.product p
            LEFT JOIN FETCH p.customer
            LEFT JOIN FETCH p.site
            LEFT JOIN FETCH a.linkedProducts lp
            WHERE a.ticket.id IN :ticketIds
            """)
    List<AsRequest> findByTicketIdIn(@Param("ticketIds") java.util.Collection<Long> ticketIds);

    boolean existsByTicket_Id(Long ticketId);

    /** 같은 제품(대표·함께 접수) 또는 같은 고객사 건이 묶인 케이스 id. */
    @Query("""
            SELECT DISTINCT a.ticket.id FROM AsRequest a
            LEFT JOIN a.product p
            LEFT JOIN p.customer c
            LEFT JOIN a.linkedProducts lp
            LEFT JOIN lp.customer lc
            WHERE a.ticket IS NOT NULL
              AND (p.id = :productId OR lp.id = :productId OR c.customerName = :customerName OR lc.customerName = :customerName)
            """)
    List<Long> findTicketIdsByProductOrCustomer(@Param("productId") Long productId, @Param("customerName") String customerName);
}
