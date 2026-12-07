package tera.inventorysystemv2.domain;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "product_part",
        indexes = {
                @Index(name = "idx_product_part_product", columnList = "fk_product_id"),
                @Index(name = "idx_product_part_part",    columnList = "fk_part_id")
        }
)
public class ProductPart {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_product_id", nullable = false)
    private Product product;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_part_id", nullable = false)
    private Part part;

    /** BOM 에서 요구되는 수량. (기존 quantity → required_qty 개명) */
    @Column(name = "required_qty", nullable = false)
    private Integer requiredQty = 1;

    @Column(name = "part_name_snapshot", nullable = false, length = 150)
    private String partNameSnapshot = "";

    // V019 이후 VARCHAR + 소문자 통일. 부품 등록 시점의 part_category.code 스냅샷.
    @Column(name = "category_snapshot", nullable = false, length = 50)
    private String categorySnapshot = "other";

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @OneToMany(mappedBy = "productPart", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ProductPartSerial> serials = new ArrayList<>();
}
