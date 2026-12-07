package tera.inventorysystemv2.util;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFTextBox;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import tera.inventorysystemv2.dto.AttachmentPreviewDto;

/** 첨부 "바로 보기" — 엑셀은 시트/행, 워드·PPT 는 줄 목록, 구형 포맷은 UNSUPPORTED. */
class OfficePreviewExtractorTest {

    @Test
    void xlsxBecomesSheetsAndTrailingBlanksAreTrimmed() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            var sh = wb.createSheet("점검");
            sh.createRow(0).createCell(0).setCellValue("항목");
            sh.getRow(0).createCell(1).setCellValue("값");
            sh.createRow(1).createCell(0).setCellValue("FAN4");
            sh.getRow(1).createCell(1).setCellValue(1234.5);
            sh.getRow(1).createCell(3).setCellValue("");       // 끝쪽 빈 칸은 잘린다
            wb.createSheet("빈시트");
            wb.write(out);
        }
        AttachmentPreviewDto dto = OfficePreviewExtractor.extract(new ByteArrayInputStream(out.toByteArray()), "점검.xlsx");
        assertThat(dto.kind()).isEqualTo("SHEET");
        assertThat(dto.sheets()).hasSize(1);                     // 빈 시트는 빠진다
        assertThat(dto.sheets().get(0).name()).isEqualTo("점검");
        assertThat(dto.sheets().get(0).rows()).containsExactly(java.util.List.of("항목", "값"), java.util.List.of("FAN4", "1234.5"));
        assertThat(dto.truncated()).isFalse();
    }

    @Test
    void docxAndPptxBecomeTextBlocks() throws Exception {
        ByteArrayOutputStream doc = new ByteArrayOutputStream();
        try (XWPFDocument d = new XWPFDocument()) {
            d.createParagraph().createRun().setText("작업 보고서");
            var t = d.createTable(1, 2);
            t.getRow(0).getCell(0).setText("부품");
            t.getRow(0).getCell(1).setText("FAN");
            d.write(doc);
        }
        AttachmentPreviewDto w = OfficePreviewExtractor.extract(new ByteArrayInputStream(doc.toByteArray()), "보고서.docx");
        assertThat(w.kind()).isEqualTo("TEXT");
        assertThat(w.blocks().get(0).lines()).contains("작업 보고서", "| 부품 | FAN |");

        ByteArrayOutputStream ppt = new ByteArrayOutputStream();
        try (XMLSlideShow p = new XMLSlideShow()) {
            XSLFTextBox box = p.createSlide().createTextBox();
            box.setText("장애 개요");
            p.createSlide().createTextBox().setText("조치 결과");
            p.write(ppt);
        }
        AttachmentPreviewDto s = OfficePreviewExtractor.extract(new ByteArrayInputStream(ppt.toByteArray()), "발표.pptx");
        assertThat(s.blocks()).extracting(AttachmentPreviewDto.Block::title).containsExactly("슬라이드 1", "슬라이드 2");
        assertThat(s.blocks().get(1).lines()).containsExactly("조치 결과");
    }

    @Test
    void legacyFormatsAreUnsupported() {
        AttachmentPreviewDto dto = OfficePreviewExtractor.extract(new ByteArrayInputStream(new byte[0]), "old.doc");
        assertThat(dto.kind()).isEqualTo("UNSUPPORTED");
    }
}
