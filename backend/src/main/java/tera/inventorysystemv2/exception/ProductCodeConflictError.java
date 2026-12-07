package tera.inventorysystemv2.exception;

import java.time.LocalDateTime;

/**
 * SN(productCode) 변경 충돌 시 반환하는 에러 응답.
 *
 * 기본 {@link ApiError} 의 필드(timestamp/status/error/message/path)에 더해,
 * 프론트가 메시지 파싱 없이도 충돌 제품을 안내할 수 있도록 구조화 필드를 함께 담는다.
 * (message 에도 동일 정보가 사람이 읽을 형태로 들어 있어, 그대로 띄워도 무방하다.)
 */
public record ProductCodeConflictError(
        LocalDateTime timestamp,
        int status,
        String error,
        String message,
        String path,
        String requestedCode,
        String conflictProductName,
        String conflictCustomerName,
        String conflictStatus
) {
}
