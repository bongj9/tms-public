package tera.inventorysystemv2.domain;

/**
 * 활동 기록(ActivityLog) 액션 종류 — ADMIN 활동 기록 화면에서 "핵심 액션"만 남긴다.
 *
 * <p>알림({@link NotificationType})이 "누구에게 알릴까"의 관점이라면, 이 enum 은
 * "무슨 일이 있었나"의 감사(audit) 관점이다. 발행 지점은 기존 알림 발행 지점과 겹친다.
 * VARCHAR 컬럼(activity_action)에 문자열로 저장되므로 값 추가에 스키마 변경은 불필요하다.
 */
public enum ActivityAction {
    /** 제품(납품건) 등록. */
    PRODUCT_CREATED,
    /** 제품 삭제(soft delete = status CANCELED 전환). */
    PRODUCT_CANCELED,
    /** 제품 납품완료(DELIVERED 전이). */
    PRODUCT_DELIVERED,
    /** 납품 담당자 배정(deliveredByUser 지정). */
    DELIVERY_ASSIGNED,
    /** A/S 신규 접수. */
    AS_CREATED,
    /** A/S 상태 변경. */
    AS_STATUS_CHANGED,
    /** A/S 삭제. */
    AS_DELETED,
    /** 이슈 신규 등록. */
    ISSUE_CREATED,
    /** 이슈 상태 변경. */
    ISSUE_STATUS_CHANGED,
    /** 이슈 삭제. */
    ISSUE_DELETED
}
