package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.IssueRequest;

public interface IssueRequestRepository extends JpaRepository<IssueRequest, Long> {

    // 자유 텍스트 접수 건(product = null)도 목록에 보여야 하므로 product/customer 를 LEFT JOIN 으로 둔다.
    //   * 검색어는 product/customer/site 가 null 이면 해당 LIKE 가 매칭 안 될 뿐이라(NULL → false) 안전하다.
    //   * 자유 입력 메모(i.freeProductInfo)도 검색 대상에 포함한다.
    @Query("""
            SELECT i FROM IssueRequest i
            LEFT JOIN FETCH i.product p
            LEFT JOIN FETCH p.customer c
            LEFT JOIN FETCH p.site s
            JOIN FETCH i.handledBy u
            WHERE (
                :query IS NULL OR :query = ''
                OR LOWER(p.productName)   LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(p.productCode)   LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(p.systemSerialNo) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(c.customerName)  LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(s.siteName)      LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(s.region)        LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(u.userName)                LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(i.siteContactNameSnapshot) LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(i.issueSummary)            LIKE LOWER(CONCAT('%', :query, '%'))
                OR LOWER(i.freeProductInfo)         LIKE LOWER(CONCAT('%', :query, '%'))
            )
            AND (:siteId IS NULL OR s.id = :siteId)
            AND (:handledById IS NULL OR u.id = :handledById)
            ORDER BY i.createdAt DESC
            """)
    List<IssueRequest> search(@Param("query") String query, @Param("siteId") Long siteId, @Param("handledById") Long handledById);

    @Query("""
            SELECT i FROM IssueRequest i
            JOIN FETCH i.product p
            JOIN FETCH p.customer c
            LEFT JOIN FETCH p.site s
            JOIN FETCH i.handledBy u
            WHERE p.id = :productId
            ORDER BY i.createdAt DESC
            """)
    List<IssueRequest> findByProductId(@Param("productId") Long productId);

    @Query("""
            SELECT i FROM IssueRequest i
            JOIN FETCH i.product p
            JOIN FETCH p.customer c
            LEFT JOIN FETCH p.site s
            JOIN FETCH i.handledBy u
            WHERE p.id IN :productIds
            ORDER BY i.createdAt DESC
            """)
    List<IssueRequest> findByProductIds(@Param("productIds") List<Long> productIds);
}
