package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/**
 * 완본체 시스템(라벨 그룹 단위) 의 사양서 PDF 첨부 1장.
 *
 * <p>같은 라벨 그룹(동일 customer/shipDate/productName)에 속한 N대 product 가
 * 모두 같은 PDF 1장을 공유한다. Product.finishedUnitPdf 가 같은 ProductPdf row 를
 * 가리키며, PDF 교체 시엔 새 row 를 만들고 그룹의 모든 product 의 FK 를 일괄
 * 갱신하거나, 같은 row 의 storagePath 만 갈아치우는 방식 둘 다 가능.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "product_pdf")
public class ProductPdf {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "original_file_name", nullable = false)
    private String originalFileName;

    @Column(name = "stored_file_name", nullable = false)
    private String storedFileName;

    @Column(name = "content_type", nullable = false, length = 100)
    private String contentType;

    @Column(name = "file_size", nullable = false)
    private Long fileSize;

    @Column(name = "storage_path", nullable = false, length = 500)
    private String storagePath;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
