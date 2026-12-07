package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/**
 * 부품 카테고리 마스터 — V018 에서 도입.
 *
 * <p>기존 {@link PartCategory} enum 은 코드에 박혀있어 신규 카테고리 추가/삭제 시 매번 배포가
 * 필요했다. 이 엔티티는 카테고리를 데이터로 관리하기 위한 첫 단계로, 화면에서 추가/수정/삭제할
 * 수 있게 한다.</p>
 *
 * <p>V018 단계에서는 part.category 컬럼은 여전히 enum 문자열을 저장한다 — 마스터 테이블의 code 와
 * 동일 값. V019 에서 컬럼 타입을 VARCHAR 로 풀고 enum 을 제거한다.</p>
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "part_category",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_part_category_code", columnNames = "code")
        }
)
public class PartCategoryDef {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 식별자 — 한 번 정해지면 바뀌면 안 됨 (part.category 와 동일 값으로 저장됨). */
    @Column(name = "code", nullable = false, length = 30)
    private String code;

    /** 화면 표시명. 자유 변경 가능. */
    @Column(name = "label", nullable = false, length = 80)
    private String label;

    @Column(name = "display_order", nullable = false)
    private Integer displayOrder = 0;

    /** styles-*.css 의 .is-{token} 매핑과 일치하는 키. 없으면 회색 폴백. */
    @Column(name = "color_token", length = 30)
    private String colorToken;

    /** 케이블 변종(raid_cable / gpu_cable / npu_cable …) 여부 — UI 그룹핑/색상 통합에 사용. */
    @Column(name = "cable_subtype", nullable = false)
    private boolean cableSubtype = false;

    /** Soft delete. NULL 이면 활성. */
    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
