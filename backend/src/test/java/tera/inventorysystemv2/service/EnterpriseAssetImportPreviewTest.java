package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import tera.inventorysystemv2.domain.EnterpriseAssetImportFile;
import tera.inventorysystemv2.domain.EnterpriseComponentType;
import tera.inventorysystemv2.dto.EnterpriseAssetComponentDto;
import tera.inventorysystemv2.dto.EnterpriseAssetDto;
import tera.inventorysystemv2.dto.EnterpriseAssetImportPreviewResponse;
import tera.inventorysystemv2.dto.EnterpriseImportSheetDto;
import tera.inventorysystemv2.dto.EnterpriseImportSheetRowDto;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetImportFileRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetRevisionLogRepository;
import tera.inventorysystemv2.repository.PartRepository;

/**
 * 고객 CI 대량입력양식 파서 — 표준형/포트형 NIC 헤더 매핑, 숨김·예시 행 건너뛰기, 원본 파일 저장 검증.
 */
class EnterpriseAssetImportPreviewTest {

    @TempDir
    Path uploadDir;

    private EnterpriseAssetService service;
    private EnterpriseAssetImportFile savedFile;

    @BeforeEach
    void setUp() {
        EnterpriseAssetImportFileRepository importFileRepository = mock(EnterpriseAssetImportFileRepository.class);
        when(importFileRepository.save(any(EnterpriseAssetImportFile.class))).thenAnswer(inv -> {
            EnterpriseAssetImportFile f = inv.getArgument(0);
            f.setId(7L);
            savedFile = f;
            return f;
        });
        when(importFileRepository.findById(7L)).thenAnswer(inv -> java.util.Optional.ofNullable(savedFile));
        service = new EnterpriseAssetService(
                mock(EnterpriseAssetRepository.class),
                mock(EnterpriseAssetRevisionLogRepository.class),
                mock(AppUserRepository.class),
                mock(PartRepository.class),
                importFileRepository,
                uploadDir.toString());
    }

    @Test
    void portLayout_mapsNicByHeader_andSkipsHiddenAndExampleRows() throws Exception {
        // 헤더: 0~69 는 비워 두고 NIC1(Port0~3), NIC2~8(Port0~1), 비고.
        List<String[]> header = new ArrayList<>();
        header.add(new String[]{"NIC 1", "제조사"});
        header.add(new String[]{null, "모델"});
        header.add(new String[]{null, "IP"});
        for (int p = 0; p < 4; p++) header.add(new String[]{null, "MAC_Port" + p});
        for (int n = 2; n <= 8; n++) {
            header.add(new String[]{"NIC " + n, "제조사"});
            header.add(new String[]{null, "모델"});
            header.add(new String[]{null, "IP"});
            header.add(new String[]{null, "MAC_Port0"});
            header.add(new String[]{null, "MAC_Port1"});
        }
        header.add(new String[]{"비고", "비고"});
        int notesCol = 70 + header.size() - 1; // 112

        byte[] xlsx = workbook(header, sheet -> {
            Row hidden = dataRow(sheet, 5, "HIDDEN001");
            hidden.setZeroHeight(true);
            Row example = dataRow(sheet, 6, "SGH650XVKL");
            example.createCell(0).setCellValue("예시");
            Row data = dataRow(sheet, 7, "SN-REAL-1");
            data.createCell(73).setCellValue("A"); // NIC1 MAC_Port0
            data.createCell(74).setCellValue("B"); // NIC1 MAC_Port1 (Port2/3 비어 있음)
            data.createCell(70).setCellValue("Broadcom");
            data.createCell(77).setCellValue("Intel"); // NIC2 제조사
            data.createCell(80).setCellValue("C");     // NIC2 MAC_Port0
            data.createCell(notesCol).setCellValue("메모");
        });

        EnterpriseAssetImportPreviewResponse res = service.previewImport(file(xlsx), null);

        assertThat(res.rows()).hasSize(1);
        EnterpriseAssetDto row = res.rows().get(0);
        assertThat(row.serialNumber()).isEqualTo("SN-REAL-1");
        assertThat(nic(row, "NIC 1").manufacturer()).isEqualTo("Broadcom");
        assertThat(nic(row, "NIC 1").macAddress()).isEqualTo("A, B");
        assertThat(nic(row, "NIC 2").manufacturer()).isEqualTo("Intel");
        assertThat(nic(row, "NIC 2").macAddress()).isEqualTo("C");
        assertThat(row.notes()).isEqualTo("메모");
        assertThat(row.sourceFileId()).isNull();
        assertThat(res.importFileId()).isEqualTo(7L);
        try (var stored = Files.list(uploadDir.resolve("asset-imports"))) {
            assertThat(stored.toList()).hasSize(1);
        }
    }

