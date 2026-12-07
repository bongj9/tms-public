package tera.inventorysystemv2.dto;

import java.util.List;

/**
 * 엔지니어 대시보드 요약. 모든 집계는 로그인 사용자와 무관하게 항상 팀 전체 기준이다.
 *
 * <p>납품 단계 카드는 "총대수(*Count = SUM(productQty))"와 "계약건수(*GroupCount = 납품이력과
 * 동일한 묶음 기준 그룹 수)" 2가지를 함께 내려준다. 묶음 키: (고객사, 납품일, 서버명, 사이트,
 * 납품유형, BMT상태).
 *
 *   * deliveryPendingCount/GroupCount : 납품대기(DELIVERY_PENDING) — 이번 주(월~일) 납품일 기준 주간 집계.
 *   * inDeliveryCount/GroupCount      : 납품중(IN_DELIVERY) — 이번 주 주간 집계.
 *   * asRequestCount       : 처리중(미완료=RECEIVED) A/S 건수. 완료 건은 제외(드릴다운에서 필터로 확인).
 *   * bmtPendingRecoveryCount : BMT 회수 대상(미회수) 대수 — deliveryType=BMT & bmtStatus=DEPLOYED.
 *   * deliveredCount/GroupCount       : 납품완료(DELIVERED) — 이번 주 주간 집계.
 *   * todayDeliveryCount/GroupCount   : 오늘 납품 — status∈(DELIVERY_PENDING,IN_DELIVERY) & shipDate=오늘. DELIVERED 제외.
 *   * registeredTodayCount : 오늘 등록(createdAt=오늘) 제품의 SUM(productQty). status=FAILED 제외(CANCELED 는 @SQLRestriction 자동 제외).
 *   * monthlySchedule      : 월별(기본 이번 달) 납품 일정 — 제품/담당(기술지원팀)/납품일.
 */
public record EngineerDashboardSummaryDto(
        long deliveryPendingCount,
        long deliveryPendingGroupCount,
        long inDeliveryCount,
        long inDeliveryGroupCount,
        long asRequestCount,
        long bmtPendingRecoveryCount,
        long deliveredCount,
        long deliveredGroupCount,
        long todayDeliveryCount,
        long todayDeliveryGroupCount,
        long registeredTodayCount,
        List<EngineerDeliveryScheduleDto> monthlySchedule
) {}
