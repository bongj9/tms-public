package tera.inventorysystemv2.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.AsStatus;
import tera.inventorysystemv2.domain.EnterpriseAsRequest;
import tera.inventorysystemv2.domain.EnterpriseAsset;
import tera.inventorysystemv2.dto.EnterpriseAsRequestCreateRequest;
import tera.inventorysystemv2.dto.EnterpriseAsRequestDto;
import tera.inventorysystemv2.dto.EnterpriseAsRequestUpdateRequest;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketCreateRequest;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketSummaryDto;
import tera.inventorysystemv2.service.EnterpriseAsRequestService;
import tera.inventorysystemv2.service.EnterpriseSupportTicketService;

/** 기술지원 티켓: 발행·이어서 추가·상태 계산(OPEN↔CLOSED)·검색(#번호/시리얼)·진행중 제안. */
@DataJpaTest
class EnterpriseSupportTicketTest {

    @Autowired private EnterpriseAsRequestRepository asRepository;
    @Autowired private EnterpriseAssetRepository assetRepository;
    @Autowired private AppUserRepository userRepository;
    @Autowired private EnterpriseSupportTicketRepository ticketRepository;

    private EnterpriseAsRequestService asService;
    private EnterpriseSupportTicketService ticketService;
    private Long userId;
    private EnterpriseAsset server;

    @BeforeEach
    void setUp() {
        asService = new EnterpriseAsRequestService(asRepository, assetRepository, userRepository,
                mock(EnterpriseAsRequestModificationLogRepository.class), ticketRepository);
        ticketService = new EnterpriseSupportTicketService(ticketRepository, asRepository, assetRepository, asService, userRepository);
        AppUser u = new AppUser();
        u.setLoginId("kim");
        u.setPasswordHash("x");
        u.setUserName("김철수");
        userId = userRepository.save(u).getId();
        server = new EnterpriseAsset();
        server.setSerialNumber("SN-777");
        server.setProjectName("알파사업");
        server = assetRepository.save(server);
    }

