package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

public record IssueRequestAttachmentDto(
        Long id,
        Long issueRequestId,
        String originalFileName,
        String contentType,
        Long fileSize,
        String url,
        LocalDateTime createdAt
) {
}
