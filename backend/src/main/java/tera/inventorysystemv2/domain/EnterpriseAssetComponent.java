package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "enterprise_asset_component",
        indexes = {
                @Index(name = "idx_enterprise_component_asset", columnList = "fk_enterprise_asset_id"),
                @Index(name = "idx_enterprise_component_part", columnList = "fk_part_id"),
                @Index(name = "idx_enterprise_component_type", columnList = "component_type")
        }
)
public class EnterpriseAssetComponent {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_enterprise_asset_id", nullable = false)
    private EnterpriseAsset asset;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_part_id")
    private Part part;

    @Enumerated(EnumType.STRING)
    @Column(name = "component_type", nullable = false, length = 30)
    private EnterpriseComponentType componentType;

    @Column(name = "slot_name", length = 50)
    private String slotName;
    @Column(name = "manufacturer", length = 150)
    private String manufacturer;
    @Column(name = "model", length = 150)
    private String model;
    @Column(name = "clock_value", length = 100)
    private String clockValue;
    @Column(name = "core_count")
    private Integer coreCount;
    @Column(name = "capacity_gb")
    private Integer capacityGb;
    @Column(name = "interface_type", length = 100)
    private String interfaceType;
    @Column(name = "quantity")
    private Integer quantity;
    @Column(name = "raid_type", length = 100)
    private String raidType;
    @Column(name = "firmware_version", length = 150)
    private String firmwareVersion;
    @Column(name = "ip_address", length = 100)
    private String ipAddress;
    @Column(name = "mac_address", length = 255)
    private String macAddress;
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}
