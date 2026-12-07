package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.util.List;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.CalendarMemo;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.dto.CalendarMemoCreateRequest;
import tera.inventorysystemv2.dto.CalendarMemoDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CalendarMemoRepository;

/**
 * 캘린더 날짜 메모 서비스. 주간 뷰 범위 조회 / 생성(작성자 자동 기록) / 삭제(작성자 본인 또는 ADMIN).
 */
@Service
public class CalendarMemoService {

    private final CalendarMemoRepository calendarMemoRepository;
    private final AppUserRepository appUserRepository;

    public CalendarMemoService(CalendarMemoRepository calendarMemoRepository,
                               AppUserRepository appUserRepository) {
        this.calendarMemoRepository = calendarMemoRepository;
        this.appUserRepository = appUserRepository;
    }

    /** 날짜 범위(주간) 조회. */
    @Transactional(readOnly = true)
    public List<CalendarMemoDto> findByRange(LocalDate startDate, LocalDate endDate) {
        return calendarMemoRepository
                .findByMemoDateBetweenOrderByMemoDateAscCreatedAtAsc(startDate, endDate)
                .stream()
                .map(CalendarMemoDto::from)
                .toList();
    }

    /** 생성 — 작성자는 현재 로그인 사용자로 자동 세팅. */
    @Transactional
    public CalendarMemoDto create(CalendarMemoCreateRequest request, Long currentUserId) {
        AppUser author = appUserRepository.findById(currentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("AppUser", currentUserId));
        CalendarMemo memo = new CalendarMemo();
        memo.setMemoDate(request.memoDate());
        memo.setContent(request.content());
        memo.setAuthor(author);
        return CalendarMemoDto.from(calendarMemoRepository.save(memo));
    }

    /** 삭제 — 작성자 본인 또는 ADMIN 만 가능. 그 외 403. */
    @Transactional
    public void delete(Long id, Long currentUserId) {
        CalendarMemo memo = calendarMemoRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("CalendarMemo", id));
        AppUser current = appUserRepository.findById(currentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("AppUser", currentUserId));
        boolean isAuthor = memo.getAuthor() != null
                && memo.getAuthor().getId().equals(currentUserId);
        if (!isAuthor && current.getRole() != UserRole.ADMIN) {
            throw new AccessDeniedException("메모는 작성자 본인 또는 관리자만 삭제할 수 있습니다.");
        }
        calendarMemoRepository.delete(memo);
    }
}
