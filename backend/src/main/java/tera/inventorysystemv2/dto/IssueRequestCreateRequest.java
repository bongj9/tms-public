package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import tera.inventorysystemv2.domain.IssueCategory;

/**
 * 이슈 접수 요청. A/S(AsRequestCreateRequest) 거울이되 차이점 반영:
 *   * category(선택) 추가, serviceType / inboundAt / visitDate 제외.
 *   * productId 와 freeProductInfo 중 최소 하나 필수(A/S 와 동일, @AssertTrue 검증).
 */
public record IssueRequestCreateRequest(
        // 대상 제품 id. 모를 때는 null 로 두고 freeProductInfo 로 자유 접수.
        Long productId,
        @NotBlank @Size(max = 500) String issueSummary,

        // 제품을 모를 때 적는 자유 텍스트(제품명/시리얼/메모). productId 가 없을 때 필수.
        @Size(max = 255) String freeProductInfo,

        // 이슈 분류(선택). null 이면 미지정.
        IssueCategory category,

        // 화면 "등록일"(사용자 지정). null 이면 서비스에서 오늘(LocalDate.now())로 채움.
        LocalDate issueDate,

        Long siteContactId,
        // 접수 시 선택한 고객사 담당자(CustomerContact) id. 자유입력이면 null.
        Long customerContactId,
        @Size(max = 100) String siteContactName,
        @Size(max = 50) String siteContactPhone,
        @Size(max = 100) String siteContactPosition,
        String workReport,
        // 처리 담당자 id. null 이면 접수한 사용자(currentUser) 가 그대로 handledBy 가 됨.
        Long handledById,

        // 이슈 건의 영업담당자(등록 직원) id. null 이면 영업담당자 미지정.
        Long salesUserId,

        // 추가 담당자(여러 명) 의 AppUser id 목록. null 또는 빈 리스트 허용(추가 담당자 없음).
        List<Long> additionalHandlerUserIds,

        // 출처 TimeTree 이벤트 uuid(선택). "출장 보고"에서 이슈접수 시 전달 → 처리기록 후 목록에서 제외. 수동접수면 null.
        @Size(max = 64) String timetreeEventUuid
) {
    /**
     * productId 와 freeProductInfo 중 최소 하나는 있어야 한다.
     * 둘 다 비어있으면 무엇에 대한 이슈인지 알 수 없으므로 400 으로 거부.
     */
    @AssertTrue(message = "대상 제품(productId) 또는 자유 입력(freeProductInfo) 중 하나는 필요합니다.")
    public boolean isProductOrFreeInfoPresent() {
        return productId != null || (freeProductInfo != null && !freeProductInfo.isBlank());
    }
}