    @Test
    void standardLayout_mapsFourColumnNic() throws Exception {
        List<String[]> header = new ArrayList<>();
        for (int n = 1; n <= 8; n++) {
            header.add(new String[]{"NIC " + n, "제조사"});
            header.add(new String[]{null, "모델"});
            header.add(new String[]{null, "IP"});
            header.add(new String[]{null, "MAC"});
        }
        header.add(new String[]{"비고", "비고"});

        byte[] xlsx = workbook(header, sheet -> {
            Row data = dataRow(sheet, 5, "SN-STD-1");
            data.createCell(74).setCellValue("Mellanox"); // NIC2 제조사
            data.createCell(76).setCellValue("10.0.0.2"); // NIC2 IP
            data.createCell(77).setCellValue("aa:bb");    // NIC2 MAC
            data.createCell(102).setCellValue("표준 비고");
        });

        EnterpriseAssetDto row = service.previewImport(file(xlsx), null).rows().get(0);

        EnterpriseAssetComponentDto nic2 = nic(row, "NIC 2");
        assertThat(nic2.manufacturer()).isEqualTo("Mellanox");
        assertThat(nic2.ipAddress()).isEqualTo("10.0.0.2");
        assertThat(nic2.macAddress()).isEqualTo("aa:bb");
        assertThat(row.notes()).isEqualTo("표준 비고");
    }

    @Test
    void nicGroupWithoutIpColumn_doesNotReadNeighbourColumnAsIp() throws Exception {
        // NIC1 이 [제조사, 모델, MAC Port0, MAC Port1] — IP 칸 없음, 밑줄 없는 포트 헤더.
        List<String[]> header = new ArrayList<>();
        header.add(new String[]{"NIC 1", "제조사"});
        header.add(new String[]{null, "모델"});
        header.add(new String[]{null, "MAC Port0"});
        header.add(new String[]{null, "MAC Port1"});

        byte[] xlsx = workbook(header, sheet -> {
            Row data = dataRow(sheet, 5, "SN-NOIP-1");
            data.createCell(70).setCellValue("SMCI");
            data.createCell(72).setCellValue("7C:00"); // 표준형이면 IP 위치
            data.createCell(73).setCellValue("7C:01");
        });

        EnterpriseAssetComponentDto nic1 = nic(service.previewImport(file(xlsx), null).rows().get(0), "NIC 1");
        assertThat(nic1.ipAddress()).isNull();
        assertThat(nic1.macAddress()).isEqualTo("7C:00, 7C:01");
    }

    @Test
    void importSheet_returnsOnlyParserRows_withRowNumberAndBlankedPassword() throws Exception {
        List<String[]> header = new ArrayList<>();
        header.add(new String[]{"계정", "ID"});
        header.add(new String[]{null, "Password"});

        byte[] xlsx = workbook(header, sheet -> {
            dataRow(sheet, 5, "HIDDEN001").setZeroHeight(true);
            Row example = dataRow(sheet, 6, "SGH650XVKL");
            example.createCell(0).setCellValue("예시");
            Row data = dataRow(sheet, 7, "SN-VIEW-1");
            data.createCell(70).setCellValue("root");
            data.createCell(71).setCellValue("secret!");
        });
        service.previewImport(file(xlsx), null);

        EnterpriseImportSheetDto sheet = service.loadImportSheet(7L);

        assertThat(sheet.sheetName()).isEqualTo("대량입력양식");
        assertThat(sheet.fileName()).isEqualTo("CI.xlsx");
        assertThat(sheet.rows()).hasSize(1);
        EnterpriseImportSheetRowDto row = sheet.rows().get(0);
        assertThat(row.rowNumber()).isEqualTo(8);
        assertThat(row.serialNumber()).isEqualTo("SN-VIEW-1");
        // 끝쪽 빈 열이 없으니 비밀번호 열(71)까지 남고, 값은 비워진다.
        assertThat(sheet.headers()).hasSize(72);
        assertThat(row.cells()).hasSize(72);
        assertThat(row.cells().get(70)).isEqualTo("root");
        assertThat(row.cells().get(71)).isEmpty();
        assertThat(row.cells().get(8)).isEqualTo("SN-VIEW-1");
        // 병합 그룹명은 오른쪽으로 이어 채운다.
        assertThat(sheet.headerGroups().get(71)).isEqualTo("계정");
    }

    @Test
    void rejectsNonZipContent() {
        MockMultipartFile fake = new MockMultipartFile("file", "x.xlsx", "application/octet-stream", "not a zip".getBytes());
        assertThatThrownBy(() -> service.previewImport(fake, null)).isInstanceOf(IllegalArgumentException.class);
    }

    private static Row dataRow(Sheet sheet, int index, String serial) {
        Row row = sheet.createRow(index);
        row.createCell(7).setCellValue("DL380");
        row.createCell(8).setCellValue(serial);
        row.createCell(11).setCellValue(2);
        return row;
    }

    private static byte[] workbook(List<String[]> nicHeader, java.util.function.Consumer<Sheet> rows) throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = wb.createSheet("대량입력양식");
            Row group = sheet.createRow(0);
            Row detail = sheet.createRow(1);
            group.createCell(43).setCellValue("CPU");
            detail.createCell(43).setCellValue("제조사");
            for (int i = 0; i < nicHeader.size(); i++) {
                String[] h = nicHeader.get(i);
                if (h[0] != null) group.createCell(70 + i).setCellValue(h[0]);
                detail.createCell(70 + i).setCellValue(h[1]);
            }
            rows.accept(sheet);
            wb.write(out);
            return out.toByteArray();
        }
    }

    private static MockMultipartFile file(byte[] bytes) {
        return new MockMultipartFile("file", "CI.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes);
    }

    private static EnterpriseAssetComponentDto nic(EnterpriseAssetDto row, String slot) {
        return row.components().stream()
                .filter(c -> c.componentType() == EnterpriseComponentType.NIC && slot.equals(c.slotName()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("NIC 없음: " + slot));
    }
}
