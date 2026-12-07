package tera.inventorysystemv2.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.dto.SiteDeliveryCountDto;

public interface ProductRepository extends JpaRepository<Product, Long>, ProductQueryRepository {

    /** 자동 배송완료 대상 — 지정 고객사의 납품예정일이 지난 미종결 건. */
    @Query("""
            SELECT p FROM Product p
            WHERE p.customer.customerName IN :customerNames
              AND p.deliveryScheduledDate < :today
              AND p.status IN :statuses
            """)
    List<Product> findPastDueByCustomerNames(
            @Param("customerNames") java.util.Collection<String> customerNames,
            @Param("today") LocalDate today,
            @Param("statuses") java.util.Collection<tera.inventorysystemv2.domain.ProductStatus> statuses);

    /** Customer 삭제 가드용 — 매출처 또는 최종설치처로 사용 중인 시스템이 한 건이라도 있는지. */
    @Query(value = """
            SELECT EXISTS(
              SELECT 1 FROM product WHERE fk_customer_id = :customerId OR fk_end_user_id = :customerId
            )
            """, nativeQuery = true)
    boolean existsByCustomerIdOrEndUserId(@Param("customerId") Long customerId);


    /**
     * 같은 출고일자 prefix 의 productCode 중 가장 큰 시퀀스 번호(N)를 반환.
     * 다음 라벨은 +1 로 발급한다.
     *
     * native query 로 작성한 이유:
     *  1. Product 엔티티에 @SQLRestriction("status <> 'CANCELED'") 이 걸려 있어
     *     JPQL 로는 CANCELED 행을 절대 못 봄. 그러나 productCode 는 CANCELED 가 되어도
     *     점유 상태이므로, 카운트에서 빠지면 다음 발급 번호가 살아있는 라벨과 충돌.
     *  2. COUNT 가 아니라 MAX(suffix) 를 써야 캔슬/삭제 후에도 충돌 없이 단조 증가.
     *
     * 레거시 마이그레이션 데이터(source_file_name='LEGACY-BOM:%') 도 동일한 'YYYYMMDD-N'
     * productCode 형식을 점유하고 있으므로 시퀀스 계산에 반드시 포함해야 한다.
     * (예전에는 제외 조건이 있었으나, 그러면 이미 마이그레이션된 라벨과 신규 발급 번호가 충돌함)
     */
    @Query(value = """
            SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(product_code, '-', -1) AS UNSIGNED)), 0)
            FROM product
            WHERE product_code LIKE :prefix
            """, nativeQuery = true)
    long findMaxLiveSequenceForPrefix(@Param("prefix") String prefix);

    Optional<Product> findByProductCode(String productCode);

    /**
     * SN(productCode) 변경 충돌 검사 전용.
     *
     * product_code 는 UNIQUE(uk_product_code) 라 CANCELED(soft-delete) 행도 번호를 점유한다.
     * Product 엔티티에 @SQLRestriction("status <> 'CANCELED'") 이 걸려 있어 derived/JPQL 로는
     * CANCELED 행을 절대 못 보므로, status 무관 '전 행' 을 봐야 하는 이 검사는 native query 로만 가능.
     *
     * 자기 자신(:excludeId)은 제외하고, 같은 product_code 를 점유한 '다른' 행 1건을 반환한다.
     * 충돌 안내 메시지 구성을 위해 제품명/고객사명/상태를 함께 가져온다.
     * 반환 컬럼 순서: product_name, customer_name(없으면 null), status
     */
    @Query(value = """
            SELECT p.product_name AS productName,
                   c.customer_name AS customerName,
                   p.status        AS status
              FROM product p
              LEFT JOIN customer c ON c.id = p.fk_customer_id
             WHERE p.product_code = :productCode
               AND p.id <> :excludeId
             LIMIT 1
            """, nativeQuery = true)
    Optional<ProductCodeConflictView> findCodeConflict(
            @Param("productCode") String productCode,
            @Param("excludeId") Long excludeId);

