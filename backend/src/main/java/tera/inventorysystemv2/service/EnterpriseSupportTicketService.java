package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AsStatus;
import tera.inventorysystemv2.domain.EnterpriseAsRequest;
import tera.inventorysystemv2.domain.EnterpriseAsset;
import tera.inventorysystemv2.domain.EnterpriseSupportTicket;
import tera.inventorysystemv2.domain.SupportTicketScope;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketCreateRequest;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketDto;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketSummaryDto;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketUpdateRequest;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetRepository;
import tera.inventorysystemv2.repository.EnterpriseSupportTicketRepository;

/**
 * TeraEnt 기술지원 티켓 조회/수정. 티켓 발행은 조치 생성(EnterpriseAsRequestService.create)과 한 트랜잭션에서 한다.
 * 상태·날짜는 저장하지 않고 조치에서 계산한다. 조치는 티켓 id 목록으로 한 번에 읽는다(N+1 방지).
 */
@Service
@Transactional(readOnly = true)
public class EnterpriseSupportTicketService {

    public static final String OPEN = "OPEN";
    public static final String CLOSED = "CLOSED";

    private static final Comparator<EnterpriseAsRequest> ENTRY_ORDER = Comparator
            .comparing(EnterpriseSupportTicketService::entryDate, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(EnterpriseAsRequest::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(EnterpriseAsRequest::getId, Comparator.nullsLast(Comparator.naturalOrder()));

    // OPEN 먼저, 그다음 마지막 조치일 최신순(같으면 번호 큰 순).
    private static final Comparator<EnterpriseSupportTicketSummaryDto> TICKET_ORDER = Comparator
            .comparing((EnterpriseSupportTicketSummaryDto t) -> !OPEN.equals(t.status()))
            .thenComparing(EnterpriseSupportTicketSummaryDto::lastActivityDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(EnterpriseSupportTicketSummaryDto::id, Comparator.reverseOrder());

    private final EnterpriseSupportTicketRepository ticketRepository;
    private final EnterpriseAsRequestRepository asRequestRepository;
    private final EnterpriseAssetRepository assetRepository;
    private final EnterpriseAsRequestService asRequestService;
    private final AppUserRepository appUserRepository;

    public EnterpriseSupportTicketService(
            EnterpriseSupportTicketRepository ticketRepository,
            EnterpriseAsRequestRepository asRequestRepository,
            EnterpriseAssetRepository assetRepository,
            EnterpriseAsRequestService asRequestService,
            AppUserRepository appUserRepository
    ) {
        this.appUserRepository = appUserRepository;
        this.ticketRepository = ticketRepository;
        this.asRequestRepository = asRequestRepository;
        this.assetRepository = assetRepository;
        this.asRequestService = asRequestService;
    }

    /**
     * q: '#12' 은 번호만, 숫자만이면 번호 일치 또는 텍스트 포함, 그 외는 제목·사업명·조치 증상·서버 시리얼/호스트명 포함.
     * status: OPEN | CLOSED | 비우면 전체.
     */
    // ponytail: 전체 티켓을 메모리에서 거른다. 티켓이 수만 건이 되면 DB 쿼리 검색 + 페이지네이션으로.
    public List<EnterpriseSupportTicketSummaryDto> search(String q, String status) {
        String raw = q == null ? "" : q.trim().toLowerCase();
        boolean idOnly = raw.startsWith("#");
        String needle = idOnly ? raw.substring(1).trim() : raw;
        Long idQuery = needle.matches("\\d{1,18}") ? Long.valueOf(needle) : null;
        String wanted = status == null || status.isBlank() ? null : status.trim().toUpperCase();

        List<EnterpriseSupportTicket> tickets = ticketRepository.findAllWithCreator(SupportTicketScope.ENTERPRISE);
        Map<Long, List<EnterpriseAsRequest>> entries = entriesByTicket(tickets.stream().map(EnterpriseSupportTicket::getId).toList());
        Map<Long, String> sites = latestSites(entries);
        return tickets.stream()
                .filter(t -> {
                    if (needle.isEmpty()) return true;
                    if (t.getId().equals(idQuery)) return true;
                    return !idOnly && textOf(t, entries.getOrDefault(t.getId(), List.of())).anyMatch(s -> s.toLowerCase().contains(needle));
                })
                .map(t -> summary(t, entries.getOrDefault(t.getId(), List.of()), sites))
                .filter(s -> wanted == null || wanted.equals(s.status()))
                .sorted(TICKET_ORDER)
                .toList();
    }

    public EnterpriseSupportTicketDto findById(Long id) {
        EnterpriseSupportTicket ticket = requireTicket(id);
        List<EnterpriseAsRequest> entries = entriesByTicket(List.of(id)).getOrDefault(id, List.of());
        EnterpriseSupportTicketSummaryDto s = summary(ticket, entries, latestSites(Map.of(id, entries)));
        return new EnterpriseSupportTicketDto(
                s.id(), s.title(), s.projectName(), s.status(), s.entryCount(), s.openEntryCount(),
                s.firstDate(), s.lastActivityDate(), s.serials(), s.ownerName(), s.createdByName(), s.createdAt(),
                s.legacy(), s.sites(), asRequestService.toDtos(entries));
    }

    /** 같은 서버(리비전 무관) 또는 같은 사업의 진행중 티켓(최대 5). */
    public List<EnterpriseSupportTicketSummaryDto> openSuggestions(Long assetId, String projectName) {
        Set<Long> ticketIds = new HashSet<>();
        if (assetId != null) {
            assetRepository.findById(assetId)
                    .map(EnterpriseAsRequestService::originOf)
                    .map(asRequestRepository::findByAssetOrigin)
                    .ifPresent(list -> collectTicketIds(list, ticketIds));
        }
        if (projectName != null && !projectName.isBlank()) {
            collectTicketIds(asRequestRepository.findByProjectName(projectName.trim()), ticketIds);
        }
        if (ticketIds.isEmpty()) return List.of();
        List<EnterpriseSupportTicket> tickets = ticketRepository.findAllWithCreatorByIdIn(ticketIds, SupportTicketScope.ENTERPRISE);
        Map<Long, List<EnterpriseAsRequest>> entries = entriesByTicket(ticketIds);
        Map<Long, String> sites = latestSites(entries);
        return tickets.stream()
                .map(t -> summary(t, entries.getOrDefault(t.getId(), List.of()), sites))
                .filter(s -> OPEN.equals(s.status()))
                .sorted(TICKET_ORDER)
                .limit(5)
                .toList();
    }

    /**
     * 티켓 없는 기존 기술지원 건들을 묶어 새 티켓 발행(한 트랜잭션). 이미 티켓이 있거나 없는 건이 섞이면 400.
     * 레거시 이관을 날짜순으로 호출하면 번호(id)도 날짜순으로 붙는다.
     */
    @Transactional
    public EnterpriseSupportTicketDto create(EnterpriseSupportTicketCreateRequest request, Long currentUserId) {
        List<Long> ids = request.entryIds().stream().filter(Objects::nonNull).distinct().toList();
        List<EnterpriseAsRequest> entries = asRequestRepository.findAllById(ids);
        if (ids.isEmpty() || entries.size() != ids.size()) {
            throw new IllegalArgumentException("존재하지 않는 기술지원 건이 포함돼 있습니다.");
        }
        List<Long> taken = entries.stream().filter(r -> r.getTicket() != null).map(EnterpriseAsRequest::getId).sorted().toList();
        if (!taken.isEmpty()) {
            throw new IllegalArgumentException("이미 케이스에 묶인 기술지원 건이 있습니다: " + taken);
        }
        List<EnterpriseAsRequest> sorted = entries.stream().sorted(ENTRY_ORDER).toList();
        String projectName = request.projectName() == null || request.projectName().isBlank()
                ? asRequestService.toDtos(sorted.subList(0, 1)).get(0).projectName()
                : request.projectName().trim();

        EnterpriseSupportTicket ticket = new EnterpriseSupportTicket();
        ticket.setTitle(request.title().trim());
        ticket.setProjectName(projectName);
        ticket.setLegacy(Boolean.TRUE.equals(request.legacy()));
        ticket.setScope(SupportTicketScope.ENTERPRISE);
        ticket.setCreatedBy(currentUserId != null ? appUserRepository.findById(currentUserId).orElse(null) : null);
        EnterpriseSupportTicket saved = ticketRepository.save(ticket);
        entries.forEach(r -> r.setTicket(saved));
        asRequestRepository.saveAll(entries);
        return findById(saved.getId());
    }

    @Transactional
    public EnterpriseSupportTicketDto update(Long id, EnterpriseSupportTicketUpdateRequest request) {
        EnterpriseSupportTicket ticket = requireTicket(id);
        if (request.title() != null && !request.title().isBlank()) ticket.setTitle(request.title().trim());
        if (request.projectName() != null) {
            ticket.setProjectName(request.projectName().isBlank() ? null : request.projectName().trim());
        }
        ticketRepository.save(ticket);
        return findById(id);
    }

    private EnterpriseSupportTicket requireTicket(Long id) {
        // Teratec 케이스는 같은 표에 있지만 여기선 없는 번호로 본다.
        return ticketRepository.findById(id)
                .filter(t -> t.getScope() == SupportTicketScope.ENTERPRISE)
                .orElseThrow(() -> new ResourceNotFoundException("기술지원 케이스를 찾을 수 없습니다: #" + id));
    }

    /** 연결 서버 origin → 최신 리비전 국사. 한 번의 쿼리(N+1 방지). */
    private Map<Long, String> latestSites(Map<Long, List<EnterpriseAsRequest>> entries) {
        Set<Long> origins = entries.values().stream().flatMap(List::stream)
                .filter(r -> r.getAsset() != null)
                .map(r -> EnterpriseAsRequestService.originOf(r.getAsset()))
                .collect(Collectors.toSet());
        if (origins.isEmpty()) return Map.of();
        Map<Long, String> sites = new java.util.HashMap<>();
        for (EnterpriseAsset latest : assetRepository.findLatestByOrigins(origins)) {
            if (latest.getLocationSite() != null && !latest.getLocationSite().isBlank()) {
                sites.put(EnterpriseAsRequestService.originOf(latest), latest.getLocationSite().trim());
            }
        }
        return sites;
    }

    private static void collectTicketIds(List<EnterpriseAsRequest> requests, Set<Long> into) {
        requests.stream().filter(r -> r.getTicket() != null).forEach(r -> into.add(r.getTicket().getId()));
    }

    /** 티켓별 조치(최근 날짜가 먼저). 한 번의 쿼리로 읽는다. */
    private Map<Long, List<EnterpriseAsRequest>> entriesByTicket(Collection<Long> ticketIds) {
        if (ticketIds.isEmpty()) return Map.of();
        return asRequestRepository.findByTicketIdIn(ticketIds).stream()
                .sorted(ENTRY_ORDER.reversed())
                .collect(Collectors.groupingBy(r -> r.getTicket().getId()));
    }

    private static Stream<String> textOf(EnterpriseSupportTicket ticket, List<EnterpriseAsRequest> entries) {
        Stream<String> own = Stream.of(ticket.getTitle(), ticket.getProjectName());
        Stream<String> fromEntries = entries.stream().flatMap(r -> {
            EnterpriseAsset a = r.getAsset();
            return Stream.of(r.getIssueSummary(), r.getProjectName(), r.getFreeAssetInfo(),
                    a != null ? a.getSerialNumber() : null, a != null ? a.getHostName() : null);
        });
        return Stream.concat(own, fromEntries).filter(Objects::nonNull);
    }

    private static EnterpriseSupportTicketSummaryDto summary(
            EnterpriseSupportTicket ticket, List<EnterpriseAsRequest> entries, Map<Long, String> latestSites) {
        int open = (int) entries.stream().filter(r -> r.getStatus() == AsStatus.RECEIVED).count();
        List<LocalDate> dates = entries.stream().map(EnterpriseSupportTicketService::entryDate).filter(Objects::nonNull).toList();
        Set<String> serials = new LinkedHashSet<>();
        Set<String> sites = new LinkedHashSet<>();
        String ownerName = null;
        for (EnterpriseAsRequest r : entries) {
            EnterpriseAsset a = r.getAsset();
            if (a == null) continue;
            String site = latestSites.get(EnterpriseAsRequestService.originOf(a));
            if (site != null) sites.add(site);
            if (a.getSerialNumber() != null && !a.getSerialNumber().isBlank()) serials.add(a.getSerialNumber().trim());
            if (ownerName == null && a.getOwnerName() != null && !a.getOwnerName().isBlank()) ownerName = a.getOwnerName();
        }
        return new EnterpriseSupportTicketSummaryDto(
                ticket.getId(),
                ticket.getTitle(),
                ticket.getProjectName(),
                open > 0 ? OPEN : CLOSED,
                entries.size(),
                open,
                dates.stream().min(Comparator.naturalOrder()).map(LocalDate::toString).orElse(null),
                dates.stream().max(Comparator.naturalOrder()).map(LocalDate::toString).orElse(null),
                List.copyOf(serials),
                ownerName,
                ticket.getCreatedBy() != null ? ticket.getCreatedBy().getUserName() : null,
                ticket.getCreatedAt() != null ? ticket.getCreatedAt().toString() : null,
                ticket.isLegacy(),
                List.copyOf(sites)
        );
    }

    /** 조치 날짜: 방문일 → 입고일 → 접수일(프론트 enterpriseAsDate 와 동일 규칙). */
    static LocalDate entryDate(EnterpriseAsRequest r) {
        if (r.getVisitDate() != null) return r.getVisitDate();
        if (r.getInboundAt() != null) return r.getInboundAt().toLocalDate();
        return r.getCreatedAt() != null ? r.getCreatedAt().toLocalDate() : null;
    }
}
