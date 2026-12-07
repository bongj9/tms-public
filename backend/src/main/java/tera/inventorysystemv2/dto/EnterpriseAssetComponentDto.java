package tera.inventorysystemv2.dto;

import tera.inventorysystemv2.domain.EnterpriseComponentType;

public record EnterpriseAssetComponentDto(
        Long id,
        EnterpriseComponentType componentType,
        String slotName,
        String manufacturer,
        String model,
        String clockValue,
        Integer coreCount,
        Integer capacityGb,
        String interfaceType,
        Integer quantity,
        String raidType,
        String firmwareVersion,
        String ipAddress,
        String macAddress,
        Long partId,
        Integer sortOrder
) {
}
