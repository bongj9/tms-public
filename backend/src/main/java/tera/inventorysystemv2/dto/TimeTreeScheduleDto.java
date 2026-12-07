package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * TimeTree "테라텍" 캘린더 일정 1건 → AS접수 prefill 후보.
 * 프론트 types/inventory.ts 의 TimeTreeScheduleDto 와 거울.
 */
public record TimeTreeScheduleDto(
        String eventUuid,           // TimeTree 이벤트 uuid (AS접수 시 되돌려 보내 처리완료 표시)
        LocalDate date,             // 일정 날짜 (YYYY-MM-DD)
        String rawTitle,            // 원본 제목 전체
        String customerText,        // 파싱된 첫 고객사 후보 원문 (없으면 null)
        Long matchedCustomerId,     // 별칭 정규화 후 Customer 매칭 결과 (없으면 null)
        String matchedCustomerName, // 매칭된 정식 고객사명 (없으면 null)
        String workSummary,         // 작업내용 (제목에서 이름·고객사 제거 후 남은 텍스트)
        List<String> companions     // 동행자(등록자 제외, 제목 내 다른 이름들) 표시용
) {}
