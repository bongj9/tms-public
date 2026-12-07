package tera.inventorysystemv2.service;

import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.IssueRequest;
import tera.inventorysystemv2.domain.IssueRequestAttachment;
import tera.inventorysystemv2.dto.IssueRequestAttachmentDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.IssueRequestAttachmentRepository;
import tera.inventorysystemv2.repository.IssueRequestRepository;
import tera.inventorysystemv2.dto.AttachmentPreviewDto;
import tera.inventorysystemv2.util.AttachmentFileValidator;
import tera.inventorysystemv2.util.OfficePreviewExtractor;

@Service
@Transactional(readOnly = true)
public class IssueRequestAttachmentService {

    private static final long MAX_FILE_SIZE = 10L * 1024L * 1024L;

    private final IssueRequestAttachmentRepository attachmentRepository;
    private final IssueRequestRepository issueRequestRepository;
    private final AppUserRepository appUserRepository;
    private final Path uploadRoot;

    public IssueRequestAttachmentService(
            IssueRequestAttachmentRepository attachmentRepository,
            IssueRequestRepository issueRequestRepository,
            AppUserRepository appUserRepository,
            @Value("${app.upload.issue-attachments-path:uploads/issue-attachments}") String uploadPath
    ) {
        this.attachmentRepository = attachmentRepository;
        this.issueRequestRepository = issueRequestRepository;
        this.appUserRepository = appUserRepository;
        this.uploadRoot = Paths.get(uploadPath).toAbsolutePath().normalize();
    }

    public List<IssueRequestAttachmentDto> findByIssueRequest(Long issueRequestId) {
        ensureIssueRequestExists(issueRequestId);
        return attachmentRepository.findByIssueRequestIdOrderByCreatedAtDesc(issueRequestId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public IssueRequestAttachmentDto upload(Long issueRequestId, MultipartFile file, Long uploadedByUserId) {
        String contentType = AttachmentFileValidator.validate(file, MAX_FILE_SIZE, "이슈 첨부");
        IssueRequest issueRequest = issueRequestRepository.findById(issueRequestId)
                .orElseThrow(() -> new ResourceNotFoundException("이슈 내역을 찾을 수 없습니다: " + issueRequestId));
        AppUser uploadedBy = uploadedByUserId == null
                ? null
                : appUserRepository.findById(uploadedByUserId).orElse(null);

        String originalName = cleanFileName(file.getOriginalFilename());
        String storedName = UUID.randomUUID() + extensionOf(originalName);
        Path directory = uploadRoot.resolve(String.valueOf(issueRequestId)).normalize();
        Path target = directory.resolve(storedName).normalize();

        if (!target.startsWith(uploadRoot)) {
            throw new IllegalArgumentException("잘못된 파일 경로입니다.");
        }

        try {
            Files.createDirectories(directory);
            file.transferTo(target);
        } catch (IOException e) {
            throw new IllegalStateException("이슈 첨부 파일 저장에 실패했습니다.", e);
        }

        IssueRequestAttachment attachment = new IssueRequestAttachment();
        attachment.setIssueRequest(issueRequest);
        attachment.setUploadedBy(uploadedBy);
        attachment.setOriginalFileName(originalName);
        attachment.setStoredFileName(storedName);
        attachment.setContentType(contentType);
        attachment.setFileSize(file.getSize());
        attachment.setStoragePath(uploadRoot.relativize(target).toString());

        return toDto(attachmentRepository.save(attachment));
    }

    /** 엑셀·워드·PPT 첨부를 새 탭 "바로 보기" 용 텍스트로. 사진·PDF 는 /content 로 직접 본다. */
    public AttachmentPreviewDto preview(Long attachmentId) {
        IssueRequestAttachment attachment = requireAttachment(attachmentId);
        try (var in = loadContent(attachmentId).resource().getInputStream()) {
            return OfficePreviewExtractor.extract(in, attachment.getOriginalFileName());
        } catch (IOException e) {
            throw new IllegalStateException("첨부 파일을 열지 못했습니다.", e);
        }
    }

    public StoredAttachmentContent loadContent(Long attachmentId) {
        IssueRequestAttachment attachment = requireAttachment(attachmentId);
        Path filePath = uploadRoot.resolve(attachment.getStoragePath()).normalize();

        if (!filePath.startsWith(uploadRoot)) {
            throw new IllegalArgumentException("잘못된 파일 경로입니다.");
        }

        try {
            Resource resource = new UrlResource(filePath.toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new ResourceNotFoundException("이슈 사진 파일을 찾을 수 없습니다: " + attachmentId);
            }
            return new StoredAttachmentContent(resource, attachment.getContentType(), attachment.getFileSize());
        } catch (MalformedURLException e) {
            throw new IllegalStateException("이슈 사진 파일 경로가 올바르지 않습니다.", e);
        }
    }

    @Transactional
    public void delete(Long attachmentId) {
        IssueRequestAttachment attachment = requireAttachment(attachmentId);
        Path filePath = uploadRoot.resolve(attachment.getStoragePath()).normalize();
        attachmentRepository.delete(attachment);
        try {
            Files.deleteIfExists(filePath);
        } catch (IOException ignored) {
            // DB 삭제가 우선이다. 남은 파일은 운영 정리 대상 로그 없이 무시한다.
        }
    }

    private void ensureIssueRequestExists(Long issueRequestId) {
        if (!issueRequestRepository.existsById(issueRequestId)) {
            throw new ResourceNotFoundException("이슈 내역을 찾을 수 없습니다: " + issueRequestId);
        }
    }

    private IssueRequestAttachment requireAttachment(Long attachmentId) {
        return attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new ResourceNotFoundException("이슈 사진을 찾을 수 없습니다: " + attachmentId));
    }

    private String cleanFileName(String fileName) {
        if (fileName == null || fileName.isBlank()) {
            return "issue-photo";
        }
        return Paths.get(fileName).getFileName().toString();
    }

    private String extensionOf(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot < 0 || dot == fileName.length() - 1) {
            return "";
        }
        String extension = fileName.substring(dot).toLowerCase(Locale.ROOT);
        return extension.length() > 12 ? "" : extension;
    }

    private IssueRequestAttachmentDto toDto(IssueRequestAttachment attachment) {
        return new IssueRequestAttachmentDto(
                attachment.getId(),
                attachment.getIssueRequest().getId(),
                attachment.getOriginalFileName(),
                attachment.getContentType(),
                attachment.getFileSize(),
                "/api/issue-requests/attachments/" + attachment.getId() + "/content",
                attachment.getCreatedAt()
        );
    }

    public record StoredAttachmentContent(Resource resource, String contentType, Long fileSize) {
    }
}
