package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.domain.UserStatus;

public record AppUserDto(
        Long id,
        @NotBlank @Size(max = 100) String loginId,
        @Size(max = 120) String password,
        @NotBlank @Size(max = 100) String userName,
        @Size(max = 100) String jobTitle,
        UserRole role,
        @Size(max = 20) String initialCode,
        UserStatus status,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
