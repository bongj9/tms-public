package tera.inventorysystemv2.dto;

import java.util.List;

/** 기술지원 티켓 요약. status/날짜는 조치들에서 계산한다(OPEN = 진행중 조치가 하나라도 있음). */
public record EnterpriseSupportTicketSummaryDto(
        Long id,
        String title,
        String projectName,
        String status,
        int entryCount,
        int openEntryCount,
        // 조치 날짜(방문일 → 입고일 → 접수일) 기준 yyyy-MM-dd. 조치가 없으면 null.
        String firstDate,
        String lastActivityDate,
        // 연결 서버 시리얼(중복 제거).
        List<String> serials,
        // 연결 서버 납품처(첫 번째).
        String ownerName,
        String createdByName,
        String createdAt,
        // 티켓 도입 이전 기록을 묶은 이관 티켓.
        boolean legacy,
        // 연결 서버 최신 리비전의 국사(locationSite). 중복 제거, 등장 순. 서버 없으면 빈 배열.
        List<String> sites
) {
}
