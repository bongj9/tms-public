package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.service.ProductSplitMigrationService;
import tera.inventorysystemv2.service.ProductSplitMigrationService.MigrationResult;
import tera.inventorysystemv2.service.QcSpecBackfillService;
import tera.inventorysystemv2.service.QcSpecBackfillService.QcSpecBackfillResult;

@RestController
@RequestMapping("/api/admin/migrate")
@Tag(name = "관리자 마이그레이션", description = "레거시 데이터 일괄 변환 API (ADMIN 전용)")
public class AdminMigrationController {

    private final ProductSplitMigrationService migrationService;
    private final QcSpecBackfillService qcSpecBackfillService;

    public AdminMigrationController(
            ProductSplitMigrationService migrationService,
            QcSpecBackfillService qcSpecBackfillService) {
        this.migrationService = migrationService;
        this.qcSpecBackfillService = qcSpecBackfillService;
    }

    @PostMapping("/split-qty")
    @Operation(
            summary = "productQty>1 레거시 제품 일괄 분할",
            description = "기존에 productQty>1 로 저장된 제품을 각각 1개씩 N건으로 분할합니다. 시리얼/기술지원 이력은 원본에 보존됩니다."
    )
    public MigrationResult splitLegacyQtyRecords() {
        return migrationService.splitProductsWithQtyGreaterThanOne();
    }

    @PostMapping("/reparse-qc-spec")
    @Operation(
            summary = "QC 수집 사양(collectedSpec) 원본 재파싱 일괄 교정",
            description = "보관된 원본 txt(collectedSpecRaw)를 수정된 파서로 다시 파싱해 collectedSpec 를 교정합니다. "
                    + "수집 스크립트가 덤프를 누적(append)해 CPU/RAM/디스크가 배로 부풀려졌던 과거 데이터를 바로잡습니다. "
                    + "원본·식별키·수집시각은 보존하며 멱등(이미 정상인 레코드는 미변경)입니다."
    )
    public QcSpecBackfillResult reparseQcSpec() {
        return qcSpecBackfillService.reparseAll();
    }
}