    /** {@link #findCodeConflict} 투영 인터페이스. */
    interface ProductCodeConflictView {
        String getProductName();
        String getCustomerName();
        String getStatus();
    }

    @Query(value = "SELECT COUNT(*) FROM product WHERE fk_site_id = :siteId", nativeQuery = true)
    long countAllBySiteIdIncludingCanceled(@Param("siteId") Long siteId);

    /**
     * 고객사 모달용 — 해당 고객사 사이트별 납품(=product) 건수 집계.
     *
     * JPQL 로 엔티티(Product) 를 경유하므로 @SQLRestriction("status <> 'CANCELED'") 가 자동 적용되어
     * CANCELED(soft-delete) 행은 카운트에서 빠진다(취소 행 카운트 금지). native query 가 아니라 JPQL 을
     * 선택한 이유가 바로 이 자동 제외 효과를 쓰기 위함.
     *
     * GROUP BY p.site.id 단일 쿼리로 사이트별 N+1 을 피한다.
     * site 가 null 인(미지정) product 는 IS NOT NULL 로 제외한다.
     */
    @Query("""
            SELECT new tera.inventorysystemv2.dto.SiteDeliveryCountDto(p.site.id, COUNT(p))
              FROM Product p
             WHERE p.site.customer.id = :customerId
               AND p.site IS NOT NULL
             GROUP BY p.site.id
            """)
    List<SiteDeliveryCountDto> countDeliveriesBySiteForCustomer(@Param("customerId") Long customerId);

    @Query("SELECT p FROM Product p WHERE p.productQty > 1 ORDER BY p.id ASC")
    List<Product> findAllWithQtyGreaterThanOne();

    /**
     * documentNo 기준 현재 최신(is_latest='Y') 제품을 조회.
     * @SQLRestriction 에 의해 CANCELED 는 자동 제외되므로 개정 플로우의 "원본"으로 안전하게 사용 가능.
     */
    Optional<Product> findByDocumentNoAndIsLatest(String documentNo, String isLatest);

    /**
     * documentNo 기준 전체 개정 이력을 revisionId 오름차순으로 조회 (UI 이력 조회용).
     */
    @Query("SELECT p FROM Product p WHERE p.documentNo = :documentNo ORDER BY p.revisionId ASC")
    List<Product> findAllRevisionsByDocumentNo(@Param("documentNo") String documentNo);

    /**
     * 라벨 그룹(=동일 customer/shipDate/productName/site) 의 product 모두 조회.
     * 완본체 PDF 첨부처럼 그룹 단위로 일괄 갱신해야 하는 작업에서 사용.
     * site 가 null 인 경우와 특정 siteId 매칭 모두 지원하기 위해 OR 조건.
     */
    @Query("""
            SELECT p FROM Product p
             WHERE p.customer.id = :customerId
               AND p.shipDate = :shipDate
               AND p.productName = :productName
               AND ((:siteId IS NULL AND p.site IS NULL) OR p.site.id = :siteId)
            """)
    List<Product> findGroup(
            @Param("customerId") Long customerId,
            @Param("shipDate") LocalDate shipDate,
            @Param("productName") String productName,
            @Param("siteId") Long siteId);

    /**
     * 납품예정일 그룹(=동일 customer/deliveryScheduledDate/productName/site) 의 product 모두 조회.
     * 캘린더 예정일 분할 이동 시 "원 그룹 대수/잔여 대수" 산정에 쓴다(findGroup 의 shipDate → deliveryScheduledDate 판).
     * deliveryScheduledDate 가 null 인 그룹도 IS NULL 매칭으로 지원.
     */
    @Query("""
            SELECT p FROM Product p
             WHERE p.customer.id = :customerId
               AND ((:deliveryScheduledDate IS NULL AND p.deliveryScheduledDate IS NULL)
                    OR p.deliveryScheduledDate = :deliveryScheduledDate)
               AND p.productName = :productName
               AND ((:siteId IS NULL AND p.site IS NULL) OR p.site.id = :siteId)
            """)
    List<Product> findGroupByDeliveryScheduledDate(
            @Param("customerId") Long customerId,
            @Param("deliveryScheduledDate") LocalDate deliveryScheduledDate,
            @Param("productName") String productName,
            @Param("siteId") Long siteId);

