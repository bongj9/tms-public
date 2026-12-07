package tera.inventorysystemv2.dto;

/**
 * 납품 담당자 지정/해제 요청.
 *   * deliveredByUserId 가 null 이면 담당자 해제.
 *   * 값이 있으면 해당 AppUser 를 납품 담당자로 지정 (없는 id 면 404).
 */
public record ProductDeliveredByPatch(
        Long deliveredByUserId
) {}
