package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalDateTime;
import tera.inventorysystemv2.domain.AsServiceType;

/**
 * 자유 텍스트 접수: 대상 시스템(자산)을 모를 때 assetId 없이 freeAssetInfo 로 접수 가능.
 *   * assetId, freeAssetInfo, projectName 중 최소 하나는 있어야 한다(모두 없으면 400, assetOrFreeInfoPresent 검증).
 */
public record EnterpriseAsRequestCreateRequest(
        // 대상 자산 id. 모를 때는 null 로 두고 freeAssetInfo 로 자유 접수.
        Long assetId,
        @NotBlank @Size(max = 500) String issueSummary,

        // 자산을 모를 때 적는 자유 텍스트(호스트명/시리얼/메모). assetId 가 없을 때 필수.
        @Size(max = 255) String freeAssetInfo,

        AsServiceType serviceType,
        @Size(max = 100) String contactName,
        @Size(max = 50) String contactPhone,
        @Size(max = 100) String contactPosition,
        LocalDateTime inboundAt,
        LocalDate visitDate,
        String workReport,
        // 사업명(선택). 서버를 몰라도 사업명만으로 접수 가능.
        @Size(max = 255) String projectName,
        // 처리자 사용자 id(선택). 없으면 로그인 사용자. 없는/비활성 사용자면 400.
        Long handledByUserId,
        // 이어서 접수할 기술지원 티켓 번호(선택). 없으면 새 티켓을 발행해 첫 조치로 등록. 없는 번호면 400.
        Long ticketId
) {
    /**
     * assetId, freeAssetInfo, projectName 중 최소 하나는 있어야 한다.
     * 모두 비어있으면 무엇에 대한 A/S 인지 알 수 없으므로 400 으로 거부.
     */
    @AssertTrue(message = "대상 시스템(assetId), 자유 입력(freeAssetInfo), 사업명(projectName) 중 하나는 필요합니다.")
    public boolean isAssetOrFreeInfoPresent() {
        return assetId != null || (freeAssetInfo != null && !freeAssetInfo.isBlank())
                || (projectName != null && !projectName.isBlank());
    }
}