    /**
     * 고객사 + 납품예정일(deliveryScheduledDate)로 살아있는 product 모두 조회 — productName/site 무관.
     * TimeTree 납품 자동배정에서 이벤트(고객사·날짜)만으로 대상 그룹을 찾을 때 사용한다.
     * @SQLRestriction 으로 CANCELED 행은 자동 제외된다.
     */
    @Query("""
            SELECT p FROM Product p
             WHERE p.customer.id = :customerId
               AND p.deliveryScheduledDate = :deliveryScheduledDate
            """)
    List<Product> findByCustomerIdAndDeliveryScheduledDate(
            @Param("customerId") Long customerId,
            @Param("deliveryScheduledDate") LocalDate deliveryScheduledDate);

    /**
     * 특정 ProductPdf 를 참조하는 (살아있는) product 모두 조회.
     * 완본체 PDF 삭제 시 이 product 들의 finishedUnitPdf FK 를 null 로 끊는 데 사용.
     * Product 엔티티의 @SQLRestriction("status <> 'CANCELED'") 로 CANCELED 행은 자동 제외되지만,
     * DB FK 가 ON DELETE SET NULL 이라 CANCELED 행의 참조는 row 삭제 시 DB 가 알아서 끊는다.
     */
    List<Product> findByFinishedUnitPdf_Id(Long pdfId);

    /**
     * 취소(soft-delete) 상태의 시스템만 조회.
     * Product 엔티티에 @SQLRestriction("status <> 'CANCELED'") 이 걸려 있어 JPQL/find* 메서드로는
     * 절대 CANCELED 행이 안 잡힌다. native query 로만 회피 가능.
     * 최근 취소 순으로 정렬하여 "삭제 기록" 목록 용도로 사용.
     */
    @Query(value = "SELECT * FROM product WHERE status = 'CANCELED' ORDER BY updated_at DESC",
            nativeQuery = true)
    List<Product> findAllCanceled();

    /**
     * 납품일 임박(DELIVERY_DUE) 합성 알림용 — 특정 담당자의 IN_DELIVERY 건 중
     * 납품 예정일(deliveryScheduledDate)이 주어진 범위(today~tomorrow)에 드는 행 조회.
     * 담당자 매칭은 주 담당자(deliveryAssignee)뿐 아니라 추가 담당자(additionalDeliveryAssignees)도
     * 포함한다 → 추가 담당자도 납품일 임박 알림을 받는다. (요소 타입이 AppUser 라 id 비교는 EXISTS 서브쿼리로.)
     * @SQLRestriction 으로 CANCELED 는 자동 제외된다. 예정일이 null 인 건은 BETWEEN 에서 자동 제외.
     * 알림 합성은 영속하지 않으므로(조회 시 계산) 별도 정렬 없이 가져와 서비스에서 그룹핑한다.
     */
    @Query("""
            SELECT p FROM Product p
             WHERE p.status = tera.inventorysystemv2.domain.ProductStatus.IN_DELIVERY
               AND p.deliveryScheduledDate BETWEEN :from AND :to
               AND (p.deliveryAssignee.id = :assigneeId
                    OR EXISTS (SELECT 1 FROM Product p2 JOIN p2.additionalDeliveryAssignees ada
                               WHERE p2 = p AND ada.id = :assigneeId))
            """)
    List<Product> findDeliveryDueForAssignee(
            @Param("assigneeId") Long assigneeId,
            @Param("from") LocalDate from,
            @Param("to") LocalDate to);
}
