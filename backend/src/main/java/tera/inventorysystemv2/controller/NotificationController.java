package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.BroadcastRefDto;
import tera.inventorysystemv2.dto.NotificationDismissRequest;
import tera.inventorysystemv2.dto.NotificationDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.NotificationService;

/**
 * 알림(종 아이콘) API. 모두 로그인 사용자 본인의 알림만 다룬다(인가: authenticated, SecurityConfig 의 anyRequest).
 * 영속 알림(DELIVERY_ASSIGNED / AS_ASSIGNED)과 조회 시 합성되는 DELIVERY_DUE 를 함께 반환한다.
 */
@RestController
@RequestMapping("/api/notifications")
@Tag(name = "알림", description = "사용자 알림(종 아이콘) 조회/읽음 API")
public class NotificationController {

    private final NotificationService notificationService;
    private final tera.inventorysystemv2.service.NotificationSseBroadcaster notificationSseBroadcaster;
    private final tera.inventorysystemv2.security.JwtService jwtService;
    private final tera.inventorysystemv2.security.AppUserDetailsService appUserDetailsService;

    public NotificationController(
            NotificationService notificationService,
            tera.inventorysystemv2.service.NotificationSseBroadcaster notificationSseBroadcaster,
            tera.inventorysystemv2.security.JwtService jwtService,
            tera.inventorysystemv2.security.AppUserDetailsService appUserDetailsService) {
        this.notificationService = notificationService;
        this.notificationSseBroadcaster = notificationSseBroadcaster;
        this.jwtService = jwtService;
        this.appUserDetailsService = appUserDetailsService;
    }

    /**
     * 알림 실시간 SSE 스트림. EventSource 는 Authorization 헤더를 못 붙여 대시보드 스트림과 동일하게
     * SecurityConfig permitAll + {@code ?token=} 쿼리파라미터 직접 검증. 검증된 본인 연결만 등록되어
     * 자기 알림 초인종만 받는다.
     */
    @GetMapping(value = "/stream", produces = org.springframework.http.MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "알림 실시간 SSE",
            description = "내 알림이 생기면 refresh 이벤트를 흘리는 SSE 스트림. JWT 는 ?token= 쿼리파라미터로 검증한다.")
    public org.springframework.web.servlet.mvc.method.annotation.SseEmitter stream(
            @RequestParam("token") String token) {
        try {
            String loginId = jwtService.extractLoginId(token);
            AppUserPrincipal principal =
                    (AppUserPrincipal) appUserDetailsService.loadUserByUsername(loginId);
            if (!jwtService.isTokenValid(token, principal)) {
                throw new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.UNAUTHORIZED, "유효하지 않은 토큰입니다.");
            }
            return notificationSseBroadcaster.subscribe(principal.getUserId());
        } catch (io.jsonwebtoken.JwtException | IllegalArgumentException
                | org.springframework.security.core.userdetails.UsernameNotFoundException e) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.UNAUTHORIZED, "유효하지 않은 토큰입니다.");
        }
    }

    @GetMapping
    @Operation(summary = "내 알림 목록", description = "영속 알림(최근) + 납품일 임박(오늘/내일) 합성 알림을 최신순으로 반환합니다.")
    public List<NotificationDto> getMyNotifications(Authentication authentication) {
        return notificationService.getMyNotifications(requireUserId(authentication));
    }

    @GetMapping("/unread-count")
    @Operation(summary = "안읽음 알림 수", description = "배지 표시용. 안읽음 영속 알림 + 납품 임박 건수.")
    public Map<String, Long> unreadCount(Authentication authentication) {
        return Map.of("count", notificationService.unreadCount(requireUserId(authentication)));
    }

    @GetMapping("/unread-count-by-tab")
    @Operation(summary = "탭별 안읽음 알림 수",
            description = "탭 라벨 배지용. 상급자 브로드캐스트 알림을 탭(as_management/issue_management)별로 집계합니다.")
    public Map<String, Long> unreadCountByTab(Authentication authentication) {
        return notificationService.unreadCountByTab(requireUserId(authentication));
    }

    @GetMapping("/unread-count-by-actor")
    @Operation(summary = "직원(등록자)별 안읽음 신규건수",
            description = "부장/상무 직원 드롭다운의 이름 옆 배지용. 이번 주 안읽음 브로드캐스트를 actor(등록자)별로 집계합니다. 응답 키는 actorUserId.")
    public Map<Long, Long> unreadCountByActor(Authentication authentication) {
        return notificationService.unreadCountByActor(requireUserId(authentication));
    }

    @GetMapping("/unread-broadcast-refs")
    @Operation(summary = "이번 주 미확인 브로드캐스트 참조 목록",
            description = "로스터 항목별 점(●)/카운트용. 이번 주 안읽음 브로드캐스트의 {linkType, linkRef, actorId} 목록을 반환합니다.")
    public List<BroadcastRefDto> unreadBroadcastRefs(Authentication authentication) {
        return notificationService.unreadBroadcastRefs(requireUserId(authentication));
    }

    @PostMapping("/{id:[0-9]+}/read")
    @Operation(summary = "알림 단건 읽음", description = "본인 알림만 읽음 처리됩니다(합성 DELIVERY_DUE 는 id 가 없어 대상 아님).")
    public ResponseEntity<Void> markRead(@PathVariable Long id, Authentication authentication) {
        notificationService.markRead(id, requireUserId(authentication));
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/read-all")
    @Operation(summary = "알림 전체 읽음", description = "본인의 안읽음 영속 알림을 모두 읽음 처리합니다.")
    public ResponseEntity<Void> markAllRead(Authentication authentication) {
        notificationService.markAllRead(requireUserId(authentication));
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/dismiss")
    @Operation(summary = "합성 알림 개별 해제",
            description = "id 없는 합성 알림(DELIVERY_DUE/TIMETREE_AS_PENDING)을 개별로 해제해 목록/배지에서 제외합니다. 멱등.")
    public ResponseEntity<Void> dismiss(
            @RequestBody NotificationDismissRequest request, Authentication authentication) {
        notificationService.dismissSynthetic(
                requireUserId(authentication), request.type(), request.linkRef());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/read-all-by-tab")
    @Operation(summary = "탭 단위 알림 읽음", description = "탭(linkType=as_management/issue_management) 진입 시 그 탭 소관 브로드캐스트 알림만 읽음 처리합니다.")
    public ResponseEntity<Void> markReadByTab(
            @RequestParam String linkType, Authentication authentication) {
        notificationService.markReadByTab(requireUserId(authentication), linkType);
        return ResponseEntity.noContent().build();
    }

    /** 로그인 사용자 id 추출. 비로그인이면 401 대신 안내(다른 컨트롤러와 동일 패턴). */
    private Long requireUserId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal.getUserId();
        }
        throw new ResourceNotFoundException("로그인이 필요합니다.");
    }
}
