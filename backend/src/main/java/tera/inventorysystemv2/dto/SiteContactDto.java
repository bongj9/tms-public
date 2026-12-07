package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

public record SiteContactDto(
        Long id,
        @NotNull Long siteId,
        @NotBlank @Size(max = 100) String contactName,
        @NotBlank @Size(max = 50)  String phoneNumber,
        @Size(max = 50) String position,
        @Pattern(regexp = "^[YN]$") String isPrimary,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
