package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tera.inventorysystemv2.dto.EnterpriseAssetDto;
import tera.inventorysystemv2.dto.EnterpriseAssetHostNamePatch;
import tera.inventorysystemv2.dto.EnterpriseAssetImportCommitRequest;
import tera.inventorysystemv2.dto.EnterpriseAssetImportPreviewResponse;
import tera.inventorysystemv2.dto.EnterpriseAssetRevisionLogDto;
import tera.inventorysystemv2.dto.EnterpriseAssetFieldValuesDto;
import tera.inventorysystemv2.dto.EnterpriseDashboardSummaryDto;
import tera.inventorysystemv2.dto.EnterpriseImportSheetDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.EnterpriseAssetService;

@RestController
@RequestMapping("/api/enterprise-assets")
@Tag(name = "엔터프라이즈 자산", description = "엔터프라이즈 서버 자산 등록/조회 API")
public class EnterpriseAssetController {
    private final EnterpriseAssetService enterpriseAssetService;

    public EnterpriseAssetController(EnterpriseAssetService enterpriseAssetService) {
        this.enterpriseAssetService = enterpriseAssetService;
    }

    @GetMapping
    @Operation(summary = "엔터프라이즈 자산 목록 검색")
    public PageResponse<EnterpriseAssetDto> search(
            @RequestParam(value = "q", defaultValue = "") String query,
            @RequestParam(value = "owner", defaultValue = "") String owner,
            @RequestParam(value = "loc", defaultValue = "") String loc,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size
    ) {
        // owner: 납품처 정확 일치("미지정"=비어 있음), loc: 대시보드 locations[].key("site|zone|rack") 또는 국사명만('|' 없음).
        // 정렬은 쿼리 ORDER BY(국사→존→열→랙→홀 숫자순→일련번호).
        return enterpriseAssetService.search(query, owner, loc, PageRequest.of(page, size));
    }

    @GetMapping("/field-values")
    @Operation(summary = "서버 등록 입력칸 자동완성 후보(사업명·국사·존·소유자·유지보수 회사·제조사·모델)")
    public EnterpriseAssetFieldValuesDto fieldValues() {
        return enterpriseAssetService.fieldValues();
    }

    @GetMapping("/dashboard")
    @Operation(summary = "엔터프라이즈 업체별 대시보드")
    public EnterpriseDashboardSummaryDto dashboard() {
        return enterpriseAssetService.dashboard();
    }

    @GetMapping("/{id:[0-9]+}")
    public EnterpriseAssetDto findById(@PathVariable Long id) {
        return enterpriseAssetService.findById(id);
    }

    @GetMapping("/{id:[0-9]+}/revisions")
    public List<EnterpriseAssetRevisionLogDto> findRevisions(@PathVariable Long id) {
        return enterpriseAssetService.findRevisionLogs(id);
    }

    @PostMapping(value = "/import/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public EnterpriseAssetImportPreviewResponse previewImport(
            @RequestParam("file") MultipartFile file,
            Authentication authentication
    ) {
        return enterpriseAssetService.previewImport(file, resolveCurrentUserId(authentication));
    }

    @GetMapping("/import-files/{id:[0-9]+}/download")
    @Operation(summary = "엑셀 업로드 원본 파일 다운로드", description = "자산 등록에 쓰인 원본 .xlsx 를 내려받습니다. 없는 id 는 404.")
    public ResponseEntity<Resource> downloadImportFile(@PathVariable Long id) {
        // 없는 id/디스크 누락은 서비스가 ResourceNotFoundException → GlobalExceptionHandler 404 JSON.
        EnterpriseAssetService.ImportFileContent content = enterpriseAssetService.loadImportFile(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(content.contentType()))
                .contentLength(content.fileSize())
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(content.originalFileName(), StandardCharsets.UTF_8)
                        .build()
                        .toString())
                .body(content.resource());
    }

    @GetMapping("/import-files/{id:[0-9]+}/sheet")
    @Operation(summary = "엑셀 업로드 원본 표 보기", description = "원본 .xlsx 를 업로드 파서와 같은 행 판정으로 표로 돌려줍니다. 비밀번호 열은 비움. 없는 id 는 404.")
    public EnterpriseImportSheetDto importSheet(@PathVariable Long id) {
        return enterpriseAssetService.loadImportSheet(id);
    }

    @PostMapping("/import/commit")
    public List<EnterpriseAssetDto> commitImport(
            @RequestBody EnterpriseAssetImportCommitRequest request,
            Authentication authentication
    ) {
        return enterpriseAssetService.commitImport(request, resolveCurrentUserId(authentication));
    }

    @PostMapping
    public EnterpriseAssetDto create(@RequestBody EnterpriseAssetDto request, Authentication authentication) {
        return enterpriseAssetService.create(request, resolveCurrentUserId(authentication));
    }

    @PutMapping("/{id:[0-9]+}")
    public EnterpriseAssetDto update(
            @PathVariable Long id,
            @RequestBody EnterpriseAssetDto request,
            Authentication authentication
    ) {
        return enterpriseAssetService.update(id, request, resolveCurrentUserId(authentication));
    }

    @PatchMapping("/{id:[0-9]+}/host-name")
    @Operation(summary = "엔터프라이즈 자산 호스트명 수정", description = "대상 시스템의 호스트명만 수정하고 새 리비전으로 기록합니다.")
    public EnterpriseAssetDto updateHostName(
            @PathVariable Long id,
            @RequestBody EnterpriseAssetHostNamePatch patch,
            Authentication authentication
    ) {
        return enterpriseAssetService.updateHostName(id, patch.hostName(), resolveCurrentUserId(authentication));
    }

    @DeleteMapping("/{id:[0-9]+}")
    public ResponseEntity<Void> delete(@PathVariable Long id, Authentication authentication) {
        enterpriseAssetService.delete(id, resolveCurrentUserId(authentication));
        return ResponseEntity.noContent().build();
    }

    private Long resolveCurrentUserId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal.getUserId();
        }
        throw new ResourceNotFoundException("로그인이 필요합니다.");
    }
}
