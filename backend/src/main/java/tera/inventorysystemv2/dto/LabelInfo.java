package tera.inventorysystemv2.dto;

public record LabelInfo(
        Long productId,
        String productCode,
        String systemSerialNo,
        Integer specGroupNo,
        // true 면 그룹의 원래 라벨 범위를 벗어나 추가 납품으로 들어온 행. UI 에 "추가" 뱃지 표시.
        Boolean isAdditional,
        // QC문서(수집 사양/원본 txt) 업로드 여부 — collectedSpecRaw/collectedSpec/sourceFileName 중
        // 하나라도 있으면 true. 행을 펼치지 않고도 SN별 QC문서 보유 여부를 표시한다. 상태머신과 무관.
        boolean hasQcDocument,
        // 직접납품(부품 직접 납품) 여부 — Product.directDelivery. 직접납품 행은 productCode 가 NULL 이라
        // 프론트가 "(없음 #id)" 대신 "부품 직접 납품" 으로 표시하도록 이 플래그를 함께 실어보낸다.
        Boolean isDirectDelivery
) {}
