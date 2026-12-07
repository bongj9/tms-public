package tera.inventorysystemv2.dto;

/**
 * 합성 알림 개별 해제 요청. 프론트 종 아이콘에서 합성 알림(id 없음) 클릭 시 호출.
 *
 * @param type    합성 알림 종류 문자열('DELIVERY_DUE' | 'TIMETREE_AS_PENDING').
 * @param linkRef 해제 대상 안정 키(DELIVERY_DUE=대표 productId, TIMETREE_AS_PENDING=TimeTree eventUuid).
 */
public record NotificationDismissRequest(
        String type,
        String linkRef
) {
}
