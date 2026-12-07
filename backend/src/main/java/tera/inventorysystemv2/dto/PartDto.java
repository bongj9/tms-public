package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

public record PartDto(
        Long id,
        @NotBlank @Size(max = 30) String category,
        @Size(max = 100) String partCode,
        @NotBlank @Size(max = 150) String partName,
        String manufacturer,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
