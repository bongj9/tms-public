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
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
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
        name = "customer",
        indexes = {
                @Index(name = "idx_customer_name", columnList = "customer_name"),
                @Index(name = "idx_customer_sales_owner", columnList = "fk_sales_owner_user_id")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_customer_code", columnNames = "customer_code")
        }
)
public class Customer {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 8자리 스마트 코드 (예: PUDC-0001). 수동 입력 정책. */
    @Column(name = "customer_code", length = 20)
    private String customerCode;

    /** 업종 분류 (예: 공공, 금융, 일반기업). */
    @Column(name = "industry_category", length = 50)
    private String industryCategory;

    /** 시설 분류 (예: 데이터센터, 연구소, 본사). */
    @Column(name = "facility_category", length = 50)
    private String facilityCategory;

    @Column(name = "customer_name", nullable = false, length = 150)
    private String customerName;

    /** 고객사별 우리측 영업담당자(등록 직원). nullable — 미지정 허용. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_sales_owner_user_id")
    private AppUser salesOwner;

    // 레거시 마이그레이션으로 들어온 고객사 표시.
    // 신규 작업(시스템 등록의 매출처/최종설치처 dropdown, 고객사 관리 list) 에서 제외하기 위한 플래그.
    @Column(name = "is_legacy", nullable = false)
    private boolean legacy = false;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @OneToMany(mappedBy = "customer")
    private List<Product> products = new ArrayList<>();
}
