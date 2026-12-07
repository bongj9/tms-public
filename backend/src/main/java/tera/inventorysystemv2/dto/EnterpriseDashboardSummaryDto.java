package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;

public record EnterpriseDashboardSummaryDto(
        LocalDate baseDate,
        long totalAssets,
        long companyCount,
        long maintenanceExpiringThisMonth,
        long maintenanceExpired,
        List<EnterpriseCompanyDashboardDto> companies
) {
}
