package tera.inventorysystemv2.dto;

public record DashboardMonthlyPointDto(
        int month,
        String label,
        int currentYear,
        int previousYear,
        int delta
) {
}
