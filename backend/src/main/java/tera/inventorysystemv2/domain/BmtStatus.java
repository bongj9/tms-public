package tera.inventorysystemv2.domain;

/**
 * BMT 납품 장비의 진행 상태. {@link DeliveryType#BMT} 인 제품만 의미를 가진다 (SALE 이면 null).
 *   - DEPLOYED  : 납품중 (고객사에 나가 있는 상태, 기본값)
 *   - RECOVERED : 회수 완료 (bmtRecoveredDate 에 회수일 기록)
 */
public enum BmtStatus {
    DEPLOYED,
    RECOVERED
}
