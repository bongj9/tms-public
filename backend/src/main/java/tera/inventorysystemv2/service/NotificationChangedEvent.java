package tera.inventorysystemv2.service;

/**
 * 알림 생성/변경 초인종 이벤트 — 수신자 userId 만 담는다(내용 없음).
 * NotificationChangeListener(JPA)가 발행하고, NotificationSseBroadcaster 가
 * 커밋 후(AFTER_COMMIT) 그 수신자의 열린 SSE 연결에만 refresh 를 흘린다.
 */
public record NotificationChangedEvent(Long recipientUserId) {}
