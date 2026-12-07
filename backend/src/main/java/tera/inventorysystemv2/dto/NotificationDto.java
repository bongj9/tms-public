package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

/**
 * 알림 응답 DTO(프론트 종 아이콘 UI 와 거울).
 * <p>영속 알림(DELIVERY_ASSIGNED / AS_ASSIGNED)과 조회 시 합성되는 DELIVERY_DUE 를 같은 모양으로 반환한다.
 *
 * @param id        영속 알림은 PK, 합성 DELIVERY_DUE 는 null(읽음 처리 불가 → 프론트는 id==null 이면 읽음 버튼 숨김).
 * @param type      'DELIVERY_ASSIGNED' | 'AS_ASSIGNED' | 'DELIVERY_DUE'
 * @param title     한 줄 제목(예: "납품이 배정됐습니다")
 * @param message   본문(예: "가람정보기술 · TS-2400 12대")
 * @param linkType  이동 힌트('my_tasks' 등). nullable.
 * @param linkRef   이동 참조키(productId/asId/groupKey 문자열). nullable.
 * @param isRead    읽음 여부. 합성 DELIVERY_DUE 는 항상 false(영속 안 함).
 * @param createdAt 생성/기준 시각. 정렬 키(desc).
 */
public record NotificationDto(
        Long id,
        String type,
        String title,
        String message,
        String linkType,
        String linkRef,
        boolean isRead,
        LocalDateTime createdAt
) {
}
