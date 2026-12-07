package tera.inventorysystemv2.controller;

import io.jsonwebtoken.JwtException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tera.inventorysystemv2.dto.DashboardSummaryDto;
import tera.inventorysystemv2.dto.EngineerDashboardSummaryDto;
import tera.inventorysystemv2.security.AppUserDetailsService;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.security.JwtService;
import tera.inventorysystemv2.service.CalendarSseBroadcaster;
import tera.inventorysystemv2.service.DashboardService;

@RestController
@RequestMapping("/api/dashboard")
@Tag(name = "Dashboard", description = "대시보드 요약 API")
public class DashboardController {

    private final DashboardService dashboardService;
    private final CalendarSseBroadcaster calendarSseBroadcaster;
    private final JwtService jwtService;
    private final AppUserDetailsService appUserDetailsService;

    public DashboardController(
            DashboardService dashboardService,
            CalendarSseBroadcaster calendarSseBroadcaster,
            JwtService jwtService,
            AppUserDetailsService appUserDetailsService
    ) {
        this.dashboardService = dashboardService;
        this.calendarSseBroadcaster = calendarSseBroadcaster;
        this.jwtService = jwtService;
        this.appUserDetailsService = appUserDetailsService;
    }

    @GetMapping("/summary")
    @Operation(summary = "대시보드 요약", description = "월별 출고량, 상위 고객사, 최근 납품을 반환합니다.")
    public DashboardSummaryDto summary(
            @RequestParam(required = false) Integer year,
            @RequestParam(defaultValue = "6") int recentLimit,
            @RequestParam(defaultValue = "4") int topCustomerLimit
    ) {
        int targetYear = year != null ? year : LocalDate.now().getYear();
        return dashboardService.getSummary(targetYear, recentLimit, topCustomerLimit);
    }

    @GetMapping("/engineer")
    @Operation(
        summary = "엔지니어 대시보드 요약",
        description = "납품대기 건수 / 기술지원 접수 건수 / BMT 회수 대상 대수 / 납품완료 건수와 " +
                      "지정 월(기본 이번 달)의 납품 일정 목록을 반환합니다."
    )
    public EngineerDashboardSummaryDto engineerSummary(
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) Integer month
    ) {
        LocalDate now = LocalDate.now();
        int targetYear = year != null ? year : now.getYear();
        int targetMonth = month != null ? month : now.getMonthValue();
        return dashboardService.getEngineerSummary(targetYear, targetMonth);
    }

    /**
     * 캘린더 실시간 갱신 SSE 스트림.
     *
     * <p>브라우저 EventSource 는 Authorization 헤더를 못 붙이므로, 이 엔드포인트는 SecurityConfig 에서
     * permitAll 로 열어두고 JWT 를 쿼리파라미터 {@code ?token=<원본 JWT>} 로 받아 여기서 직접 검증한다
     * (검증 로직은 JwtAuthenticationFilter 와 동일: extractLoginId → loadUserByUsername → isTokenValid).
     * 유효하지 않으면 401. 인증만 되면 누구나 구독 허용(캘린더는 팀 공용 데이터).
     *
     * <p>Product 변경이 커밋되면 열린 모든 연결에 {@code refresh} 이벤트가 흘러가고, 프론트는
     * 데이터를 통째로 받지 않고 GET /api/dashboard/engineer 를 다시 호출한다. 20초 하트비트로 유지.
     */
    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(
        summary = "캘린더 실시간 갱신 SSE",
        description = "Product 변경 시 refresh 이벤트를 흘리는 SSE 스트림. JWT 는 ?token= 쿼리파라미터로 검증한다."
    )
    public SseEmitter stream(@RequestParam("token") String token) {
        authenticateOrThrow(token);
        return calendarSseBroadcaster.subscribe();
    }

    /** 쿼리 토큰을 필터와 동일하게 검증한다. 실패 시 401. */
    private void authenticateOrThrow(String token) {
        try {
            String loginId = jwtService.extractLoginId(token);
            AppUserPrincipal principal = (AppUserPrincipal) appUserDetailsService.loadUserByUsername(loginId);
            if (!jwtService.isTokenValid(token, principal)) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "유효하지 않은 토큰입니다.");
            }
        } catch (JwtException | IllegalArgumentException | UsernameNotFoundException e) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "유효하지 않은 토큰입니다.");
        }
    }
}
