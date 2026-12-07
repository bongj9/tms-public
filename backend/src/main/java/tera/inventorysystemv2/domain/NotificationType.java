package tera.inventorysystemv2.domain;

/**
 * 알림 종류.
 * <p>아래 배정/브로드캐스트 값은 실제 알림으로 DB 저장된다.
 * 납품일 임박(DELIVERY_DUE)·TimeTree 미처리(TIMETREE_AS_PENDING)는 조회 시 실시간 합성하는 가상 종류로
 * 실제 알림 행으로는 저장하지 않는다. 단, 개별 해제(dismiss) 기록을 위한 '해제 표식' 행(isRead=true)으로만
 * notification.type 컬럼(VARCHAR)에 이 값이 들어간다 — 해제 표식은 안읽음 목록/카운트에 잡히지 않는다.
 */
public enum NotificationType {
    /** 납품 담당자(deliveredByUser)로 지정되어 '납품중'으로 전이된 순간, 그 담당자에게. */
    DELIVERY_ASSIGNED,
    /** A/S 접수(또는 담당자 변경)로 주/추가 담당자가 된 직원에게. */
    AS_ASSIGNED,
    /** 이슈 접수(또는 담당자 변경)로 주/추가 담당자가 된 직원에게. */
    ISSUE_ASSIGNED,
    /** A/S 신규 접수 시 상급자(부장/상무)에게 브로드캐스트. */
    AS_CREATED,
    /** 이슈 신규 등록 시 상급자(부장/상무)에게 브로드캐스트. */
    ISSUE_CREATED,
    /** A/S 상태 변경(예: 접수→완료) 시 상급자(부장/상무)에게 브로드캐스트. */
    AS_STATUS_CHANGED,
    /** 이슈 상태 변경(예: 활성→해결) 시 상급자(부장/상무)에게 브로드캐스트. */
    ISSUE_STATUS_CHANGED,
    /** 합성 전용(해제 표식으로만 영속): 납품일 임박. */
    DELIVERY_DUE,
    /** 합성 전용(해제 표식으로만 영속): TimeTree AS·기술지원 접수 필요. */
    TIMETREE_AS_PENDING
}
