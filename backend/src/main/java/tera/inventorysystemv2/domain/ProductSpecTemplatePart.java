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
        name = "product_spec_template_part",
        indexes = {
                @Index(name = "idx_pstp_template", columnList = "fk_template_id"),
                @Index(name = "idx_pstp_part",     columnList = "fk_part_id")
        }
)
public class ProductSpecTemplatePart {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_template_id", nullable = false)
    private ProductSpecTemplate template;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_part_id", nullable = false)
    private Part part;

    @Column(name = "required_qty", nullable = false)
    private Integer requiredQty = 1;

    /** 부품명 스냅샷. product_part 와 동일한 패턴 — part 가 추후 개명되어도 템플릿이 기록한 시점 이름 유지. */
    @Column(name = "part_name_snapshot", nullable = false, length = 150)
    private String partNameSnapshot = "";

    @Column(name = "category_snapshot", nullable = false, length = 50)
    private String categorySnapshot = "other";

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}
