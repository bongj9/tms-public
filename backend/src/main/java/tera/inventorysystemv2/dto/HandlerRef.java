package tera.inventorysystemv2.dto;

/**
 * A/S 담당자(등록 직원) 참조용 경량 DTO.
 * AsRequest.additionalHandlers(추가 담당자 다중)를 프론트로 내보낼 때 직원 1명을 {userId, userName} 으로 표현한다.
 * 프론트는 userId 목록을 모아 create/update 요청의 additionalHandlerUserIds 로 되돌려 보낸다.
 */
public record HandlerRef(
        Long userId,
        String userName
) {}
