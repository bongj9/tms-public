package tera.inventorysystemv2.service;

import java.io.IOException;
import java.util.concurrent.CopyOnWriteArrayList;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 캘린더 실시간 갱신용 SSE 브로드캐스터.
 *
 * <p>연결(=SseEmitter)을 thread-safe 레지스트리에 담고, {@link CalendarChangedEvent} 가
 * 커밋된 뒤 열린 모든 연결에 {@code refresh} 이벤트(초인종)를 흘린다. 데이터는 싣지 않고
 * 프론트가 GET /api/dashboard/engineer 를 다시 호출하게만 한다.
 *
 * <p>하트비트({@code :ping} 코멘트)를 20초마다 보내 프록시 idle timeout 을 막고,
 * 전송 실패(IOException)한 죽은 연결을 정리한다.
 */
@Component
public class CalendarSseBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(CalendarSseBroadcaster.class);

    /** 연결 수명: 넉넉히 1시간. 하트비트로 살아있음을 유지하고, 죽으면 콜백에서 제거된다. */
    private static final long EMITTER_TIMEOUT_MS = 60L * 60L * 1000L;

    private final CopyOnWriteArrayList<SseEmitter> emitters = new CopyOnWriteArrayList<>();

    /** 새 구독자 등록. 컨트롤러가 토큰 검증 후 호출한다. */
    public SseEmitter subscribe() {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        emitter.onCompletion(() -> emitters.remove(emitter));
        emitter.onTimeout(() -> {
            emitters.remove(emitter);
            emitter.complete();
        });
        emitter.onError(e -> emitters.remove(emitter));
        emitters.add(emitter);
        // 연결 직후 초기 핑 — 프록시/클라이언트가 스트림이 열렸음을 즉시 인지.
        try {
            emitter.send(SseEmitter.event().comment("connected"));
        } catch (IOException e) {
            emitters.remove(emitter);
        }
        return emitter;
    }

    /** Product 변경이 커밋된 뒤에만 브로드캐스트(롤백 시 오탐 없음). */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onCalendarChanged(CalendarChangedEvent event) {
        String data = event.reason() != null && !event.reason().isBlank() ? event.reason() : "delivery";
        broadcast("refresh", data);
    }

    /** 20초마다 하트비트 — 프록시 타임아웃 방지 + 죽은 연결 감지/정리. */
    @Scheduled(fixedRate = 20_000L)
    public void heartbeat() {
        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event().comment("ping"));
            } catch (Exception e) {
                emitters.remove(emitter);
            }
        }
    }

    private void broadcast(String eventName, String data) {
        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(data));
            } catch (Exception e) {
                // 전송 실패 = 죽은 연결. 조용히 정리한다(로그는 debug 로만).
                emitters.remove(emitter);
                log.debug("SSE emitter 전송 실패로 제거: {}", e.getMessage());
            }
        }
    }
}
