package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

public record PartCategoryDefDto(
        Long id,
        @NotBlank
        @Size(max = 30)
        @Pattern(regexp = "^[a-zA-Z][a-zA-Z0-9_]*$",
                message = "code 는 영문/숫자/언더스코어만 허용 (저장 시 소문자로 통일됨, 예: ai_accel)")
        String code,
        @NotBlank @Size(max = 80) String label,
        Integer displayOrder,
        @Size(max = 30) String colorToken,
        boolean cableSubtype,
        LocalDateTime deletedAt,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
