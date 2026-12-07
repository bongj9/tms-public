package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.EnterpriseAsRequest;

public interface EnterpriseAsRequestRepository extends JpaRepository<EnterpriseAsRequest, Long> {

    // 자유 텍스트 접수 건(asset = null)도 목록에 보여야 하므로 asset 을 LEFT JOIN 으로 둔다.
    //   * 이전엔 asset 을 INNER JOIN(JOIN FETCH) 했는데, 그러면 asset 이 null 인 행이 조용히 누락된다.
    //   * 검색어는 asset 이 null 이면 해당 LIKE 가 매칭 안 될 뿐이라(NULL → false) 안전하다.
    //   * 자유 입력 메모(a.freeAssetInfo)도 검색 대상에 포함한다.
    //   * 서버 사업명은 연결된 행이 예전 리비전일 수 있어 최신 리비전(EXISTS) 기준으로 본다.
    @Query("""
            SELECT a
            FROM EnterpriseAsRequest a
            LEFT JOIN FETCH a.asset asset
            LEFT JOIN FETCH a.handledBy handler
            WHERE :query = ''
               OR LOWER(asset.serialNumber) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(asset.hostName) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(asset.model) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(asset.ownerName) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(asset.maintenanceCompany) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(a.issueSummary) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(handler.userName) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(a.contactName)    LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(a.freeAssetInfo)  LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(a.projectName)    LIKE LOWER(CONCAT('%', :query, '%'))
               OR EXISTS (SELECT 1 FROM EnterpriseAsset l
                          WHERE COALESCE(l.originId, l.id) = COALESCE(asset.originId, asset.id)
                            AND l.isLatest = 'Y' AND LOWER(l.projectName) LIKE LOWER(CONCAT('%', :query, '%')))
            ORDER BY a.createdAt DESC
            """)
    List<EnterpriseAsRequest> search(@Param("query") String query);

    // 리비전 무관: 같은 서버(origin)의 모든 리비전 행에 붙은 A/S. 최초 행은 originId 가 자기 id 거나 null 일 수 있어 id 도 본다.
    @Query("""
            SELECT a
            FROM EnterpriseAsRequest a
            JOIN FETCH a.asset asset
            LEFT JOIN FETCH a.handledBy handler
            WHERE asset.originId = :origin OR asset.id = :origin
            ORDER BY a.createdAt DESC
            """)
    List<EnterpriseAsRequest> findByAssetOrigin(@Param("origin") Long origin);

    // 사업명 정확 일치: 요청 자체 사업명 또는 연결 서버 '최신 리비전'의 사업명.
    //   * 연결된 asset 행이 예전 리비전(isLatest='N')이면 그 행엔 사업명이 없을 수 있어 최신 리비전을 EXISTS 로 본다.
    //   * 자유 접수 건(asset=null) 포함하려고 LEFT JOIN.
    @Query("""
            SELECT a
            FROM EnterpriseAsRequest a
            LEFT JOIN FETCH a.asset asset
            LEFT JOIN FETCH a.handledBy handler
            WHERE a.projectName = :name
               OR EXISTS (SELECT 1 FROM EnterpriseAsset l
                          WHERE COALESCE(l.originId, l.id) = COALESCE(asset.originId, asset.id)
                            AND l.isLatest = 'Y' AND l.projectName = :name)
            ORDER BY a.createdAt DESC
            """)
    List<EnterpriseAsRequest> findByProjectName(@Param("name") String name);

    // 티켓 목록/상세용: 여러 티켓의 조치를 한 번에(N+1 방지).
    @Query("""
            SELECT a
            FROM EnterpriseAsRequest a
            LEFT JOIN FETCH a.asset asset
            LEFT JOIN FETCH a.handledBy handler
            WHERE a.ticket.id IN :ticketIds
            """)
    List<EnterpriseAsRequest> findByTicketIdIn(@Param("ticketIds") java.util.Collection<Long> ticketIds);

    boolean existsByTicket_Id(Long ticketId);
}
