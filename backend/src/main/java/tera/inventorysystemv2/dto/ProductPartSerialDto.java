package tera.inventorysystemv2.dto;

import java.time.LocalDateTime;

/**
 * Phase 3 명칭 통일:
 *   serialNo          → hardwareSerialNo
 *   internalPartCode  → companyAssetTag
 *   slotName          → slotPosition
 */
public record ProductPartSerialDto(
        Long id,
        Long productPartId,
        String hardwareSerialNo,
        String companyAssetTag,
        String slotPosition,
        String deviceName,
        String notes,
        LocalDateTime createdAt
) {
}
