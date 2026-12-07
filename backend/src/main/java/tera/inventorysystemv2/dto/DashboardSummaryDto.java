package tera.inventorysystemv2.dto;

import java.util.List;

public record DashboardSummaryDto(
        int currentYear,
        int currentMonth,
        long totalAsRequestCount,
        long currentMonthAsRequestCount,
        long asExpiringThisMonthCount,
        // BMT 미회수 건수 — deliveryType=BMT 이고 bmtStatus=DEPLOYED(아직 회수 안 됨)인 제품 행 수.
        // 취소(status=FAILED) 제외. 회수되면 bmtStatus=RECOVERED 가 되므로 DEPLOYED 만 카운트한다.
        long bmtPendingRecoveryCount,
        List<DashboardMonthlyPointDto> monthlyPoints,
        List<DashboardTopCustomerDto> topCustomers,
        List<DashboardTopCustomerDto> monthlyTopCustomers,
        // 최근 3달(오늘 기준 -2달 1일 ~ 오늘 다음달 1일 직전) 고객사별 납품 대수 TOP 리스트.
        // 분기 단위 거래량 상위 업체 한눈에 보기용.
        List<DashboardTopCustomerDto> quarterlyTopCustomers,
        List<DashboardRecentDeliveryDto> recentDeliveries
) {
}
