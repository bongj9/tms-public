package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * 생산팀 주간 작업 보드 — 이번 주(shipDate) 시스템 묶음 + SN별 조립/QC 마일스톤 상태.
 * 상태(ProductStatus)와 무관한 독립 마일스톤 뷰.
 *
 * <p>그룹 키는 customer.id / shipDate / productName / site.id (+ 표시용 이름)이며,
 * QC대기 묶음(QcPendingGroupDto)과 동일한 그룹핑 규칙을 따르되 status 필터 없이
 * 이번 주에 속하는 모든(CANCELED 제외) 시스템을 묶는다. labels 는 SN 별 조립/QC 상태다.
 */
public record WeeklyBoardGroupDto(
        Long groupId,
        String productName,
        Long customerId,
        String customerName,
        Long siteId,
        String siteName,
        LocalDate shipDate,
        Long totalQty,
        Long productCount,
        List<WeeklyBoardLabelDto> labels
) {}
