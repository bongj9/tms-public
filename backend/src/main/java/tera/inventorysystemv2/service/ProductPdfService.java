package tera.inventorysystemv2.service;

import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductPdf;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.ProductPdfRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.util.PdfMagicByteValidator;

/**
 * 완본체 시스템(라벨 그룹 단위) 의 사양서 PDF 첨부 관리.
 *
 * <p>같은 라벨 그룹(customer/shipDate/productName/site) 의 N개 product 가
 * 단일 {@link ProductPdf} row 를 공유하도록 갱신한다 (단일 트랜잭션).
 * 같은 그룹에 두 번째 PDF 가 올라오면 row 의 storagePath 만 갈아치우고
 * 옛 디스크 파일은 정리한다 — DB row id 자체는 유지돼서 product → pdf FK 갱신 불필요.
 */
@Service
@Transactional(readOnly = true)
public class ProductPdfService {

    private static final long MAX_FILE_SIZE = 20L * 1024L * 1024L;

    private final ProductPdfRepository productPdfRepository;
    private final ProductRepository productRepository;
    private final Path uploadRoot;

    public ProductPdfService(
            ProductPdfRepository productPdfRepository,
            ProductRepository productRepository,
            @Value("${app.upload.product-pdf-path:uploads/product-pdf}") String uploadPath
    ) {
        this.productPdfRepository = productPdfRepository;
        this.productRepository = productRepository;
        this.uploadRoot = Paths.get(uploadPath).toAbsolutePath().normalize();
    }

    /**
     * 라벨 그룹(customer/shipDate/productName/site) 의 모든 product 를 완본체로 표시하고
     * 단일 PDF 한 장을 공유 첨부한다. 그룹에 이미 PDF 가 있으면 row 를 재사용해 storagePath 만
     * 새 파일로 갈아치우고 옛 디스크 파일은 삭제.
     */
    @Transactional
    public ProductPdf uploadForGroup(
            Long customerId,
            LocalDate shipDate,
            String productName,
            Long siteId,
            MultipartFile file
    ) {
        validatePdf(file);

        List<Product> groupProducts = productRepository.findGroup(customerId, shipDate, productName, siteId);
        if (groupProducts.isEmpty()) {
            throw new ResourceNotFoundException(
                    "PDF 업로드 대상 라벨 그룹의 product 가 없습니다. "
                            + "customer=" + customerId + " shipDate=" + shipDate
                            + " productName=" + productName + " site=" + siteId,
                    -1L);
        }

        // 그룹 안에 이미 같은 ProductPdf row 를 공유 중이면 그 row 재사용. (그룹의 첫 product 기준)
        ProductPdf pdf = groupProducts.stream()
                .map(Product::getFinishedUnitPdf)
                .filter(p -> p != null)
                .findFirst()
                .orElseGet(ProductPdf::new);

        String originalName = cleanFileName(file.getOriginalFilename());
        String storedName = UUID.randomUUID() + ".pdf";
        Path directory = uploadRoot.resolve(yearDir(shipDate)).normalize();
        Path target = directory.resolve(storedName).normalize();
        if (!target.startsWith(uploadRoot)) {
            throw new IllegalArgumentException("잘못된 파일 경로입니다.");
        }

        try {
            Files.createDirectories(directory);
            file.transferTo(target);
        } catch (IOException e) {
            throw new IllegalStateException("완본체 PDF 저장에 실패했습니다.", e);
        }

        // 옛 파일(있다면) 디스크에서 정리. DB row 는 그대로 유지.
        if (pdf.getStoragePath() != null) {
            Path old = uploadRoot.resolve(pdf.getStoragePath()).normalize();
            if (old.startsWith(uploadRoot)) {
                try { Files.deleteIfExists(old); } catch (IOException ignored) {}
            }
        }

        pdf.setOriginalFileName(originalName);
        pdf.setStoredFileName(storedName);
        pdf.setContentType(file.getContentType() != null ? file.getContentType() : "application/pdf");
        pdf.setFileSize(file.getSize());
        pdf.setStoragePath(uploadRoot.relativize(target).toString());
        ProductPdf saved = productPdfRepository.save(pdf);

        // 그룹 모든 product 에 PDF FK 동기화. 완본체 플래그는 건드리지 않는다 —
        // PDF 첨부는 완본체가 아닌 일반 시스템에도 허용(등록 시 'PDF 첨부' 체크).
        // 완본체 여부는 등록/수정 시 isFinishedUnit 으로만 결정된다.
        for (Product product : groupProducts) {
            product.setFinishedUnitPdf(saved);
        }
        productRepository.saveAll(groupProducts);
        return saved;
    }

