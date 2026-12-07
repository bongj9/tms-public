package tera.inventorysystemv2.dto;

import java.util.List;

/**
 * "이번 주 QC 확인" 체크박스 액션 요청 바디.
 *
 * <p>{@code productIds} 의 각 제품이 PENDING(QC대기)이면 DELIVERY_PENDING(배정 대기)으로 전이하고,
 * 체크한 사용자를 qcUser 로, 처리 시각을 qcConfirmedAt 으로 기록한다. 시리얼 입력 없이 체크 한 번으로
 * 처리되며, 이미 PENDING 이 아닌 건은 무해하게 스킵된다.
 */
public record QcCompleteRequest(
        List<Long> productIds
) {}
