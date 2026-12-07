package tera.inventorysystemv2.dto;

import java.time.LocalDate;

/**
 * 라벨 그룹(=동일 customer/shipDate/productName/site) 전체에 조립 담당자(생산팀)를
 * 한 번에 지정/변경/해제하는 요청.
 *
 * <p>조립 담당자는 "누가 이 시스템을 조립했는지"를 기록하는 사실(fact)일 뿐이며, 5단계 상태머신과
 * 무관하다. 따라서 납품 담당자({@link ProductGroupDeliveredByRequest}) 와 달리 단계 전이도, 알림도
 * 발생하지 않는다. 등록 시점에만 잡히던 조립자를 등록 이후에도 그룹 단위로 교체하기 위한 경로다.
 *   * 그룹 키: customerId / shipDate / productName / siteId (siteId 가 null 이면 site IS NULL 매칭).
 *     CANCELED 행은 @SQLRestriction 으로 자동 제외된다.
 *   * assembleUserId 가 null 이면 그룹 전체 조립자 해제, 값이 있으면 해당 AppUser 로 지정(없는 id 면 404).
 */
public record ProductGroupAssembleUserRequest(
        Long customerId,
        LocalDate shipDate,
        String productName,
        Long siteId,
        Long assembleUserId
) {}
