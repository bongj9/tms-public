package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.AppUserDto;
import tera.inventorysystemv2.dto.ChangePasswordRequest;
import tera.inventorysystemv2.dto.LoginRequestDto;
import tera.inventorysystemv2.dto.LoginResponseDto;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.AuthService;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "Auth", description = "로그인 및 현재 사용자 조회 API")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/login")
    @Operation(summary = "로그인", description = "아이디와 비밀번호로 로그인하여 JWT를 발급합니다.")
    public LoginResponseDto login(@Valid @RequestBody LoginRequestDto request) {
        return authService.login(request);
    }

    @GetMapping("/me")
    @Operation(summary = "현재 사용자", description = "현재 로그인 사용자의 기본 정보를 반환합니다.")
    public AppUserDto me(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof AppUserPrincipal principal)) {
            throw new IllegalArgumentException("로그인 정보가 없습니다.");
        }
        return authService.toDto(principal.getUser());
    }

    @PatchMapping("/password")
    @Operation(summary = "본인 비밀번호 변경",
            description = "로그인 사용자가 현재 비밀번호 확인 후 새 비밀번호로 변경합니다. 대상은 인증 정보로 결정되어 본인만 가능합니다.")
    public void changePassword(@Valid @RequestBody ChangePasswordRequest request, Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof AppUserPrincipal principal)) {
            throw new IllegalArgumentException("로그인 정보가 없습니다.");
        }
        authService.changePassword(principal.getUser().getId(), request.currentPassword(), request.newPassword());
    }
}
