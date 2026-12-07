package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;
import tera.inventorysystemv2.domain.ActivityLog;

/**
 * 활동 기록 응답 DTO(읽기 전용). 프론트 types/inventory.ts 와 거울.
 *
 * <p>actorId/actorName 은 actor 가 없는(비대화형) 기록에서 null 일 수 있다.
 * action 은 {@link tera.inventorysystemv2.domain.ActivityAction} enum 이름 문자열.
 * linkType/linkRef 는 nullable.
 */
public record ActivityLogDto(
        Long id,
        Long actorId,
        String actorName,
        String action,
        String summary,
        String linkType,
        String linkRef,
        LocalDateTime createdAt
) {
    public static ActivityLogDto from(ActivityLog log) {
        return new ActivityLogDto(
                log.getId(),
                log.getActor() != null ? log.getActor().getId() : null,
                log.getActor() != null ? log.getActor().getUserName() : null,
                log.getAction() != null ? log.getAction().name() : null,
                log.getSummary(),
                log.getLinkType(),
                log.getLinkRef(),
                log.getCreatedAt()
        );
    }
}
