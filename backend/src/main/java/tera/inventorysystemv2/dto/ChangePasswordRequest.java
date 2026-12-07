package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 본인 비밀번호 변경 요청. 로그인 사용자가 현재 비밀번호를 확인받은 뒤 새 비밀번호로 바꾼다.
 * 대상 사용자는 요청 본문이 아니라 인증 정보(Authentication)에서 결정되므로 남의 계정은 바꿀 수 없다.
 */
public record ChangePasswordRequest(
        @NotBlank(message = "현재 비밀번호를 입력하세요.") String currentPassword,
        @NotBlank(message = "새 비밀번호를 입력하세요.")
        @Size(min = 4, max = 100, message = "새 비밀번호는 4자 이상이어야 합니다.") String newPassword
) {
}
