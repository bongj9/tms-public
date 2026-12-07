package tera.inventorysystemv2.domain;

/**
 * 기술지원 처리 유형.
 *   - INBOUND: 입고지원 — 장비가 본사로 입고되어 처리. 날짜 = inboundAt(입고일)
 *   - FIELD_VISIT: 현장지원 — 엔지니어가 현장을 방문해 처리. 날짜 = visitDate(방문일)
 *   - GENERAL: 일반대응 — 메일·전화·원격접속 등. 날짜 = inboundAt(대응일)
 */
public enum AsServiceType {
    INBOUND,
    FIELD_VISIT,
    GENERAL;

    /** 날짜 칸으로 inboundAt 을 쓰는 유형(입고지원·일반대응). FIELD_VISIT 만 visitDate. */
    public boolean usesInboundAt() {
        return this != FIELD_VISIT;
    }
}
