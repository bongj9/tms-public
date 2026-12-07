package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.LoginLogDto;
import tera.inventorysystemv2.dto.LoginUserSummaryDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.service.LoginLogService;

/**
 * 로그인 이력 조회(로그인한 전체 사용자).
 * 경로가 /api/admin/** 가 아니라 SecurityConfig 의 .anyRequest().authenticated() 에 포섭되어
 * 역할 무관 인증 사용자라면 누구나 조회할 수 있다(읽기 전용, 비밀번호 등 민감정보 미포함).
 */
@RestController
@RequestMapping("/api/login-logs")
@Tag(name = "로그인 이력", description = "성공 로그인 이력 조회 API (인증 사용자 전체)")
public class LoginLogController {

    private final LoginLogService loginLogService;

    public LoginLogController(LoginLogService loginLogService) {
        this.loginLogService = loginLogService;
    }

    @GetMapping
    @Operation(summary = "로그인 이력 최근순 조회",
            description = "성공한 로그인 이력을 login_at 내림차순으로 페이징 조회합니다. "
                    + "userId 가 주어지면 해당 사용자 이력만, 없으면 전체 이력을 반환합니다.")
    public PageResponse<LoginLogDto> list(
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return loginLogService.findRecent(userId, page, size);
    }

    @GetMapping("/users")
    @Operation(summary = "사용자별 마지막 로그인 요약",
            description = "전체 사용자 기준으로 마지막 로그인 시각과 로그인 횟수를 집계해 반환합니다. "
                    + "미로그인 사용자도 포함되며(lastLoginAt=null, loginCount=0), "
                    + "마지막 로그인 내림차순(미로그인은 맨 아래)·동률 시 userName 오름차순으로 정렬됩니다.")
    public List<LoginUserSummaryDto> users() {
        return loginLogService.findUserSummaries();
    }
}
