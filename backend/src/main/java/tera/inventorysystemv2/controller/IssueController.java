package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tera.inventorysystemv2.dto.AttachmentPreviewDto;
import tera.inventorysystemv2.dto.IssueRequestAttachmentDto;
import tera.inventorysystemv2.dto.IssueRequestCreateRequest;
import tera.inventorysystemv2.dto.IssueRequestDto;
import tera.inventorysystemv2.dto.IssueRequestModificationLogDto;
import tera.inventorysystemv2.dto.IssueRequestUpdateRequest;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.IssueRequestAttachmentService;
import tera.inventorysystemv2.service.IssueRequestService;

@RestController
@RequestMapping("/api/issue-requests")
@Tag(name = "이슈 관리", description = "이슈 접수 및 이력 조회 API")
public class IssueController {

    private final IssueRequestService issueRequestService;
    private final IssueRequestAttachmentService attachmentService;

    public IssueController(IssueRequestService issueRequestService, IssueRequestAttachmentService attachmentService) {
        this.issueRequestService = issueRequestService;
        this.attachmentService = attachmentService;
    }

    @GetMapping
    @Operation(summary = "이슈 목록 검색", description = "서버명, 고객사명, 사내 시리얼번호, 납품 사이트명/지역으로 검색합니다. siteId / handledById 로 필터 가능.")
    public List<IssueRequestDto> search(
            @RequestParam(value = "q", defaultValue = "") String query,
            @RequestParam(value = "siteId", required = false) Long siteId,
            // 처리자(handledBy) 필터 — "내 담당 이슈" 서버측 필터용. 미지정이면 전체.
            @RequestParam(value = "handledById", required = false) Long handledById
    ) {
        return issueRequestService.search(query, siteId, handledById);
    }

    @GetMapping("/{id:[0-9]+}")
    @Operation(summary = "이슈 상세 조회")
    public IssueRequestDto findById(@PathVariable Long id) {
        return issueRequestService.findById(id);
    }

    @GetMapping("/{id:[0-9]+}/attachments")
    @Operation(summary = "이슈 사진 목록 조회")
    public List<IssueRequestAttachmentDto> findAttachments(@PathVariable Long id) {
        return attachmentService.findByIssueRequest(id);
    }

    @PostMapping(value = "/{id:[0-9]+}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "이슈 사진 업로드")
    public IssueRequestAttachmentDto uploadAttachment(
            @PathVariable Long id,
            @RequestParam("file") MultipartFile file,
            Authentication authentication
    ) {
        Long userId = resolveCurrentUserId(authentication);
        if (userId == null) throw new ResourceNotFoundException("로그인이 필요합니다.");
        return attachmentService.upload(id, file, userId);
    }

    @GetMapping("/attachments/{attachmentId:[0-9]+}/content")
    @Operation(summary = "이슈 사진 파일 조회")
    public ResponseEntity<Resource> getAttachmentContent(@PathVariable Long attachmentId) {
        IssueRequestAttachmentService.StoredAttachmentContent content = attachmentService.loadContent(attachmentId);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(content.contentType()))
                .contentLength(content.fileSize())
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=300")
                .body(content.resource());
    }

    @GetMapping("/attachments/{attachmentId:[0-9]+}/preview")
    @Operation(summary = "이슈 첨부 문서 미리보기(엑셀·워드·PPT 텍스트)")
    public AttachmentPreviewDto getAttachmentPreview(@PathVariable Long attachmentId) {
        return attachmentService.preview(attachmentId);
    }

    @DeleteMapping("/attachments/{attachmentId:[0-9]+}")
    @Operation(summary = "이슈 사진 삭제")
    public ResponseEntity<Void> deleteAttachment(@PathVariable Long attachmentId) {
        attachmentService.delete(attachmentId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/by-product/{productId}")
    @Operation(summary = "제품별 이슈 전체 이력 조회")
    public List<IssueRequestDto> findByProduct(@PathVariable Long productId) {
        return issueRequestService.findByProductId(productId);
    }

    @GetMapping("/by-products")
    @Operation(summary = "여러 제품의 이슈 이력 일괄 조회", description = "productIds=1,2,3 형태로 전달")
    public List<IssueRequestDto> findByProducts(@RequestParam("productIds") List<Long> productIds) {
        return issueRequestService.findByProductIds(productIds);
    }

    @PostMapping
    @Operation(summary = "이슈 접수", description = "로그인한 사용자가 자동으로 처리자로 등록됩니다.")
    public ResponseEntity<IssueRequestDto> create(
            @Valid @RequestBody IssueRequestCreateRequest request,
            Authentication authentication
    ) {
        Long userId = resolveCurrentUserId(authentication);
        if (userId == null) throw new ResourceNotFoundException("로그인이 필요합니다.");
        return ResponseEntity.ok(issueRequestService.create(request, userId));
    }

    @PatchMapping("/{id:[0-9]+}")
    @Operation(summary = "이슈 내용/상태 수정", description = "변경된 필드는 수정 이력(감사 로그)에 자동 기록됩니다.")
    public IssueRequestDto update(
            @PathVariable Long id,
            @RequestBody IssueRequestUpdateRequest request,
            Authentication authentication
    ) {
        // 수정자 추적: 로그인 사용자 id 를 추출해 서비스로 전달(비로그인/시스템이면 null → 로그는 수정자 없이 기록).
        Long modifierUserId = resolveCurrentUserId(authentication);
        return issueRequestService.update(id, request, modifierUserId);
    }

    @GetMapping("/{id:[0-9]+}/modifications")
    @Operation(summary = "이슈 수정 이력 조회", description = "누가·언제·무엇을 어떻게 수정했는지 최신순으로 반환합니다.")
    public List<IssueRequestModificationLogDto> findModifications(@PathVariable Long id) {
        return issueRequestService.findModifications(id);
    }

    @DeleteMapping("/{id:[0-9]+}")
    @Operation(summary = "이슈 삭제")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        issueRequestService.delete(id);
        return ResponseEntity.noContent().build();
    }

    private Long resolveCurrentUserId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal.getUserId();
        }
        return null;
    }
}
