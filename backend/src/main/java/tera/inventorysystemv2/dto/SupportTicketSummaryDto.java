package tera.inventorysystemv2.dto;

import java.util.List;

/** Teratec 기술지원 케이스 요약. status/날짜는 지원 건에서 계산한다(OPEN = 진행중 건이 하나라도 있음). */
public record SupportTicketSummaryDto(
        Long id,
        String title,
        String status,
        int entryCount,
        int openEntryCount,
        // 지원 날짜(방문일 → 입고일 → 접수일) 기준 yyyy-MM-dd. 건이 없으면 null.
        String firstDate,
        String lastActivityDate,
        // 가장 최근 건의 제품 고객사·사이트. 제품 없는 자유 접수뿐이면 null.
        String customerName,
        String siteName,
        // 연결 제품의 사내 S/N·시스템 시리얼(중복 제거).
        List<String> serials,
        String createdByName,
        String createdAt,
        // 케이스 도입 전 건에 1:1 로 발행한 이관 케이스(V085).
        boolean legacy
) {
}
