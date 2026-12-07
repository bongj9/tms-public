package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

public record EnterpriseAssetRevisionLogDto(
        Long id,
        Long assetId,
        Long originId,
        Integer revisionId,
        String actionType,
        Long changedByUserId,
        String changedByUserName,
        String changeSummary,
        LocalDateTime createdAt
) {
}
