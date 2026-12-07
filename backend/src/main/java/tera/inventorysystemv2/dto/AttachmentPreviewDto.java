package tera.inventorysystemv2.dto;

import java.util.List;

/**
 * 첨부 문서를 새 탭에서 "바로 보기" 할 때 쓰는 텍스트 표현.
 *  - kind=SHEET: 엑셀 — 시트마다 행×열 문자열 (sheets)
 *  - kind=TEXT : 워드·PPT — 블록(문서 본문 / 슬라이드)마다 줄 목록 (blocks)
 *  - kind=UNSUPPORTED: 구형 doc/ppt 등 — 화면은 다운로드만 안내
 * 사진·PDF 는 이 API 를 쓰지 않고 /content 를 브라우저가 직접 그린다.
 */
public record AttachmentPreviewDto(
        String kind,
        String fileName,
        List<Sheet> sheets,
        List<Block> blocks,
        boolean truncated
) {
    public record Sheet(String name, List<List<String>> rows) {}
    public record Block(String title, List<String> lines) {}
}
