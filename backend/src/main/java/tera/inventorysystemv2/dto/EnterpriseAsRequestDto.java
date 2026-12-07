package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.AsStatus;

public record EnterpriseAsRequestDto(
        Long id,
        // 자유 텍스트 접수 건은 asset 이 null 이라 아래 asset 관련 필드(assetId/serialNumber/... maintenanceCompany)가 모두 null 이다.
        Long assetId,
        String serialNumber,
        String hostName,
        String manufacturer,
        String model,
        String locationSite,
        String locationZone,
        String locationRack,
        String ownerName,
        String maintenanceCompany,
        // 자산을 모를 때 적은 자유 텍스트. asset 이 null 인 자유입력 건을 프론트가 표시하는 데 쓴다.
        String freeAssetInfo,
        String issueSummary,
        AsStatus status,
        Long handledById,
        String handledByName,
        AsServiceType serviceType,
        String contactName,
        String contactPhone,
        String contactPosition,
        LocalDateTime inboundAt,
        LocalDate visitDate,
        LocalDateTime resolvedAt,
        String workReport,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        // 요청 자체 사업명. 비어 있으면 연결 서버의 사업명(asset.projectName).
        String projectName,
        // 소속 기술지원 티켓 번호. 티켓 도입 이전 기록은 null.
        Long ticketId
) {
}
