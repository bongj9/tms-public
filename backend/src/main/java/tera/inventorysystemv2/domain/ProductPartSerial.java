package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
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
        name = "product_part_serial",
        indexes = {
                @Index(name = "idx_pps_part",      columnList = "fk_product_part_id"),
                @Index(name = "idx_pps_hw_serial", columnList = "hardware_serial_no"),
                @Index(name = "idx_pps_asset_tag", columnList = "company_asset_tag")
        }
)
public class ProductPartSerial {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_product_part_id", nullable = false)
    private ProductPart productPart;

    /** 사내 자산 번호 (기존 internal_part_code → company_asset_tag 개명). */
    @Column(name = "company_asset_tag", length = 100)
    private String companyAssetTag;

    /** 슬롯 위치 (기존 slot_name → slot_position 개명, CPU_0 / DIMM_A1 / PCI_1 등). */
    @Column(name = "slot_position", length = 50)
    private String slotPosition;

    /** 하드웨어 시리얼 (기존 serial_no → hardware_serial_no 개명). */
    @Column(name = "hardware_serial_no", length = 150)
    private String hardwareSerialNo;

    @Column(name = "device_name", length = 100)
    private String deviceName;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}
