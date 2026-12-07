package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * 라벨 그룹(=동일 customer/shipDate/productName/site) 전체에 "추가 납품 담당자"(여러 명)를
 * 한 번에 지정(집합 교체)하는 요청.
 *
 * <p>주 담당자(deliveredByUser, "맨 처음 담당자")는 건드리지 않고, 그룹의 모든 product 의
 * additionalDeliveryAssignees 를 assigneeUserIds 집합으로 교체(set)한다.
 *   * 그룹 키: customerId / shipDate / productName / siteId (siteId 가 null 이면 site IS NULL 매칭).
 *     CANCELED 행은 @SQLRestriction 으로 자동 제외된다.
 *   * assigneeUserIds 가 null/빈 리스트면 그룹 전체의 추가 담당자를 비운다(전체 해제).
 *     존재하지 않는 userId 가 있으면 404.
 *   * 권한: 부장·상무·소장·실장(또는 ADMIN)만 호출 가능(canAssignDeliveryTeam).
 */
public record ProductGroupAdditionalAssigneesRequest(
        Long customerId,
        LocalDate shipDate,
        String productName,
        Long siteId,
        List<Long> assigneeUserIds
) {}
