package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.CalendarMemoCreateRequest;
import tera.inventorysystemv2.dto.CalendarMemoDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.CalendarMemoService;

/**
 * 캘린더 날짜 메모 API. 조회/생성은 로그인 사용자 전원, 삭제는 작성자 본인 또는 ADMIN(서비스에서 게이팅).
 * 인가는 SecurityConfig 의 anyRequest().authenticated() 를 따른다.
 */
@RestController
@RequestMapping("/api/calendar-memos")
@Tag(name = "캘린더 메모", description = "캘린더 주간 뷰 날짜별 메모 조회/추가/삭제 API")
public class CalendarMemoController {

    private final CalendarMemoService calendarMemoService;

    public CalendarMemoController(CalendarMemoService calendarMemoService) {
        this.calendarMemoService = calendarMemoService;
    }

    @GetMapping
    @Operation(summary = "메모 범위 조회", description = "startDate~endDate(포함) 사이의 날짜 메모를 날짜 오름차순으로 반환합니다.")
    public List<CalendarMemoDto> list(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate) {
        return calendarMemoService.findByRange(startDate, endDate);
    }

    @PostMapping
    @Operation(summary = "메모 추가", description = "현재 로그인 사용자를 작성자로 기록하고 메모를 생성합니다.")
    public CalendarMemoDto create(@Valid @RequestBody CalendarMemoCreateRequest request,
                                  Authentication authentication) {
        return calendarMemoService.create(request, requireUserId(authentication));
    }

    @DeleteMapping("/{id:[0-9]+}")
    @Operation(summary = "메모 삭제", description = "작성자 본인 또는 관리자만 삭제할 수 있습니다(그 외 403).")
    public ResponseEntity<Void> delete(@PathVariable Long id, Authentication authentication) {
        calendarMemoService.delete(id, requireUserId(authentication));
        return ResponseEntity.noContent().build();
    }

    /** 로그인 사용자 id 추출(NotificationController 와 동일 패턴). */
    private Long requireUserId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal.getUserId();
        }
        throw new ResourceNotFoundException("로그인이 필요합니다.");
    }
}
