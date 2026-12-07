package tera.inventorysystemv2.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.EnterpriseAsset;
import tera.inventorysystemv2.domain.EnterpriseAssetInternalStatus;

public interface EnterpriseAssetRepository extends JpaRepository<EnterpriseAsset, Long> {
    Optional<EnterpriseAsset> findFirstBySerialNumberIgnoreCaseAndIsLatest(String serialNumber, String isLatest);

    List<EnterpriseAsset> findBySerialNumberInAndIsLatest(java.util.Collection<String> serialNumbers, String isLatest);

    @Query("""
            SELECT e
            FROM EnterpriseAsset e
            WHERE e.isLatest = 'Y'
              AND (
                :q = ''
                OR LOWER(e.serialNumber) LIKE LOWER(CONCAT('%', :q, '%'))
                OR LOWER(e.hostName) LIKE LOWER(CONCAT('%', :q, '%'))
                OR LOWER(e.model) LIKE LOWER(CONCAT('%', :q, '%'))
                OR LOWER(e.manufacturer) LIKE LOWER(CONCAT('%', :q, '%'))
                OR LOWER(e.locationSite) LIKE LOWER(CONCAT('%', :q, '%'))
                OR LOWER(e.locationZone) LIKE LOWER(CONCAT('%', :q, '%'))
                OR LOWER(e.locationRack) LIKE LOWER(CONCAT('%', :q, '%'))
                OR LOWER(e.projectName) LIKE LOWER(CONCAT('%', :q, '%'))
              )
              AND (
                :owner = ''
                OR (:owner = '미지정' AND (e.ownerName IS NULL OR TRIM(e.ownerName) = ''))
                OR e.ownerName = :owner
              )
              AND (
                :loc = ''
                OR CONCAT(COALESCE(e.locationSite, ''), '|', COALESCE(e.locationZone, ''), '|',
                          COALESCE(e.locationRack, '')) = :loc
                OR (LOCATE('|', :loc) = 0 AND e.locationSite = :loc)
              )
            ORDER BY e.locationSite, e.locationZone, LENGTH(e.locationRow), e.locationRow,
                     e.locationRack, LENGTH(e.locationHall), e.locationHall, e.serialNumber
            """)
    // 열·홀은 '4','10' 같은 숫자 문자열이라 길이 먼저 비교해 숫자 순서로 놓는다.
    Page<EnterpriseAsset> searchLatest(
            @Param("q") String query,
            @Param("owner") String owner,
            @Param("loc") String loc,
            Pageable pageable
    );

    @Query("""
            SELECT e
            FROM EnterpriseAsset e
            WHERE e.isLatest = 'Y'
              AND e.internalStatus <> :canceledStatus
            """)
    List<EnterpriseAsset> findDashboardAssets(@Param("canceledStatus") EnterpriseAssetInternalStatus canceledStatus);

    // origin(= originId ?? id) 묶음의 최신 리비전들. A/S 목록의 사업명을 한 번에 채울 때 쓴다(N+1 방지).
    @Query("""
            SELECT e
            FROM EnterpriseAsset e
            WHERE e.isLatest = 'Y' AND COALESCE(e.originId, e.id) IN :origins
            """)
    List<EnterpriseAsset> findLatestByOrigins(@Param("origins") java.util.Collection<Long> origins);
}
