package tera.inventorysystemv2.dto;

import java.util.List;

public record EnterpriseAssetImportCommitRequest(
        String fileName,
        List<EnterpriseAssetDto> rows,
        Long importFileId
) {
}
