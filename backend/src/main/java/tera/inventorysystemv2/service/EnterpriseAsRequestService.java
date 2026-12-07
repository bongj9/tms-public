package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.AsStatus;
import tera.inventorysystemv2.domain.EnterpriseAsRequest;
import tera.inventorysystemv2.domain.EnterpriseAsRequestModificationLog;
import tera.inventorysystemv2.domain.EnterpriseAsset;
import tera.inventorysystemv2.domain.EnterpriseSupportTicket;
import tera.inventorysystemv2.domain.SupportTicketScope;
import tera.inventorysystemv2.domain.UserStatus;
import tera.inventorysystemv2.dto.EnterpriseAsRequestCreateRequest;
import tera.inventorysystemv2.dto.EnterpriseAsRequestDto;
import tera.inventorysystemv2.dto.EnterpriseAsRequestModificationLogDto;
import tera.inventorysystemv2.dto.EnterpriseAsRequestUpdateRequest;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestModificationLogRepository;
import tera.inventorysystemv2.repository.EnterpriseAsRequestRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetRepository;
import tera.inventorysystemv2.repository.EnterpriseSupportTicketRepository;

@Service
@Transactional(readOnly = true)
public class EnterpriseAsRequestService {

    private final EnterpriseAsRequestRepository asRequestRepository;
    private final EnterpriseAssetRepository assetRepository;
    private final AppUserRepository appUserRepository;
    private final EnterpriseAsRequestModificationLogRepository modificationLogRepository;
    private final EnterpriseSupportTicketRepository ticketRepository;

    public EnterpriseAsRequestService(
            EnterpriseAsRequestRepository asRequestRepository,
            EnterpriseAssetRepository assetRepository,
            AppUserRepository appUserRepository,
            EnterpriseAsRequestModificationLogRepository modificationLogRepository,
            EnterpriseSupportTicketRepository ticketRepository
    ) {
        this.asRequestRepository = asRequestRepository;
        this.assetRepository = assetRepository;
        this.appUserRepository = appUserRepository;
        this.modificationLogRepository = modificationLogRepository;
        this.ticketRepository = ticketRepository;
    }

    public List<EnterpriseAsRequestDto> search(String query) {
        return toDtos(asRequestRepository.search(query == null ? "" : query.trim()));
    }

    public EnterpriseAsRequestDto findById(Long id) {
        return toDto(requireAs(id));
    }

    /**
     * 리비전 무관 조회. 서버는 수정 시 새 행(리비전)이 생기므로, 주어진 id 의 origin 을 구해
     * 그 서버의 모든 리비전에 붙은 A/S 를 돌려준다. 없는 id 면 빈 목록.
     */
    public List<EnterpriseAsRequestDto> findByAsset(Long assetId) {
        return toDtos(assetRepository.findById(assetId)
                .map(asset -> originOf(asset))
                .map(asRequestRepository::findByAssetOrigin)
                .orElse(List.of()));
    }

    /** 사업명 정확 일치 조회(요청 자체 사업명 또는 연결 서버 최신 리비전의 사업명). 이름이 비면 빈 목록. */
    public List<EnterpriseAsRequestDto> findByProject(String name) {
        String projectName = clean(name);
        if (projectName == null) return List.of();
        return toDtos(asRequestRepository.findByProjectName(projectName));
    }

