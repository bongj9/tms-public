package tera.inventorysystemv2.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.AsStatus;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.dto.AsRequestCreateRequest;
import tera.inventorysystemv2.dto.AsRequestDto;
import tera.inventorysystemv2.dto.AsRequestUpdateRequest;
import tera.inventorysystemv2.dto.EnterpriseAsRequestCreateRequest;
import tera.inventorysystemv2.dto.SupportTicketSummaryDto;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.service.ActivityLogService;
import tera.inventorysystemv2.service.AsRequestService;
import tera.inventorysystemv2.service.EnterpriseAsRequestService;
import tera.inventorysystemv2.service.EnterpriseSupportTicketService;
import tera.inventorysystemv2.service.NotificationService;
import tera.inventorysystemv2.service.SupportTicketService;
import tera.inventorysystemv2.service.TimeTreeService;

/** Teratec 기술지원 케이스: 발행·이어서 접수·상태 계산·검색(#번호/시리얼)·마지막 건 삭제·TeraEnt 와 분리. */
@DataJpaTest
class SupportTicketTest {

    @Autowired private AsRequestRepository asRepository;
    @Autowired private ProductRepository productRepository;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private AppUserRepository userRepository;
    @Autowired private EnterpriseSupportTicketRepository ticketRepository;
    @Autowired private EnterpriseAsRequestRepository entAsRepository;
    @Autowired private EnterpriseAssetRepository assetRepository;

    private AsRequestService asService;
    private SupportTicketService ticketService;
    private Long userId;
    private Product product;

    @BeforeEach
    void setUp() {
        asService = new AsRequestService(asRepository, productRepository, userRepository,
                mock(SiteContactRepository.class), mock(CustomerContactRepository.class),
                mock(AsRequestModificationLogRepository.class), mock(NotificationService.class),
                mock(TimeTreeService.class), mock(ActivityLogService.class), ticketRepository);
        ticketService = new SupportTicketService(ticketRepository, asRepository, asService);
        AppUser u = new AppUser();
        u.setLoginId("kim");
        u.setPasswordHash("x");
        u.setUserName("김철수");
        userId = userRepository.save(u).getId();
        Customer c = new Customer();
        c.setCustomerName("알파전자");
        c = customerRepository.save(c);
        product = new Product();
        product.setProductName("TS-2000");
        product.setProductCode("TR-0042");
        product.setSystemSerialNo("SYS-777");
        product.setCustomer(c);
        product = productRepository.save(product);
    }

