package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;

public record ProductTxtImportPreviewDto(
        String sourceFileName,
        String productName,
        String manufacturerName,
        String customerName,
        Long customerId,
        String productCode,
        String managerName,
        Long qcUserId,
        String qcUserName,
        Long salesOwnerUserId,
        String salesOwnerName,
        LocalDate shipDate,
        Integer productQty,
        String systemSerialNo,
        List<ProductImportPartPreviewDto> parts,
        List<String> warnings
) {
}