    /**
     * 완본체 PDF 한 장을 삭제한다. 이 PDF 를 참조하는 모든 product 의 finishedUnitPdf FK 를 끊고
     * ({@code is_finished_unit} 플래그는 건드리지 않는다 — 업로드와 대칭), DB row 와 디스크 파일을 제거한다.
     * 디스크 파일 삭제 실패(IOException)는 무시한다 — row 삭제가 우선이고 고아 파일은 무해.
     */
    @Transactional
    public void deleteById(Long pdfId) {
        ProductPdf pdf = productPdfRepository.findById(pdfId)
                .orElseThrow(() -> new ResourceNotFoundException("완본체 PDF 를 찾을 수 없습니다: " + pdfId, pdfId));

        // 참조 중인 product 의 FK 를 먼저 끊는다. CANCELED 행은 @SQLRestriction 으로 안 잡히지만
        // DB FK 가 ON DELETE SET NULL 이라 row 삭제 시 자동으로 끊긴다.
        List<Product> referencing = productRepository.findByFinishedUnitPdf_Id(pdfId);
        for (Product product : referencing) {
            product.setFinishedUnitPdf(null);
        }
        productRepository.saveAll(referencing);

        productPdfRepository.delete(pdf);

        // 디스크 파일 정리. uploadRoot 밖 경로는 방어적으로 건너뛴다.
        if (pdf.getStoragePath() != null) {
            Path file = uploadRoot.resolve(pdf.getStoragePath()).normalize();
            if (file.startsWith(uploadRoot)) {
                try { Files.deleteIfExists(file); } catch (IOException ignored) {}
            }
        }
    }

    public StoredPdfContent loadContent(Long pdfId) {
        ProductPdf pdf = productPdfRepository.findById(pdfId)
                .orElseThrow(() -> new ResourceNotFoundException("완본체 PDF 를 찾을 수 없습니다: " + pdfId, pdfId));
        Path filePath = uploadRoot.resolve(pdf.getStoragePath()).normalize();
        if (!filePath.startsWith(uploadRoot)) {
            throw new IllegalArgumentException("잘못된 파일 경로입니다.");
        }
        try {
            Resource resource = new UrlResource(filePath.toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new ResourceNotFoundException("완본체 PDF 파일을 찾을 수 없습니다: " + pdfId, pdfId);
            }
            return new StoredPdfContent(resource, pdf.getContentType(), pdf.getFileSize(), pdf.getOriginalFileName());
        } catch (MalformedURLException e) {
            throw new IllegalStateException("완본체 PDF 경로가 올바르지 않습니다.", e);
        }
    }

    private void validatePdf(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("업로드할 PDF 파일이 필요합니다.");
        }
        if (file.getSize() > MAX_FILE_SIZE) {
            throw new IllegalArgumentException("완본체 PDF 는 20MB 이하만 업로드할 수 있습니다.");
        }
        String contentType = file.getContentType();
        if (contentType != null && !contentType.toLowerCase(Locale.ROOT).contains("pdf")) {
            throw new IllegalArgumentException("PDF 파일만 업로드할 수 있습니다.");
        }
        // Content-Type 헤더는 위조 가능 — 실제 첫 바이트(magic) 도 확인.
        PdfMagicByteValidator.validate(file);
    }

    private String cleanFileName(String fileName) {
        if (fileName == null || fileName.isBlank()) return "finished-unit.pdf";
        return Paths.get(fileName).getFileName().toString();
    }

    private String yearDir(LocalDate shipDate) {
        if (shipDate == null) return "unknown";
        return String.valueOf(shipDate.getYear());
    }

    public record StoredPdfContent(Resource resource, String contentType, Long fileSize, String originalFileName) {
    }
}
