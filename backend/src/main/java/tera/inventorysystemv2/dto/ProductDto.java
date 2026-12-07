package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import tera.inventorysystemv2.domain.BmtStatus;
import tera.inventorysystemv2.domain.DeliveryType;
import tera.inventorysystemv2.domain.ProductStatus;

/**
 * 시스템(제품) 기본 DTO.
 *
 * Phase 3 확장 필드:
 *   - documentNo / companyAssetTag : 수동 입력 자산/문서 번호 (UNIQUE)
 *   - revisionId / isLatest        : 개정 이력 관리 (기본 0 / 'Y')
 *   - mainboardSerialNo / systemUuid / sourceFileName : QC 스크립트 수집 핵심 3종
 *   - cancelReason                 : CANCELED 상태 전환 사유
 *   - assembleUserUserId / assembleUserName : 조립 담당자
 */
public record ProductDto(
        Long id,

        @Size(max = 100) String productCode,
        @NotBlank @Size(max = 150) String productName,
        @Size(max = 150) String manufacturerName,

        Long customerId,
        @Size(max = 150) String customerName,
        // 최종 실사용 고객사 (유통업자 경유 시 분리용). null 이면 직거래로 간주해 서버가 customerId 로 채움.
        Long endUserCustomerId,
        @Size(max = 150) String endUserCustomerName,
        Long siteId,
        @Size(max = 150) String siteName,
        @Size(max = 100) String siteRegion,

        LocalDate shipDate,
        Integer maintenancePeriodMonths,
        LocalDate maintenanceEndDate,
        Integer productQty,
        String notes,
        ProductStatus status,

        LocalDateTime createdAt,
        LocalDateTime updatedAt,

        List<ProductPartDto> parts,

        // ── 레거시 시리얼 ──
        @Size(max = 150) String systemSerialNo,

        // ── 담당자 3종 ──
        Long salesOwnerUserId,
        @Size(max = 100) String salesOwnerName,
        Long qcUserId,
        @Size(max = 100) String qcUserName,
        Long assembleUserId,
        @Size(max = 100) String assembleUserName,
        // 납품 담당자 (건당 1명). PATCH /api/products/{id}/delivered-by 로 지정/해제.
        Long deliveredById,
        @Size(max = 100) String deliveredByName,
        // 납품완료를 실제로 누른 사람(actor). deliveredBy 와 다르면 상급자가 대리 승인한 것 → 상세에 "OO 승인" 표시.
        Long deliveredConfirmedById,
        @Size(max = 100) String deliveredConfirmedByName,
        LocalDateTime qcConfirmedAt,

        // ── 5단계 상태 머신: 납품 예정 담당자 & 일정 ──
        // deliveryAssignee 는 "납품 예정 담당자"(엔지니어). deliveredBy(실제 납품 나간 사람)와 다름.
        // COMPLETED → DELIVERY_PENDING 전이 시 assign-delivery 로 지정된다.
        Long deliveryAssigneeId,
        @Size(max = 100) String deliveryAssigneeName,
        LocalDate deliveryScheduledDate,
        // 각 전이 시각 (감사/정렬용). 해당 단계 도달 전엔 null.
        LocalDateTime deliveryAssignedAt,
        LocalDateTime deliveredAt,
        LocalDateTime doneAt,

        // ── Phase 3 신규 자산/개정 ──
        @Size(max = 100) String documentNo,
        @Size(max = 100) String companyAssetTag,
        Integer revisionId,
        @Size(max = 1)   String isLatest,

        // ── Phase 2.5 핵심 3종 ──
        @Size(max = 150) String mainboardSerialNo,
        @Size(max = 150) String systemUuid,
        @Size(max = 200) String sourceFileName,

        // ── 취소 사유 ──
        @Size(max = 200) String cancelReason,

        // ── 완본체(라벨 그룹 단위) PDF 첨부 ──
        // true 면 BOM(parts) 대신 finishedUnitPdfId 의 PDF 한 장이 사양을 대체함.
        Boolean isFinishedUnit,
        Long finishedUnitPdfId,
        String finishedUnitPdfOriginalFileName,

        // ── 추가 납품 ──
        // true 면 같은 그룹에 후속으로 SN 이 추가된 행. UI 에 "추가" 뱃지 표시.
        Boolean isAdditional,

        // ── 직접 납품 ──
        // true 면 시스템 시리얼넘버(systemSerialNo)와 라벨(productCode)을 갖지 않는다(QC 대상 아님).
        Boolean isDirectDelivery,

        // ── 배송(택배) 납품 ──
        // true 면 기술지원팀 지정·납품중을 건너뛰고 택배로 바로 납품완료된 건. UI 에 "배송" 구분 표시.
        Boolean deliveredByShipping,

        // ── 납품 유형 & BMT 상태 ──
        // deliveryType: SALE(판매) / BMT(회수 대상). null 이면 서버가 SALE 로 채움.
        // bmtStatus: BMT 일 때 DEPLOYED(납품중)/RECOVERED(회수). SALE 이면 null.
        // bmtRecoveredDate: 회수일 (회수 처리 시 기록).
        DeliveryType deliveryType,
        BmtStatus bmtStatus,
        LocalDate bmtRecoveredDate,

        // ── 수집 사양(collectedSpec) — B안 신규 ──
        // 서버 상세 스펙 txt 드롭 시 프론트가 파싱한 사양 JSON 문자열(verbatim). 프론트는 JSON.parse 해서 렌더.
        // @Size 미부여 — 사양 JSON 은 길어질 수 있다(엔티티는 TEXT). 날짜는 기존 DTO 날짜 직렬화(LocalDateTime) 패턴 따름.
        String collectedSpec,
        LocalDateTime collectedSpecAt,

        // 수집 사양 원본 txt — 드롭한 스펙 txt 의 원본 전체 텍스트(verbatim). 프론트는 "원본 보기"로 그대로 표시.
        // @Size 미부여(원문은 길 수 있다 / 엔티티는 LONGTEXT).
        String collectedSpecRaw
) {
}
