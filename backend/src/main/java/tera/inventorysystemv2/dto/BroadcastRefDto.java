package tera.inventorysystemv2.dto;

/**
 * 이번 주 안읽음 브로드캐스트 알림 참조. 로스터에서 미확인 항목 점(●)/actor 카운트 산출용.
 *
 * @param linkType 탭 소관('as_management' | 'issue_management')
 * @param linkRef  참조 대상 id 문자열(asId | issueId). nullable.
 * @param actorId  등록자(그 일을 한 사람) userId.
 */
public record BroadcastRefDto(String linkType, String linkRef, Long actorId) {
}
