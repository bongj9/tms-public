package tera.inventorysystemv2.util;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFShape;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTextShape;
import org.apache.poi.xwpf.usermodel.IBodyElement;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;
import tera.inventorysystemv2.dto.AttachmentPreviewDto;

/**
 * 엑셀·워드·PPT 첨부를 "바로 보기" 용 텍스트로 뽑는다. 서식·그림은 버리고 글자만.
 *
 * ponytail: 한 파일당 행 2,000 / 줄 5,000 까지만 담고 truncated 로 알린다.
 *  첨부는 10MB 제한이라 그 안에서 충분하고, 더 보려면 [다운로드] 가 있다.
 *  구형 .doc/.ppt 는 poi-scratchpad 가 없어 UNSUPPORTED — 필요해지면 의존성 추가 후 HWPF/HSLF 분기.
 */
public final class OfficePreviewExtractor {

    private OfficePreviewExtractor() {}

    static final int MAX_ROWS = 2_000;
    static final int MAX_LINES = 5_000;

    public static AttachmentPreviewDto extract(InputStream in, String fileName) {
        String ext = AttachmentFileValidator.extensionOf(fileName);
        try {
            return switch (ext) {
                case "xlsx", "xls" -> sheets(in, fileName);
                case "docx" -> docx(in, fileName);
                case "pptx" -> pptx(in, fileName);
                default -> new AttachmentPreviewDto("UNSUPPORTED", fileName, List.of(), List.of(), false);
            };
        } catch (IOException | RuntimeException e) {
            throw new IllegalArgumentException("파일을 읽지 못했습니다. 손상됐거나 지원하지 않는 형식입니다: " + e.getMessage());
        }
    }

    private static AttachmentPreviewDto sheets(InputStream in, String fileName) throws IOException {
        DataFormatter fmt = new DataFormatter();
        List<AttachmentPreviewDto.Sheet> sheets = new ArrayList<>();
        boolean truncated = false;
        try (Workbook wb = WorkbookFactory.create(in)) {
            for (Sheet sheet : wb) {
                List<List<String>> rows = new ArrayList<>();
                int last = sheet.getLastRowNum();
                if (last + 1 > MAX_ROWS) { last = MAX_ROWS - 1; truncated = true; }
                int width = 0;
                for (int r = 0; r <= last; r++) {
                    Row row = sheet.getRow(r);
                    List<String> cells = new ArrayList<>();
                    if (row != null) {
                        for (int c = 0; c < row.getLastCellNum(); c++) {
                            Cell cell = row.getCell(c);
                            cells.add(cell == null ? "" : fmt.formatCellValue(cell));
                        }
                    }
                    // 끝쪽 빈 칸은 잘라 폭을 줄인다
                    while (!cells.isEmpty() && cells.get(cells.size() - 1).isBlank()) cells.remove(cells.size() - 1);
                    width = Math.max(width, cells.size());
                    rows.add(cells);
                }
                // 끝쪽 완전 빈 행 제거
                while (!rows.isEmpty() && rows.get(rows.size() - 1).isEmpty()) rows.remove(rows.size() - 1);
                if (!rows.isEmpty()) sheets.add(new AttachmentPreviewDto.Sheet(sheet.getSheetName(), rows));
            }
        }
        return new AttachmentPreviewDto("SHEET", fileName, sheets, List.of(), truncated);
    }

    private static AttachmentPreviewDto docx(InputStream in, String fileName) throws IOException {
        List<String> lines = new ArrayList<>();
        try (XWPFDocument doc = new XWPFDocument(in)) {
            for (IBodyElement el : doc.getBodyElements()) {
                if (lines.size() >= MAX_LINES) break;
                if (el instanceof XWPFParagraph p) {
                    lines.add(p.getText());
                } else if (el instanceof XWPFTable t) {
                    for (XWPFTableRow row : t.getRows()) {
                        List<String> cells = new ArrayList<>();
                        row.getTableCells().forEach(c -> cells.add(c.getText().trim()));
                        lines.add("| " + String.join(" | ", cells) + " |");
                    }
                    lines.add("");
                }
            }
        }
        boolean truncated = lines.size() >= MAX_LINES;
        return new AttachmentPreviewDto("TEXT", fileName, List.of(), List.of(new AttachmentPreviewDto.Block(null, lines)), truncated);
    }

    private static AttachmentPreviewDto pptx(InputStream in, String fileName) throws IOException {
        List<AttachmentPreviewDto.Block> blocks = new ArrayList<>();
        int total = 0;
        boolean truncated = false;
        try (XMLSlideShow ppt = new XMLSlideShow(in)) {
            int n = 0;
            for (XSLFSlide slide : ppt.getSlides()) {
                n++;
                List<String> lines = new ArrayList<>();
                for (XSLFShape shape : slide.getShapes()) {
                    if (shape instanceof XSLFTextShape ts) {
                        for (String line : ts.getText().split("\\R")) if (!line.isBlank()) lines.add(line);
                    }
                }
                total += lines.size();
                if (total > MAX_LINES) { truncated = true; break; }
                blocks.add(new AttachmentPreviewDto.Block("슬라이드 " + n, lines));
            }
        }
        return new AttachmentPreviewDto("TEXT", fileName, List.of(), blocks, truncated);
    }
}
