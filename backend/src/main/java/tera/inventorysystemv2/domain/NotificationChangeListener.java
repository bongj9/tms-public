package tera.inventorysystemv2.domain;

import jakarta.persistence.PostPersist;
import jakarta.persistence.PostUpdate;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.ApplicationEventPublisherAware;
import org.springframework.stereotype.Component;
import tera.inventorysystemv2.service.NotificationChangedEvent;

/**
 * Notification 이 저장/수정될 때마다 수신자에게 실시간 초인종({@link NotificationChangedEvent})을
 * 발행하는 JPA 엔티티 리스너. 알림 생성 경로가 여러 서비스 메서드에 흩어져 있어도 결국
 * {@code notificationRepository.save*} 를 거치므로 여기 한 곳에서 잡는다 — 발행 누락이 구조적으로 불가능.
 * (ProductCalendarChangeListener 와 동일 패턴. JPQL 벌크 UPDATE(탭 읽음처리 등)는 엔티티 콜백을
 * 안 타지만, 그 경로는 본인 조작이라 화면이 이미 로컬로 갱신돼 있어 실시간 신호가 필요 없다.)
 *
 * <p>ponytail: JPA 는 리스너를 자체 no-arg 인스턴스로 만들 수 있어 Spring 주입이 보장되지 않는다.
 * static 퍼블리셔를 부팅 시 1회 채우는 정석 패턴을 그대로 쓴다.
 */
@Component
public class NotificationChangeListener implements ApplicationEventPublisherAware {

    private static volatile ApplicationEventPublisher publisher;

    @Override
    public void setApplicationEventPublisher(ApplicationEventPublisher applicationEventPublisher) {
        publisher = applicationEventPublisher;
    }

    @PostPersist
    public void onPersist(Notification notification) {
        publish(notification);
    }

    /** 읽음 처리(단건 save 경로) 등 — 같은 사용자의 다른 세션 배지도 즉시 동기화된다. */
    @PostUpdate
    public void onUpdate(Notification notification) {
        publish(notification);
    }

    private static void publish(Notification notification) {
        ApplicationEventPublisher p = publisher;
        AppUser recipient = notification.getRecipient();
        if (p != null && recipient != null && recipient.getId() != null) {
            p.publishEvent(new NotificationChangedEvent(recipient.getId()));
        }
    }
}
