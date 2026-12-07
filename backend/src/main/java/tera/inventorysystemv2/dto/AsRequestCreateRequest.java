package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import tera.inventorysystemv2.domain.AsServiceType;

/**
 * Phase 3: memo / receivedAt 제거.
 *   * serviceType 미지정 시 서비스 계층에서 기본 INBOUND 적용.
 *   * FIELD_VISIT 일 때는 visitDate 와 현장 담당자(siteContactId 또는 직접입력 이름)가 필수 (서비스 검증).
 *
 * 자유 텍스트 접수: 대상 제품(시리얼)을 모를 때 productId 없이 freeProductInfo 로 접수 가능.
 *   * productId 와 freeProductInfo 중 최소 하나는 있어야 한다(둘 다 없으면 400, productOrFreeInfoPresent 검증).
 */
public record AsRequestCreateRequest(
        // 대상 제품 id. 모를 때는 null 로 두고 freeProductInfo 로 자유 접수.
        Long productId,
        // 동일 증상으로 함께 접수할 납품 서버 id 목록. productId 는 대표 제품으로도 유지한다.
        List<Long> productIds,
        @NotBlank @Size(max = 500) String issueSummary,

        // 제품을 모를 때 적는 자유 텍스트(제품명/시리얼/메모). productId 가 없을 때 필수.
        @Size(max = 255) String freeProductInfo,

        // 작업 위치. 제품의 납품 사이트가 있으면 프론트에서 자동 입력하고, 없으면 직접 입력한다.
        @Size(max = 200) String deliveryLocation,

        AsServiceType serviceType,
        Long siteContactId,
        // 접수 시 선택한 고객사 담당자(CustomerContact) id. 자유입력이면 null.
        // 선택 시 저장(연결 추적용). 현장 담당자 스냅샷(siteContactName/Phone/Position)이 항상 진실.
        Long customerContactId,
        @Size(max = 100) String siteContactName,
        @Size(max = 50) String siteContactPhone,
        @Size(max = 100) String siteContactPosition,
        LocalDateTime inboundAt,
        LocalDate visitDate,
        String workReport,
        // 출장 엔지니어 id. null 이면 접수한 사용자(currentUser) 가 그대로 handledBy 가 됨.
        // FIELD_VISIT 시 다른 엔지니어가 실제 출장 가는 경우 그 사용자 id 를 지정.
        Long handledById,

        // A/S 건의 영업담당자(등록 직원) id. null 이면 영업담당자 미지정.
        Long salesUserId,

        // 추가 담당자(여러 명) 의 AppUser id 목록. null 또는 빈 리스트 허용(추가 담당자 없음).
        // 주 담당자(handledById)와 중복돼도 무방하나, 서비스에서 중복/null 은 정리한다.
        List<Long> additionalHandlerUserIds,

        // 출처 TimeTree 이벤트 uuid. TimeTree 일정에서 접수할 때만 전달(선택, nullable).
        // 저장되면 그 일정은 내 일정(미처리) 목록에서 제외된다.
        @Size(max = 64) String timetreeEventUuid,

        // 이어서 접수할 기술지원 케이스 번호. null 이면 새 케이스를 발행한다.
        Long ticketId
) {
    /**
     * productId 와 freeProductInfo 중 최소 하나는 있어야 한다.
     * 둘 다 비어있으면 무엇에 대한 A/S 인지 알 수 없으므로 400 으로 거부.
     */
    @AssertTrue(message = "대상 제품(productId) 또는 자유 입력(freeProductInfo) 중 하나는 필요합니다.")
    public boolean isProductOrFreeInfoPresent() {
        return productId != null
                || (productIds != null && productIds.stream().anyMatch(id -> id != null))
                || (freeProductInfo != null && !freeProductInfo.isBlank());
    }
}
