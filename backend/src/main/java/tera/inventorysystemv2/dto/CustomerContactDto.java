package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

/**
 * 고객사(발주처/고객사) 소속 담당자 DTO. SiteContactDto 와 같은 형태지만 소속이 customer.
 * phoneNumber 는 미상일 수 있어 NotBlank 가 아니다(SiteContact 와 정책이 다름).
 */
public record CustomerContactDto(
        Long id,
        @NotNull Long customerId,
        @NotBlank @Size(max = 100) String contactName,
        @Size(max = 50) String phoneNumber,
        @Size(max = 50) String position,
        @Email @Size(max = 150) String email,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
