package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.List;

/**
 * BMT 납품 그룹 회수 처리 요청. 같은 납품 그룹의 N개 장비를 한 트랜잭션으로 일괄 회수한다.
 *   - productIds    : 회수할 BMT product id 목록 (그룹 전체)
 *   - recoveredDate : 회수일
 */
public record BmtRecoverRequest(
        @NotEmpty List<Long> productIds,
        @NotNull LocalDate recoveredDate
) {
}
