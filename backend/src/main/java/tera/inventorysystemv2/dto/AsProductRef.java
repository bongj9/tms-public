package tera.inventorysystemv2.dto;

import java.time.LocalDate;

/** A/S 한 건에 연결된 납품 서버의 화면 표시용 경량 참조. */
public record AsProductRef(
        Long productId,
        String productCode,
        String productName,
        String systemSerialNo,
        String customerName,
        String siteName,
        LocalDate shipDate
) {}
