package tera.inventorysystemv2.service;

import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AsStatus;
import tera.inventorysystemv2.domain.BmtStatus;
import tera.inventorysystemv2.domain.DeliveryType;
import tera.inventorysystemv2.domain.ProductStatus;
import tera.inventorysystemv2.dto.DashboardMonthlyPointDto;
import tera.inventorysystemv2.dto.DashboardRecentDeliveryDto;
import tera.inventorysystemv2.dto.DashboardSummaryDto;
import tera.inventorysystemv2.dto.DashboardTopCustomerDto;
import tera.inventorysystemv2.dto.EngineerDashboardSummaryDto;
import tera.inventorysystemv2.dto.EngineerDeliveryScheduleDto;

@Service
@Transactional(readOnly = true)
public class DashboardService {

    private final EntityManager entityManager;

    public DashboardService(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    public DashboardSummaryDto getSummary(int currentYear, int recentLimit, int topCustomerLimit) {
        LocalDate today = LocalDate.now();
        int normalizedYear = currentYear > 0 ? currentYear : today.getYear();
        int previousYear = normalizedYear - 1;
        int currentMonth = normalizedYear == today.getYear() ? today.getMonthValue() : 12;
        LocalDate monthStart = LocalDate.of(normalizedYear, currentMonth, 1);
        LocalDate monthEnd = monthStart.plusMonths(1);
        int safeTopCustomerLimit = Math.max(1, Math.min(topCustomerLimit, 20));

        int[] current = new int[12];
        int[] previous = new int[12];

        // B5: WHERE 의 FUNCTION('YEAR', shipDate) IN :years 는 컬럼을 함수로 감싸 idx_product_ship_date 를
        //     못 타고 풀스캔이었다. 대상은 previousYear, normalizedYear 두 연속 연도이므로 동등한 범위조건
        //     [previousYear-01-01, normalizedYear+1-01-01) 로 바꿔 sargable(인덱스 range scan) 하게 만든다.
        //     shipDate >= :rangeStart 는 NULL 을 자동 배제하므로 기존 IS NOT NULL 조건도 흡수한다.
        //     SELECT/GROUP BY 의 YEAR/MONTH 함수는 그대로 둔다(인덱스 사용은 WHERE 범위조건이 결정).
        LocalDate monthRangeStart = LocalDate.of(previousYear, 1, 1);
        LocalDate monthRangeEnd = LocalDate.of(normalizedYear + 1, 1, 1);

        List<Object[]> monthRows = entityManager.createQuery("""
                SELECT FUNCTION('YEAR', p.shipDate), FUNCTION('MONTH', p.shipDate), SUM(p.productQty)
                FROM Product p
                WHERE p.shipDate >= :rangeStart
                  AND p.shipDate < :rangeEnd
                  AND p.status <> :failedStatus
                GROUP BY FUNCTION('YEAR', p.shipDate), FUNCTION('MONTH', p.shipDate)
                """, Object[].class)
                .setParameter("failedStatus", ProductStatus.FAILED)
                .setParameter("rangeStart", monthRangeStart)
                .setParameter("rangeEnd", monthRangeEnd)
                .getResultList();

        for (Object[] row : monthRows) {
            int year = ((Number) row[0]).intValue();
            int month = ((Number) row[1]).intValue();
            int qty = ((Number) row[2]).intValue();
            if (month < 1 || month > 12) {
                continue;
            }
            if (year == normalizedYear) {
                current[month - 1] = qty;
            } else if (year == previousYear) {
                previous[month - 1] = qty;
            }
        }

        List<DashboardMonthlyPointDto> monthlyPoints = new ArrayList<>(12);
        for (int index = 0; index < 12; index++) {
            monthlyPoints.add(new DashboardMonthlyPointDto(
                    index + 1,
                    (index + 1) + "월",
                    current[index],
                    previous[index],
                    current[index] - previous[index]
            ));
        }

        List<DashboardTopCustomerDto> topCustomers = entityManager.createQuery("""
                SELECT COALESCE(c.customerName, '미확인 업체'), SUM(p.productQty)
                FROM Product p
                LEFT JOIN p.customer c
                WHERE p.shipDate IS NOT NULL
                  AND p.status <> :failedStatus
                GROUP BY COALESCE(c.customerName, '미확인 업체')
                ORDER BY SUM(p.productQty) DESC, COALESCE(c.customerName, '미확인 업체') ASC
                """, Object[].class)
                .setParameter("failedStatus", ProductStatus.FAILED)
                .setMaxResults(safeTopCustomerLimit)
                .getResultList()
                .stream()
                .map(row -> new DashboardTopCustomerDto(
                        (String) row[0],
                        ((Number) row[1]).longValue()
                ))
                .toList();

        long totalAsRequestCount = entityManager.createQuery("""
                SELECT COUNT(a.id)
                FROM AsRequest a
                """, Long.class)
                .getSingleResult();

        long currentMonthAsRequestCount = entityManager.createQuery("""
                SELECT COUNT(a.id)
                FROM AsRequest a
                WHERE a.createdAt >= :monthStart
                  AND a.createdAt < :monthEnd
                """, Long.class)
                .setParameter("monthStart", monthStart.atStartOfDay())
                .setParameter("monthEnd", monthEnd.atStartOfDay())
                .getSingleResult();

        long productMaintenanceExpiringThisMonthCount = entityManager.createQuery("""
                SELECT COUNT(p.id)
                FROM Product p
                WHERE p.maintenanceEndDate >= :monthStart
                  AND p.maintenanceEndDate < :monthEnd
                  AND p.status <> :failedStatus
                """, Long.class)
                .setParameter("monthStart", monthStart)
                .setParameter("monthEnd", monthEnd)
                .setParameter("failedStatus", ProductStatus.FAILED)
                .getSingleResult();

        long enterpriseMaintenanceExpiringThisMonthCount = entityManager.createQuery("""
                SELECT COUNT(e.id)
                FROM EnterpriseAsset e
                WHERE e.isLatest = 'Y'
                  AND e.maintenanceEndDate >= :monthStart
                  AND e.maintenanceEndDate < :monthEnd
                """, Long.class)
                .setParameter("monthStart", monthStart)
                .setParameter("monthEnd", monthEnd)
                .getSingleResult();
        long asExpiringThisMonthCount =
                productMaintenanceExpiringThisMonthCount + enterpriseMaintenanceExpiringThisMonthCount;

        // BMT 미회수(회수해야 하는 장비) 건수 — BMT 납품이면서 아직 회수 전(DEPLOYED)인 제품 행 수.
        // 취소(FAILED)는 제외. 회수되면 bmtStatus=RECOVERED 로 바뀌므로 DEPLOYED 만 카운트한다.
        long bmtPendingRecoveryCount = entityManager.createQuery("""
                SELECT COUNT(p.id)
                FROM Product p
                WHERE p.deliveryType = :bmtType
                  AND p.bmtStatus = :deployedStatus
                  AND p.status <> :failedStatus
                """, Long.class)
                .setParameter("bmtType", DeliveryType.BMT)
                .setParameter("deployedStatus", BmtStatus.DEPLOYED)
                .setParameter("failedStatus", ProductStatus.FAILED)
                .getSingleResult();

        // 최근 3달 집계 — 오늘 기준 (오늘이 6월이면 4월 1일 ~ 7월 1일 직전).
        // monthStart 가 "이번 달 1일" 이므로 거기서 -2 개월 한 게 분기 시작점.
        LocalDate quarterStart = monthStart.minusMonths(2);
        List<DashboardTopCustomerDto> quarterlyTopCustomers = entityManager.createQuery("""
                SELECT COALESCE(c.customerName, '미확인 업체'), SUM(p.productQty)
                FROM Product p
                LEFT JOIN p.customer c
                WHERE p.shipDate >= :quarterStart
                  AND p.shipDate < :monthEnd
                  AND p.status <> :failedStatus
                GROUP BY COALESCE(c.customerName, '미확인 업체')
                ORDER BY SUM(p.productQty) DESC, COALESCE(c.customerName, '미확인 업체') ASC
                """, Object[].class)
                .setParameter("quarterStart", quarterStart)
                .setParameter("monthEnd", monthEnd)
                .setParameter("failedStatus", ProductStatus.FAILED)
                .setMaxResults(safeTopCustomerLimit)
                .getResultList()
                .stream()
                .map(row -> new DashboardTopCustomerDto(
                        (String) row[0],
                        ((Number) row[1]).longValue()
                ))
                .toList();

        List<DashboardTopCustomerDto> monthlyTopCustomers = entityManager.createQuery("""
                SELECT COALESCE(c.customerName, '미확인 업체'), SUM(p.productQty)
                FROM Product p
                LEFT JOIN p.customer c
                WHERE p.shipDate >= :monthStart
                  AND p.shipDate < :monthEnd
                  AND p.status <> :failedStatus
                GROUP BY COALESCE(c.customerName, '미확인 업체')
                ORDER BY SUM(p.productQty) DESC, COALESCE(c.customerName, '미확인 업체') ASC
                """, Object[].class)
                .setParameter("monthStart", monthStart)
                .setParameter("monthEnd", monthEnd)
                .setParameter("failedStatus", ProductStatus.FAILED)
                .setMaxResults(safeTopCustomerLimit)
                .getResultList()
                .stream()
                .map(row -> new DashboardTopCustomerDto(
                        (String) row[0],
                        ((Number) row[1]).longValue()
                ))
                .toList();

        // 최근 납품이력 — "이번 달(monthStart ~ monthEnd 직전)"에 출하된 건만 노출한다.
        // (기존에는 날짜 필터 없이 전체에서 recentLimit 건만 잘랐으나, "이번 달 납품" 의미로 변경.)
        // 월 단위 건수는 한정적이므로 maxResults 제한은 두지 않고 해당 달 전체를 shipDate DESC 로 내려준다.
        // 참고: recentLimit 파라미터는 더 이상 이 목록의 건수 제한에 쓰이지 않는다(API 시그니처 호환 위해 유지).
        List<DashboardRecentDeliveryDto> recentDeliveries = entityManager.createQuery("""
                SELECT p.id,
                       p.productCode,
                       p.productName,
                       COALESCE(c.customerName, '미확인 업체'),
                       COALESCE(p.manufacturerName, ''),
                       p.shipDate,
                       p.productQty,
                       p.status,
                       s.siteName,
                       s.region,
                       db.id,
                       db.userName
                FROM Product p
                LEFT JOIN p.customer c
                LEFT JOIN p.site s
                LEFT JOIN p.deliveredByUser db
                WHERE p.shipDate IS NOT NULL
                  AND p.shipDate >= :monthStart
                  AND p.shipDate < :monthEnd
                  AND p.status <> :failedStatus
                ORDER BY p.shipDate DESC, p.id DESC
                """, Object[].class)
                .setParameter("monthStart", monthStart)
                .setParameter("monthEnd", monthEnd)
                .setParameter("failedStatus", ProductStatus.FAILED)
                .getResultList()
                .stream()
                .map(row -> new DashboardRecentDeliveryDto(
                        ((Number) row[0]).longValue(),
                        (String) row[1],
                        (String) row[2],
                        (String) row[3],
                        (String) row[4],
                        (LocalDate) row[5],
                        row[6] != null ? ((Number) row[6]).intValue() : 0,
                        row[7] != null ? row[7].toString() : null,
                        (String) row[8],
                        (String) row[9],
                        row[10] != null ? ((Number) row[10]).longValue() : null,
                        (String) row[11]
                ))
                .toList();

        return new DashboardSummaryDto(
                normalizedYear,
                currentMonth,
                totalAsRequestCount,
                currentMonthAsRequestCount,
                asExpiringThisMonthCount,
                bmtPendingRecoveryCount,
                monthlyPoints,
                topCustomers,
                monthlyTopCustomers,
                quarterlyTopCustomers,
                recentDeliveries
        );
    }

    /**
     * 엔지니어 대시보드 요약 — 납품대기/A/S/BMT 회수/납품완료/오늘 납품 건수와 월별 납품 일정.
     *
     * 카운트는 status=FAILED/CANCELED 를 제외한다(CANCELED 는 @SQLRestriction 으로 JPQL 에서 자동 제외).
     * 월별 일정은 납품일(p.deliveryScheduledDate)이 대상 월에 속하는
     * DELIVERY_PENDING/IN_DELIVERY/DELIVERED 행을 납품일 순으로 보여준다(달력 날짜 기준=납품일).
     *
     * <p>스코프: 로그인 사용자와 무관하게 항상 팀 전체를 집계한다(사용자별 분기 없음).
     */
    public EngineerDashboardSummaryDto getEngineerSummary(int year, int month) {
        LocalDate today = LocalDate.now();
        int normalizedYear = year > 0 ? year : today.getYear();
        int normalizedMonth = (month >= 1 && month <= 12) ? month : today.getMonthValue();
        LocalDate monthStart = LocalDate.of(normalizedYear, normalizedMonth, 1);
        LocalDate monthEnd = monthStart.plusMonths(1);
        // 납품대기/납품완료 카운트는 "이번 주(월~일)" 납품일 기준 주간 집계.
        LocalDate weekStart = today.with(java.time.DayOfWeek.MONDAY);
        LocalDate weekEnd = weekStart.plusDays(7);

        // 납품 단계 카드 집계 — "계약건수(묶음)"와 "총대수" 2가지를 함께 내려준다.
        // 기간/묶음 기준일은 납품일(deliveryScheduledDate). 묶음 키는
        // (고객사, 납품일, 서버명, 사이트, 납품유형, BMT상태). 총대수는 드릴다운 카드의
        // totalQty 합과 맞도록 SUM(productQty) 로 집계한다.
        List<ProductStatus> pendingOnly = List.of(ProductStatus.DELIVERY_PENDING);
        List<ProductStatus> inDeliveryOnly = List.of(ProductStatus.IN_DELIVERY);
        List<ProductStatus> deliveredOnly = List.of(ProductStatus.DELIVERED);

        long deliveryPendingCount = sumDeliveryUnits(pendingOnly, weekStart, weekEnd);
        long deliveryPendingGroupCount = countDeliveryGroups(pendingOnly, weekStart, weekEnd);

        // 납품중(IN_DELIVERY) 주간 카운트.
        long inDeliveryCount = sumDeliveryUnits(inDeliveryOnly, weekStart, weekEnd);
        long inDeliveryGroupCount = countDeliveryGroups(inDeliveryOnly, weekStart, weekEnd);

        long deliveredCount = sumDeliveryUnits(deliveredOnly, weekStart, weekEnd);
        long deliveredGroupCount = countDeliveryGroups(deliveredOnly, weekStart, weekEnd);

        // 오늘 납품: 아직 완료 안 된(납품대기/납품중) 것 중 납품일이 오늘인 것. DELIVERED 제외.
        // 총대수는 두 상태 합산. 계약건수는 프론트 드릴다운이 상태별로 따로 조회해 이어붙이므로
        // (검색 API status 단일값 제약) 같은 방식으로 상태별 그룹 수를 더해 목록과 1:1 로 맞춘다.
        LocalDate tomorrow = today.plusDays(1);
        long todayDeliveryCount =
                sumDeliveryUnits(List.of(ProductStatus.DELIVERY_PENDING, ProductStatus.IN_DELIVERY),
                        today, tomorrow);
        long todayDeliveryGroupCount =
                countDeliveryGroups(pendingOnly, today, tomorrow)
                        + countDeliveryGroups(inDeliveryOnly, today, tomorrow);

        // 오늘 등록한 서버: createdAt(@CreationTimestamp)이 오늘 [오늘 00:00, 내일 00:00) 인 제품의 SUM(productQty).
        // status=FAILED 제외(CANCELED 는 @SQLRestriction 으로 JPQL 에서 자동 제외). 납품일/생산일과 무관한 "등록 시점" 기준.
        long registeredTodayCount = entityManager.createQuery("""
                SELECT COALESCE(SUM(p.productQty), 0)
                FROM Product p
                WHERE p.createdAt >= :from
                  AND p.createdAt < :to
                  AND p.status <> :failedStatus
                """, Long.class)
                .setParameter("from", today.atStartOfDay())
                .setParameter("to", tomorrow.atStartOfDay())
                .setParameter("failedStatus", ProductStatus.FAILED)
                .getSingleResult();

        // A/S "처리중"(미완료=RECEIVED) 건수 — 대시보드 A/S 카드는 완료된 건을 빼고
        // 지금 처리해야 할 것만 센다(완료 건은 드릴다운에서 필터로 따로 확인).
        long asRequestCount = entityManager.createQuery("""
                SELECT COUNT(a.id)
                FROM AsRequest a
                WHERE a.status = :receivedStatus
                """, Long.class)
                .setParameter("receivedStatus", AsStatus.RECEIVED)
                .getSingleResult();

        long bmtPendingRecoveryCount = entityManager.createQuery("""
                SELECT COUNT(p.id)
                FROM Product p
                WHERE p.deliveryType = :bmtType
                  AND p.bmtStatus = :deployedStatus
                  AND p.status <> :failedStatus
                """, Long.class)
                .setParameter("bmtType", DeliveryType.BMT)
                .setParameter("deployedStatus", BmtStatus.DEPLOYED)
                .setParameter("failedStatus", ProductStatus.FAILED)
                .getSingleResult();

        // 월별 일정: 납품대기/납품중/납품완료 건을 납품일 순으로. 담당은 기술지원팀(deliveredByUser)
        // 으로 표시(실제 납품 나가는 사람). 담당자 미지정(납품대기)이면 프론트에서 '미지정'으로 표시.
        List<Object[]> scheduleRows = entityManager.createQuery("""
                SELECT p.id,
                       p.productCode,
                       p.productName,
                       c.customerName,
                       s.siteName,
                       s.region,
                       a.id,
                       a.userName,
                       p.deliveryScheduledDate,
                       p.status
                FROM Product p
                LEFT JOIN p.customer c
                LEFT JOIN p.site s
                LEFT JOIN p.deliveredByUser a
                WHERE p.deliveryScheduledDate >= :monthStart
                  AND p.deliveryScheduledDate < :monthEnd
                  AND p.status IN :scheduleStatuses
                ORDER BY p.deliveryScheduledDate ASC, p.id ASC
                """, Object[].class)
                .setParameter("monthStart", monthStart)
                .setParameter("monthEnd", monthEnd)
                .setParameter("scheduleStatuses",
                        List.of(ProductStatus.PENDING, ProductStatus.DELIVERY_PENDING,
                                ProductStatus.IN_DELIVERY, ProductStatus.DELIVERED))
                .getResultList();

        // 일정 행들의 추가 납품 담당자(여러 명)를 product id 기준으로 한 번에 배치 로드(N+1 방지).
        List<Long> scheduleProductIds = scheduleRows.stream()
                .map(row -> ((Number) row[0]).longValue())
                .toList();
        java.util.Map<Long, List<tera.inventorysystemv2.dto.UserRef>> additionalByProductId =
                loadAdditionalAssigneesByProductId(scheduleProductIds);

        List<EngineerDeliveryScheduleDto> monthlySchedule = scheduleRows.stream()
                .map(row -> {
                    Long productId = ((Number) row[0]).longValue();
                    List<tera.inventorysystemv2.dto.UserRef> additional =
                            additionalByProductId.getOrDefault(productId, List.of());
                    return new EngineerDeliveryScheduleDto(
                            productId,
                            (String) row[1],
                            (String) row[2],
                            (String) row[3],
                            (String) row[4],
                            (String) row[5],
                            row[6] != null ? ((Number) row[6]).longValue() : null,
                            (String) row[7],
                            (LocalDate) row[8],
                            (ProductStatus) row[9],
                            additional.size(),
                            additional
                    );
                })
                .toList();

        return new EngineerDashboardSummaryDto(
                deliveryPendingCount,
                deliveryPendingGroupCount,
                inDeliveryCount,
                inDeliveryGroupCount,
                asRequestCount,
                bmtPendingRecoveryCount,
                deliveredCount,
                deliveredGroupCount,
                todayDeliveryCount,
                todayDeliveryGroupCount,
                registeredTodayCount,
                monthlySchedule
        );
    }

    /** 납품 단계 카드의 "총대수" — 기간 내 해당 상태 제품의 SUM(productQty). 기준일은 납품일. */
    private long sumDeliveryUnits(List<ProductStatus> statuses, LocalDate from, LocalDate toExclusive) {
        return entityManager.createQuery("""
                SELECT COALESCE(SUM(p.productQty), 0)
                FROM Product p
                WHERE p.status IN :statuses
                  AND p.deliveryScheduledDate >= :from
                  AND p.deliveryScheduledDate < :to
                """, Long.class)
                .setParameter("statuses", statuses)
                .setParameter("from", from)
                .setParameter("to", toExclusive)
                .getSingleResult();
    }

    /**
     * 납품 단계 카드의 "계약건수(묶음)" — 그룹 수. 기간/묶음 모두 납품일(deliveryScheduledDate) 기준.
     * 키: (고객사, 납품일, 서버명, 사이트, 납품유형, BMT상태).
     */
    private long countDeliveryGroups(List<ProductStatus> statuses, LocalDate from, LocalDate toExclusive) {
        return entityManager.createQuery("""
                SELECT 1
                FROM Product p
                LEFT JOIN p.customer c
                LEFT JOIN p.site s
                WHERE p.status IN :statuses
                  AND p.deliveryScheduledDate >= :from
                  AND p.deliveryScheduledDate < :to
                GROUP BY p.customer.id, c.customerName, p.deliveryScheduledDate, p.productName,
                         s.id, s.siteName, p.deliveryType, p.bmtStatus
                """)
                .setParameter("statuses", statuses)
                .setParameter("from", from)
                .setParameter("to", toExclusive)
                .getResultList()
                .size();
    }

    /**
     * product id 집합 → 각 product 의 추가 납품 담당자(additionalDeliveryAssignees) 목록(id+name).
     * 조인 테이블 product_delivery_assignees 를 한 번에 조회해 N+1 을 피한다. (product id asc, user id asc 안정 정렬)
     * 추가 담당자가 없는 product 는 맵에 키가 없으므로 호출측에서 빈 리스트로 fallback 한다.
     */
    private java.util.Map<Long, List<tera.inventorysystemv2.dto.UserRef>> loadAdditionalAssigneesByProductId(
            List<Long> productIds) {
        if (productIds == null || productIds.isEmpty()) {
            return java.util.Map.of();
        }
        List<Object[]> rows = entityManager.createQuery("""
                SELECT p.id, u.id, u.userName
                FROM Product p JOIN p.additionalDeliveryAssignees u
                WHERE p.id IN :ids
                ORDER BY p.id ASC, u.id ASC
                """, Object[].class)
                .setParameter("ids", productIds)
                .getResultList();
        java.util.Map<Long, List<tera.inventorysystemv2.dto.UserRef>> grouped = new java.util.LinkedHashMap<>();
        for (Object[] row : rows) {
            Long productId = ((Number) row[0]).longValue();
            grouped.computeIfAbsent(productId, k -> new ArrayList<>())
                    .add(new tera.inventorysystemv2.dto.UserRef(
                            ((Number) row[1]).longValue(), (String) row[2]));
        }
        return grouped;
    }
}
