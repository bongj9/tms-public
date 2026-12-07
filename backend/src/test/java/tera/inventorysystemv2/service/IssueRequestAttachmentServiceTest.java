package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.nio.file.Path;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import tera.inventorysystemv2.domain.IssueRequest;
import tera.inventorysystemv2.domain.IssueRequestAttachment;
import tera.inventorysystemv2.dto.IssueRequestAttachmentDto;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.IssueRequestAttachmentRepository;
import tera.inventorysystemv2.repository.IssueRequestRepository;

/** 이슈 첨부 — 사진 전용에서 문서(PDF 등)까지 허용. 저장 Content-Type 은 서버가 확장자로 정한다. */
class IssueRequestAttachmentServiceTest {

    @TempDir Path uploadDir;

    private final IssueRequestAttachmentRepository attachmentRepository = mock(IssueRequestAttachmentRepository.class);
    private final IssueRequestRepository issueRequestRepository = mock(IssueRequestRepository.class);

    private IssueRequestAttachmentService service() {
        return new IssueRequestAttachmentService(attachmentRepository, issueRequestRepository,
                mock(AppUserRepository.class), uploadDir.toString());
    }

    @Test
    void upload_pdf_isAccepted_andStoredAsApplicationPdf() {
        IssueRequest issue = new IssueRequest();
        issue.setId(1L);
        when(issueRequestRepository.findById(1L)).thenReturn(Optional.of(issue));
        when(attachmentRepository.save(any(IssueRequestAttachment.class))).thenAnswer(inv -> inv.getArgument(0));

        // 브라우저가 octet-stream 으로 보내도 확장자+magic 기준으로 바로잡혀야 한다.
        MockMultipartFile pdf = new MockMultipartFile("file", "보고서.pdf", "application/octet-stream",
                "%PDF-1.4 test".getBytes());
        IssueRequestAttachmentDto dto = service().upload(1L, pdf, null);

        assertThat(dto.contentType()).isEqualTo("application/pdf");
        assertThat(dto.originalFileName()).isEqualTo("보고서.pdf");
    }

    @Test
    void upload_exe_isRejected() {
        MockMultipartFile exe = new MockMultipartFile("file", "setup.exe", "application/octet-stream",
                new byte[] {'M', 'Z', 0, 0});

        assertThatThrownBy(() -> service().upload(1L, exe, null))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
