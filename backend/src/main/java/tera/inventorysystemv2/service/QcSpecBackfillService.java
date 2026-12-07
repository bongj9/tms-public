package tera.inventorysystemv2.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.util.QcSpecParser;

/**
 * 이미 저장된 QC 수집 사양(collectedSpec)을 보관된 원본 txt(collectedSpecRaw)로 재파싱해 일괄 교정한다.
 *
 * <p>배경: 납품 수집 스크립트(TMS_speck_send)가 같은 파일에 덤프를 누적(append)하던 탓에, 같은 서버를
 * 두 번 이상 수집하면 dmidecode 블록이 2벌(이상) 들어왔다. {@link QcSpecParser} 의 블록 dedup 수정
 * 이전에는 이 중복 블록을 합산해 CPU·RAM·디스크가 블록 수만큼 배로 부풀려진 채 저장됐다.
 *
 * <p>다행히 원본 txt 가 {@code collectedSpecRaw}(V056)에 verbatim 보관돼 있어, 수정된 파서로 다시
 * 파싱하면 올바른 값이 나온다. 이 서비스는 원본·식별키·수집시각은 그대로 두고 {@code collectedSpec}
 * JSON 만 다시 계산해 갱신한다(멱등 — 이미 정상인 레코드는 건드리지 않음).
 */
@Service
public class QcSpecBackfillService {

    private final ProductRepository productRepository;

    public QcSpecBackfillService(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    /** 재파싱 결과 요약. */
    public record QcSpecBackfillResult(
            /** collectedSpecRaw 원본이 있는 제품 수(검사 대상). */
            int scanned,
            /** 재파싱 결과가 달라져 collectedSpec 를 갱신한 수(= 부풀려져 있던 레코드). */
            int updated,
            /** 재파싱해도 동일했던 수(이미 정상). */
            int unchanged,
            /** 원본이 비정상이라 재파싱에 실패한 수(원본·기존 JSON 은 그대로 둠). */
            int failed,
            /** 갱신된 제품코드 목록(감사용, 최대 200건까지). */
            List<String> updatedProductCodes) {
    }

    /**
     * collectedSpecRaw 가 있는 모든 제품을 원본으로 재파싱해 collectedSpec 를 교정한다.
     *
     * <p>비파괴: collectedSpecRaw(원본)·systemSerialNo/mainboardSerialNo/systemUuid(식별키,
     * 원래도 첫 매칭만 써서 정상이었음)·collectedSpecAt(수집 시각)은 보존한다.
     */
    @Transactional
    public QcSpecBackfillResult reparseAll() {
        int scanned = 0;
        int updated = 0;
        int unchanged = 0;
        int failed = 0;
        List<String> changed = new ArrayList<>();

        for (Product product : productRepository.findAll()) {
            String raw = product.getCollectedSpecRaw();
            if (raw == null || raw.isBlank()) {
                continue;
            }
            scanned++;

            String newJson;
            try {
                newJson = QcSpecParser.parse(raw).collectedSpecJson();
            } catch (RuntimeException e) {
                // 원본이 비정상(빈/식별섹션 없음 등) → 건드리지 않고 실패로 집계.
                failed++;
                continue;
            }

            if (Objects.equals(newJson, product.getCollectedSpec())) {
                unchanged++;
                continue;
            }

            product.setCollectedSpec(newJson);
            productRepository.save(product);
            updated++;
            if (changed.size() < 200) {
                changed.add(product.getProductCode());
            }
        }

        return new QcSpecBackfillResult(scanned, updated, unchanged, failed, changed);
    }
}