    @Test
    void issueContinueAndStatusCycle() {
        EnterpriseAsRequestDto first = asService.create(create("디스크 장애", null, 1), userId);
        Long ticketId = first.ticketId();
        assertThat(ticketId).isNotNull();
        var detail = ticketService.findById(ticketId);
        assertThat(detail.title()).isEqualTo("디스크 장애");
        assertThat(detail.projectName()).isEqualTo("알파사업"); // 서버 사업명으로 채움
        assertThat(detail.createdByName()).isEqualTo("김철수");

        EnterpriseAsRequestDto second = asService.create(create("디스크 교체", ticketId, 3), userId);
        assertThat(second.ticketId()).isEqualTo(ticketId);
        detail = ticketService.findById(ticketId);
        assertThat(detail.status()).isEqualTo("OPEN");
        assertThat(detail.entryCount()).isEqualTo(2);
        assertThat(detail.entries()).extracting(EnterpriseAsRequestDto::issueSummary).containsExactly("디스크 교체", "디스크 장애"); // 최근 먼저
        assertThat(detail.firstDate()).isEqualTo("2026-10-01");
        assertThat(detail.lastActivityDate()).isEqualTo("2026-10-03");
        assertThat(detail.serials()).containsExactly("SN-777");

        // 조치 모두 완료 → CLOSED
        asService.update(first.id(), complete(), userId);
        asService.update(second.id(), complete(), userId);
        assertThat(ticketService.findById(ticketId).status()).isEqualTo("CLOSED");
        assertThat(ticketService.openSuggestions(server.getId(), null)).isEmpty();

        // 새 조치 → 다시 OPEN
        asService.create(create("재발", ticketId, 5), userId);
        var reopened = ticketService.findById(ticketId);
        assertThat(reopened.status()).isEqualTo("OPEN");
        assertThat(reopened.openEntryCount()).isEqualTo(1);
        assertThat(ticketService.openSuggestions(server.getId(), null)).extracting(EnterpriseSupportTicketSummaryDto::id)
                .containsExactly(ticketId);
        assertThat(ticketService.openSuggestions(null, "알파사업")).hasSize(1);

        // 없는 티켓 번호 → IllegalArgumentException(400)
        assertThatThrownBy(() -> asService.create(create("x", 999_999L, 1), userId))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void deletingLastEntryRemovesCase() {
        EnterpriseAsRequestDto first = asService.create(create("디스크 장애", null, 1), userId);
        Long ticketId = first.ticketId();
        EnterpriseAsRequestDto second = asService.create(create("디스크 교체", ticketId, 3), userId);

        asService.delete(second.id());
        assertThat(ticketRepository.findById(ticketId)).isPresent(); // 아직 1건 남음
        asService.delete(first.id());
        assertThat(ticketRepository.findById(ticketId)).isEmpty();   // 마지막 건과 함께 케이스도 삭제
    }

    @Test
    void searchByNumberAndSerial() {
        Long a = asService.create(create("디스크 장애", null, 1), userId).ticketId();
        Long b = asService.create(new EnterpriseAsRequestCreateRequest(null, "메일 문의", "자유서버",
                AsServiceType.GENERAL, null, null, null, LocalDateTime.of(2026, 10, 2, 9, 0), null, null,
                "베타사업", null, null), userId).ticketId();

        assertThat(ticketService.search("#" + a, "")).extracting(EnterpriseSupportTicketSummaryDto::id).containsExactly(a);
        assertThat(ticketService.search(String.valueOf(b), "")).extracting(EnterpriseSupportTicketSummaryDto::id).contains(b);
        assertThat(ticketService.search("sn-777", "")).extracting(EnterpriseSupportTicketSummaryDto::id).containsExactly(a);
        assertThat(ticketService.search("베타", "")).extracting(EnterpriseSupportTicketSummaryDto::id).containsExactly(b);
        assertThat(ticketService.search("", "CLOSED")).isEmpty();
        assertThat(ticketService.search("", "OPEN")).hasSize(2);
    }

    @Test
    void bundleLegacyEntriesIntoTicket() {
        // 같은 서버의 예전 리비전(국사 구) + 최신 리비전(국사 신). sites 는 최신 리비전 값.
        EnterpriseAsset old = new EnterpriseAsset();
        old.setSerialNumber("SN-OLD");
        old.setLocationSite("구국사");
        old.setProjectName("감마사업");
        old.setIsLatest("N");
        old = assetRepository.save(old);
        old.setOriginId(old.getId());
        EnterpriseAsset latest = new EnterpriseAsset();
        latest.setSerialNumber("SN-OLD");
        latest.setLocationSite("신국사");
        latest.setProjectName("감마사업");
        latest.setOriginId(old.getId());
        latest.setRevisionId(1);
        assetRepository.save(latest);

        Long e1 = asRepository.save(legacy("예전 장애", old, 2)).getId();
        Long e2 = asRepository.save(legacy("예전 재방문", old, 4)).getId();
        Long e3 = asRepository.save(legacy("다른 건", null, 5)).getId();

        var ticket = ticketService.create(new EnterpriseSupportTicketCreateRequest("예전 장애", null, true, List.of(e2, e1)), userId);
        assertThat(ticket.legacy()).isTrue();
        assertThat(ticket.projectName()).isEqualTo("감마사업"); // 가장 이른 조치의 사업명
        assertThat(ticket.sites()).containsExactly("신국사");
        assertThat(ticket.status()).isEqualTo("CLOSED");
        assertThat(ticket.entries()).extracting(EnterpriseAsRequestDto::id).containsExactly(e2, e1);
        assertThat(ticket.entries()).allMatch(d -> ticket.id().equals(d.ticketId()));
        assertThat(ticketService.search("#" + ticket.id(), "").get(0).sites()).containsExactly("신국사");

        // 이미 묶인 건이 섞이면 거부, 없는 id 도 거부
        assertThatThrownBy(() -> ticketService.create(new EnterpriseSupportTicketCreateRequest("x", null, true, List.of(e3, e1)), userId))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> ticketService.create(new EnterpriseSupportTicketCreateRequest("x", null, true, List.of(999_999L)), userId))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(asRepository.findById(e3).orElseThrow().getTicket()).isNull(); // 실패 시 묶이지 않음
    }

    private static EnterpriseAsRequest legacy(String summary, EnterpriseAsset asset, int day) {
        EnterpriseAsRequest r = new EnterpriseAsRequest();
        r.setIssueSummary(summary);
        r.setAsset(asset);
        r.setStatus(AsStatus.COMPLETED);
        r.setInboundAt(LocalDateTime.of(2025, 3, day, 9, 0));
        if (asset == null) r.setFreeAssetInfo("자유");
        return r;
    }

    private EnterpriseAsRequestCreateRequest create(String summary, Long ticketId, int day) {
        return new EnterpriseAsRequestCreateRequest(server.getId(), summary, null, AsServiceType.INBOUND,
                null, null, null, LocalDateTime.of(2026, 10, day, 9, 0), null, null, null, null, ticketId);
    }

    private static EnterpriseAsRequestUpdateRequest complete() {
        return new EnterpriseAsRequestUpdateRequest(null, null, null, AsStatus.COMPLETED,
                null, null, null, null, null, null, null, null, null, null);
    }
}
