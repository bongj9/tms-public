package tera.inventorysystemv2.dto;

import java.util.List;

public record EnterpriseCompanyDashboardDto(
        String companyName,
        long totalAssets,
        long activeAssets,
        long disposedAssets,
        long maintenanceManagedAssets,
        long maintenanceExpiringThisMonth,
        long maintenanceExpired,
        long locationCount,
        List<EnterpriseDashboardMetricDto> locationBreakdown,
        List<EnterpriseDashboardMetricDto> hardwareTypeBreakdown,
        List<EnterpriseLocationCountDto> locations
) {
}
