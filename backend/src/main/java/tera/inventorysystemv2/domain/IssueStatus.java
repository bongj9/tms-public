package tera.inventorysystemv2.domain;

/**
 * 이슈 처리 상태(A안: 제품 특이사항 메모형, 2단계).
 *   - OPEN: 활성(접수/미해결)
 *   - DONE: 해결
 * enum 이름(OPEN/DONE)은 유지하고 표시 라벨만 활성/해결로 둔다(리스크 최소화).
 * DONE 으로 전환되는 순간 서비스에서 resolvedAt 을 기록하고, OPEN 으로 되돌리면 resolvedAt=null.
 */
public enum IssueStatus {
    OPEN,
    DONE
}
