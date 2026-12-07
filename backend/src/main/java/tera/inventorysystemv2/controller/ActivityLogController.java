package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.domain.ActivityAction;
import tera.inventorysystemv2.dto.ActivityLogDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.security.UserPermissionPolicy;
import tera.inventorysystemv2.service.ActivityLogService;

/**
 * 활동 기록 조회. 인가는 직급 기반 정책
 * {@link UserPermissionPolicy#requireCanViewActivityLog()} (ADMIN 또는 부장급 이상
 * 또는 지명 예외 loginId) 가 강제한다 — role 만으로 판단할 수 없어 SecurityConfig
 * 경로 규칙은 authenticated 까지만 본다.
 */
@RestController
@RequestMapping("/api/activity-logs")
@Tag(name = "활동 기록", description = "핵심 액션 활동 기록 조회 API (ADMIN·부장급 이상)")
public class ActivityLogController {

    private final ActivityLogService activityLogService;

    public ActivityLogController(ActivityLogService activityLogService) {
        this.activityLogService = activityLogService;
    }

    @GetMapping
    @Operation(summary = "활동 기록 최근순 조회",
            description = "핵심 액션 활동 기록을 created_at 내림차순으로 페이징 조회합니다. "
                    + "actorId(행동 주체), from/to(날짜, 포함 구간), action(동작 종류, 복수 지정 가능) "
                    + "은 옵션 필터입니다.")
    public PageResponse<ActivityLogDto> list(
            @RequestParam(required = false) Long actorId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            // 동작 종류 필터. ?action=AS_CREATED&action=AS_DELETED 처럼 반복 지정하거나
            // ?action=AS_CREATED,AS_DELETED 로 콤마 구분해 넘긴다. 생략하면 전체.
            @RequestParam(required = false) List<ActivityAction> action,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        UserPermissionPolicy.requireCanViewActivityLog();
        return activityLogService.search(actorId, from, to, action, page, size);
    }
}
