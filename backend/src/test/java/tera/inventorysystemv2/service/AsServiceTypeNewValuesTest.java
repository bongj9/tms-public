package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.AsRequest;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.EnterpriseAsRequest;
import tera.inventorysystemv2.domain.UserStatus;
import tera.inventorysystemv2.dto.AsRequestCreateRequest;
import tera.inventorysystemv2.dto.AsRequestUpdateRequest;
import tera.inventorysystemv2.dto.EnterpriseAsRequestCreateRequest;
import tera.inventorysystemv2.dto.EnterpriseAsRequestUpdateRequest;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.AsRequestModificationLogRepository;
import tera.inventorysystemv2.repository.AsRequestRepository;
import tera.inventorysystemv2.repository.CustomerContactRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestModificationLogRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetRepository;
import tera.inventorysystemv2.repository.EnterpriseSupportTicketRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteContactRepository;

/** 처리 유형 3종 — 일반대응(GENERAL)=대응일(inboundAt), 현장지원=방문일. Teratec·TeraEnt 공통. */
class AsServiceTypeNewValuesTest {

    private final AppUser kim = user();

    // ---- Teratec as_request ----
    private final AsRequestRepository asRepo = mock(AsRequestRepository.class);
    private final AppUserRepository userRepo = mock(AppUserRepository.class);
    private final AsRequestService asService = new AsRequestService(
            asRepo, mock(ProductRepository.class), userRepo, mock(SiteContactRepository.class),
            mock(CustomerContactRepository.class), mock(AsRequestModificationLogRepository.class),
            mock(NotificationService.class), mock(TimeTreeService.class), mock(ActivityLogService.class),
            mock(EnterpriseSupportTicketRepository.class));

    // ---- TeraEnt enterprise_as_request ----
    private final EnterpriseAsRequestRepository entRepo = mock(EnterpriseAsRequestRepository.class);
    private final EnterpriseAsRequestService entService = new EnterpriseAsRequestService(
            entRepo, mock(EnterpriseAssetRepository.class), userRepo, mock(EnterpriseAsRequestModificationLogRepository.class),
            mock(EnterpriseSupportTicketRepository.class));

    {
        when(userRepo.findById(1L)).thenReturn(Optional.of(kim));
        when(asRepo.save(any(AsRequest.class))).thenAnswer(inv -> inv.getArgument(0));
        when(entRepo.save(any(EnterpriseAsRequest.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void teratec_createAndUpdate_withNewTypes() {
        // 일반대응: inboundAt 미지정 → 접수 시점으로 대응일 자동 채움
        var general = asService.create(create(AsServiceType.GENERAL), 1L);
        assertThat(general.serviceType()).isEqualTo(AsServiceType.GENERAL);
        assertThat(general.inboundAt()).isNotNull();

        // 현장지원 → 일반대응 전환: 방문일(visitDate) 정리, 대응일(inboundAt) 세팅
        LocalDateTime handledAt = LocalDateTime.of(2026, 10, 7, 10, 0);
        AsRequest entity = new AsRequest();
        entity.setId(10L);
        entity.setIssueSummary("원격 점검");
        entity.setFreeProductInfo("서버A");
        entity.setServiceType(AsServiceType.FIELD_VISIT);
        entity.setVisitDate(LocalDate.of(2026, 10, 1));
        entity.setSiteContactNameSnapshot("현장담당");
        entity.setHandledBy(kim);
        when(asRepo.findById(10L)).thenReturn(Optional.of(entity));
        var updated = asService.update(10L, new AsRequestUpdateRequest(
                null, null, null, null, null, null, null, null,
                AsServiceType.GENERAL, null, null, null, null, null, handledAt, null, null, null,
                null, null, null), 1L);
        assertThat(updated.serviceType()).isEqualTo(AsServiceType.GENERAL);
        assertThat(updated.inboundAt()).isEqualTo(handledAt);
        assertThat(updated.visitDate()).isNull();

        // 일반대응 대응일 없이 전환하면 거부(400)
        entity.setInboundAt(null);
        entity.setServiceType(AsServiceType.FIELD_VISIT);
        assertThatThrownBy(() -> asService.update(10L, new AsRequestUpdateRequest(
                null, null, null, null, null, null, null, null,
                AsServiceType.GENERAL, null, null, null, null, null, null, null, null, null,
                null, null, null), 1L)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void enterprise_createAndUpdate_withNewTypes() {
        var general = entService.create(new EnterpriseAsRequestCreateRequest(
                null, "메일 문의", "서버A", AsServiceType.GENERAL, null, null, null, null, null, null, null, null, null), 1L);
        assertThat(general.serviceType()).isEqualTo(AsServiceType.GENERAL);
        assertThat(general.inboundAt()).isNotNull();

        EnterpriseAsRequest entity = new EnterpriseAsRequest();
        entity.setId(20L);
        entity.setIssueSummary("팬 소음");
        entity.setInboundAt(LocalDateTime.of(2026, 10, 1, 9, 0));
        entity.setHandledBy(kim);
        when(entRepo.findById(20L)).thenReturn(Optional.of(entity));
        var updated = entService.update(20L, new EnterpriseAsRequestUpdateRequest(
                null, null, null, null, AsServiceType.GENERAL, null, null, null, null, null, null, null, null, null), 1L);
        assertThat(updated.serviceType()).isEqualTo(AsServiceType.GENERAL);
    }

    private static AsRequestCreateRequest create(AsServiceType type) {
        return new AsRequestCreateRequest(null, null, "점검 요청", "서버A", null, type, null, null,
                null, null, null, null, null, null, null, null, null, null, null);
    }

    private static AppUser user() {
        AppUser u = new AppUser();
        u.setId(1L);
        u.setUserName("김철수");
        u.setStatus(UserStatus.ACTIVE);
        return u;
    }
}
