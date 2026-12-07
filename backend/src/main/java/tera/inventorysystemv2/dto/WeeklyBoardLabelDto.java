package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

/**
 * 생산팀 주간 작업 보드 묶음 안의 개별 SN 한 줄 — 조립/QC 마일스톤 상태를 담는다.
 *
 * <p>상태(ProductStatus)와 무관한 독립 마일스톤 뷰다. 조립/QC 는 각각 기존 필드로 표현한다:
 *   * assembled = assembleUser != null (assembleUserName 존재 여부), assembledAt = 조립 시점
 *   * qcDone = qcConfirmedAt != null, qcUserName = QC 담당자, qcConfirmedAt = QC 확인 시점
 *
 * <p>체크 액션은 신규 엔드포인트 없이 기존 claimAssemble / completeQc 를 재사용한다.
 */
public record WeeklyBoardLabelDto(
        Long productId,
        String productCode,
        String systemSerialNo,
        boolean assembled,
        String assembleUserName,
        LocalDateTime assembledAt,
        boolean qcDone,
        String qcUserName,
        LocalDateTime qcConfirmedAt
) {}