    @Transactional
    public EnterpriseAsRequestDto create(EnterpriseAsRequestCreateRequest request, Long currentUserId) {
        // 대상 자산을 모를 때는 assetId 없이 freeAssetInfo 로 자유 접수 가능.
        // 둘 다 없으면 무엇에 대한 A/S 인지 알 수 없으므로 거부(DTO @AssertTrue 와 이중 방어).
        String freeAssetInfo = clean(request.freeAssetInfo());
        String projectName = clean(request.projectName());
        if (request.assetId() == null && freeAssetInfo == null && projectName == null) {
            throw new IllegalArgumentException("대상 시스템(assetId), 자유 입력(freeAssetInfo), 사업명(projectName) 중 하나는 필요합니다.");
        }

        // assetId 있을 때만 EnterpriseAsset 로드/연결. 없으면 asset=null 로 자유 접수.
        EnterpriseAsset asset = request.assetId() != null
                ? assetRepository.findById(request.assetId())
                        .orElseThrow(() -> new ResourceNotFoundException("EnterpriseAsset", request.assetId()))
                : null;
        AppUser handler = request.handledByUserId() != null
                ? requireActiveHandler(request.handledByUserId())
                : appUserRepository.findById(currentUserId)
                        .orElseThrow(() -> new ResourceNotFoundException("User not found: " + currentUserId));

        AsServiceType serviceType = request.serviceType() != null ? request.serviceType() : AsServiceType.INBOUND;
        LocalDateTime inboundAt = serviceType.usesInboundAt()
                ? (request.inboundAt() != null ? request.inboundAt() : LocalDateTime.now())
                : request.inboundAt();
        validate(serviceType, inboundAt, request.visitDate(), request.contactName());

        // 티켓: 번호가 오면 그 티켓에 조치 추가(없는 번호면 400), 없으면 새 티켓 발행 후 첫 조치. 같은 트랜잭션.
        EnterpriseSupportTicket ticket;
        if (request.ticketId() != null) {
            ticket = ticketRepository.findById(request.ticketId())
                    .filter(t -> t.getScope() == SupportTicketScope.ENTERPRISE)
                    .orElseThrow(() -> new IllegalArgumentException("존재하지 않는 기술지원 케이스입니다: #" + request.ticketId()));
        } else {
            ticket = new EnterpriseSupportTicket();
            ticket.setScope(SupportTicketScope.ENTERPRISE);
            ticket.setTitle(request.issueSummary().trim());
            ticket.setProjectName(projectName != null ? projectName : latestProjectName(asset));
            ticket.setCreatedBy(appUserRepository.findById(currentUserId).orElse(null));
            ticket = ticketRepository.save(ticket);
        }

        EnterpriseAsRequest entity = new EnterpriseAsRequest();
        entity.setTicket(ticket);
        entity.setAsset(asset);
        entity.setFreeAssetInfo(freeAssetInfo);
        entity.setProjectName(projectName);
        entity.setHandledBy(handler);
        entity.setIssueSummary(request.issueSummary().trim());
        entity.setServiceType(serviceType);
        entity.setStatus(AsStatus.RECEIVED);
        entity.setContactName(clean(request.contactName()));
        entity.setContactPhone(clean(request.contactPhone()));
        entity.setContactPosition(clean(request.contactPosition()));
        entity.setInboundAt(inboundAt);
        entity.setVisitDate(request.visitDate());
        entity.setWorkReport(clean(request.workReport()));
        return toDto(asRequestRepository.save(entity));
    }

