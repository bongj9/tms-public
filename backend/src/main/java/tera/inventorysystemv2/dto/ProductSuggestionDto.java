package tera.inventorysystemv2.dto;

public record ProductSuggestionDto(
        SuggestionType type,
        Long id,
        String label,
        String subLabel,
        // PRODUCT / LABEL 타입에서만 채워짐. CUSTOMER / SITE 는 null.
        String productCode,
        // PRODUCT / LABEL 타입에서만 채워짐. CUSTOMER / SITE 는 null.
        String systemSerialNo
) {
    public enum SuggestionType {
        CUSTOMER,
        SITE,
        PRODUCT,
        LABEL
    }
}
