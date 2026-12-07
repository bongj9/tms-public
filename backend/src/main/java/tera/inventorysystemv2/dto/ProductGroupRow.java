package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;
import tera.inventorysystemv2.domain.BmtStatus;
import tera.inventorysystemv2.domain.DeliveryType;

public record ProductGroupRow(
        Long groupId,
        String productName,
        Long customerId,
        String customerName,
        Long siteId,
        String siteName,
        LocalDate shipDate,
        // 납품일 (생산일 shipDate 와 분리). 그룹 단위 대표값(MAX) — V050 백필 후 그룹 내 균일.
        LocalDate deliveryScheduledDate,
        Long totalQty,
        Long productCount,
        // 원본 SN 범위 — is_additional=false 행만 대상. 추가 납품 SN 은 별도 필드로 분리해
        // 카드에 "주 범위" 와 "추가" 를 두 줄로 노출한다.
        String labelStart,
        String labelEnd,
        String status,
        Boolean isFinishedUnit,
        // 추가 납품으로 들어온 SN 개수 (is_additional = true 행 수). 0 이면 뱃지 미표시.
        Long additionalCount,
        // 추가 납품 SN 범위 (is_additional=true 의 MIN/MAX productCode). 없으면 null.
        String additionalLabelStart,
        String additionalLabelEnd,
        // 납품 유형 & BMT 상태 (그룹 단위로 균일). BMT 만 bmtStatus/회수일이 채워진다.
        DeliveryType deliveryType,
        BmtStatus bmtStatus,
        LocalDate bmtRecoveredDate,
        // 납품 담당자 (건당 1명). 그룹 검색은 행 단위 담당자를 대표값(MIN id / MAX 이름)으로 노출한다.
        // 같은 그룹 안에서 담당자가 섞여 있으면 한 명만 대표로 보일 수 있다(2단계 상세에서 행별 확인).
        Long deliveredById,
        String deliveredByName,
        // 납품완료 대리 승인자 대표값(MIN id / MAX 이름). deliveredBy 와 다르면 상급자가 대신 승인한 것.
        // 프론트 목록에서 "OO 승인" 표시에 사용. 그룹 내 섞여 있으면 한 명만 대표로 보일 수 있다.
        Long deliveredConfirmedById,
        String deliveredConfirmedByName,
        // 추가 납품 담당자 (주 담당자 외 여러 명). 묶음 대표 product 기준 (그룹 단위로 set 하므로 균일).
        // 비면 빈 리스트. 프론트는 "첫 담당자 외 N명" 표시 + 명단에 사용.
        List<UserRef> additionalAssignees
) {}
