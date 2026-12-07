package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public record ProductGroupDetail(
        String productName,
        String manufacturerName,
        Long customerId,
        String customerName,
        Long siteId,
        String siteName,
        String siteRegion,
        LocalDate shipDate,
        // 납품일 (생산일 shipDate 와 분리). 그룹 대표값(MAX).
        LocalDate deliveryScheduledDate,
        Long totalQty,
        Long salesOwnerUserId,
        String salesOwnerName,
        Long qcUserId,
        String qcUserName,
        // QC 확인 시점 — 그룹 대표값(MAX). qcUserName 과 동일하게 그룹 내 가장 늦은 확인 시점을 대표로 노출.
        LocalDateTime qcConfirmedAt,
        // 조립 담당자 / 납품자(기술지원팀, 실제 납품 나간 사람).
        // 조립자는 SN별 마일스톤(주간 보드 체크)으로 기록되므로, 그룹 대표값은 "가장 최근 조립된 SN" 기준이다
        // (조립자 이름·조립시점 한 쌍을 같은 행에서 가져와 일관성 유지).
        Long assembleUserId,
        String assembleUserName,
        LocalDateTime assembledAt,
        Long deliveredById,
        String deliveredByName,
        // 납품완료 대리 승인자 대표값(대표 product 기준). deliveredBy 와 다르면 상급자가 대신 승인한 것.
        // 납품자 본인이 상세에서 "누가 대신 승인했는지" 확인하는 데 사용.
        Long deliveredConfirmedById,
        String deliveredConfirmedByName,
        // 추가 납품 담당자 (주 담당자 외 여러 명). 묶음 대표 product 기준. 비면 빈 리스트.
        // 달력 칩 클릭 상세에서 전체 담당자 명단(누가 나갔는지)을 보여주는 데 사용.
        List<UserRef> additionalAssignees,
        String memo,
        Boolean hasMixedSpecs,
        Integer specVariantCount,
        List<SpecGroupSummary> specGroups,
        List<BomPartInfo> representativeBom,
        List<LabelInfo> labels,
        // 완본체(라벨 그룹 단위) PDF 첨부 정보. isFinishedUnit=true 면 BOM 대신 PDF 표시.
        Boolean isFinishedUnit,
        Long finishedUnitPdfId,
        String finishedUnitPdfOriginalFileName,
        // 배송 처리(업체 직접 발송) 여부 — 그룹 SN 이 배송으로 납품완료됐으면 true. 화면 "탁송 완료" 표기용.
        Boolean deliveredByShipping
) {}
