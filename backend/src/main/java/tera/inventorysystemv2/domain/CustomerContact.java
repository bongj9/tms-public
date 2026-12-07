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

/**
 * 고객사(발주처/고객사) 소속 담당자. SiteContact(납품처 현장 담당자)와 같은 형태지만 소속이 Customer 다.
 * A/S 접수의 영업 정보 화면에서 고객사 담당자를 선택할 수 있도록 고객사별로 관리한다.
 * phone_number 는 미상일 수 있어 nullable 허용(SiteContact 와 정책이 다름).
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "customer_contact",
        indexes = {
                @Index(name = "idx_customer_contact_customer", columnList = "fk_customer_id")
        }
)
public class CustomerContact {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_customer_id", nullable = false)
    private Customer customer;

    @Column(name = "contact_name", nullable = false, length = 100)
    private String contactName;

    @Column(name = "phone_number", length = 50)
    private String phoneNumber;

    @Column(name = "position", length = 50)
    private String position;

    /** 이메일(선택 입력). 미상일 수 있어 nullable. 추후 A/S 접수 메일 알림 등에 활용 가능. */
    @Column(name = "email", length = 150)
    private String email;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
