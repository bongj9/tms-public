package tera.inventorysystemv2.domain;

/**
 * 납품 유형. 시스템 등록 시 선택한다.
 *   - SALE : 일반 판매 (회수 대상 아님)
 *   - BMT  : 벤치마크/대여 장비 — 추후 회수해야 하는 유형. {@link BmtStatus} 로 진행 상태를 관리한다.
 */
public enum DeliveryType {
    SALE,
    BMT
}
