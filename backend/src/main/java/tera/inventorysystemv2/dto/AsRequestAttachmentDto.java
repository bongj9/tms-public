package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

public record AsRequestAttachmentDto(
        Long id,
        Long asRequestId,
        String originalFileName,
        String contentType,
        Long fileSize,
        String url,
        LocalDateTime createdAt
) {
}
