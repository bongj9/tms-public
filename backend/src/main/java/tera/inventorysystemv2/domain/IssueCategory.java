package tera.inventorysystemv2.domain;

/**
 * 이슈 분류(선택). 미지정(null) 허용.
 *   - HARDWARE: 하드웨어
 *   - SOFTWARE: 소프트웨어
 *   - BIOS: BIOS
 *   - NETWORK: 네트워크
 *   - ETC: 기타
 * A/S 에는 없던 이슈 전용 분류 축이다.
 */
public enum IssueCategory {
    HARDWARE,
    SOFTWARE,
    BIOS,
    NETWORK,
    ETC
}
