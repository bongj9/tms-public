package tera.inventorysystemv2.service;

/**
 * 캘린더(엔지니어 대시보드) 화면 갱신을 유발하는 Product 변경 신호.
 *
 * <p>데이터를 싣지 않는 "초인종" 이벤트다. Product 의 영속성 콜백
 * ({@code @PostPersist/@PostUpdate/@PostRemove}) 에서 발행되고,
 * {@link CalendarSseBroadcaster} 가 {@code @TransactionalEventListener(AFTER_COMMIT)}
 * 로 수신해 열린 SSE 연결에 refresh 신호만 흘린다(프론트가 GET /api/dashboard/engineer 재호출).
 *
 * @param reason 디버깅용 발생 사유(예: "created", "updated", "removed"). SSE data 로도 실려나감.
 */
public record CalendarChangedEvent(String reason) {
}
