package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import tera.inventorysystemv2.domain.ProductStatus;

/**
 * 제품 개정(Revision) 생성 요청.
 *
 * 핵심 정책:
 *   * 원본 장비(documentNo) 를 조회 → 기존 is_latest='Y' 를 'N' 으로 강등 → 딥카피 후 revision_id+1 / is_latest='Y' 로 INSERT.
 *   * 전달된 필드는 "변경할 값" 만 채워서 보내고, null 이면 원본 값을 그대로 복사한다.
 *   * parts 가 null 이면 원본 BOM 을 그대로 복사, non-null 이면 이 목록으로 완전 교체한다.
 *   * modifierUserId 는 컨트롤러에서 인증된 사용자 ID 로 자동 주입된다 (payload 에 포함하지 않음).
 */
public record ProductRevisionCreateRequest(
        @Size(max = 150) String productName,
        @Size(max = 150) String manufacturerName,

        Long customerId,
        // 최종 실사용 고객사 (유통업자 경유 시 분리용). null 이면 매출처(customer)와 동일 처리.
        Long endUserCustomerId,
        Long siteId,
        Long salesOwnerUserId,
        Long qcUserId,
        Long assembleUserId,

        LocalDate shipDate,
        Integer productQty,
        String notes,
        ProductStatus status,

        @Size(max = 150) String systemSerialNo,
        @Size(max = 150) String mainboardSerialNo,
        @Size(max = 150) String systemUuid,
        @Size(max = 200) String sourceFileName,
        @Size(max = 100) String companyAssetTag,

        // null 이면 원본 BOM 그대로 복사, 빈 리스트면 BOM 비움, 값이 있으면 완전 교체
        List<ProductPartDto> parts,

        // 개정 사유 (감사 로그/UI 표기용, 저장은 notes 에 병합하거나 별도 감사 테이블 도입 전엔 선택 사항)
        @Size(max = 500) String changeReason
) {
}
