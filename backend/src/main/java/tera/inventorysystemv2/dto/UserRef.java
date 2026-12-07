package tera.inventorysystemv2.dto;

/**
 * 등록 직원(AppUser) 참조용 경량 DTO. {id, name} 으로 1명을 표현한다.
 * 납품 추가 담당자(Product.additionalDeliveryAssignees) 목록을 프론트로 내보낼 때 사용한다.
 * 프론트는 id 목록을 모아 group 추가 담당자 지정 요청의 assigneeUserIds 로 되돌려 보낸다.
 */
public record UserRef(
        Long id,
        String name
) {}