    @Transactional
    public EnterpriseAsRequestDto update(Long id, EnterpriseAsRequestUpdateRequest request, Long modifierUserId) {
        EnterpriseAsRequest entity = requireAs(id);

        // 변경 감지를 위한 적용 전(old) 스냅샷 캡처. 적용 후 new 값과 비교해 바뀐 필드만 한글 요약을 만든다.
        String oldAssetLabel = assetLabel(entity);
        String oldFreeAssetInfo = entity.getFreeAssetInfo();
        String oldProjectName = entity.getProjectName();
        String oldIssueSummary = entity.getIssueSummary();
        AsStatus oldStatus = entity.getStatus();
        AsServiceType oldServiceType = entity.getServiceType();
        String oldHandlerName = entity.getHandledBy() != null ? entity.getHandledBy().getUserName() : null;
        LocalDateTime oldResolvedAt = entity.getResolvedAt();
        String oldContactName = entity.getContactName();
        String oldContactPhone = entity.getContactPhone();
        String oldContactPosition = entity.getContactPosition();
        LocalDateTime oldInboundAt = entity.getInboundAt();
        LocalDate oldVisitDate = entity.getVisitDate();
        String oldWorkReport = entity.getWorkReport();

        // 대상 자산 교체: assetId 가 오면 해당 자산으로 연관을 교체(없는 id 면 404).
        // 자유 접수 건(asset=null)을 나중에 실제 자산으로 승격하는 시나리오 포함이므로,
        // 기존 asset 이 null 일 수 있음을 고려해 null-safe 로 현재 id 를 비교한다.
        Long currentAssetId = entity.getAsset() != null ? entity.getAsset().getId() : null;
        if (request.assetId() != null && !request.assetId().equals(currentAssetId)) {
            EnterpriseAsset asset = assetRepository.findById(request.assetId())
                    .orElseThrow(() -> new ResourceNotFoundException("EnterpriseAsset", request.assetId()));
            entity.setAsset(asset);
        }
        // 자유 입력 메모 수정. null 이면 변경 안 함(부분 업데이트).
        // 실제 자산으로 교체해도 freeAssetInfo 는 참고용으로 남겨둔다(자산 연결이 우선).
        if (request.freeAssetInfo() != null) {
            entity.setFreeAssetInfo(clean(request.freeAssetInfo()));
        }
        if (request.projectName() != null) {
            entity.setProjectName(clean(request.projectName()));
        }
        if (request.handledByUserId() != null) {
            entity.setHandledBy(requireActiveHandler(request.handledByUserId()));
        }
        if (request.issueSummary() != null && !request.issueSummary().isBlank()) {
            entity.setIssueSummary(request.issueSummary().trim());
        }
        if (request.serviceType() != null) {
            entity.setServiceType(request.serviceType());
        }
        if (request.status() != null) {
            if (request.status() == AsStatus.COMPLETED && entity.getResolvedAt() == null && request.resolvedAt() == null) {
                entity.setResolvedAt(LocalDateTime.now());
            }
            entity.setStatus(request.status());
        }
        if (request.resolvedAt() != null) entity.setResolvedAt(request.resolvedAt());
        if (request.contactName() != null) entity.setContactName(clean(request.contactName()));
        if (request.contactPhone() != null) entity.setContactPhone(clean(request.contactPhone()));
        if (request.contactPosition() != null) entity.setContactPosition(clean(request.contactPosition()));
        if (request.inboundAt() != null) entity.setInboundAt(request.inboundAt());
        if (request.visitDate() != null) entity.setVisitDate(request.visitDate());
        if (request.workReport() != null) entity.setWorkReport(clean(request.workReport()));

        validate(entity.getServiceType(), entity.getInboundAt(), entity.getVisitDate(), entity.getContactName());

        EnterpriseAsRequest saved = asRequestRepository.save(entity);

        // 변경 감지: 적용 후(new) 값과 적용 전(old) 값을 비교해 바뀐 필드만 한글 요약 라인을 만든다.
        List<String> changeLines = new ArrayList<>();
        appendChange(changeLines, "대상 자산", oldAssetLabel, assetLabel(saved));
        appendChange(changeLines, "자유정보", oldFreeAssetInfo, saved.getFreeAssetInfo());
        appendChange(changeLines, "사업명", oldProjectName, saved.getProjectName());
        appendChange(changeLines, "증상", oldIssueSummary, saved.getIssueSummary());
        appendChange(changeLines, "상태", statusLabel(oldStatus), statusLabel(saved.getStatus()));
        appendChange(changeLines, "처리유형", serviceTypeLabel(oldServiceType), serviceTypeLabel(saved.getServiceType()));
        appendChange(changeLines, "처리자", oldHandlerName,
                saved.getHandledBy() != null ? saved.getHandledBy().getUserName() : null);
        appendChange(changeLines, "완료일", formatDateTime(oldResolvedAt), formatDateTime(saved.getResolvedAt()));
        appendChange(changeLines, "현장담당자", oldContactName, saved.getContactName());
        appendChange(changeLines, "연락처", oldContactPhone, saved.getContactPhone());
        appendChange(changeLines, "직책", oldContactPosition, saved.getContactPosition());
        appendChange(changeLines, "입고시각", formatDateTime(oldInboundAt), formatDateTime(saved.getInboundAt()));
        appendChange(changeLines, "출장일", formatDate(oldVisitDate), formatDate(saved.getVisitDate()));
        appendWorkReportChange(changeLines, oldWorkReport, saved.getWorkReport());

        // 바뀐 게 1개 이상일 때만 1행 INSERT. 바뀐 게 없으면 로그를 남기지 않는다.
        if (!changeLines.isEmpty()) {
            EnterpriseAsRequestModificationLog log = new EnterpriseAsRequestModificationLog();
            log.setEnterpriseAsRequest(saved);
            log.setModifiedByUser(resolveModifier(modifierUserId));
            log.setChangeSummary(String.join("\n", changeLines));
            modificationLogRepository.save(log);
        }

        return toDto(saved);
    }

    public List<EnterpriseAsRequestModificationLogDto> findModifications(Long enterpriseAsRequestId) {
        // 존재 검증(없으면 404). 최신순으로 수정 이력을 반환한다.
        requireAs(enterpriseAsRequestId);
        return modificationLogRepository.findByEnterpriseAsRequest_IdOrderByCreatedAtDesc(enterpriseAsRequestId)
                .stream()
                .map(this::toLogDto)
                .toList();
    }

    @Transactional
    public void delete(Long id) {
        EnterpriseAsRequest target = requireAs(id);
        var ticket = target.getTicket();
        asRequestRepository.delete(target);
        // 케이스의 마지막 지원 건이면 케이스도 지운다 — "지원 0건" 빈 케이스를 남기지 않는다.
        // 번호는 AUTO_INCREMENT 라 다시 쓰이지 않는다(#52 를 지워도 다음은 #53).
        if (ticket != null) {
            asRequestRepository.flush();
            if (!asRequestRepository.existsByTicket_Id(ticket.getId())) ticketRepository.delete(ticket);
        }
    }

