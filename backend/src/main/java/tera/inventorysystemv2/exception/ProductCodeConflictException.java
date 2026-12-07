package tera.inventorysystemv2.exception;

import tera.inventorysystemv2.domain.ProductStatus;

/**
 * SN(productCode) 변경 시 같은 번호를 이미 다른 제품이 점유하고 있을 때 던진다.
 *
 * product_code 는 UNIQUE(uk_product_code) 이므로 CANCELED(soft-delete) 행도 번호를 점유한다.
 * 따라서 충돌 검사는 status 와 무관하게 전 행을 대상으로 하며, 충돌이 나면 사용자가
 * "어느 제품이 그 번호를 쓰고 있는지" 즉시 알 수 있도록 충돌 제품의 정보를 함께 담는다.
 *
 * → {@code GlobalExceptionHandler} 에서 409 Conflict + 구조화 필드 응답으로 변환된다.
 */
public class ProductCodeConflictException extends RuntimeException {

    private final String requestedCode;
    private final String conflictProductName;
    private final String conflictCustomerName;
    private final ProductStatus conflictStatus;

    public ProductCodeConflictException(
            String requestedCode,
            String conflictProductName,
            String conflictCustomerName,
            ProductStatus conflictStatus
    ) {
        super(buildMessage(requestedCode, conflictProductName, conflictCustomerName, conflictStatus));
        this.requestedCode = requestedCode;
        this.conflictProductName = conflictProductName;
        this.conflictCustomerName = conflictCustomerName;
        this.conflictStatus = conflictStatus;
    }

    /**
     * 프론트가 구조화 필드를 파싱하지 않아도 그대로 노출 가능하도록, 메시지에 충분히 담는다.
     * 예: "이미 사용 중인 번호입니다 — 20260528-10: SEA-1100 (가람정보기술, 완료)"
     */
    private static String buildMessage(
            String requestedCode,
            String conflictProductName,
            String conflictCustomerName,
            ProductStatus conflictStatus
    ) {
        String name = conflictProductName != null && !conflictProductName.isBlank()
                ? conflictProductName : "(이름 없음)";
        String customer = conflictCustomerName != null && !conflictCustomerName.isBlank()
                ? conflictCustomerName : "고객사 미상";
        return "이미 사용 중인 번호입니다 — " + requestedCode + ": " + name
                + " (" + customer + ", " + statusLabel(conflictStatus) + ")";
    }

    /** ProductStatus 를 한글 라벨로 변환. (PENDING=검수대기, COMPLETED=완료, FAILED=불량, CANCELED=취소) */
    public static String statusLabel(ProductStatus status) {
        if (status == null) {
            return "상태 미상";
        }
        return switch (status) {
            case PENDING -> "QC대기";
            case COMPLETED -> "QC완료";
            case DELIVERY_PENDING -> "배정 대기";
            case IN_DELIVERY -> "납품중";
            case DELIVERED -> "납품완료";
            case DONE -> "완료";
            case FAILED -> "불량";
            case CANCELED -> "취소";
        };
    }

    public String getRequestedCode() {
        return requestedCode;
    }

    public String getConflictProductName() {
        return conflictProductName;
    }

    public String getConflictCustomerName() {
        return conflictCustomerName;
    }

    public ProductStatus getConflictStatus() {
        return conflictStatus;
    }
}
