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
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tera.inventorysystemv2.dto.AttachmentPreviewDto;
import tera.inventorysystemv2.dto.EnterpriseAsRequestAttachmentDto;
import tera.inventorysystemv2.dto.EnterpriseAsRequestCreateRequest;
import tera.inventorysystemv2.dto.EnterpriseAsRequestDto;
import tera.inventorysystemv2.dto.EnterpriseAsRequestModificationLogDto;
import tera.inventorysystemv2.dto.EnterpriseAsRequestUpdateRequest;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.EnterpriseAsRequestAttachmentService;
import tera.inventorysystemv2.service.EnterpriseAsRequestService;

@RestController
@RequestMapping("/api/enterprise-as-requests")
@Tag(name = "엔터프라이즈 기술지원 관리", description = "엔터프라이즈 자산 기준 기술지원 접수 및 이력 API")
public class EnterpriseAsController {

    private final EnterpriseAsRequestService asRequestService;
    private final EnterpriseAsRequestAttachmentService attachmentService;

    public EnterpriseAsController(
            EnterpriseAsRequestService asRequestService,
            EnterpriseAsRequestAttachmentService attachmentService
    ) {
        this.asRequestService = asRequestService;
        this.attachmentService = attachmentService;
    }

    @GetMapping
    @Operation(summary = "엔터프라이즈 기술지원 목록 검색")
    public List<EnterpriseAsRequestDto> search(@RequestParam(value = "q", defaultValue = "") String query) {
        return asRequestService.search(query);
    }

    @GetMapping("/{id:[0-9]+}")
    public EnterpriseAsRequestDto findById(@PathVariable Long id) {
        return asRequestService.findById(id);
    }

    @GetMapping("/by-asset/{assetId:[0-9]+}")
    public List<EnterpriseAsRequestDto> findByAsset(@PathVariable Long assetId) {
        return asRequestService.findByAsset(assetId);
    }

    @GetMapping("/by-project")
    @Operation(summary = "사업명으로 엔터프라이즈 기술지원 조회(요청 사업명 또는 연결 서버 사업명)")
    public List<EnterpriseAsRequestDto> findByProject(@RequestParam(value = "name", defaultValue = "") String name) {
        return asRequestService.findByProject(name);
    }

    @PostMapping
    public EnterpriseAsRequestDto create(
            @Valid @RequestBody EnterpriseAsRequestCreateRequest request,
            Authentication authentication
    ) {
        return asRequestService.create(request, resolveCurrentUserId(authentication));
    }

    @PatchMapping("/{id:[0-9]+}")
    @Operation(summary = "엔터프라이즈 기술지원 내용/상태 수정", description = "변경된 필드는 수정 이력(감사 로그)에 자동 기록됩니다.")
    public EnterpriseAsRequestDto update(
            @PathVariable Long id,
            @RequestBody EnterpriseAsRequestUpdateRequest request,
            Authentication authentication
    ) {
        // 수정자 추적: 로그인 사용자 id 를 추출해 서비스로 전달(비로그인/시스템이면 null → 로그는 수정자 없이 기록).
        Long modifierUserId = resolveCurrentUserIdOrNull(authentication);
        return asRequestService.update(id, request, modifierUserId);
    }

    @GetMapping("/{id:[0-9]+}/modifications")
    @Operation(summary = "엔터프라이즈 기술지원 수정 이력 조회", description = "누가·언제·무엇을 어떻게 수정했는지 최신순으로 반환합니다.")
    public List<EnterpriseAsRequestModificationLogDto> findModifications(@PathVariable Long id) {
        return asRequestService.findModifications(id);
    }

    @DeleteMapping("/{id:[0-9]+}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        asRequestService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id:[0-9]+}/attachments")
    public List<EnterpriseAsRequestAttachmentDto> findAttachments(@PathVariable Long id) {
        return attachmentService.findByAsRequest(id);
    }

    @PostMapping(value = "/{id:[0-9]+}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public EnterpriseAsRequestAttachmentDto uploadAttachment(
            @PathVariable Long id,
            @RequestParam("file") MultipartFile file,
            Authentication authentication
    ) {
        return attachmentService.upload(id, file, resolveCurrentUserId(authentication));
    }

    @GetMapping("/attachments/{attachmentId:[0-9]+}/content")
    public ResponseEntity<Resource> getAttachmentContent(@PathVariable Long attachmentId) {
        EnterpriseAsRequestAttachmentService.StoredAttachmentContent content = attachmentService.loadContent(attachmentId);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(content.contentType()))
                .contentLength(content.fileSize())
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=300")
                .body(content.resource());
    }

    @GetMapping("/attachments/{attachmentId:[0-9]+}/preview")
    public AttachmentPreviewDto getAttachmentPreview(@PathVariable Long attachmentId) {
        return attachmentService.preview(attachmentId);
    }

    @DeleteMapping("/attachments/{attachmentId:[0-9]+}")
    public ResponseEntity<Void> deleteAttachment(@PathVariable Long attachmentId) {
        attachmentService.delete(attachmentId);
        return ResponseEntity.noContent().build();
    }

    private Long resolveCurrentUserId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal.getUserId();
        }
        throw new ResourceNotFoundException("로그인이 필요합니다.");
    }

    /** 수정 이력 기록용: 비로그인/시스템이면 예외 대신 null 을 돌려 로그를 수정자 없이 남긴다. */
    private Long resolveCurrentUserIdOrNull(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal.getUserId();
        }
        return null;
    }
}
