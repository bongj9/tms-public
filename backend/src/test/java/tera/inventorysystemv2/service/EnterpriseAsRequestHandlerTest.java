package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.EnterpriseAsRequest;
import tera.inventorysystemv2.domain.EnterpriseAsRequestModificationLog;
import tera.inventorysystemv2.domain.UserStatus;
import tera.inventorysystemv2.dto.EnterpriseAsRequestDto;
import tera.inventorysystemv2.dto.EnterpriseAsRequestUpdateRequest;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestModificationLogRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetRepository;
import tera.inventorysystemv2.repository.EnterpriseSupportTicketRepository;

/** A/S 처리자 변경 — 수정 이력 기록, 비활성 사용자 거부(400 경로). */
class EnterpriseAsRequestHandlerTest {

    private final EnterpriseAsRequestRepository asRepo = mock(EnterpriseAsRequestRepository.class);
    private final AppUserRepository userRepo = mock(AppUserRepository.class);
    private final EnterpriseAsRequestModificationLogRepository logRepo = mock(EnterpriseAsRequestModificationLogRepository.class);
    private final EnterpriseAsRequestService service =
            new EnterpriseAsRequestService(asRepo, mock(EnterpriseAssetRepository.class), userRepo, logRepo,
                    mock(EnterpriseSupportTicketRepository.class));

    @Test
    void update_changesHandler_andWritesModificationLog() {
        AppUser kim = user(1L, "김철수", UserStatus.ACTIVE);
        AppUser lee = user(2L, "이영희", UserStatus.ACTIVE);
        AppUser off = user(3L, "퇴사자", UserStatus.INACTIVE);
        EnterpriseAsRequest as = new EnterpriseAsRequest();
        as.setId(10L);
        as.setIssueSummary("팬 소음");
        as.setInboundAt(java.time.LocalDateTime.of(2026, 10, 1, 9, 0));
        as.setHandledBy(kim);
        when(asRepo.findById(10L)).thenReturn(Optional.of(as));
        when(asRepo.save(any(EnterpriseAsRequest.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRepo.findById(1L)).thenReturn(Optional.of(kim));
        when(userRepo.findById(2L)).thenReturn(Optional.of(lee));
        when(userRepo.findById(3L)).thenReturn(Optional.of(off));

        EnterpriseAsRequestDto dto = service.update(10L, update(2L), 1L);

        assertThat(dto.handledById()).isEqualTo(2L);
        assertThat(dto.handledByName()).isEqualTo("이영희");
        ArgumentCaptor<EnterpriseAsRequestModificationLog> log = ArgumentCaptor.forClass(EnterpriseAsRequestModificationLog.class);
        verify(logRepo).save(log.capture());
        assertThat(log.getValue().getChangeSummary()).isEqualTo("처리자: 김철수 → 이영희");

        // 비활성/없는 사용자는 IllegalArgumentException → GlobalExceptionHandler 400 JSON.
        assertThatThrownBy(() -> service.update(10L, update(3L), 1L)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.update(10L, update(99L), 1L)).isInstanceOf(IllegalArgumentException.class);
        assertThat(as.getHandledBy()).isSameAs(lee);
    }

    private static EnterpriseAsRequestUpdateRequest update(Long handlerId) {
        return new EnterpriseAsRequestUpdateRequest(null, null, null, null, null, null, null, null, null, null, null, null, null, handlerId);
    }

    private static AppUser user(Long id, String name, UserStatus status) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setUserName(name);
        u.setStatus(status);
        return u;
    }
}
