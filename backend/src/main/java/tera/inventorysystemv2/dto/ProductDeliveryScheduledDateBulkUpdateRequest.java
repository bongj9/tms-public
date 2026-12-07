package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * 캘린더에서 납품예정일(deliveryScheduledDate)을 분할/일괄 이동할 때 사용하는 일괄 변경 요청.
 *
 * <p>선택한 productIds 의 제품들 deliveryScheduledDate 를 newDate 로 한 번에 옮긴다. shipDate(생산일)는
 * product_code 자동채번(YYYYMMDD-N)의 기준이라 절대 건드리지 않는다 — 캘린더 이동은 예정일만 바꾼다.
 *   * 같은 그룹(=동일 productName/customer/site/기존 deliveryScheduledDate) 중 일부만 옮기면 "분할", 전부면 "일괄 이동".
 *   * 이미 납품완료(DELIVERED)/완료(DONE) 인 건은 옮기지 않고 skippedCount 로 집계된다.
 *   * newDate 는 JSON 에서 "YYYY-MM-DD" 문자열로 온다.
 */
public record ProductDeliveryScheduledDateBulkUpdateRequest(
        List<Long> productIds,
        LocalDate newDate
) {}
