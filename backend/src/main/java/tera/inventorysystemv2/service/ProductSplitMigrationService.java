package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductPart;
import tera.inventorysystemv2.repository.ProductRepository;

@Service
public class ProductSplitMigrationService {

    private final ProductRepository productRepository;
    private final LabelService labelService;

    public ProductSplitMigrationService(ProductRepository productRepository, LabelService labelService) {
        this.productRepository = productRepository;
        this.labelService = labelService;
    }

    public record MigrationResult(int processedCount, int createdCount, List<String> sampleLabels) {}

    @Transactional
    public MigrationResult splitProductsWithQtyGreaterThanOne() {
        List<Product> legacyProducts = productRepository.findAllWithQtyGreaterThanOne();

        int processedCount = 0;
        int createdCount = 0;
        List<String> sampleLabels = new ArrayList<>();

        for (Product original : legacyProducts) {
            int originalQty = original.getProductQty();
            int clonesNeeded = originalQty - 1;
            if (clonesNeeded <= 0) continue;

            List<String> newLabels = generateLabels(original.getShipDate(), original.getProductCode(), clonesNeeded);

            for (int i = 0; i < clonesNeeded; i++) {
                Product clone = cloneProduct(original, newLabels.get(i));
                productRepository.save(clone);
                createdCount++;
                if (sampleLabels.size() < 10) {
                    sampleLabels.add(clone.getProductCode());
                }
            }

            original.setProductQty(1);
            productRepository.save(original);
            processedCount++;
        }

        return new MigrationResult(processedCount, createdCount, sampleLabels);
    }

    private List<String> generateLabels(LocalDate shipDate, String fallbackProductCode, int quantity) {
        if (shipDate != null) {
            return labelService.preview(shipDate, quantity).labels();
        }
        String base = fallbackProductCode != null && !fallbackProductCode.isBlank()
                ? fallbackProductCode
                : "LEGACY-" + System.currentTimeMillis();
        List<String> labels = new ArrayList<>();
        for (int i = 1; i <= quantity; i++) {
            labels.add(base + "-split-" + i);
        }
        return labels;
    }

    private Product cloneProduct(Product source, String newLabelCode) {
        Product clone = new Product();
        clone.setProductCode(newLabelCode);
        clone.setProductName(source.getProductName());
        clone.setManufacturerName(source.getManufacturerName());
        clone.setCustomer(source.getCustomer());
        clone.setSite(source.getSite());
        clone.setSalesOwner(source.getSalesOwner());
        clone.setQcUser(source.getQcUser());
        clone.setShipDate(source.getShipDate());
        clone.setProductQty(1);
        clone.setSystemSerialNo(null);
        clone.setNotes(appendSplitNote(source.getNotes(), source.getId()));
        clone.setStatus(source.getStatus());

        for (ProductPart sourcePart : source.getParts()) {
            ProductPart partClone = new ProductPart();
            partClone.setProduct(clone);
            partClone.setPart(sourcePart.getPart());
            partClone.setCategorySnapshot(sourcePart.getCategorySnapshot());
            partClone.setPartNameSnapshot(sourcePart.getPartNameSnapshot());
            partClone.setRequiredQty(sourcePart.getRequiredQty());
            clone.getParts().add(partClone);
        }

        return clone;
    }

    private String appendSplitNote(String originalNotes, Long originalProductId) {
        String splitMarker = "[LEGACY-SPLIT from product#" + originalProductId + "]";
        if (originalNotes == null || originalNotes.isBlank()) return splitMarker;
        return originalNotes + "\n" + splitMarker;
    }
}
