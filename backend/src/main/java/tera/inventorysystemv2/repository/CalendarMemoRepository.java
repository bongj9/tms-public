package tera.inventorysystemv2.repository;

import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import tera.inventorysystemv2.domain.CalendarMemo;

public interface CalendarMemoRepository extends JpaRepository<CalendarMemo, Long> {

    /** 주간 뷰 범위 조회 — memo_date 오름차순, 동일 날짜는 생성 오름차순. */
    List<CalendarMemo> findByMemoDateBetweenOrderByMemoDateAscCreatedAtAsc(LocalDate startDate, LocalDate endDate);
}
