package tera.inventorysystemv2.service;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 알림 실시간 갱신용 SSE 브로드캐스터 — CalendarSseBroadcaster 와 같은 초인종 방식이되,
 * 알림은 개인 데이터라 전체 브로드캐스트가 아니라 {@code userId → 연결 목록} 으로
 * 수신자 본인 연결에만 refresh 를 보낸다. 데이터는 싣지 않고 프론트가 unread-count 를 재조회한다.
 */
@Component
public class NotificationSseBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(NotificationSseBroadcaster.class);

    /** 연결 수명 1시간 — 하트비트로 유지, 죽으면 콜백에서 제거(캘린더 SSE 와 동일). */
    private static final long EMITTER_TIMEOUT_MS = 60L * 60L * 1000L;

    private final Map<Long, CopyOnWriteArrayList<SseEmitter>> emittersByUser = new ConcurrentHashMap<>();

    /** 새 구독자 등록 — 컨트롤러가 토큰 검증 후 본인 userId 로 호출한다. */
    public SseEmitter subscribe(Long userId) {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        CopyOnWriteArrayList<SseEmitter> list =
                emittersByUser.computeIfAbsent(userId, k -> new CopyOnWriteArrayList<>());
        Runnable remove = () -> list.remove(emitter);
        emitter.onCompletion(remove);
        emitter.onTimeout(() -> {
            remove.run();
            emitter.complete();
        });
        emitter.onError(e -> remove.run());
        list.add(emitter);
        try {
            emitter.send(SseEmitter.event().comment("connected"));
        } catch (IOException e) {
            remove.run();
        }
        return emitter;
    }

    /** 알림 저장이 커밋된 뒤에만 해당 수신자의 연결로 초인종(롤백 시 오탐 없음). */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onNotificationChanged(NotificationChangedEvent event) {
        List<SseEmitter> targets = emittersByUser.get(event.recipientUserId());
        if (targets == null) return;
        for (SseEmitter emitter : targets) {
            try {
                emitter.send(SseEmitter.event().name("refresh").data("notification"));
            } catch (Exception e) {
                targets.remove(emitter);
                log.debug("알림 SSE emitter 전송 실패로 제거: {}", e.getMessage());
            }
        }
    }

    /** 20초마다 하트비트 — 프록시 타임아웃 방지 + 죽은 연결 정리. */
    @Scheduled(fixedRate = 20_000L)
    public void heartbeat() {
        for (CopyOnWriteArrayList<SseEmitter> list : emittersByUser.values()) {
            for (SseEmitter emitter : list) {
                try {
                    emitter.send(SseEmitter.event().comment("ping"));
                } catch (Exception e) {
                    list.remove(emitter);
                }
            }
        }
    }
}
