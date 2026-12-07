package tera.inventorysystemv2.dto;

import java.util.List;

/** existingSerials: 파일 행 중 이미 등록된(최신) 서버의 일련번호 — 저장하면 그 서버가 엑셀 내용으로 갱신된다. */
public record EnterpriseAssetImportPreviewResponse(
        String fileName,
        int totalRows,
        int validRows,
        List<EnterpriseAssetDto> rows,
        Long importFileId,
        List<String> existingSerials
) {
}
