package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.BmtRecoverRequest;
import tera.inventorysystemv2.dto.PartCategoryPatch;
import tera.inventorysystemv2.dto.ProductCancelRequest;
import tera.inventorysystemv2.dto.ProductCodeUpdateRequest;
import tera.inventorysystemv2.dto.ProductDeliveredByPatch;
import tera.inventorysystemv2.dto.ProductDto;
import tera.inventorysystemv2.dto.ProductGroupAdditionalAssigneesRequest;
import tera.inventorysystemv2.dto.ProductGroupAssembleUserRequest;
import tera.inventorysystemv2.dto.ProductGroupDeliveredByRequest;
import tera.inventorysystemv2.dto.ProductGroupUpdateRequest;
import tera.inventorysystemv2.dto.ProductLabelPreviewDto;
import tera.inventorysystemv2.dto.ProductMetaPatch;
import tera.inventorysystemv2.dto.ProductRevisionCreateRequest;
import tera.inventorysystemv2.dto.ProductDeliveryScheduledDateBulkUpdateRequest;
import tera.inventorysystemv2.dto.ProductDeliveryScheduledDateBulkUpdateResult;
import tera.inventorysystemv2.dto.ProductTxtImportPreviewDto;
import tera.inventorysystemv2.dto.QcCompleteRequest;
import tera.inventorysystemv2.dto.QcPendingGroupDto;
import tera.inventorysystemv2.dto.WeeklyBoardGroupDto;
import tera.inventorysystemv2.dto.QcSerialsRequest;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.CrudFacade;
import tera.inventorysystemv2.service.LabelService;
import tera.inventorysystemv2.service.ProductPdfImportService;
import tera.inventorysystemv2.service.ProductPdfService;
import tera.inventorysystemv2.service.ProductQueryService;
import tera.inventorysystemv2.service.ProductRevisionService;
import tera.inventorysystemv2.service.ProductService;
import tera.inventorysystemv2.service.ProductTxtImportService;
import tera.inventorysystemv2.util.QcSpecParser;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/products")
@Tag(name = "Products", description = "시스템 제품 조회, 등록, 수정 API")
public class ProductController extends AbstractCrudController<ProductDto> {

    private final ProductService productService;
    private final ProductTxtImportService productTxtImportService;
    private final LabelService labelService;
    private final ProductPdfImportService productPdfImportService;
    private final ProductRevisionService productRevisionService;
    private final ProductPdfService productPdfService;
    private final ProductQueryService productQueryService;

    /**
     * 납품 서버 스크립트 전용 QC 수집 토큰. JWT 없이 호출되는 {@code /qc-document} 엔드포인트의
     * X-QC-Token 헤더와 상수시간 비교한다. env {@code QC_INGEST_TOKEN} 으로 주입하며,
     * 미설정(빈 문자열)이면 엔드포인트는 무조건 거부한다(blank 우회 금지).
     */
    @Value("${tms.qc-ingest.token:}")
    private String qcIngestToken;

    public ProductController(
            ProductService productService,
            ProductTxtImportService productTxtImportService,
            LabelService labelService,
            ProductPdfImportService productPdfImportService,
            ProductRevisionService productRevisionService,
            ProductPdfService productPdfService,
            ProductQueryService productQueryService
    ) {
        this.productService = productService;
        this.productTxtImportService = productTxtImportService;
        this.labelService = labelService;
        this.productPdfImportService = productPdfImportService;
        this.productRevisionService = productRevisionService;
        this.productPdfService = productPdfService;
        this.productQueryService = productQueryService;
    }

    @Override
    protected CrudFacade<ProductDto> service() {
        return productService;
    }

    /**
     * 봉인된 전량 로딩 엔드포인트.
     *
     * <p>AbstractCrudController 가 기본 제공하는 GET /api/products(findAll) 는 product 수만 행을
     * Pageable 없이 통째로 로딩·직렬화하는 단일 최대 성능 리스크였다. 프론트 목록은 이미 페이징된
     * GET /api/products/search 로 일원화돼 있어 이 bare 엔드포인트는 호출되지 않는다(죽은 경로).
     * 실수/스크립트로라도 재호출되지 않도록 405 로 영구 봉인하고 대체 경로를 안내한다.
     */
    @Override
    @Operation(
        summary = "[봉인됨] 제품 전량 조회 — 405",
        description = "성능 리스크로 봉인된 전량 로딩 엔드포인트입니다. 제품 목록은 페이징된 "
                + "GET /api/products/search 를 사용하세요."
    )
    public List<ProductDto> findAll() {
        throw new ResponseStatusException(HttpStatus.METHOD_NOT_ALLOWED,
                "GET /api/products 전량 조회는 비활성화되었습니다. 페이징된 /api/products/search 를 사용하세요.");
    }

