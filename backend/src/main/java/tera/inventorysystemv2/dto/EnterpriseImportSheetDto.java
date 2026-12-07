package tera.inventorysystemv2.dto;

import java.util.List;

/** 업로드 원본 엑셀을 표로 보여주기 위한 응답. 행은 업로드 파서가 서버 행으로 본 것만 담는다. */
public record EnterpriseImportSheetDto(
        Long fileId,
        String fileName,
        String sheetName,
        // 1행(병합 그룹명). 병합셀은 첫 칸만 값이 있어 오른쪽으로 이어 채운다.
        List<String> headerGroups,
        // 2행(세부 항목명).
        List<String> headers,
        List<EnterpriseImportSheetRowDto> rows
) {
}
