package tera.inventorysystemv2.dto;

/** 업체별 설치 위치 1건. key = "site|zone|rack"(빈 값은 ""), 조회 API 의 loc 파라미터로 그대로 쓴다. */
public record EnterpriseLocationCountDto(
        String key,
        String label,
        String site,
        String zone,
        String rack,
        long count
) {
}
