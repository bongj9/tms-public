package tera.inventorysystemv2.dto;

/**
 * 납품지역(Site)별 납품 건수 집계 응답.
 * 고객사 모달에서 각 사이트 옆에 "납품 N건" 을 표기하기 위한 작은 투영 DTO.
 *
 * deliveryCount 는 해당 site 를 가리키는 product 행 수.
 * Product 엔티티에 @SQLRestriction("status <> 'CANCELED'") 가 걸려 있어
 * JPQL 집계에서 CANCELED(soft-delete) 행은 자동 제외된다(취소 행 카운트 금지).
 */
public record SiteDeliveryCountDto(
        Long siteId,
        long deliveryCount
) {
}
