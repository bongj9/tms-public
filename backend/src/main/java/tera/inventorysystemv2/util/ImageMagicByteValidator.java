package tera.inventorysystemv2.util;

import java.io.IOException;
import java.io.InputStream;
import org.springframework.web.multipart.MultipartFile;

/**
 * 업로드된 파일의 첫 바이트(magic byte)가 실제 이미지 시그니처인지 검증한다.
 *
 * <p>Content-Type 헤더(`image/png` 등)는 클라이언트가 마음대로 위조할 수 있으므로 단독으로는
 * 신뢰할 수 없다. 예) {@code .exe} 또는 {@code <script>...</script>} XSS payload 를
 * `image/png` 헤더만 붙여 업로드 → 다른 사용자가 다운로드 시 이미지 view 가 아니라 코드 실행.
 *
 * <p>여기서는 첫 8바이트만 읽어 JPEG / PNG / GIF / WebP / BMP 시그니처와 매칭. 그 외 파일은
 * 거부. 이미지 임에도 시그니처가 다른 포맷(HEIC, AVIF 등)을 추가하려면 시그니처 매칭을 확장.
 */
public final class ImageMagicByteValidator {

    private ImageMagicByteValidator() {}

    public static void validate(MultipartFile file) {
        byte[] head;
        try (InputStream is = file.getInputStream()) {
            head = is.readNBytes(12);
        } catch (IOException e) {
            throw new IllegalArgumentException("파일 헤더를 읽지 못했습니다.", e);
        }
        if (head.length < 4) {
            throw new IllegalArgumentException("이미지 파일이 너무 작습니다.");
        }
        if (!matchesAnyImageSignature(head)) {
            throw new IllegalArgumentException(
                    "이미지가 아닌 파일은 업로드할 수 없습니다. (JPEG / PNG / GIF / WebP / BMP 만 허용)");
        }
    }

    public static boolean matchesAnyImageSignature(byte[] h) {
        // JPEG: FF D8 FF
        if (h.length >= 3 && b(h, 0) == 0xFF && b(h, 1) == 0xD8 && b(h, 2) == 0xFF) return true;
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (h.length >= 8
                && b(h, 0) == 0x89 && b(h, 1) == 0x50 && b(h, 2) == 0x4E && b(h, 3) == 0x47
                && b(h, 4) == 0x0D && b(h, 5) == 0x0A && b(h, 6) == 0x1A && b(h, 7) == 0x0A) return true;
        // GIF: "GIF8" (GIF87a / GIF89a)
        if (h.length >= 4
                && b(h, 0) == 'G' && b(h, 1) == 'I' && b(h, 2) == 'F' && b(h, 3) == '8') return true;
        // WebP: "RIFF" .... "WEBP"
        if (h.length >= 12
                && b(h, 0) == 'R' && b(h, 1) == 'I' && b(h, 2) == 'F' && b(h, 3) == 'F'
                && b(h, 8) == 'W' && b(h, 9) == 'E' && b(h, 10) == 'B' && b(h, 11) == 'P') return true;
        // BMP: "BM"
        if (h.length >= 2 && b(h, 0) == 'B' && b(h, 1) == 'M') return true;
        return false;
    }

    private static int b(byte[] h, int idx) {
        return h[idx] & 0xFF;
    }
}
