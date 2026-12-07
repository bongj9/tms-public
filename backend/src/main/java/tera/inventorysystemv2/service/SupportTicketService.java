package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AsRequest;
import tera.inventorysystemv2.domain.AsStatus;
import tera.inventorysystemv2.domain.EnterpriseSupportTicket;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.SupportTicketScope;
import tera.inventorysystemv2.dto.SupportTicketDto;
import tera.inventorysystemv2.dto.SupportTicketSummaryDto;
import tera.inventorysystemv2.dto.SupportTicketUpdateRequest;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AsRequestRepository;
import tera.inventorysystemv2.repository.EnterpriseSupportTicketRepository;

/**
 * Teratec 기술지원 케이스 조회/수정(scope=TERATEC). EnterpriseSupportTicketService 의 거울.
 * 케이스 발행은 지원 접수(AsRequestService.create)와 한 트랜잭션에서 한다. 상태·날짜는 지원 건에서 계산한다.
 */
@Service
@Transactional(readOnly = true)
public class SupportTicketService {

    public static final String OPEN = EnterpriseSupportTicketService.OPEN;
    public static final String CLOSED = EnterpriseSupportTicketService.CLOSED;

    private static final Comparator<AsRequest> ENTRY_ORDER = Comparator
            .comparing(SupportTicketService::entryDate, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(AsRequest::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(AsRequest::getId, Comparator.nullsLast(Comparator.naturalOrder()));

    private final EnterpriseSupportTicketRepository ticketRepository;
    private final AsRequestRepository asRequestRepository;
    private final AsRequestService asRequestService;

    public SupportTicketService(
            EnterpriseSupportTicketRepository ticketRepository,
            AsRequestRepository asRequestRepository,
            AsRequestService asRequestService
    ) {
        this.ticketRepository = ticketRepository;
        this.asRequestRepository = asRequestRepository;
        this.asRequestService = asRequestService;
    }

    /**
     * q: '#12' 은 번호만, 숫자만이면 번호 일치 또는 텍스트 포함, 그 외는 제목·고객사·사이트·사내 S/N·시리얼·모델·증상 포함.
     * status: OPEN | CLOSED | 비우면 전체. 번호 큰 순.
     */
    // ponytail: 전체 케이스를 메모리에서 거른다. 수만 건이 되면 DB 쿼리 검색 + 페이지네이션으로.
    public List<SupportTicketSummaryDto> search(String q, String status) {
        String raw = q == null ? "" : q.trim().toLowerCase();
        boolean idOnly = raw.startsWith("#");
        String needle = idOnly ? raw.substring(1).trim() : raw;
        Long idQuery = needle.matches("\\d{1,18}") ? Long.valueOf(needle) : null;
        String wanted = status == null || status.isBlank() ? null : status.trim().toUpperCase();

        List<EnterpriseSupportTicket> tickets = ticketRepository.findAllWithCreator(SupportTicketScope.TERATEC);
        Map<Long, List<AsRequest>> entries = entriesByTicket(tickets.stream().map(EnterpriseSupportTicket::getId).toList());
        return tickets.stream()
                .filter(t -> {
                    if (needle.isEmpty()) return true;
                    if (t.getId().equals(idQuery)) return true;
                    return !idOnly && textOf(t, entries.getOrDefault(t.getId(), List.of())).anyMatch(s -> s.toLowerCase().contains(needle));
                })
                .map(t -> summary(t, entries.getOrDefault(t.getId(), List.of())))
                .filter(s -> wanted == null || wanted.equals(s.status()))
                .sorted(Comparator.comparing(SupportTicketSummaryDto::id).reversed())
                .toList();
    }

    public SupportTicketDto findById(Long id) {
        EnterpriseSupportTicket ticket = requireTicket(id);
        List<AsRequest> entries = entriesByTicket(List.of(id)).getOrDefault(id, List.of());
        SupportTicketSummaryDto s = summary(ticket, entries);
        return new SupportTicketDto(
                s.id(), s.title(), s.status(), s.entryCount(), s.openEntryCount(), s.firstDate(), s.lastActivityDate(),
                s.customerName(), s.siteName(), s.serials(), s.createdByName(), s.createdAt(), s.legacy(),
                asRequestService.toDtos(entries));
    }

    /** 같은 제품 또는 같은 고객사의 진행중 케이스(최대 5, 번호 큰 순). */
    public List<SupportTicketSummaryDto> openSuggestions(Long productId, String customerName) {
        String customer = customerName == null || customerName.isBlank() ? null : customerName.trim();
        if (productId == null && customer == null) return List.of();
        List<Long> ticketIds = asRequestRepository.findTicketIdsByProductOrCustomer(productId, customer);
        if (ticketIds.isEmpty()) return List.of();
        Map<Long, List<AsRequest>> entries = entriesByTicket(ticketIds);
        return ticketRepository.findAllWithCreatorByIdIn(ticketIds, SupportTicketScope.TERATEC).stream()
                .map(t -> summary(t, entries.getOrDefault(t.getId(), List.of())))
                .filter(s -> OPEN.equals(s.status()))
                .sorted(Comparator.comparing(SupportTicketSummaryDto::id).reversed())
                .limit(5)
                .toList();
    }

    @Transactional
    public SupportTicketDto update(Long id, SupportTicketUpdateRequest request) {
        EnterpriseSupportTicket ticket = requireTicket(id);
        if (request.title() != null && !request.title().isBlank()) ticket.setTitle(request.title().trim());
        ticketRepository.save(ticket);
        return findById(id);
    }

    private EnterpriseSupportTicket requireTicket(Long id) {
        // TeraEnt 케이스는 같은 표에 있지만 여기선 없는 번호로 본다.
        return ticketRepository.findById(id)
                .filter(t -> t.getScope() == SupportTicketScope.TERATEC)
                .orElseThrow(() -> new ResourceNotFoundException("기술지원 케이스를 찾을 수 없습니다: #" + id));
    }

    /** 케이스별 지원 건(최근 날짜가 먼저). 한 번의 쿼리로 읽는다. */
    private Map<Long, List<AsRequest>> entriesByTicket(Collection<Long> ticketIds) {
        if (ticketIds.isEmpty()) return Map.of();
        return asRequestRepository.findByTicketIdIn(ticketIds).stream()
                .sorted(ENTRY_ORDER.reversed())
                .collect(Collectors.groupingBy(r -> r.getTicket().getId()));
    }

    /** 대표 제품 + 함께 접수한 제품. */
    private static Stream<Product> productsOf(AsRequest r) {
        return Stream.concat(Stream.ofNullable(r.getProduct()), r.getLinkedProducts().stream()).distinct();
    }

    private static Stream<String> textOf(EnterpriseSupportTicket ticket, List<AsRequest> entries) {
        Stream<String> fromEntries = entries.stream().flatMap(r -> {
            Product p = r.getProduct();
            Stream<String> own = Stream.of(r.getIssueSummary(), r.getFreeProductInfo(),
                    p != null && p.getCustomer() != null ? p.getCustomer().getCustomerName() : null,
                    p != null && p.getSite() != null ? p.getSite().getSiteName() : null);
            Stream<String> products = productsOf(r).flatMap(lp -> Stream.of(lp.getProductCode(), lp.getSystemSerialNo(), lp.getProductName()));
            return Stream.concat(own, products);
        });
        return Stream.concat(Stream.of(ticket.getTitle()), fromEntries).filter(Objects::nonNull);
    }

    private static SupportTicketSummaryDto summary(EnterpriseSupportTicket ticket, List<AsRequest> entries) {
        int open = (int) entries.stream().filter(r -> r.getStatus() == AsStatus.RECEIVED).count();
        List<LocalDate> dates = entries.stream().map(SupportTicketService::entryDate).filter(Objects::nonNull).toList();
        Set<String> serials = new LinkedHashSet<>();
        entries.stream().flatMap(SupportTicketService::productsOf)
                .flatMap(p -> Stream.of(p.getProductCode(), p.getSystemSerialNo()))
                .filter(s -> s != null && !s.isBlank())
                .forEach(s -> serials.add(s.trim()));
        // entries 는 최근 먼저 — 제품 있는 가장 최근 건의 고객사·사이트.
        Product latest = entries.stream().map(AsRequest::getProduct).filter(Objects::nonNull).findFirst().orElse(null);
        return new SupportTicketSummaryDto(
                ticket.getId(),
                ticket.getTitle(),
                open > 0 ? OPEN : CLOSED,
                entries.size(),
                open,
                dates.stream().min(Comparator.naturalOrder()).map(LocalDate::toString).orElse(null),
                dates.stream().max(Comparator.naturalOrder()).map(LocalDate::toString).orElse(null),
                latest != null && latest.getCustomer() != null ? latest.getCustomer().getCustomerName() : null,
                latest != null && latest.getSite() != null ? latest.getSite().getSiteName() : null,
                List.copyOf(serials),
                ticket.getCreatedBy() != null ? ticket.getCreatedBy().getUserName() : null,
                ticket.getCreatedAt() != null ? ticket.getCreatedAt().toString() : null,
                ticket.isLegacy()
        );
    }

    /** 지원 날짜: 방문일 → 입고일 → 접수일(EnterpriseSupportTicketService.entryDate 와 같은 규칙). */
    static LocalDate entryDate(AsRequest r) {
        if (r.getVisitDate() != null) return r.getVisitDate();
        if (r.getInboundAt() != null) return r.getInboundAt().toLocalDate();
        return r.getCreatedAt() != null ? r.getCreatedAt().toLocalDate() : null;
    }
}
