package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

/**
 * TimeTree "출장 보고" 처리 기록 — 일정을 이슈접수/특이사항없음으로 처리하면 한 행씩 누적한다.
 *
 * <p>getMyPending 제외 집합 = {@code as_request.timetree_event_uuid} ∪ 이 테이블의 event_uuid.
 * event_uuid 는 UNIQUE 라 같은 일정을 중복 처리해도 한 번만 기록된다(멱등).
 *
 * <p>fk_user_id 는 처리한 사용자 추적용(FK 제약 없음). handled_type 은 'ISSUE' | 'NONE'(특이사항없음).
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "timetree_handled_event")
public class TimetreeHandledEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "event_uuid", nullable = false, length = 64)
    private String eventUuid;

    @Column(name = "fk_user_id")
    private Long userId;

    @Column(name = "handled_type", nullable = false, length = 20)
    private String handledType;

    @CreationTimestamp
    @Column(name = "handled_at", nullable = false, updatable = false)
    private LocalDateTime handledAt;
}
