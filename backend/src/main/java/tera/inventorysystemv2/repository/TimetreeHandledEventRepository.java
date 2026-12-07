package tera.inventorysystemv2.repository;

import java.util.Set;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import tera.inventorysystemv2.domain.TimetreeHandledEvent;

public interface TimetreeHandledEventRepository extends JpaRepository<TimetreeHandledEvent, Long> {

    /** 이미 처리(이슈접수/특이사항없음)된 이벤트인지. markHandled 멱등 판단용. */
    boolean existsByEventUuid(String eventUuid);

    /** 처리 기록된 event_uuid 전체 — getMyPending 제외 집합에 union 한다. */
    @Query("select h.eventUuid from TimetreeHandledEvent h")
    Set<String> findAllEventUuids();
}
