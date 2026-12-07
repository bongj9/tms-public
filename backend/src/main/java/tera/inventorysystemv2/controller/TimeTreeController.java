package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.dto.TimeTreeScheduleDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.TimeTreeService;

@RestController
@RequestMapping("/api/timetree")
@Tag(name = "TimeTree 연동", description = "TimeTree 캘린더 → 기술지원 접수 prefill 조회 API")
public class TimeTreeController {

    private final TimeTreeService timeTreeService;
    private final AppUserRepository appUserRepository;

    public TimeTreeController(TimeTreeService timeTreeService, AppUserRepository appUserRepository) {
        this.timeTreeService = timeTreeService;
        this.appUserRepository = appUserRepository;
    }

    @GetMapping("/my-pending")
    @Operation(summary = "내 미처리 TimeTree 일정 조회",
            description = "현재 사용자(userName) 기준, 최근 14일(오늘 포함, 미래 제외) 중 아직 기술지원 접수되지 않은 업무 일정을 반환합니다.")
    public List<TimeTreeScheduleDto> getMyPending(Authentication authentication) {
        Long userId = resolveCurrentUserId(authentication);
        if (userId == null) throw new ResourceNotFoundException("로그인이 필요합니다.");
        AppUser user = appUserRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("로그인이 필요합니다."));
        return timeTreeService.getMyPending(user.getUserName());
    }

    @PostMapping("/dismiss")
    @Operation(summary = "TimeTree 일정 '특이사항 없음' 처리",
            description = "기술지원도 이슈도 아닌 방문을 처리완료로 기록(handled_type=NONE)해 출장 보고 목록·알림에서 제외합니다.")
    public ResponseEntity<Void> dismiss(@RequestBody DismissRequest request, Authentication authentication) {
        Long userId = resolveCurrentUserId(authentication);
        if (userId == null) throw new ResourceNotFoundException("로그인이 필요합니다.");
        AppUser user = appUserRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("로그인이 필요합니다."));
        timeTreeService.markHandled(request.eventUuid(), userId, "NONE");
        timeTreeService.evictPending(user.getUserName());
        return ResponseEntity.noContent().build();
    }

    /** POST /api/timetree/dismiss 요청 바디 — 처리할 이벤트 uuid. */
    public record DismissRequest(String eventUuid) {}

    private Long resolveCurrentUserId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal.getUserId();
        }
        return null;
    }
}
