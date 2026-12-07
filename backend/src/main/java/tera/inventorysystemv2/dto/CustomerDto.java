package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

public record CustomerDto(
        Long id,
        @Size(max = 20) String customerCode,
        @Size(max = 50) String industryCategory,
        @Size(max = 50) String facilityCategory,
        @NotBlank @Size(max = 150) String customerName,
        // 고객사별 우리측 영업담당자(등록 직원). nullable. 요청 시 salesOwnerId 만 의미 있고,
        // salesOwnerName 은 응답 전용(서버가 AppUser 에서 조회). 미지정이면 둘 다 null.
        Long salesOwnerId,
        String salesOwnerName,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
