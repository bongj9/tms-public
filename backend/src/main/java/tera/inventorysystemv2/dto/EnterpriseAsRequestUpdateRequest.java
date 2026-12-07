package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalDateTime;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.AsStatus;

/**
 * 전 필드 optional (부분 업데이트).
 *
 * 대상 자산 변경: assetId 를 주면 해당 자산으로 연관을 교체(없는 id 면 404).
 *   * 자유 텍스트(freeAssetInfo)도 수정 가능. 단 assetId 로 실제 자산을 연결하면 자산 연결이 우선한다.
 */
public record EnterpriseAsRequestUpdateRequest(
        // 대상 자산 교체용. null 이면 변경 안 함(기존 asset 유지). 값이 있으면 그 자산으로 교체.
        Long assetId,
        // 자유 입력 메모 수정용. null 이면 변경 안 함.
        String freeAssetInfo,
        String issueSummary,
        AsStatus status,
        AsServiceType serviceType,
        String contactName,
        String contactPhone,
        String contactPosition,
        LocalDateTime inboundAt,
        LocalDate visitDate,
        LocalDateTime resolvedAt,
        String workReport,
        // 사업명 수정용. null 이면 변경 안 함, 빈 문자열이면 지움.
        @Size(max = 255) String projectName,
        // 처리자 변경용. null 이면 변경 안 함. 없는/비활성 사용자면 400.
        Long handledByUserId
) {
}