    @Test
    void issueContinueAndStatusCycle() {
        AsRequestDto first = asService.create(create("디스크 장애", null, 1), userId);
        Long ticketId = first.ticketId();
        assertThat(ticketId).isNotNull();
        var detail = ticketService.findById(ticketId);
        assertThat(detail.title()).isEqualTo("디스크 장애");
        assertThat(detail.createdByName()).isEqualTo("김철수");
        assertThat(detail.customerName()).isEqualTo("알파전자");

        AsRequestDto second = asService.create(create("디스크 교체", ticketId, 3), userId);
        assertThat(second.ticketId()).isEqualTo(ticketId);
        detail = ticketService.findById(ticketId);
        assertThat(detail.status()).isEqualTo("OPEN");
        assertThat(detail.entryCount()).isEqualTo(2);
        assertThat(detail.entries()).extracting(AsRequestDto::issueSummary).containsExactly("디스크 교체", "디스크 장애"); // 최근 먼저
        assertThat(detail.firstDate()).isEqualTo("2026-10-01");
        assertThat(detail.lastActivityDate()).isEqualTo("2026-10-03");
        assertThat(detail.serials()).containsExactly("TR-0042", "SYS-777");
        assertThat(ticketService.openSuggestions(product.getId(), null)).extracting(SupportTicketSummaryDto::id).containsExactly(ticketId);
        assertThat(ticketService.openSuggestions(null, "알파전자")).hasSize(1);

        // 모두 완료 → CLOSED, 진행중 안내에서 빠짐
        asService.update(first.id(), complete(), userId);
        asService.update(second.id(), complete(), userId);
        assertThat(ticketService.findById(ticketId).status()).isEqualTo("CLOSED");
        assertThat(ticketService.openSuggestions(product.getId(), null)).isEmpty();

        // 새 건 → 다시 OPEN
        asService.create(create("재발", ticketId, 5), userId);
        assertThat(ticketService.findById(ticketId).openEntryCount()).isEqualTo(1);

        // 없는 번호 → 400
        assertThatThrownBy(() -> asService.create(create("x", 999_999L, 1), userId))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void searchByNumberAndSerial() {
        Long a = asService.create(create("디스크 장애", null, 1), userId).ticketId();
        Long b = asService.create(new AsRequestCreateRequest(null, null, "메일 문의", "자유서버", null,
                AsServiceType.GENERAL, null, null, null, null, null, LocalDateTime.of(2026, 10, 2, 9, 0), null,
                null, null, null, null, null, null), userId).ticketId();

        assertThat(ticketService.search("#" + a, "")).extracting(SupportTicketSummaryDto::id).containsExactly(a);
        assertThat(ticketService.search(String.valueOf(b), "")).extracting(SupportTicketSummaryDto::id).contains(b);
        assertThat(ticketService.search("sys-777", "")).extracting(SupportTicketSummaryDto::id).containsExactly(a);
        assertThat(ticketService.search("tr-0042", "")).extracting(SupportTicketSummaryDto::id).containsExactly(a);
        assertThat(ticketService.search("자유서버", "")).extracting(SupportTicketSummaryDto::id).containsExactly(b);
        assertThat(ticketService.search("", "CLOSED")).isEmpty();
        assertThat(ticketService.search("", "OPEN")).extracting(SupportTicketSummaryDto::id).containsExactly(b, a); // 번호 큰 순
    }

    @Test
    void deletingLastEntryRemovesCase() {
        AsRequestDto first = asService.create(create("디스크 장애", null, 1), userId);
        Long ticketId = first.ticketId();
        AsRequestDto second = asService.create(create("디스크 교체", ticketId, 3), userId);

        asService.delete(second.id());
        assertThat(ticketRepository.findById(ticketId)).isPresent(); // 아직 1건 남음
        asService.delete(first.id());
        assertThat(ticketRepository.findById(ticketId)).isEmpty();   // 마지막 건과 함께 케이스도 삭제
    }

    @Test
    void teratecAndTeraEntCasesStaySeparate() {
        var entAsService = new EnterpriseAsRequestService(entAsRepository, assetRepository, userRepository,
                mock(EnterpriseAsRequestModificationLogRepository.class), ticketRepository);
        var entTicketService = new EnterpriseSupportTicketService(ticketRepository, entAsRepository, assetRepository, entAsService, userRepository);

        Long teratec = asService.create(create("디스크 장애", null, 1), userId).ticketId();
        Long teraEnt = entAsService.create(new EnterpriseAsRequestCreateRequest(null, "디스크 장애", "자유서버",
                AsServiceType.GENERAL, null, null, null, LocalDateTime.of(2026, 10, 2, 9, 0), null, null,
                null, null, null), userId).ticketId();

        assertThat(teraEnt).isGreaterThan(teratec); // 같은 번호 흐름
        assertThat(entTicketService.search("디스크", "")).extracting(s -> s.id()).containsExactly(teraEnt);
        assertThat(ticketService.search("디스크", "")).extracting(SupportTicketSummaryDto::id).containsExactly(teratec);
        assertThatThrownBy(() -> entTicketService.findById(teratec)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> ticketService.findById(teraEnt)).isInstanceOf(ResourceNotFoundException.class);
        // 서로의 번호로 이어서 접수할 수 없다
        assertThatThrownBy(() -> asService.create(create("x", teraEnt, 1), userId)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> entAsService.create(new EnterpriseAsRequestCreateRequest(null, "x", "자유서버",
                AsServiceType.GENERAL, null, null, null, null, null, null, null, null, teratec), userId))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private AsRequestCreateRequest create(String summary, Long ticketId, int day) {
        return new AsRequestCreateRequest(product.getId(), null, summary, null, null, AsServiceType.INBOUND,
                null, null, null, null, null, LocalDateTime.of(2026, 10, day, 9, 0), null, null, null, null, null, null, ticketId);
    }

    private static AsRequestUpdateRequest complete() {
        return new AsRequestUpdateRequest(null, AsStatus.COMPLETED, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null);
    }
}
