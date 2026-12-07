package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;
import tera.inventorysystemv2.domain.ProductStatus;

/**
 * 엔지니어 대시보드의 월별 납품 일정 한 줄.
 *   * productId / productCode / productName : 대상 시스템.
 *   * customerName : 고객사명(없으면 null).
 *   * siteName / siteRegion : 납품처명·지역(없으면 null) — 달력 칩 윗줄(거래처·지역) 표시용.
 *   * assigneeId / assigneeName : 주 납품 담당자(deliveredByUser, "맨 처음 담당자").
 *   * deliveryDate : 납품일(Product.deliveryScheduledDate) — 달력 칩은 이 날짜 기준으로 그린다(DashboardService.monthlySchedule).
 *   * status : 현재 상태(DELIVERY_PENDING / DELIVERED 등) — 일정 카드 색상/배지용.
 *   * additionalAssigneeCount : 주 담당 외 추가 인원 수 → 프론트가 "첫 담당자 외 N명" 표시.
 *   * additionalAssignees : 추가 담당자 전체 명단(id+name) → 달력 칩 클릭 상세에서 "누가 나갔는지" 표시.
 */
public record EngineerDeliveryScheduleDto(
        Long productId,
        String productCode,
        String productName,
        String customerName,
        String siteName,
        String siteRegion,
        Long assigneeId,
        String assigneeName,
        LocalDate deliveryDate,
        ProductStatus status,
        int additionalAssigneeCount,
        List<UserRef> additionalAssignees
) {}
