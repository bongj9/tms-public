package tera.inventorysystemv2.dto;

import java.util.List;

/**
 * 납품 이력 검색 응답 — 페이지 메타 + 검색 결과 전체의 시스템 총 대수.
 *
 * <p>PageResponse 와 필드는 동일하지만 한 가지 차이: {@code totalSystemCount} 가 추가됨.
 * 이는 현재 페이지가 아닌 "검색 조건과 매칭되는 모든 그룹의 SUM(productQty)" — 운영자가
 * "이 기간/이 고객사에 총 몇 대 들어갔지" 한 번에 보기 위한 집계.
 *
 * <p>PageResponse 자체를 변경하지 않은 이유: 다른 엔드포인트(고객/사이트 등) 가 PageResponse 를
 * 공유 사용해 record 시그니처를 바꾸면 전부 영향. 검색 전용 응답 DTO 로 분리해서 격리.
 */
public record ProductSearchPageResponse(
        List<ProductGroupRow> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        long totalSystemCount
) {
}
