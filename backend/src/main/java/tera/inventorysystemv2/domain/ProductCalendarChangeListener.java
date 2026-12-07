package tera.inventorysystemv2.domain;

import jakarta.persistence.PostPersist;
import jakarta.persistence.PostRemove;
import jakarta.persistence.PostUpdate;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.ApplicationEventPublisherAware;
import org.springframework.stereotype.Component;
import tera.inventorysystemv2.service.CalendarChangedEvent;

/**
 * Product 가 저장/수정/삭제될 때마다 캘린더 갱신 초인종({@link CalendarChangedEvent})을 발행하는
 * JPA 엔티티 리스너. 캘린더에 영향을 주는 모든 Product 쓰기 경로가 결국
 * {@code productRepository.save*} / {@code deleteById} 를 거치므로, 서비스 메서드마다
 * publish 를 흩뿌리는 대신 여기 한 곳에서 잡는다 — 지금 있는 15개 mutation 메서드는 물론
 * 앞으로 추가될 경로도 자동 포함되어 "발행 누락" 이 구조적으로 불가능하다.
 *
 * <p>콜백은 트랜잭션 flush 중(커밋 전)에 돈다. 이벤트는 트랜잭션이 활성일 때 발행되므로
 * {@code @TransactionalEventListener(AFTER_COMMIT)} 수신자가 커밋 성공 후에만 실제 브로드캐스트한다
 * (롤백 시 오탐 없음).
 *
 * <p>ponytail: JPA 는 리스너를 자체 no-arg 인스턴스로 만들 수 있어 Spring 주입이 보장되지 않는다.
 * 그래서 {@code static} 퍼블리셔를 {@link ApplicationEventPublisherAware} 로 부팅 시 1회 채우고,
 * JPA 가 만든 인스턴스는 그 static 참조를 공유한다. 엔티티 리스너가 Spring 빈을 쓰는 정석 패턴.
 */
@Component
public class ProductCalendarChangeListener implements ApplicationEventPublisherAware {

    private static volatile ApplicationEventPublisher publisher;

    @Override
    public void setApplicationEventPublisher(ApplicationEventPublisher applicationEventPublisher) {
        publisher = applicationEventPublisher;
    }

    @PostPersist
    public void onPersist(Product product) {
        publish("created");
    }

    @PostUpdate
    public void onUpdate(Product product) {
        publish("updated");
    }

    @PostRemove
    public void onRemove(Product product) {
        publish("removed");
    }

    private static void publish(String reason) {
        ApplicationEventPublisher p = publisher;
        if (p != null) {
            p.publishEvent(new CalendarChangedEvent(reason));
        }
    }
}
