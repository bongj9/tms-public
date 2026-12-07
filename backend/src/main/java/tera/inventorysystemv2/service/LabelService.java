package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import tera.inventorysystemv2.dto.ProductLabelPreviewDto;
import tera.inventorysystemv2.repository.ProductRepository;

@Service
public class LabelService {

    private static final DateTimeFormatter DATE_CODE_FORMAT = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final ProductRepository productRepository;

    public LabelService(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    /**
     * shipDate에 대해 이미 등록된 라벨 수를 기준으로 다음 시퀀스부터 시작하는
     * 라벨 미리보기를 반환합니다. 형식: YYYYMMDD-N (예: 20260414-1)
     */
    public ProductLabelPreviewDto preview(LocalDate shipDate, int quantity) {
        return preview(shipDate, quantity, null);
    }

    public ProductLabelPreviewDto preview(LocalDate shipDate, int quantity, Integer requestedStartSequence) {
        String dateCode = shipDate.format(DATE_CODE_FORMAT);
        String prefix = dateCode + "-%";

        // 같은 출고일에 이미 점유된 시퀀스 중 최대값 + 1 부터 발급.
        // CANCELED 행도 productCode 를 점유하므로 MAX 기준이어야 충돌이 없음.
        long maxSeq = productRepository.findMaxLiveSequenceForPrefix(prefix);
        int nextAvailableSeq = (int) maxSeq + 1;
        int startSeq = requestedStartSequence == null ? nextAvailableSeq : Math.max(1, requestedStartSequence);
        if (startSeq < nextAvailableSeq) {
            throw new IllegalArgumentException("이미 사용된 라벨 번호입니다. 시작 번호는 " + nextAvailableSeq + " 이상이어야 합니다.");
        }
        int endSeq = startSeq + quantity - 1;

        List<String> labels = new ArrayList<>();
        for (int i = startSeq; i <= endSeq; i++) {
            labels.add(dateCode + "-" + i);
        }

        return new ProductLabelPreviewDto(
                shipDate.toString(),
                quantity,
                startSeq,
                endSeq,
                labels.get(0),
                labels
        );
    }
}