    @GetMapping("/label-preview")
    @Operation(summary = "라벨 미리보기", description = "출고일과 수량을 기반으로 자동 라벨 코드를 미리보기합니다.")
    public ProductLabelPreviewDto labelPreview(
            @RequestParam("shipDate") LocalDate shipDate,
            @RequestParam(value = "quantity", defaultValue = "1") int quantity,
            @RequestParam(value = "startSequence", required = false) Integer startSequence
    ) {
        return labelService.preview(shipDate, Math.max(1, quantity), startSequence);
    }

    @PostMapping(value = "/import-pdf/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "PDF 미리보기", description = "제품 사양서 PDF를 분석해 저장 전 미리보기를 반환합니다.")
    public ProductTxtImportPreviewDto previewPdfImport(
            @RequestParam("file") MultipartFile file,
            Authentication authentication
    ) {
        return productPdfImportService.preview(file, resolveCurrentUserId(authentication));
    }

    @PostMapping(value = "/import-pdf/raw-text", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "[디버그] PDF 원본 텍스트", description = "PDFBox가 추출한 원본 텍스트를 반환합니다. 파싱 패턴 확인용.")
    public java.util.Map<String, String> rawPdfText(@RequestParam("file") MultipartFile file) {
        return java.util.Map.of("text", productPdfImportService.extractRawText(file));
    }

    @PostMapping(value = "/import-txt/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "TXT 미리보기", description = "시스템 TXT 파일을 분석해 저장 전 미리보기를 반환합니다.")
    public ProductTxtImportPreviewDto previewImport(
            @RequestParam("file") MultipartFile file,
            Authentication authentication
    ) {
        return productTxtImportService.preview(file, resolveCurrentUserId(authentication));
    }

    @PostMapping(value = "/import-txt", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "TXT 자동 등록", description = "시스템 TXT 파일을 분석해 시스템과 부품을 자동 등록합니다.")
    public ResponseEntity<ProductDto> importTxt(
            @RequestParam("file") MultipartFile file,
            Authentication authentication
    ) {
        return ResponseEntity.ok(productTxtImportService.importFile(file, resolveCurrentUserId(authentication)));
    }

    @PatchMapping("/{id}/meta")
    public ProductDto patchMeta(@PathVariable Long id, @RequestBody ProductMetaPatch patch) {
        return productService.patchMeta(id, patch);
    }

    @PatchMapping("/{id}/code")
    @Operation(
        summary = "납품 제품 SN(productCode) 변경",
        description = "납품 상세 수정에서 제품의 SN(예: 20260528-7)을 다른 번호로 교체합니다. " +
                      "product_code 는 UNIQUE 라 CANCELED 행도 번호를 점유하므로, 중복 검사는 상태와 무관하게 " +
                      "전 행을 대상으로 합니다(자기 자신 제외). 이미 그 번호를 쓰는 다른 제품이 있으면 409 Conflict 로 " +
                      "충돌 제품의 제품명/고객사명/상태를 담아 안내합니다. 인가 수준은 /meta 등 다른 제품 수정과 동일(인증 필요)."
    )
    public ProductDto changeCode(@PathVariable Long id, @jakarta.validation.Valid @RequestBody ProductCodeUpdateRequest request) {
        return productService.changeProductCode(id, request.productCode());
    }

    @PatchMapping("/{id}/delivered-by")
    @Operation(
        summary = "납품 담당자(기술지원팀) 지정",
        description = "이 장비를 실제로 납품 나간 담당자(1명, =기술지원팀)를 기록합니다. " +
                      "최초 지정(미지정→지정)은 로그인한 사용자면 누구나 가능합니다. " +
                      "이미 지정된 담당자를 다른 사람으로 변경(수정)하려면 부장·실장·상무 직급(또는 ADMIN)만 가능합니다. " +
                      "deliveredByUserId 가 null 인 해제 요청은 허용되지 않습니다(400)."
    )
    public ProductDto patchDeliveredBy(@PathVariable Long id, @RequestBody ProductDeliveredByPatch patch) {
        return productService.patchDeliveredBy(id, patch);
    }

    @PatchMapping("/group/delivered-by")
    @Operation(
        summary = "라벨 그룹 납품 담당자(기술지원팀) 일괄 지정",
        description = "같은 라벨 그룹(=동일 customer/shipDate/productName/site)에 속한 N개 시스템 전체에 " +
                      "납품 담당자(기술지원팀)를 한 번에 지정/해제하고 각 시스템의 단계를 함께 전이합니다. " +
                      "단건 PATCH /api/products/{id}/delivered-by 는 대표 SN 한 대만 전이하므로, 15대 묶음을 " +
                      "한 번에 '납품중'으로 넘길 때 사용합니다. 단계 전이 규칙은 단건 지정과 동일하며 " +
                      "(배정 대기→납품중 지정, 납품중→배정 대기 해제), 단일 트랜잭션이라 중간 실패 시 전체 롤백됩니다. " +
                      "deliveredByUserId 가 null 이면 그룹 전체 해제. 인증만 되어 있으면 누구나 호출 가능(권한 게이트 없음)."
    )
    public java.util.List<ProductDto> patchGroupDeliveredBy(@RequestBody ProductGroupDeliveredByRequest request) {
        return productService.patchGroupDeliveredBy(request);
    }

    @PatchMapping("/group/assemble-user")
    @Operation(
        summary = "라벨 그룹 조립 담당자 일괄 지정/변경/해제",
        description = "라벨 그룹 조립 담당자 일괄 지정/변경/해제. 등록 이후에도 그룹 단위로 조립자를 교체. " +
                      "상태 전이·알림 없음. 인증만 되어 있으면 호출 가능(권한 게이트 없음)."
    )
    public java.util.List<ProductDto> patchGroupAssembleUser(@RequestBody ProductGroupAssembleUserRequest request) {
        return productService.patchGroupAssembleUser(request);
    }

    @PatchMapping("/group/additional-assignees")
    @Operation(
        summary = "라벨 그룹 추가 납품 담당자(여러 명) 일괄 지정",
        description = "같은 라벨 그룹(=동일 customer/shipDate/productName/site)에 속한 N개 시스템 전체의 " +
                      "추가 납품 담당자(여러 명)를 assigneeUserIds 집합으로 교체(set)합니다. " +
                      "주 담당자(deliveredByUser, '맨 처음 담당자')는 건드리지 않으며, 주 담당자와 겹치는 id 는 제외됩니다. " +
                      "assigneeUserIds 가 비면 그룹 전체의 추가 담당자를 해제합니다. " +
                      "이번에 새로 추가된 담당자에게는 납품 배정 알림이 발송됩니다(본인 배정 시 생략). " +
                      "권한: 부장·상무·소장·실장 또는 ADMIN 만 호출 가능."
    )
    public java.util.List<ProductDto> patchGroupAdditionalAssignees(
            @RequestBody ProductGroupAdditionalAssigneesRequest request) {
        return productService.patchGroupAdditionalAssignees(request);
    }

    @DeleteMapping("/{id}/delivery-assignees/me")
    @Operation(
        summary = "\"내가 아니에요\" — 본인을 납품 담당에서 제외",
        description = "로그인한 사용자를 이 제품이 속한 납품 그룹(customer/shipDate/productName/site, 납품예정일로 좁힘)의 " +
                      "담당에서 제외합니다. 본인이 주 담당자면 해제(납품중→배정대기 되돌림 포함), 추가 담당자에 있으면 제거, " +
                      "둘 다 아니면 무해한 no-op 입니다(멱등, 예외 없음). TimeTree 자동배정 오배정 대비 셀프 제외 경로로, " +
                      "권한 게이트 없이 로그인 사용자 누구나 자기 자신만 제외할 수 있습니다. 갱신된 ProductDto 를 반환합니다."
    )
    public ProductDto removeSelfFromDelivery(@PathVariable Long id) {
        return productService.removeSelfFromDelivery(id);
    }

    @PatchMapping("/{id}/confirm-delivered")
    @Operation(
        summary = "납품완료 처리",
        description = "납품대기(DELIVERY_PENDING) 상태의 시스템을 납품완료(DELIVERED)로 전이합니다. " +
                      "지정된 납품 예정 담당자 본인 또는 부장급/ADMIN 만 가능합니다. " +
                      "납품대기가 아닌 상태에서 호출하면 400, 권한이 없으면 403."
    )
    public ProductDto confirmDelivered(@PathVariable Long id) {
        return productService.confirmDelivered(id);
    }

    @PatchMapping("/group/ship-delivered")
    @Operation(
        summary = "라벨 그룹 배송 처리 (택배 → 바로 납품완료) 일괄",
        description = "같은 라벨 그룹(=동일 customer/shipDate/productName/site)에 속한 N개 시스템 전체를 " +
                      "기술지원팀 지정·납품중 단계 없이 택배(배송)로 바로 납품완료(DELIVERED)로 일괄 전이합니다. " +
                      "deliveredByShipping=true 로 마킹되어 목록/상세에서 '배송'으로 구분됩니다. " +
                      "납품완료(confirm-delivered)와 달리 '담당자 본인' 제약이 없으며, 현재 사용자가 처리자로 감사 기록됩니다. " +
                      "단일 트랜잭션이라 중간 실패 시 전체 롤백됩니다. " +
                      "권한: ADMIN·PRODUCTION·ENGINEER (SALES 제외). 배정 대기/납품중 외 단계가 섞이면 400."
    )
    public java.util.List<ProductDto> shipDeliveredGroup(@RequestBody ProductGroupDeliveredByRequest request) {
        return productService.shipDeliveredGroup(request);
    }

    @PatchMapping("/delivery-scheduled-date")
    @Operation(
        summary = "납품예정일(deliveryScheduledDate) 일괄 변경 (캘린더 분할/일괄 이동)",
        description = "캘린더에서 선택한 productIds 의 납품예정일을 newDate 로 한 번에 옮깁니다. " +
                      "shipDate(생산일)는 product_code 자동채번 기준이라 건드리지 않고, 예정일만 이동합니다. " +
                      "같은 그룹(=동일 productName/customer/site/기존 예정일) 중 일부만 옮기면 '분할 이동', " +
                      "전부 옮기면 '일괄 이동'으로 각 제품 notes 에 이력 메모가 자동 append 되고, 원래 그룹에 남은 " +
                      "제품에도 분할 안내 메모가 추가됩니다. 이미 납품완료(DELIVERED)/완료(DONE) 인 건은 옮기지 않고 " +
                      "skippedCount 로 집계됩니다. 권한: 납품 담당자 지정과 동일(부장·상무·소장·실장 또는 ADMIN)."
    )
    public ProductDeliveryScheduledDateBulkUpdateResult updateDeliveryScheduledDateBulk(
            @RequestBody ProductDeliveryScheduledDateBulkUpdateRequest request) {
        return productService.updateDeliveryScheduledDateBulk(request);
    }

    @PatchMapping("/{id}/complete")
    @Operation(
        summary = "완료 처리",
        description = "납품완료(DELIVERED) 상태의 시스템을 완료(DONE)로 최종 전이합니다. " +
                      "지정된 납품 예정 담당자 본인 또는 ADMIN 만 가능합니다. " +
                      "납품완료가 아닌 상태에서 호출하면 400, 권한이 없으면 403."
    )
    public ProductDto complete(@PathVariable Long id) {
        return productService.complete(id);
    }

    @PutMapping("/group")
    @Operation(
        summary = "라벨 그룹 일괄 수정",
        description = "같은 라벨 그룹(=동일 customer/shipDate/productName)에 속한 N개 시스템을 " +
                      "단일 트랜잭션 안에서 일괄 갱신합니다. 중간 한 건이 실패하면 전체 롤백되어 " +
                      "'1·2번만 새 값, 3~N번은 옛 값' 같은 절반-적용 상태가 발생하지 않습니다."
    )
    public java.util.List<ProductDto> updateGroup(@RequestBody ProductGroupUpdateRequest request) {
        return productService.updateGroup(request);
    }

    @PutMapping("/group/bmt-recover")
    @Operation(
        summary = "BMT 그룹 회수 처리",
        description = "BMT 납품 그룹의 N개 장비를 단일 트랜잭션으로 일괄 회수합니다. " +
                      "대상 product 들의 bmt_status 를 RECOVERED 로, bmt_recovered_date 를 지정 회수일로 설정합니다. " +
                      "판매(SALE) 제품이 섞여 있으면 요청이 거부됩니다."
    )
    public java.util.List<ProductDto> recoverBmt(@RequestBody BmtRecoverRequest request) {
        return productService.recoverBmtGroup(request);
    }

    @PostMapping(value = "/group/pdf", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(
        summary = "완본체 PDF 그룹 업로드",
        description = "라벨 그룹(customer/shipDate/productName/site) 의 N개 시스템에 사양서 PDF 한 장을 " +
                      "공유 첨부합니다. 그룹 모든 product 의 is_finished_unit 플래그가 true 로 갱신되고, " +
                      "finished_unit_pdf_id 가 동일한 ProductPdf row 를 가리킵니다. 같은 그룹에 두 번째 " +
                      "PDF 가 올라오면 row 의 storage_path 만 갈아치우고 옛 디스크 파일은 자동 정리됩니다."
    )
    public java.util.Map<String, Object> uploadFinishedUnitPdf(
            @RequestParam("customerId") Long customerId,
            @RequestParam("shipDate") LocalDate shipDate,
            @RequestParam("productName") String productName,
            @RequestParam(value = "siteId", required = false) Long siteId,
            @RequestParam("file") MultipartFile file
    ) {
        var saved = productPdfService.uploadForGroup(customerId, shipDate, productName, siteId, file);
        return java.util.Map.of(
                "id", saved.getId(),
                "originalFileName", saved.getOriginalFileName(),
                "fileSize", saved.getFileSize(),
                "contentUrl", "/api/products/pdf/" + saved.getId() + "/content"
        );
    }

    @DeleteMapping("/pdf/{pdfId}")
    @Operation(
        summary = "완본체 PDF 삭제",
        description = "ProductPdf row 와 실제 디스크 파일을 삭제합니다. 이 PDF 를 참조하던 모든 시스템의 " +
                      "finished_unit_pdf_id 는 null 로 끊기며, is_finished_unit 플래그는 변경하지 않습니다."
    )
    public void deleteFinishedUnitPdf(@PathVariable Long pdfId) {
        productPdfService.deleteById(pdfId);
    }

    @GetMapping("/pdf/{pdfId}/content")
    @Operation(
        summary = "완본체 PDF 다운로드/표시",
        description = "ProductPdf row 의 실제 파일을 반환합니다. 브라우저에서 inline 표시가 가능하도록 " +
                      "Content-Disposition: inline 헤더를 설정합니다."
    )
    public ResponseEntity<org.springframework.core.io.Resource> downloadFinishedUnitPdf(@PathVariable Long pdfId) {
        var content = productPdfService.loadContent(pdfId);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(content.contentType()))
                .contentLength(content.fileSize())
                .header("Content-Disposition",
                        "inline; filename=\"" +
                                content.originalFileName().replace("\"", "") + "\"")
                .body(content.resource());
    }

    @PatchMapping("/{id}/cancel")
    @Operation(
        summary = "제품 취소 (soft delete)",
        description = "제품 상태를 CANCELED 로 전환하고 취소 사유를 기록합니다. 실제 row 삭제는 하지 않으며, " +
                      "@SQLRestriction 필터에 의해 기본 조회에서 자동 제외됩니다."
    )
    public ProductDto cancel(@PathVariable Long id, @RequestBody ProductCancelRequest request) {
        return productService.cancelProduct(id, request.cancelReason());
    }

    @GetMapping("/canceled")
    @Operation(
        summary = "취소(soft delete) 시스템 목록 조회",
        description = "status = CANCELED 인 시스템만 모아 반환합니다. ADMIN 또는 실장/상무/부장/차장 직급자만 호출 가능."
    )
    public List<ProductDto> listCanceled() {
        return productService.listCanceled();
    }

    @PatchMapping("/parts/{productPartId}/category")
    public ResponseEntity<Void> patchPartCategory(@PathVariable Long productPartId, @RequestBody PartCategoryPatch patch) {
        productService.patchPartCategory(productPartId, patch);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{documentNo}/revisions")
    @Operation(
        summary = "제품 개정(Revision) 이력 조회",
        description = "documentNo 기준 전체 revision 목록을 revisionId 오름차순(오래된 순)으로 반환합니다. " +
                      "CANCELED 상태는 @SQLRestriction 에 의해 자동 제외됩니다."
    )
    public java.util.List<ProductDto> listRevisions(@PathVariable String documentNo) {
        return productService.findRevisionsByDocumentNo(documentNo);
    }

    @PostMapping("/{documentNo}/revisions")
    @Operation(
        summary = "제품 개정(Revision) 생성",
        description = "documentNo 로 현재 최신(is_latest='Y') 제품을 찾아 해당 row 를 'N' 으로 강등하고, " +
                      "revision_id + 1 + is_latest='Y' 인 신규 row 를 INSERT 합니다. " +
                      "신규 row 의 fk_modifier_user_id 에는 인증된 현재 사용자가 기록되며, " +
                      "과거 row 의 수정자(modifierUser) 는 그대로 보존됩니다."
    )
    public ProductDto createRevision(
            @PathVariable String documentNo,
            @RequestBody ProductRevisionCreateRequest request,
            Authentication authentication
    ) {
        Long modifierUserId = resolveCurrentUserId(authentication);
        if (modifierUserId == null) {
            throw new IllegalStateException("인증된 사용자 정보가 없어 개정 작업을 수행할 수 없습니다.");
        }
        Long newProductId = productRevisionService.createRevision(documentNo, request, modifierUserId);
        return productService.findById(newProductId);
    }

    @GetMapping("/qc-pending")
    @Operation(
        summary = "이번 주 QC대기 묶음 목록 (생산팀 대시보드)",
        description = "status = PENDING(QC대기) 이면서 생산일(shipDate)이 이번 주(월요일~다음 주 월요일 직전)인 " +
                      "제품을 납품이력처럼 묶음(customer/shipDate/productName/site) 단위로 그룹핑해 반환합니다. " +
                      "각 묶음은 모든 product id 목록(productIds)을 포함해 체크박스 액션으로 한 번에 처리할 수 있습니다."
    )
    public List<QcPendingGroupDto> qcPending() {
        return productQueryService.getQcPendingGroups();
    }

    @PostMapping("/qc-complete")
    @Operation(
        summary = "QC완료 체크 처리 (시리얼 입력 없음)",
        description = "요청한 productIds 에 QC 담당자(로그인 사용자)와 qcConfirmedAt 을 기록합니다. " +
                      "기록은 상태와 무관하며(주간 보드 = 독립 마일스톤 뷰), 이미 기록된 건과 CANCELED 만 스킵합니다. " +
                      "상태 전이는 PENDING(QC대기) 건만 DELIVERY_PENDING(배정 대기)으로 보냅니다. " +
                      "인증만 되어 있으면 누구나 호출 가능(권한 게이트 없음). " +
                      "응답은 실제로 QC 기록이 찍힌 건수 { updated: n } 입니다."
    )
    public java.util.Map<String, Integer> qcComplete(
            @RequestBody QcCompleteRequest request,
            Authentication authentication
    ) {
        int updated = productService.completeQc(request.productIds(), resolveCurrentUserId(authentication));
        return java.util.Map.of("updated", updated);
    }

    @GetMapping("/assemble-pending")
    @Operation(
        summary = "이번 주 조립할 건(이번 주 + 조립자 미지정) 묶음/시리얼 목록",
        description = "조립자(assembleUser)가 아직 지정되지 않았고 생산일(shipDate)이 이번 주(월요일~다음 주 월요일 직전)인 " +
                      "제품을 QC대기와 동일한 묶음(customer/shipDate/productName/site) 단위로 그룹핑해 반환합니다. " +
                      "각 묶음은 모든 product id 목록(productIds)을 포함해 SN 클릭으로 셀프 클레임할 수 있습니다."
    )
    public List<QcPendingGroupDto> assemblePending() {
        return productQueryService.getAssemblePendingGroups();
    }

    @GetMapping("/weekly-board")
    @Operation(
        summary = "주간 작업 보드 (생산팀 — SN별 조립/QC 마일스톤)",
        description = "생산일(shipDate)이 지정한 주(월요일~다음 주 월요일 직전)인 제품을 status 필터 없이 " +
                      "묶음(customer/shipDate/productName/site) 단위로 그룹핑하고, 각 SN의 조립/QC 마일스톤 상태" +
                      "(조립여부·조립자·조립시점 / QC여부·QC담당자·QC시점)를 함께 반환합니다. " +
                      "weekStart(YYYY-MM-DD) 를 주면 그 날짜가 속한 주를, 생략하면 이번 주를 봅니다(이전/다음 주 이동 지원). " +
                      "상태(ProductStatus)와 무관한 독립 마일스톤 뷰이며, 체크 액션은 기존 assemble-claim / qc-complete 를 재사용합니다. " +
                      "인증만 되어 있으면 호출 가능(권한 게이트 없음)."
    )
    public List<WeeklyBoardGroupDto> weeklyBoard(
            @RequestParam(value = "weekStart", required = false) LocalDate weekStart) {
        return productQueryService.getWeeklyBoardGroups(weekStart);
    }

    @PostMapping("/assemble-claim")
    @Operation(
        summary = "조립자 셀프 클레임 (상태 전이 없음)",
        description = "요청 productIds 중 조립자 미지정 건을 로그인 사용자로 조립자 기록(상태 전이 없음). " +
                      "이미 조립자가 있는 건은 무해하게 스킵됩니다. 인증만 되면 호출 가능(권한 게이트 없음). " +
                      "응답은 실제로 기록된 건수 { updated: n } 입니다."
    )
    public java.util.Map<String, Integer> assembleClaim(
            @RequestBody QcCompleteRequest request,
            Authentication authentication
    ) {
        int updated = productService.claimAssemble(request.productIds(), resolveCurrentUserId(authentication));
        return java.util.Map.of("updated", updated);
    }

    /**
     * QC 스크립트 전용 시리얼 입력 엔드포인트.
     * 스크립트가 서버에서 수집한 부품 시리얼 번호를 전송하면,
     * 해당 제품의 부품에 시리얼을 저장하고 상태를 COMPLETED(완료)로 자동 전환합니다.
     *
     * 사용 예: PATCH /api/products/20260301-001/qc-serials
     */
    @PatchMapping("/{productCode}/qc-serials")
    @Operation(
        summary = "QC 시리얼 입력 (스크립트 전용)",
        description = "QC 스크립트가 수집한 부품 시리얼을 저장하고 제품 상태를 완료로 전환합니다."
    )
    public ProductDto applyQcSerials(
            @PathVariable String productCode,
            @RequestBody QcSerialsRequest request
    ) {
        return productService.applyQcSerials(productCode, request);
    }

    /**
     * 비파괴 하드웨어 시리얼 보강(enrichment) 엔드포인트.
     * 운영자가 납품이력 화면에서 이미 납품완료/납품중인 서버에 QC txt 를 드롭해
     * 하드웨어 시리얼·식별키만 채워넣을 때 사용한다.
     *
     * <p>{@link #applyQcSerials} 와 달리 <b>상태 머신을 전혀 건드리지 않는다</b>
     * (status / qcConfirmedAt / 담당자 미변경). 부품 시리얼은 slotPosition 기준
     * 멱등 upsert 로 처리해 같은 txt 를 다시 드롭해도 중복되지 않는다.
     * serials 가 비어 있어도(식별키만 채우는 경우) 허용한다.
     *
     * 사용 예: PATCH /api/products/20260301-001/hardware-serials
     */
    @PatchMapping("/{productCode}/hardware-serials")
    @Operation(
        summary = "하드웨어 시리얼 보강 (상태 전이 없음)",
        description = "납품 이력 서버에 하드웨어 시리얼·식별키만 비파괴로 채워넣습니다. "
                    + "상태/담당자는 변경하지 않으며 같은 txt 재드롭 시 멱등 처리됩니다."
    )
    public ProductDto applyHardwareSerials(
            @PathVariable String productCode,
            @RequestBody QcSerialsRequest request
    ) {
        return productService.applyHardwareSerials(productCode, request);
    }

    /**
     * 납품 서버 스크립트 전용 QC 문서 수집 엔드포인트.
     *
     * <p>납품 서버의 bash 스크립트가 dmidecode 등으로 만든 raw txt 덤프 전체를 그대로
     * {@code text/plain} 본문으로 보내면, 서버에서 {@link QcSpecParser} 로 파싱해
     * 식별키 3종(systemSerialNo/mainboardSerialNo/systemUuid) + collectedSpec(JSON) +
     * 원본 txt(collectedSpecRaw) 를 채운 뒤 기존 비파괴 보강 로직
     * {@link ProductService#applyHardwareSerials(String, tera.inventorysystemv2.dto.QcSerialsRequest)}
     * 을 그대로 호출한다.
     *
     * <p>지금까지 운영자가 프론트에서 txt 를 드롭하면 프론트가 파싱해
     * {@code PATCH /api/products/{code}/hardware-serials} 로 보내던 흐름을, 스크립트가 raw txt
     * 만 보내도 동일 결과가 되도록 백엔드에서 파싱한다.
     *
     * <p><b>상태 머신/담당자는 전혀 건드리지 않는다.</b> (applyHardwareSerials 와 동일하게
     * status / qcConfirmedAt / 담당자 미변경, 같은 txt 재전송 시 멱등.) 부품 시리얼 매칭은
     * 이번 범위 밖이라 serials 는 보내지 않으며, collectedSpec/식별키/원본 저장이 목적이다.
     *
     * <p>인증: JWT 없이 호출되므로 전용 수집 토큰으로 게이트한다. 요청 헤더 {@code X-QC-Token}
     * 값을 설정값 {@code tms.qc-ingest.token} 과 상수시간 비교하며, 설정 토큰이 비어있으면
     * (미설정) 무조건 거부한다. SecurityConfig 에서는 permitAll 이고 실제 인가는 여기서 담당.
     *
     * 사용 예: POST /api/products/20260615-3/qc-document?fileName=dump.txt  (body=raw txt)
     */
    @PostMapping(value = "/{productCode}/qc-document", consumes = "text/plain;charset=UTF-8")
    @Operation(
        summary = "QC 문서 수집 (납품 서버 스크립트 전용)",
        description = "납품 서버 스크립트가 보낸 raw QC txt 를 서버에서 파싱해 식별키 3종·collectedSpec(JSON)·"
                    + "원본 txt 를 비파괴로 채워넣습니다. 기존 hardware-serials 보강 로직을 재사용하며 "
                    + "상태/담당자는 전혀 변경하지 않습니다(멱등). JWT 가 아닌 X-QC-Token 헤더로 인가합니다."
    )
    public ProductDto ingestQcDocument(
            @PathVariable String productCode,
            @RequestHeader(value = "X-QC-Token", required = false) String qcToken,
            @RequestParam(value = "fileName", required = false) String fileName,
            @RequestBody String rawText
    ) {
        verifyQcIngestToken(qcToken);

        QcSpecParser.ParsedInventorySpec parsed = QcSpecParser.parse(rawText);

        // 식별키 3종 + collectedSpec(JSON) + collectedSpecRaw(원문) + sourceFileName 만 채운다.
        // serials/담당자/QC 관련 필드는 null → 상태 머신·부품 시리얼 매칭은 건드리지 않는다.
        QcSerialsRequest request = new QcSerialsRequest(
                null,                       // salesOwnerUserId
                null,                       // qcUserId
                null,                       // assembleUserId
                null,                       // salesOwnerName
                null,                       // qcUserName
                null,                       // assembleUserName
                parsed.systemSerialNo(),    // systemSerialNo
                parsed.mainboardSerialNo(), // mainboardSerialNo
                parsed.systemUuid(),        // systemUuid
                fileName,                   // sourceFileName
                null,                       // serials
                parsed.collectedSpecJson(), // collectedSpec (파싱 JSON)
                rawText                     // collectedSpecRaw (원본 txt)
        );

        // 기존 비파괴 보강 로직 그대로 재사용(상태 미변경·멱등). productCode 없으면 404.
        return productService.applyHardwareSerials(productCode, request);
    }

    /**
     * QC 수집 토큰 상수시간 검증. 설정 토큰이 비어있으면(미설정) 무조건 거부하고,
     * 헤더 토큰이 설정 토큰과 바이트 단위로 일치하지 않으면 401 로 막는다.
     * 비교는 타이밍 공격을 피하기 위해 {@link MessageDigest#isEqual(byte[], byte[])} 로 한다.
     */
    private void verifyQcIngestToken(String headerToken) {
        // 미설정(빈/공백) 토큰이면 blank 우회를 막기 위해 무조건 거부.
        if (qcIngestToken == null || qcIngestToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                    "QC 수집 토큰이 서버에 설정되어 있지 않습니다.");
        }
        byte[] expected = qcIngestToken.getBytes(StandardCharsets.UTF_8);
        byte[] provided = headerToken == null
                ? new byte[0]
                : headerToken.getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(expected, provided)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                    "X-QC-Token 헤더가 유효하지 않습니다.");
        }
    }

    private Long resolveCurrentUserId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal.getUserId();
        }
        return null;
    }
}
