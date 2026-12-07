package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

public record SiteDto(
        Long id,
        @NotNull Long customerId,
        @Size(max = 150) String customerName,
        @NotBlank @Size(max = 150) String siteName,
        @Size(max = 100) String region,
        @Size(max = 300) String address,
        String memo,
        Boolean active,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
