package tera.inventorysystemv2.util;

import java.io.IOException;
import java.io.InputStream;
import org.springframework.web.multipart.MultipartFile;

/**
 * 업로드된 파일의 첫 바이트가 실제 PDF 시그니처(`%PDF-`)인지 검증한다.
 *
 * <p>Content-Type 헤더(`application/pdf`)는 클라이언트가 위조 가능하므로 단독으로는
 * 신뢰할 수 없다. 예) 실행파일 또는 스크립트를 `application/pdf` 헤더만 붙여 업로드 →
 * 다른 사용자가 다운로드 시 PDF 가 아닌 코드 실행 위험.
 *
 * <p>PDF 시그니처: `%PDF-` (0x25 0x50 0x44 0x46 0x2D). 표준 PDF 1.0 이후 모든 버전이 동일.
 */
public final class PdfMagicByteValidator {

    private PdfMagicByteValidator() {}

    public static void validate(MultipartFile file) {
        byte[] head;
        try (InputStream is = file.getInputStream()) {
            head = is.readNBytes(8);
        } catch (IOException e) {
            throw new IllegalArgumentException("파일 헤더를 읽지 못했습니다.", e);
        }
        if (head.length < 5
                || (head[0] & 0xFF) != 0x25  // '%'
                || (head[1] & 0xFF) != 0x50  // 'P'
                || (head[2] & 0xFF) != 0x44  // 'D'
                || (head[3] & 0xFF) != 0x46  // 'F'
                || (head[4] & 0xFF) != 0x2D) {  // '-'
            throw new IllegalArgumentException("PDF 파일이 아닙니다. (시그니처 %PDF- 불일치)");
        }
    }
}
