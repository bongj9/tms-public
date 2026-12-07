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
import tera.inventorysystemv2.domain.EnterpriseAsRequest;
import tera.inventorysystemv2.domain.EnterpriseAsRequestAttachment;
import tera.inventorysystemv2.dto.EnterpriseAsRequestAttachmentDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestAttachmentRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestRepository;
import tera.inventorysystemv2.dto.AttachmentPreviewDto;
import tera.inventorysystemv2.util.AttachmentFileValidator;
import tera.inventorysystemv2.util.OfficePreviewExtractor;

@Service
@Transactional(readOnly = true)
public class EnterpriseAsRequestAttachmentService {
    private static final long MAX_FILE_SIZE = 10L * 1024L * 1024L;

    private final EnterpriseAsRequestAttachmentRepository attachmentRepository;
    private final EnterpriseAsRequestRepository asRequestRepository;
    private final AppUserRepository appUserRepository;
    private final Path uploadRoot;

    public EnterpriseAsRequestAttachmentService(
            EnterpriseAsRequestAttachmentRepository attachmentRepository,
            EnterpriseAsRequestRepository asRequestRepository,
            AppUserRepository appUserRepository,
            @Value("${app.upload.enterprise-as-attachments-path:uploads/enterprise-as-attachments}") String uploadPath
    ) {
        this.attachmentRepository = attachmentRepository;
        this.asRequestRepository = asRequestRepository;
        this.appUserRepository = appUserRepository;
        this.uploadRoot = Paths.get(uploadPath).toAbsolutePath().normalize();
    }

    public List<EnterpriseAsRequestAttachmentDto> findByAsRequest(Long asRequestId) {
        ensureAsRequestExists(asRequestId);
        return attachmentRepository.findByAsRequestIdOrderByCreatedAtDesc(asRequestId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public EnterpriseAsRequestAttachmentDto upload(Long asRequestId, MultipartFile file, Long uploadedByUserId) {
        String contentType = AttachmentFileValidator.validate(file, MAX_FILE_SIZE, "기술지원 첨부");
        EnterpriseAsRequest asRequest = asRequestRepository.findById(asRequestId)
                .orElseThrow(() -> new ResourceNotFoundException("엔터프라이즈 기술지원 내역을 찾을 수 없습니다: " + asRequestId));
        AppUser uploadedBy = uploadedByUserId == null
                ? null
                : appUserRepository.findById(uploadedByUserId).orElse(null);

        String originalName = cleanFileName(file.getOriginalFilename());
        String storedName = UUID.randomUUID() + extensionOf(originalName);
        Path directory = uploadRoot.resolve(String.valueOf(asRequestId)).normalize();
        Path target = directory.resolve(storedName).normalize();
        if (!target.startsWith(uploadRoot)) {
            throw new IllegalArgumentException("잘못된 파일 경로입니다.");
        }

        try {
            Files.createDirectories(directory);
            file.transferTo(target);
        } catch (IOException e) {
            throw new IllegalStateException("엔터프라이즈 기술지원 첨부 파일 저장에 실패했습니다.", e);
        }

        EnterpriseAsRequestAttachment attachment = new EnterpriseAsRequestAttachment();
        attachment.setAsRequest(asRequest);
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
        EnterpriseAsRequestAttachment attachment = requireAttachment(attachmentId);
        try (var in = loadContent(attachmentId).resource().getInputStream()) {
            return OfficePreviewExtractor.extract(in, attachment.getOriginalFileName());
        } catch (java.io.IOException e) {
            throw new IllegalStateException("첨부 파일을 열지 못했습니다.", e);
        }
    }

    public StoredAttachmentContent loadContent(Long attachmentId) {
        EnterpriseAsRequestAttachment attachment = requireAttachment(attachmentId);
        Path filePath = uploadRoot.resolve(attachment.getStoragePath()).normalize();
        if (!filePath.startsWith(uploadRoot)) {
            throw new IllegalArgumentException("잘못된 파일 경로입니다.");
        }
        try {
            Resource resource = new UrlResource(filePath.toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new ResourceNotFoundException("엔터프라이즈 기술지원 사진 파일을 찾을 수 없습니다: " + attachmentId);
            }
            return new StoredAttachmentContent(resource, attachment.getContentType(), attachment.getFileSize());
        } catch (MalformedURLException e) {
            throw new IllegalStateException("엔터프라이즈 기술지원 사진 파일 경로가 올바르지 않습니다.", e);
        }
    }

    @Transactional
    public void delete(Long attachmentId) {
        EnterpriseAsRequestAttachment attachment = requireAttachment(attachmentId);
        Path filePath = uploadRoot.resolve(attachment.getStoragePath()).normalize();
        attachmentRepository.delete(attachment);
        try {
            Files.deleteIfExists(filePath);
        } catch (IOException ignored) {
        }
    }


    private void ensureAsRequestExists(Long asRequestId) {
        if (!asRequestRepository.existsById(asRequestId)) {
            throw new ResourceNotFoundException("엔터프라이즈 기술지원 내역을 찾을 수 없습니다: " + asRequestId);
        }
    }

    private EnterpriseAsRequestAttachment requireAttachment(Long attachmentId) {
        return attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new ResourceNotFoundException("엔터프라이즈 기술지원 사진을 찾을 수 없습니다: " + attachmentId));
    }

    private String cleanFileName(String fileName) {
        if (fileName == null || fileName.isBlank()) return "enterprise-as-photo";
        return Paths.get(fileName).getFileName().toString();
    }

    private String extensionOf(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot < 0 || dot == fileName.length() - 1) return "";
        String extension = fileName.substring(dot).toLowerCase(Locale.ROOT);
        return extension.length() > 12 ? "" : extension;
    }

    private EnterpriseAsRequestAttachmentDto toDto(EnterpriseAsRequestAttachment attachment) {
        return new EnterpriseAsRequestAttachmentDto(
                attachment.getId(),
                attachment.getAsRequest().getId(),
                attachment.getOriginalFileName(),
                attachment.getContentType(),
                attachment.getFileSize(),
                "/api/enterprise-as-requests/attachments/" + attachment.getId() + "/content",
                attachment.getCreatedAt()
        );
    }

    public record StoredAttachmentContent(Resource resource, String contentType, Long fileSize) {
    }
}
