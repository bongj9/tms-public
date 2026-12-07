package tera.inventorysystemv2.util;

import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;
import java.util.Map;
import org.springframework.web.multipart.MultipartFile;

/**
 * 기술지원 첨부 파일 검증 — 사진 + 문서(PDF·엑셀·워드·PPT).
 *
 * <p>두 겹으로 거른다.
 * <ol>
 *   <li>확장자 화이트리스트: 아래 {@link #MIME_BY_EXT} 에 있는 것만.</li>
 *   <li>첫 바이트(magic): 확장자가 말하는 종류와 실제 내용이 맞는지. Content-Type 헤더와 확장자는
 *       클라이언트가 마음대로 바꿀 수 있어서, {@code .pdf} 로 이름만 바꾼 실행 파일 같은 것을 막는다.</li>
 * </ol>
 *
 * <p>돌려주는 값은 서버가 정한 Content-Type 이다. 브라우저가 {@code application/octet-stream} 으로
 * 보내도 확장자 기준으로 바로잡아 저장하고, 내려줄 때 그대로 쓴다.
 *
 * <p>ponytail: xlsx/docx/pptx 는 모두 ZIP(PK) 이라 "PK 이고 확장자가 그 셋 중 하나" 까지만 본다.
 * zip 안의 [Content_Types].xml 까지 열어 보진 않는다. 그게 필요해지면 여기만 고치면 된다.
 */
public final class AttachmentFileValidator {

    private AttachmentFileValidator() {}

    private static final Map<String, String> MIME_BY_EXT = Map.ofEntries(
            Map.entry("jpg", "image/jpeg"), Map.entry("jpeg", "image/jpeg"), Map.entry("jfif", "image/jpeg"),
            Map.entry("png", "image/png"), Map.entry("gif", "image/gif"),
            Map.entry("webp", "image/webp"), Map.entry("bmp", "image/bmp"),
            Map.entry("pdf", "application/pdf"),
            Map.entry("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            Map.entry("xls", "application/vnd.ms-excel"),
            Map.entry("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
            Map.entry("doc", "application/msword"),
            Map.entry("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
            Map.entry("ppt", "application/vnd.ms-powerpoint")
    );

    public static final String ALLOWED_DESCRIPTION = "사진(JPG·PNG·GIF·WebP·BMP), PDF, 엑셀, 워드, PPT";

    /** 검증을 통과하면 저장할 Content-Type 을 돌려준다. 실패하면 IllegalArgumentException(→ 400). */
    public static String validate(MultipartFile file, long maxSize, String label) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("업로드할 " + label + " 파일이 필요합니다.");
        }
        if (file.getSize() > maxSize) {
            throw new IllegalArgumentException(label + " 파일은 " + (maxSize / 1024 / 1024) + "MB 이하만 업로드할 수 있습니다.");
        }
        String ext = extensionOf(file.getOriginalFilename());
        String mime = MIME_BY_EXT.get(ext);
        if (mime == null) {
            throw new IllegalArgumentException("허용되지 않는 파일 형식입니다. " + ALLOWED_DESCRIPTION + "만 올릴 수 있습니다.");
        }

        byte[] head = readHead(file, 12);
        boolean ok;
        if (mime.startsWith("image/")) {
            ok = ImageMagicByteValidator.matchesAnyImageSignature(head);
        } else if (ext.equals("pdf")) {
            ok = startsWith(head, "%PDF");
        } else if (ext.equals("xlsx") || ext.equals("docx") || ext.equals("pptx")) {
            ok = head.length >= 4 && (head[0] & 0xFF) == 0x50 && (head[1] & 0xFF) == 0x4B
                    && (head[2] & 0xFF) == 0x03 && (head[3] & 0xFF) == 0x04;           // "PK\3\4" (ZIP)
        } else {
            // xls / doc / ppt: OLE2 복합 문서 D0 CF 11 E0 A1 B1 1A E1
            ok = head.length >= 8 && (head[0] & 0xFF) == 0xD0 && (head[1] & 0xFF) == 0xCF
                    && (head[2] & 0xFF) == 0x11 && (head[3] & 0xFF) == 0xE0;
        }
        if (!ok) {
            throw new IllegalArgumentException("파일 내용이 확장자(." + ext + ")와 맞지 않습니다. 손상됐거나 이름만 바뀐 파일입니다.");
        }
        return mime;
    }

    public static String extensionOf(String fileName) {
        if (fileName == null) return "";
        int dot = fileName.lastIndexOf('.');
        return dot < 0 ? "" : fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static byte[] readHead(MultipartFile file, int n) {
        try (InputStream is = file.getInputStream()) {
            return is.readNBytes(n);
        } catch (IOException e) {
            throw new IllegalArgumentException("파일 헤더를 읽지 못했습니다.", e);
        }
    }

    private static boolean startsWith(byte[] head, String ascii) {
        if (head.length < ascii.length()) return false;
        for (int i = 0; i < ascii.length(); i++) if ((head[i] & 0xFF) != ascii.charAt(i)) return false;
        return true;
    }
}
