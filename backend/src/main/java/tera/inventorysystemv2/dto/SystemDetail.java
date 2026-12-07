package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;
import java.util.List;
import tera.inventorysystemv2.domain.ProductStatus;

public record SystemDetail(
        Long productId,
        String productCode,
        String systemSerialNo,
        // 제품 단계(상태머신) — 읽기 전용 노출. Jackson 기본 직렬화로 enum 이름 문자열("DELIVERY_PENDING" 등)로 나간다.
        ProductStatus status,
        // 수집 사양(collectedSpec) — 서버 상세 재조회 시에도 사양이 보이도록 동봉.
        // collectedSpec 은 사양 JSON 문자열(verbatim), collectedSpecAt 은 ProductDto 와 동일 ISO-8601 직렬화.
        String collectedSpec,
        LocalDateTime collectedSpecAt,
        // 수집 사양 원본 txt — 원본 전체 텍스트(verbatim). 서버 상세 재조회 시에도 "원본 보기"가 유지되도록 동봉.
        String collectedSpecRaw,
        // 수집 사양 원본 파일명(import 시 보관). 프론트 "원본 보기" 헤더 등에 표시. null 허용.
        String sourceFileName,
        List<PartSerialInfo> partSerials
) {}
