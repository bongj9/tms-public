package tera.inventorysystemv2.util;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

/** 기술지원 첨부 검증 — 확장자 화이트리스트 + 첫 바이트(magic) 일치. */
class AttachmentFileValidatorTest {

    private static final long MAX = 10L * 1024 * 1024;

    private static MockMultipartFile file(String name, String contentType, byte[] body) {
        return new MockMultipartFile("file", name, contentType, body);
    }

    private static byte[] bytes(int... v) {
        byte[] b = new byte[v.length];
        for (int i = 0; i < v.length; i++) b[i] = (byte) v[i];
        return b;
    }

    @Test
    void acceptsImagePdfAndOfficeByMagicBytes() {
        byte[] png = bytes(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0);
        byte[] pdf = "%PDF-1.7 ....".getBytes();
        byte[] zip = bytes(0x50, 0x4B, 0x03, 0x04, 0, 0, 0, 0, 0, 0, 0, 0);
        byte[] ole = bytes(0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0, 0, 0, 0);

        assertThat(AttachmentFileValidator.validate(file("a.png", "image/png", png), MAX, "첨부")).isEqualTo("image/png");
        assertThat(AttachmentFileValidator.validate(file("보고서.pdf", "application/pdf", pdf), MAX, "첨부")).isEqualTo("application/pdf");
        assertThat(AttachmentFileValidator.validate(file("ci.xlsx", "application/octet-stream", zip), MAX, "첨부"))
                .isEqualTo("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); // 브라우저가 octet-stream 으로 보내도 확장자로 바로잡는다
        assertThat(AttachmentFileValidator.validate(file("작업.docx", null, zip), MAX, "첨부"))
                .isEqualTo("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
        assertThat(AttachmentFileValidator.validate(file("old.xls", null, ole), MAX, "첨부")).isEqualTo("application/vnd.ms-excel");
    }

    @Test
    void rejectsUnknownExtensionMismatchedContentAndOversize() {
        byte[] pdf = "%PDF-1.7 ....".getBytes();
        byte[] exe = bytes(0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0);

        assertThatThrownBy(() -> AttachmentFileValidator.validate(file("run.exe", null, exe), MAX, "첨부"))
                .hasMessageContaining("허용되지 않는 파일 형식");
        assertThatThrownBy(() -> AttachmentFileValidator.validate(file("run.pdf", "application/pdf", exe), MAX, "첨부"))
                .hasMessageContaining("맞지 않습니다"); // 이름만 pdf 로 바꾼 실행 파일
        assertThatThrownBy(() -> AttachmentFileValidator.validate(file("a.xlsx", null, pdf), MAX, "첨부"))
                .hasMessageContaining("맞지 않습니다"); // 내용은 pdf 인데 확장자는 xlsx
        assertThatThrownBy(() -> AttachmentFileValidator.validate(file("a.pdf", null, pdf), 5, "첨부"))
                .hasMessageContaining("이하만");
        assertThatThrownBy(() -> AttachmentFileValidator.validate(file("a.pdf", null, new byte[0]), MAX, "첨부"))
                .hasMessageContaining("필요합니다");
    }
}
