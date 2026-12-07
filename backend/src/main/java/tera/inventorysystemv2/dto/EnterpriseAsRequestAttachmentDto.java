package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

public record EnterpriseAsRequestAttachmentDto(
        Long id,
        Long asRequestId,
        String originalFileName,
        String contentType,
        Long fileSize,
        String url,
        LocalDateTime createdAt
) {
}