    private EnterpriseAsRequest requireAs(Long id) {
        return asRequestRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("엔터프라이즈 기술지원 내역을 찾을 수 없습니다: " + id));
    }

    /** 처리자 지정 대상: 존재하고 활성인 사용자만. 아니면 IllegalArgumentException → 400 JSON. */
    private AppUser requireActiveHandler(Long userId) {
        return appUserRepository.findById(userId)
                .filter(u -> u.getStatus() == UserStatus.ACTIVE)
                .orElseThrow(() -> new IllegalArgumentException("처리자로 지정할 수 없는 사용자입니다: " + userId));
    }

    private void validate(AsServiceType serviceType, LocalDateTime inboundAt, java.time.LocalDate visitDate, String contactName) {
        if (serviceType.usesInboundAt()) {
            if (inboundAt == null) {
                throw new IllegalArgumentException(serviceTypeLabel(serviceType) + "은 " + (serviceType == AsServiceType.GENERAL ? "기술지원일" : "입고일") + "이 필요합니다.");
            }
            return;
        }
        if (visitDate == null) {
            throw new IllegalArgumentException("현장지원은 방문일이 필요합니다.");
        }
        if (contactName == null || contactName.isBlank()) {
            throw new IllegalArgumentException("현장지원은 현장 담당자 이름이 필요합니다.");
        }
    }

    private EnterpriseAsRequestDto toDto(EnterpriseAsRequest request) {
        return toDtos(List.of(request)).get(0);
    }

    /**
     * 사업명은 연결 서버의 '최신 리비전' 값을 쓴다. A/S 가 예전 리비전 행에 연결돼 있으면
     * 그 행의 사업명은 비어 있을 수 있기 때문. 최신 리비전은 목록 단위로 한 번에 조회한다(N+1 방지).
     * 시리얼/호스트 등 나머지 서버 필드는 접수 당시 연결된 행 값을 그대로 둔다.
     */
    List<EnterpriseAsRequestDto> toDtos(List<EnterpriseAsRequest> requests) {
        Set<Long> origins = requests.stream()
                .filter(r -> r.getAsset() != null && clean(r.getProjectName()) == null)
                .map(r -> originOf(r.getAsset()))
                .collect(Collectors.toSet());
        Map<Long, String> latestProjectNames = new HashMap<>();
        if (!origins.isEmpty()) {
            for (EnterpriseAsset latest : assetRepository.findLatestByOrigins(origins)) {
                if (latest.getProjectName() != null) latestProjectNames.put(originOf(latest), latest.getProjectName());
            }
        }
        return requests.stream().map(r -> toDto(r, latestProjectNames)).toList();
    }

    /** 서버 최신 리비전의 사업명. 서버가 없거나 사업명이 없으면 null. */
    private String latestProjectName(EnterpriseAsset asset) {
        if (asset == null) return null;
        return assetRepository.findLatestByOrigins(Set.of(originOf(asset))).stream()
                .map(EnterpriseAsset::getProjectName)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(asset.getProjectName());
    }

    static Long originOf(EnterpriseAsset asset) {
        return asset.getOriginId() != null ? asset.getOriginId() : asset.getId();
    }

    private EnterpriseAsRequestDto toDto(EnterpriseAsRequest request, Map<Long, String> latestProjectNames) {
        EnterpriseAsset asset = request.getAsset();
        AppUser handler = request.getHandledBy();
        return new EnterpriseAsRequestDto(
                request.getId(),
                // 자유 텍스트 접수 건은 asset 이 null → asset 관련 필드 전부 null 로 안전 매핑.
                asset != null ? asset.getId() : null,
                asset != null ? asset.getSerialNumber() : null,
                asset != null ? asset.getHostName() : null,
                asset != null ? asset.getManufacturer() : null,
                asset != null ? asset.getModel() : null,
                asset != null ? asset.getLocationSite() : null,
                asset != null ? asset.getLocationZone() : null,
                asset != null ? asset.getLocationRack() : null,
                asset != null ? asset.getOwnerName() : null,
                asset != null ? asset.getMaintenanceCompany() : null,
                request.getFreeAssetInfo(),
                request.getIssueSummary(),
                request.getStatus(),
                handler != null ? handler.getId() : null,
                handler != null ? handler.getUserName() : null,
                request.getServiceType(),
                request.getContactName(),
                request.getContactPhone(),
                request.getContactPosition(),
                request.getInboundAt(),
                request.getVisitDate(),
                request.getResolvedAt(),
                request.getWorkReport(),
                request.getCreatedAt(),
                request.getUpdatedAt(),
                // 요청 자체 사업명 우선, 없으면 연결 서버 최신 리비전의 사업명.
                clean(request.getProjectName()) != null
                        ? request.getProjectName()
                        : (asset != null ? latestProjectNames.get(originOf(asset)) : null),
                // LAZY 프록시여도 getId() 는 초기화 없이 FK 값만 읽는다.
                request.getTicket() != null ? request.getTicket().getId() : null
        );
    }

    private EnterpriseAsRequestModificationLogDto toLogDto(EnterpriseAsRequestModificationLog log) {
        AppUser modifier = log.getModifiedByUser();
        return new EnterpriseAsRequestModificationLogDto(
                log.getId(),
                modifier != null ? modifier.getId() : null,
                modifier != null ? modifier.getUserName() : null,
                log.getChangeSummary(),
                log.getCreatedAt()
        );
    }

    /** 수정자 userId 로 AppUser 조회. 비로그인/시스템(null) 또는 미존재 시 null(로그는 수정자 없이 기록). */
    private AppUser resolveModifier(Long modifierUserId) {
        if (modifierUserId == null) return null;
        return appUserRepository.findById(modifierUserId).orElse(null);
    }

    /**
     * old/new 가 다르면 "라벨: old → new" 라인을 추가한다.
     * 빈 값은 "(없음)" 으로 표시하고, 정규화(trim/null)한 값 기준으로 동일성 비교한다.
     */
    private void appendChange(List<String> lines, String label, String oldValue, String newValue) {
        String o = normalize(oldValue);
        String n = normalize(newValue);
        if (Objects.equals(o, n)) return;
        lines.add(label + ": " + display(o) + " → " + display(n));
    }

    /** 작업보고서는 길 수 있어 전체 diff 대신 변경 사실만 표시한다. */
    private void appendWorkReportChange(List<String> lines, String oldValue, String newValue) {
        String o = normalize(oldValue);
        String n = normalize(newValue);
        if (Objects.equals(o, n)) return;
        if (o == null) {
            lines.add("작업보고서: (없음) → 내용 추가");
        } else if (n == null) {
            lines.add("작업보고서: 내용 삭제");
        } else {
            lines.add("작업보고서: 내용 변경");
        }
    }

    /**
     * 대상 자산 라벨: 실제 자산이면 호스트명/시리얼/모델 중 식별 가능한 것을 조합,
     * 자산이 없으면 freeAssetInfo, 둘 다 없으면 "(자산 미지정)".
     * 예: "web-01 (SN12345)", "web-01", "(SN12345)", 또는 freeAssetInfo 원문.
     */
    private String assetLabel(EnterpriseAsRequest entity) {
        EnterpriseAsset asset = entity.getAsset();
        if (asset != null) {
            String host = normalize(asset.getHostName());
            String serial = normalize(asset.getSerialNumber());
            String model = normalize(asset.getModel());
            // 호스트명을 우선 식별자로, 시리얼/모델을 괄호 보조 라벨로 조합.
            String primary = host != null ? host : (serial != null ? serial : model);
            String secondary = host != null ? (serial != null ? serial : model) : (serial != null ? model : null);
            if (primary != null && secondary != null) {
                return primary + " (" + secondary + ")";
            }
            if (primary != null) {
                return primary;
            }
            // 호스트/시리얼/모델이 모두 비어도 자산은 연결돼 있으므로 id 로 식별.
            return "자산#" + asset.getId();
        }
        String free = normalize(entity.getFreeAssetInfo());
        return free != null ? free : "(자산 미지정)";
    }

    private String statusLabel(AsStatus status) {
        if (status == null) return null;
        return switch (status) {
            case RECEIVED -> "접수";
            case COMPLETED -> "완료";
        };
    }

    private String serviceTypeLabel(AsServiceType type) {
        if (type == null) return null;
        return switch (type) {
            case INBOUND -> "입고지원";
            case FIELD_VISIT -> "현장지원";
            case GENERAL -> "일반대응";
        };
    }

    private String formatDateTime(LocalDateTime value) {
        return value != null ? value.toString() : null;
    }

    private String formatDate(LocalDate value) {
        return value != null ? value.toString() : null;
    }

    private String normalize(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String display(String value) {
        return value != null ? value : "(없음)";
    }

    private String clean(String value) {
        if (value == null || value.isBlank()) return null;
        return value.trim();
    }
}
