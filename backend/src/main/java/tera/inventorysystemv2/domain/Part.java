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
import org.hibernate.annotations.UpdateTimestamp;

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "part",
        indexes = {
                @Index(name = "idx_part_category", columnList = "category"),
                @Index(name = "idx_part_name", columnList = "part_name")
        }
)
public class Part {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // V019 이후 VARCHAR + 소문자 통일. 값은 part_category.code (예: 'cpu', 'ai_accel') 와 동일.
    @Column(name = "category", nullable = false, length = 30)
    private String category = "other";

    @Column(name = "part_code", length = 100)
    private String partCode;

    @Column(name = "part_name", nullable = false, length = 150)
    private String partName;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_manufacturer_id")
    private Manufacturer manufacturer;

    // 레거시 마이그레이션으로 들어온 부품 표시.
    // 신규 작업 시 부품 검색/자동완성에서 제외하기 위한 플래그.
    @Column(name = "is_legacy", nullable = false)
    private boolean legacy = false;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
