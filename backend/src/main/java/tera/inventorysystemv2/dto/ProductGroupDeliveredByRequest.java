package tera.inventorysystemv2.dto;

import java.time.LocalDate;

/**
 * 라벨 그룹(=동일 customer/shipDate/productName/site) 전체에 납품 담당자(기술지원팀)를
 * 한 번에 지정/해제하는 요청.
 *
 * <p>단건 {@code PATCH /api/products/{id}/delivered-by}(ProductDeliveredByPatch) 는 대표 SN 한 대만
 * 전이시키므로, 15대 묶음을 한 번에 '납품중'으로 넘기려면 이 그룹 요청을 사용한다.
 *   * 그룹 키: customerId / shipDate / productName / siteId (siteId 가 null 이면 site IS NULL 매칭).
 *     CANCELED 행은 @SQLRestriction 으로 자동 제외된다.
 *   * deliveredByUserId 가 null 이면 그룹 전체 담당자 해제, 값이 있으면 해당 AppUser 로 지정(없는 id 면 404).
 */
public record ProductGroupDeliveredByRequest(
        Long customerId,
        LocalDate shipDate,
        String productName,
        Long siteId,
        Long deliveredByUserId,
        // 전달 시 그룹을 이 납품예정일 묶음까지로 좁힌다(분할 이동 후 칩 단위 적용). null 이면 shipDate 그룹 전체.
        java.time.LocalDate deliveryScheduledDate
) {}
