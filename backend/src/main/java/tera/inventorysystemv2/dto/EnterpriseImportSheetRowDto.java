package tera.inventorysystemv2.dto;

import java.util.List;

/** rowNumber 는 엑셀 행 번호(1부터). 빈 칸은 빈 문자열. */
public record EnterpriseImportSheetRowDto(int rowNumber, String serialNumber, List<String> cells) {
}
