package tera.inventorysystemv2.domain;

import jakarta.persistence.CascadeType;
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
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "enterprise_asset",
        indexes = {
                @Index(name = "idx_enterprise_asset_origin", columnList = "origin_id"),
                @Index(name = "idx_enterprise_asset_latest", columnList = "is_latest"),
                @Index(name = "idx_enterprise_asset_serial", columnList = "serial_number"),
                @Index(name = "idx_enterprise_asset_host", columnList = "host_name"),
                @Index(name = "idx_enterprise_asset_model", columnList = "model")
        }
)
public class EnterpriseAsset {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "origin_id")
    private Long originId;

    @Column(name = "revision_id", nullable = false)
    private Integer revisionId = 0;

    @Column(name = "is_latest", nullable = false, length = 1)
    private String isLatest = "Y";

    @Enumerated(EnumType.STRING)
    @Column(name = "internal_status", nullable = false, length = 30)
    private EnterpriseAssetInternalStatus internalStatus = EnterpriseAssetInternalStatus.ACTIVE;

    @Column(name = "cancel_reason", length = 200)
    private String cancelReason;

    @Column(name = "ci_number", length = 100)
    private String ciNumber;
    @Column(name = "owner_asset_number", length = 100)
    private String ownerAssetNumber;
    @Column(name = "ext_asset_number", length = 100)
    private String extAssetNumber;
    @Column(name = "hw_type", length = 100)
    private String hwType;
    @Column(name = "asset_status", length = 100)
    private String assetStatus;
    @Column(name = "manufacturer", length = 150)
    private String manufacturer;
    @Column(name = "model", length = 150)
    private String model;
    @Column(name = "serial_number", nullable = false, length = 150)
    private String serialNumber;
    @Column(name = "toms_sync", length = 50)
    private String tomsSync;
    @Column(name = "host_name", length = 150)
    private String hostName;

    @Column(name = "unit_size")
    private Integer unitSize;
    @Column(name = "location_site", length = 100)
    private String locationSite;
    @Column(name = "location_zone", length = 100)
    private String locationZone;
    @Column(name = "location_row", length = 100)
    private String locationRow;
    @Column(name = "location_rack", length = 100)
    private String locationRack;
    @Column(name = "location_hall", length = 100)
    private String locationHall;

    @Column(name = "standard_spec", length = 255)
    private String standardSpec;
    @Column(name = "maintenance_company", length = 150)
    private String maintenanceCompany;
    @Column(name = "maintenance_start_date")
    private LocalDate maintenanceStartDate;
    @Column(name = "maintenance_end_date")
    private LocalDate maintenanceEndDate;
    @Column(name = "owner_name", length = 150)
    private String ownerName;
    @Column(name = "received_date")
    private LocalDate receivedDate;
    @Column(name = "disposed_date")
    private LocalDate disposedDate;

    @Column(name = "service_name", length = 150)
    private String serviceName;
    @Column(name = "service_sub_code_name", length = 150)
    private String serviceSubCodeName;
    @Column(name = "server_group_name", length = 150)
    private String serverGroupName;
    @Column(name = "system_manager", length = 100)
    private String systemManager;
    @Column(name = "sam", length = 100)
    private String sam;
    @Column(name = "business_manager", length = 100)
    private String businessManager;
    @Column(name = "developer_manager", length = 100)
    private String developerManager;
    @Column(name = "usage_purpose", length = 255)
    private String usagePurpose;
    @Column(name = "access_controlled", length = 50)
    private String accessControlled;

    @Column(name = "virtualized", length = 50)
    private String virtualized;
    @Column(name = "vm_status", length = 100)
    private String vmStatus;
    @Column(name = "hypervisor", length = 100)
    private String hypervisor;
    @Column(name = "data_store", length = 150)
    private String dataStore;
    @Column(name = "parent_ci", length = 100)
    private String parentCi;

    @Column(name = "os_version", length = 150)
    private String osVersion;
    @Column(name = "os_architecture", length = 100)
    private String osArchitecture;
    @Column(name = "oob_mac", length = 100)
    private String oobMac;
    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;
    @Column(name = "source_file_name", length = 255)
    private String sourceFileName;
    @Column(name = "project_name", length = 255)
    private String projectName;
    /** 엑셀 업로드 원본 파일(enterprise_asset_import_file.id). 수기 등록이면 NULL. */
    @Column(name = "source_file_id")
    private Long sourceFileId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_created_by_user_id")
    private AppUser createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_updated_by_user_id")
    private AppUser updatedBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @OneToMany(mappedBy = "asset", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<EnterpriseAssetComponent> components = new ArrayList<>();
}
