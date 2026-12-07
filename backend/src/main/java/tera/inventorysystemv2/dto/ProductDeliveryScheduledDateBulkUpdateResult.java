package tera.inventorysystemv2.dto;

/**
 * 납품예정일(deliveryScheduledDate) 일괄 변경 결과.
 *   * movedCount   : 실제로 예정일이 옮겨진 제품 수.
 *   * skippedCount : 이미 납품완료(DELIVERED)/완료(DONE)라 옮기지 않고 건너뛴 제품 수.
 */
public record ProductDeliveryScheduledDateBulkUpdateResult(
        int movedCount,
        int skippedCount
) {}
