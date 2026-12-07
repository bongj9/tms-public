package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.ActivityAction;
import tera.inventorysystemv2.domain.AsRequest;
import tera.inventorysystemv2.domain.AsRequestModificationLog;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.AsStatus;
import tera.inventorysystemv2.domain.CustomerContact;
import tera.inventorysystemv2.domain.EnterpriseSupportTicket;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.SiteContact;
import tera.inventorysystemv2.domain.SupportTicketScope;
import tera.inventorysystemv2.dto.AsRequestCreateRequest;
import tera.inventorysystemv2.dto.AsRequestDto;
import tera.inventorysystemv2.dto.AsRequestModificationLogDto;
import tera.inventorysystemv2.dto.AsRequestUpdateRequest;
import tera.inventorysystemv2.dto.AsProductRef;
import tera.inventorysystemv2.dto.HandlerRef;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.security.UserPermissionPolicy;
import tera.inventorysystemv2.repository.AsRequestModificationLogRepository;
import tera.inventorysystemv2.repository.AsRequestRepository;
import tera.inventorysystemv2.repository.CustomerContactRepository;
import tera.inventorysystemv2.repository.EnterpriseSupportTicketRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteContactRepository;

@Service
@Transactional(readOnly = true)
public class AsRequestService {

    private final AsRequestRepository asRequestRepository;
    private final ProductRepository productRepository;
    private final AppUserRepository appUserRepository;
    private final SiteContactRepository siteContactRepository;
    private final CustomerContactRepository customerContactRepository;
    private final AsRequestModificationLogRepository modificationLogRepository;
    private final NotificationService notificationService;
    private final TimeTreeService timeTreeService;
    private final ActivityLogService activityLogService;
    private final EnterpriseSupportTicketRepository ticketRepository;

    public AsRequestService(
            AsRequestRepository asRequestRepository,
            ProductRepository productRepository,
            AppUserRepository appUserRepository,
            SiteContactRepository siteContactRepository,
            CustomerContactRepository customerContactRepository,
            AsRequestModificationLogRepository modificationLogRepository,
            NotificationService notificationService,
            TimeTreeService timeTreeService,
            ActivityLogService activityLogService,
            EnterpriseSupportTicketRepository ticketRepository
    ) {
        this.asRequestRepository = asRequestRepository;
        this.productRepository = productRepository;
        this.appUserRepository = appUserRepository;
        this.siteContactRepository = siteContactRepository;
        this.customerContactRepository = customerContactRepository;
        this.modificationLogRepository = modificationLogRepository;
        this.notificationService = notificationService;
        this.timeTreeService = timeTreeService;
        this.activityLogService = activityLogService;
        this.ticketRepository = ticketRepository;
    }

    /** 목록 표시용 담당 교체 요약 — "이전 → 새" 문자열 + 변경자·시각(툴팁용). */
    private record HandlerChangeInfo(String change, String byName, LocalDateTime at) {}

    public List<AsRequestDto> search(String query, Long siteId, Long handledById) {
        List<AsRequest> rows = asRequestRepository.search(query == null ? "" : query.trim(), siteId, handledById);
        return toDtos(rows, recentHandlerChangesByAsId(rows));
    }

    /** 케이스 상세용(SupportTicketService). 담당 교체 표시는 목록 전용이라 생략. */
    List<AsRequestDto> toDtos(List<AsRequest> rows) {
        return toDtos(rows, Map.of());
    }

    private List<AsRequestDto> toDtos(List<AsRequest> rows, Map<Long, HandlerChangeInfo> recentChanges) {
        return rows.stream().map(a -> toDto(a, recentChanges.get(a.getId()))).toList();
    }

    /**
     * 목록의 A/S id 들에 대해 처리자(주 담당) 변경을 배치로 뽑아 asId → "이전 → 새" 로 매핑.
     * 완료 건은 제외 — "진행 중인데 담당이 바뀐 건"만 표시하고, 완료되면 자동으로 사라진다.
     * 이력 라인은 appendChange 가 만든 정형 텍스트("처리자: A → B")라 그대로 잘라 쓴다. 최신 이력이 이긴다.
     */
    private Map<Long, HandlerChangeInfo> recentHandlerChangesByAsId(List<AsRequest> rows) {
        List<Long> ids = rows.stream()
                .filter(a -> a.getStatus() != AsStatus.COMPLETED)
                .map(AsRequest::getId)
                .filter(Objects::nonNull)
                .toList();
        if (ids.isEmpty()) return Map.of();
        Map<Long, HandlerChangeInfo> byAsId = new java.util.HashMap<>();
        for (AsRequestModificationLog log : modificationLogRepository.findHandlerChanges(ids)) {
            Long asId = log.getAsRequest().getId();
            // createdAt 내림차순 조회라 첫 번째(가장 최근)만 채택.
            if (!byAsId.containsKey(asId)) {
                String change = extractHandlerChangeLine(log.getChangeSummary());
                if (change != null) {
                    AppUser modifier = log.getModifiedByUser();
                    byAsId.put(asId, new HandlerChangeInfo(
                            change,
                            modifier != null ? modifier.getUserName() : null,
                            log.getCreatedAt()));
                }
            }
        }
        return byAsId;
    }

    /** changeSummary 여러 줄에서 "처리자: " 라인의 값("A → B")만 추출. 없으면 null. */
    private String extractHandlerChangeLine(String changeSummary) {
        if (changeSummary == null) return null;
        for (String line : changeSummary.split("\n")) {
            if (line.startsWith("처리자: ")) return line.substring("처리자: ".length());
        }
        return null;
    }

    public List<AsRequestDto> findByProductId(Long productId) {
        return toDtos(asRequestRepository.findByProductId(productId), Map.of());
    }

    public List<AsRequestDto> findByProductIds(List<Long> productIds) {
        if (productIds == null || productIds.isEmpty()) return List.of();
        return toDtos(asRequestRepository.findByProductIds(productIds), Map.of());
    }

    public AsRequestDto findById(Long id) {
        return toDto(requireAs(id));
    }

    @Transactional
    public AsRequestDto create(AsRequestCreateRequest req, Long currentUserId) {
        // 제품을 모를 때는 productId 없이 freeProductInfo 로 자유 접수 가능.
        // 둘 다 없으면 무엇에 대한 A/S 인지 알 수 없으므로 거부(DTO @AssertTrue 와 이중 방어).
        String freeProductInfo = trimToNull(req.freeProductInfo());
        List<Long> requestedProductIds = requestedProductIds(req.productId(), req.productIds());
        if (requestedProductIds.isEmpty() && freeProductInfo == null) {
            throw new IllegalArgumentException("대상 제품(productId) 또는 자유 입력(freeProductInfo) 중 하나는 필요합니다.");
        }

        // 대표 제품은 기존 필드에 유지하고, 함께 접수한 전체 제품은 조인 테이블에 연결한다.
        List<Product> products = resolveProducts(requestedProductIds);
        Product product = products.isEmpty() ? null : products.get(0);

        // 출장 엔지니어 지정 시 그 사용자로, 미지정 시 접수자(currentUser) 가 handledBy.
        Long effectiveHandlerId = req.handledById() != null ? req.handledById() : currentUserId;
        AppUser handler = appUserRepository.findById(effectiveHandlerId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + effectiveHandlerId));

        AsServiceType serviceType = req.serviceType() != null ? req.serviceType() : AsServiceType.INBOUND;
        SiteContact siteContact = resolveSiteContact(req.siteContactId());

        // 입고지원·일반대응은 inboundAt(입고일/대응일)을 쓴다 → 비어 있으면 접수 시점.
        LocalDateTime effectiveInboundAt = serviceType.usesInboundAt()
                ? (req.inboundAt() != null ? req.inboundAt() : LocalDateTime.now())
                : req.inboundAt();

        // 처리 유형별 필수 필드 검증
        validateServiceTypeRequirements(serviceType, effectiveInboundAt, req.visitDate(), siteContact, req.siteContactName());

        AsRequest entity = new AsRequest();
        entity.setTicket(resolveTicket(req.ticketId(), req.issueSummary(), currentUserId));
        entity.setProduct(product);
        entity.getLinkedProducts().addAll(products);
        entity.setFreeProductInfo(freeProductInfo);
        // 프론트가 제품의 납품 사이트를 먼저 채워 보내지만, API 직접 호출/외부 연동도 같은 동작을 하도록
        // 값이 비어 있으면 대표 제품의 사이트를 한 번 더 폴백한다.
        entity.setDeliveryLocationSnapshot(firstNonBlank(
                trimToNull(req.deliveryLocation()), deliveryLocationFromProduct(product)));
        entity.setIssueSummary(req.issueSummary());
        entity.setHandledBy(handler);
        entity.setServiceType(serviceType);
        entity.setStatus(AsStatus.RECEIVED);

        entity.setInboundAt(effectiveInboundAt);

        entity.setSiteContact(siteContact);
        applySiteContactSnapshot(entity, siteContact, req.siteContactName(), req.siteContactPhone(), req.siteContactPosition());
        entity.setVisitDate(req.visitDate());
        entity.setWorkReport(req.workReport());
        // 출처 TimeTree 이벤트 uuid: 있으면 저장 → 그 일정은 내 일정(미처리) 목록에서 제외된다. 수동 접수면 null.
        entity.setTimetreeEventUuid(trimToNull(req.timetreeEventUuid()));

        // 영업담당자: id 가 오면 연결, null 이면 미지정.
        entity.setSalesUser(resolveSalesUser(req.salesUserId()));
        // 선택한 고객사 담당자: id 가 오면 연결(연결 추적용), null 이면 자유입력(스냅샷이 진실).
        entity.setCustomerContact(resolveCustomerContact(req.customerContactId()));

        // 추가 담당자(여러 명): id 목록을 AppUser 로 조회해 집합으로 세팅. null/빈 리스트면 추가 담당자 없음.
        entity.setAdditionalHandlers(resolveAdditionalHandlers(req.additionalHandlerUserIds()));
        // 작성자 = 접수한 사람(로그인 사용자). 담당자를 따로 지정해도 작성자는 바뀌지 않는다.
        entity.setCreatedBy(currentUserId != null
                ? appUserRepository.findById(currentUserId).orElse(null)
                : null);

        AsRequest saved = asRequestRepository.save(entity);

        // 담당자(주 + 추가)에게 A/S 배정 알림. actor(접수자 currentUser) 본인은 서비스에서 제외된다.
        notifyAsHandlers(saved, currentUserId, collectHandlerIds(saved));

        // 상급자(부장/상무)에게 신규 접수 브로드캐스트. actor 본인이 상급자여도 제외된다.
        notificationService.notifyAsCreated(currentUserId, saved.getId(), asLabel(saved));
        activityLogService.record(currentUserId, ActivityAction.AS_CREATED,
                "기술지원 접수 — " + asLabel(saved), "as_management",
                saved.getId() != null ? String.valueOf(saved.getId()) : null);

        // TimeTree 일정에서 온 접수면, 접수자(=그 일정의 등록자)의 "내 일정" 캐시를 즉시 무효화 →
        // 1분 캐시를 기다리지 않고 다음 조회에서 바로 그 일정이 목록·알림 벨에서 사라진다.
        if (saved.getTimetreeEventUuid() != null && currentUserId != null) {
            appUserRepository.findById(currentUserId)
                    .ifPresent(user -> timeTreeService.evictPending(user.getUserName()));
        }

        return toDto(saved);
    }

    @Transactional
    public AsRequestDto update(Long id, AsRequestUpdateRequest req, Long modifierUserId) {
        AsRequest entity = requireAs(id);

        // 변경 감지를 위한 적용 전(old) 스냅샷 캡처. 적용 후 new 값과 비교해 바뀐 필드만 한글 요약을 만든다.
        String oldIssueSummary = entity.getIssueSummary();
        AsStatus oldStatus = entity.getStatus();
        AsServiceType oldServiceType = entity.getServiceType();
        String oldHandlerName = entity.getHandledBy() != null ? entity.getHandledBy().getUserName() : null;
        String oldSalesUserName = entity.getSalesUser() != null ? entity.getSalesUser().getUserName() : null;
        LocalDateTime oldResolvedAt = entity.getResolvedAt();
        String oldProductLabel = productLabel(entity);
        int oldLinkedProductCount = linkedProductCount(entity);
        String oldFreeProductInfo = entity.getFreeProductInfo();
        String oldDeliveryLocation = entity.getDeliveryLocationSnapshot();
        String oldWorkReport = entity.getWorkReport();
        String oldSiteContactName = entity.getSiteContactNameSnapshot();
        LocalDateTime oldInboundAt = entity.getInboundAt();
        LocalDate oldVisitDate = entity.getVisitDate();
        String oldAdditionalHandlers = additionalHandlersLabel(entity.getAdditionalHandlers());
        String oldCreatedByName = entity.getCreatedBy() != null ? entity.getCreatedBy().getUserName() : null;

        // 작성자 교체 — 귀속 정보라 아무나 못 바꾼다. 실제로 바뀔 때만 권한을 본다.
        if (req.createdByUserId() != null
                && (entity.getCreatedBy() == null
                    || !req.createdByUserId().equals(entity.getCreatedBy().getId()))) {
            UserPermissionPolicy.requireCanEditCreatedBy(entity.getCreatedBy());
            entity.setCreatedBy(appUserRepository.findById(req.createdByUserId())
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "User not found: " + req.createdByUserId())));
        }
        // 알림: 변경 전 담당자(주+추가) id 집합을 캡처해, 적용 후 '새로 추가된' 담당자에게만 알린다.
        Set<Long> oldHandlerIds = collectHandlerIds(entity);

        if (req.issueSummary() != null && !req.issueSummary().isBlank()) {
            entity.setIssueSummary(req.issueSummary());
        }
        // 대상 제품 교체: productId 가 오면 해당 제품으로 연관을 교체(없는 id 면 404).
        // 보안 의견: 현재 PATCH 는 authenticated()(모든 로그인) 라 누구나 제품을 바꿀 수 있다.
        //           대상 제품 변경은 A/S 귀속을 바꾸는 민감 동작이므로, 향후 ENGINEER/ADMIN 게이팅을 검토 권장.
        if (req.productId() != null) {
            Product nextProduct = productRepository.findById(req.productId())
                    .orElseThrow(() -> new ResourceNotFoundException("Product not found: " + req.productId()));
            entity.setProduct(nextProduct);
            entity.getLinkedProducts().add(nextProduct);
        }
        if (req.addProductIds() != null && !req.addProductIds().isEmpty()) {
            List<Long> addProductIds = distinctIds(req.addProductIds());
            List<Product> productsToAdd = resolveProducts(addProductIds);
            entity.getLinkedProducts().addAll(productsToAdd);
            // 자유 접수 건에 처음 실제 제품을 추가하면 대표 제품도 채워 기존 화면과 검색을 유지한다.
            if (entity.getProduct() == null && !productsToAdd.isEmpty()) {
                entity.setProduct(productsToAdd.get(0));
            }
        }
        // 수정 화면에서 제외한 서버 연결을 해제한다. 대표 제품이 빠지면 남은 서버를 새 대표로 승격해
        // 기존 fk_product_id 기반 검색·화면도 제거 결과와 일치시킨다.
        if (req.removeProductIds() != null && !req.removeProductIds().isEmpty()) {
            Set<Long> removeProductIds = new LinkedHashSet<>(distinctIds(req.removeProductIds()));
            entity.getLinkedProducts().removeIf(product -> removeProductIds.contains(product.getId()));
            if (entity.getProduct() != null && removeProductIds.contains(entity.getProduct().getId())) {
                entity.setProduct(null);
            }
        }
        // 자유 입력 메모 수정. null 이면 변경 안 함(부분 업데이트).
        // 실제 제품으로 교체해도 freeProductInfo 는 참고용으로 남겨둔다(요구사항: product 연결이 우선).
        if (req.freeProductInfo() != null) {
            entity.setFreeProductInfo(trimToNull(req.freeProductInfo()));
        }
        if (entity.getProduct() == null && !entity.getLinkedProducts().isEmpty()) {
            entity.setProduct(entity.getLinkedProducts().iterator().next());
        }
        if (entity.getProduct() != null) {
            entity.getLinkedProducts().add(entity.getProduct());
        }
        if (entity.getProduct() == null && trimToNull(entity.getFreeProductInfo()) == null) {
            throw new IllegalArgumentException("대상 서버는 최소 1대 이상 필요합니다.");
        }
        // null=변경 안 함, 빈 문자열=명시적으로 비움. 접수 때 자동 채운 값도 필요하면 여기서 직접 고칠 수 있다.
        if (req.deliveryLocation() != null) {
            entity.setDeliveryLocationSnapshot(trimToNull(req.deliveryLocation()));
        }
        if (req.status() != null) {
            if (req.status() == AsStatus.RECEIVED) {
                entity.setResolvedAt(null);
            } else if (req.status() == AsStatus.COMPLETED && entity.getResolvedAt() == null && req.resolvedAt() == null) {
                // COMPLETED 로 전환 시 resolvedAt 자동 기록
                entity.setResolvedAt(LocalDateTime.now());
            }
            entity.setStatus(req.status());
        }
        if (req.resolvedAt() != null) {
            entity.setResolvedAt(req.resolvedAt());
        }
        if (req.serviceType() != null) {
            entity.setServiceType(req.serviceType());
            // 정책: 연락처(현장담당자 스냅샷·고객사 담당자)는 두 유형 공통 정보이므로 유형 전환 시 보존한다.
            // 유형별로 다른 건 날짜뿐 → 무의미해지는 날짜만 정리한다.
            //   → INBOUND/GENERAL : visitDate(방문일) 무의미 → null
            //   → FIELD_VISIT     : inboundAt(입고일) 무의미 → null
            if (req.serviceType().usesInboundAt()) {
                entity.setVisitDate(null);
            } else {
                entity.setInboundAt(null);
            }
        }
        if (req.siteContactId() != null) {
            SiteContact siteContact = resolveSiteContact(req.siteContactId());
            entity.setSiteContact(siteContact);
            applySiteContactSnapshot(entity, siteContact, null, null, null);
        } else if (req.siteContactName() != null || req.siteContactPhone() != null || req.siteContactPosition() != null) {
            applySiteContactSnapshot(entity, null, req.siteContactName(), req.siteContactPhone(), req.siteContactPosition());
        }
        if (req.inboundAt() != null) {
            entity.setInboundAt(req.inboundAt());
        }
        if (req.visitDate() != null) {
            entity.setVisitDate(req.visitDate());
        }
        if (req.workReport() != null) {
            entity.setWorkReport(req.workReport());
        }
        // 출장 엔지니어 변경. null 이면 유지.
        if (req.handledById() != null) {
            AppUser nextHandler = appUserRepository.findById(req.handledById())
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + req.handledById()));
            entity.setHandledBy(nextHandler);
        }
        // 영업담당자 변경(3-state). Optional 참조가 null 이면 키 생략 → 유지.
        //   present + empty → 해제(null), present + value → 교체(미존재 id 면 404).
        if (req.salesUserId() != null) {
            Long nextSalesUserId = req.salesUserId().orElse(null);
            entity.setSalesUser(resolveSalesUser(nextSalesUserId));
        }
        // 선택한 고객사 담당자 연결 변경. null 이면 유지(부분 업데이트). 값이 오면 그 담당자로 교체.
        if (req.customerContactId() != null) {
            entity.setCustomerContact(resolveCustomerContact(req.customerContactId()));
        }
        // 추가 담당자(여러 명) 변경. null 이면 변경 안 함, 빈 리스트면 전체 해제, 값 있으면 집합 통째 교체.
        if (req.additionalHandlerUserIds() != null) {
            Set<AppUser> nextHandlers = resolveAdditionalHandlers(req.additionalHandlerUserIds());
            entity.getAdditionalHandlers().clear();
            entity.getAdditionalHandlers().addAll(nextHandlers);
        }

        // 갱신 후 상태 기준으로 필수 필드 재검증
        validateServiceTypeRequirements(
                entity.getServiceType(),
                entity.getInboundAt(),
                entity.getVisitDate(),
                entity.getSiteContact(),
                entity.getSiteContactNameSnapshot()
        );

        AsRequest saved = asRequestRepository.save(entity);

        // 변경 감지: 적용 후(new) 값과 적용 전(old) 값을 비교해 바뀐 필드만 한글 요약 라인을 만든다.
        List<String> changeLines = new ArrayList<>();
        appendChange(changeLines, "증상", oldIssueSummary, saved.getIssueSummary());
        appendChange(changeLines, "상태", statusLabel(oldStatus), statusLabel(saved.getStatus()));
        appendChange(changeLines, "처리자", oldHandlerName,
                saved.getHandledBy() != null ? saved.getHandledBy().getUserName() : null);
        appendChange(changeLines, "영업담당자", oldSalesUserName,
                saved.getSalesUser() != null ? saved.getSalesUser().getUserName() : null);
        appendChange(changeLines, "완료일", formatDateTime(oldResolvedAt), formatDateTime(saved.getResolvedAt()));
        appendChange(changeLines, "처리유형", serviceTypeLabel(oldServiceType), serviceTypeLabel(saved.getServiceType()));
        appendChange(changeLines, "대상 제품", oldProductLabel, productLabel(saved));
        if (linkedProductCount(saved) != oldLinkedProductCount) {
            appendChange(changeLines, "연결 서버 수", String.valueOf(oldLinkedProductCount), String.valueOf(linkedProductCount(saved)));
        }
        appendChange(changeLines, "자유정보", oldFreeProductInfo, saved.getFreeProductInfo());
        appendChange(changeLines, "작업 위치", oldDeliveryLocation, saved.getDeliveryLocationSnapshot());
        appendWorkReportChange(changeLines, oldWorkReport, saved.getWorkReport());
        appendChange(changeLines, "현장담당자", oldSiteContactName, saved.getSiteContactNameSnapshot());
        appendChange(changeLines, "입고시각", formatDateTime(oldInboundAt), formatDateTime(saved.getInboundAt()));
        appendChange(changeLines, "출장일", formatDate(oldVisitDate), formatDate(saved.getVisitDate()));
        appendChange(changeLines, "추가 담당자", oldAdditionalHandlers, additionalHandlersLabel(saved.getAdditionalHandlers()));
        appendChange(changeLines, "작성자", oldCreatedByName,
                saved.getCreatedBy() != null ? saved.getCreatedBy().getUserName() : null);

        // 바뀐 게 1개 이상일 때만 1행 INSERT. 바뀐 게 없으면 로그를 남기지 않는다.
        if (!changeLines.isEmpty()) {
            AsRequestModificationLog log = new AsRequestModificationLog();
            log.setAsRequest(saved);
            log.setModifiedByUser(resolveModifier(modifierUserId));
            log.setChangeSummary(String.join("\n", changeLines));
            modificationLogRepository.save(log);
        }

        // 담당자 변경 알림: 이번 수정으로 '새로 추가된'(이전엔 없던) 담당자에게만 A/S 배정 알림.
        Set<Long> newlyAdded = new LinkedHashSet<>(collectHandlerIds(saved));
        newlyAdded.removeAll(oldHandlerIds);
        notifyAsHandlers(saved, modifierUserId, newlyAdded);

        // 상태가 실제로 바뀐 경우에만 상급자(부장/상무)에게 상태 변경 브로드캐스트.
        if (oldStatus != saved.getStatus()) {
            notificationService.notifyAsStatusChanged(
                    modifierUserId, saved.getId(), asLabel(saved), statusLabel(saved.getStatus()));
            activityLogService.record(modifierUserId, ActivityAction.AS_STATUS_CHANGED,
                    "기술지원 상태변경 — " + asLabel(saved) + " · " + statusLabel(saved.getStatus()), "as_management",
                    saved.getId() != null ? String.valueOf(saved.getId()) : null);
        }

        // 이번 수정에서 처리자가 바뀌었으면 응답 DTO 에도 바로 실어, 수정자 화면 목록이 재조회 없이 표시된다.
        // 완료 건은 목록 표시 규칙(완료 시 소멸)과 동일하게 싣지 않는다.
        String changedLine = extractHandlerChangeLine(String.join("\n", changeLines));
        if (saved.getStatus() != AsStatus.COMPLETED && changedLine != null) {
            AppUser modifier = resolveModifier(modifierUserId);
            return toDto(saved, new HandlerChangeInfo(
                    changedLine, modifier != null ? modifier.getUserName() : null, LocalDateTime.now()));
        }
        return toDto(saved);
    }

    public List<AsRequestModificationLogDto> findModifications(Long asRequestId) {
        // 존재 검증(없으면 404). 최신순으로 수정 이력을 반환한다.
        requireAs(asRequestId);
        return modificationLogRepository.findByAsRequest_IdOrderByCreatedAtDesc(asRequestId)
                .stream()
                .map(this::toLogDto)
                .toList();
    }

    @Transactional
    public void delete(Long id) {
        AsRequest entity = requireAs(id);
        EnterpriseSupportTicket ticket = entity.getTicket();
        activityLogService.record(null, ActivityAction.AS_DELETED,
                "기술지원 삭제 — " + asLabel(entity), "as_management", String.valueOf(id));
        asRequestRepository.delete(entity);
        // Teratec 삭제는 행 삭제(하드)다. 케이스의 마지막 건이면 빈 케이스를 남기지 않게 케이스도 지운다.
        if (ticket != null) {
            asRequestRepository.flush();
            if (!asRequestRepository.existsByTicket_Id(ticket.getId())) ticketRepository.delete(ticket);
        }
    }

    /** 케이스 번호가 오면 그 Teratec 케이스(없거나 TeraEnt 번호면 400), 없으면 증상 요약을 제목으로 새 케이스 발행. */
    private EnterpriseSupportTicket resolveTicket(Long ticketId, String issueSummary, Long currentUserId) {
        if (ticketId != null) {
            return ticketRepository.findById(ticketId)
                    .filter(t -> t.getScope() == SupportTicketScope.TERATEC)
                    .orElseThrow(() -> new IllegalArgumentException("존재하지 않는 기술지원 케이스입니다: #" + ticketId));
        }
        String title = issueSummary.trim();
        EnterpriseSupportTicket ticket = new EnterpriseSupportTicket();
        ticket.setScope(SupportTicketScope.TERATEC);
        ticket.setTitle(title.length() > 500 ? title.substring(0, 500) : title);
        ticket.setCreatedBy(currentUserId != null ? appUserRepository.findById(currentUserId).orElse(null) : null);
        return ticketRepository.save(ticket);
    }

    /**
     * 처리 유형별 필수 필드 검증.
     *   INBOUND/GENERAL : inboundAt 필수 (create 에서 미지정 시 자동 채움)
     *   FIELD_VISIT     : visitDate + siteContact 필수
     */
    private void validateServiceTypeRequirements(
            AsServiceType serviceType,
            LocalDateTime inboundAt,
            java.time.LocalDate visitDate,
            SiteContact siteContact,
            String siteContactName
    ) {
        if (serviceType == null) {
            throw new IllegalArgumentException("serviceType 이 필요합니다.");
        }
        if (serviceType.usesInboundAt()) {
            if (inboundAt == null) {
                throw new IllegalArgumentException(serviceTypeLabel(serviceType) + " 접수 시 inboundAt(" + (serviceType == AsServiceType.GENERAL ? "기술지원일" : "입고일") + ")은 필수입니다.");
            }
            return;
        }
        if (visitDate == null) {
            throw new IllegalArgumentException("현장지원 접수 시 visitDate(방문일)는 필수입니다.");
        }
        if (siteContact == null && isBlank(siteContactName)) {
            throw new IllegalArgumentException("현장지원 접수 시 현장 담당자는 필수입니다.");
        }
    }

    /**
     * A/S 의 담당자 id 집합(주 담당자 handledBy + 추가 담당자). null id 는 제외하고 삽입 순서를 보존한다.
     * 알림 대상/이전상태 캡처에 공용으로 쓴다.
     */
    private Set<Long> collectHandlerIds(AsRequest entity) {
        Set<Long> ids = new LinkedHashSet<>();
        if (entity.getHandledBy() != null && entity.getHandledBy().getId() != null) {
            ids.add(entity.getHandledBy().getId());
        }
        for (AppUser h : entity.getAdditionalHandlers()) {
            if (h != null && h.getId() != null) {
                ids.add(h.getId());
            }
        }
        return ids;
    }

    /** 주어진 담당자 id 들에게 A/S 배정 알림. actor 본인 제외/미존재 정리는 NotificationService 가 처리. */
    private void notifyAsHandlers(AsRequest entity, Long actorUserId, Set<Long> recipientIds) {
        if (recipientIds == null || recipientIds.isEmpty()) return;
        notificationService.notifyAsAssigned(recipientIds, actorUserId, entity.getId(), asLabel(entity));
    }

    /** 알림 본문용 라벨: "고객사 · 제품명". 자유접수면 freeProductInfo, 둘 다 없으면 증상 요약. */
    private String asLabel(AsRequest entity) {
        Product p = entity.getProduct();
        String customer = p != null && p.getCustomer() != null ? p.getCustomer().getCustomerName() : null;
        String productName = p != null
                ? firstNonBlank(p.getProductName(), p.getProductCode())
                : trimToNull(entity.getFreeProductInfo());
        StringBuilder sb = new StringBuilder();
        if (customer != null && !customer.isBlank()) {
            sb.append(customer);
        }
        if (productName != null && !productName.isBlank()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(productName);
        }
        if (sb.length() > 0) return sb.toString();
        String issue = trimToNull(entity.getIssueSummary());
        return issue != null ? issue : "담당 기술지원이 등록됐습니다";
    }

    private AsRequest requireAs(Long id) {
        return asRequestRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("기술지원 내역을 찾을 수 없습니다: " + id));
    }

    private SiteContact resolveSiteContact(Long id) {
        if (id == null) return null;
        return siteContactRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("SiteContact", id));
    }

    /** 영업담당자 id → AppUser. null 이면 미지정(null), 미존재 id 면 404. */
    private AppUser resolveSalesUser(Long id) {
        if (id == null) return null;
        return appUserRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + id));
    }

    /** 선택한 고객사 담당자 id → CustomerContact. null 이면 미연결(null), 미존재 id 면 404. */
    private CustomerContact resolveCustomerContact(Long id) {
        if (id == null) return null;
        return customerContactRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("CustomerContact", id));
    }

    /**
     * 추가 담당자 id 목록 → AppUser 집합. null/빈 리스트면 빈 집합.
     * null·중복 id 는 정리하고, 존재하지 않는 id 가 하나라도 있으면 404 로 거부한다.
     * 삽입 순서를 보존하기 위해 LinkedHashSet 으로 반환한다.
     */
    private Set<AppUser> resolveAdditionalHandlers(List<Long> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return new LinkedHashSet<>();
        }
        // null 제거 + 중복 제거(순서 보존).
        List<Long> distinctIds = userIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (distinctIds.isEmpty()) {
            return new LinkedHashSet<>();
        }
        // 한 번에 조회해 id→user 맵으로 구성(미존재 id 검출용).
        Map<Long, AppUser> byId = new LinkedHashMap<>();
        appUserRepository.findAllById(distinctIds).forEach(u -> byId.put(u.getId(), u));
        Set<AppUser> result = new LinkedHashSet<>();
        for (Long id : distinctIds) {
            AppUser user = byId.get(id);
            if (user == null) {
                throw new ResourceNotFoundException("User not found: " + id);
            }
            result.add(user);
        }
        return result;
    }

    /** 추가 담당자 집합을 수정 이력용 사람이 읽는 라벨(이름 콤마 나열)로. 비면 null → "(없음)" 으로 표시됨. */
    private String additionalHandlersLabel(Set<AppUser> handlers) {
        if (handlers == null || handlers.isEmpty()) return null;
        return handlers.stream()
                .map(AppUser::getUserName)
                .collect(Collectors.joining(", "));
    }

    private void applySiteContactSnapshot(
            AsRequest entity,
            SiteContact siteContact,
            String directName,
            String directPhone,
            String directPosition
    ) {
        if (siteContact != null) {
            entity.setSiteContactNameSnapshot(siteContact.getContactName());
            entity.setSiteContactPhoneSnapshot(siteContact.getPhoneNumber());
            entity.setSiteContactPositionSnapshot(siteContact.getPosition());
            return;
        }
        entity.setSiteContact(null);
        entity.setSiteContactNameSnapshot(trimToNull(directName));
        entity.setSiteContactPhoneSnapshot(trimToNull(directPhone));
        entity.setSiteContactPositionSnapshot(trimToNull(directPosition));
    }

    private String trimToNull(String value) {
        if (value == null || value.isBlank()) return null;
        return value.trim();
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private AsRequestDto toDto(AsRequest a) {
        return toDto(a, null);
    }

    private AsRequestDto toDto(AsRequest a, HandlerChangeInfo recentHandlerChange) {
        Product p = a.getProduct();
        SiteContact sc = a.getSiteContact();
        AppUser handler = a.getHandledBy();
        AppUser salesUser = a.getSalesUser();
        CustomerContact cc = a.getCustomerContact();
        return new AsRequestDto(
                a.getId(),
                // 자유 텍스트 접수 건은 product 가 null → product* 필드 전부 null 로 안전 매핑.
                p != null ? p.getId() : null,
                p != null ? p.getProductCode() : null,
                p != null ? p.getProductName() : null,
                // 연결된 제품의 생산일(shipDate) — 파생. product 가 null(자유접수)이면 null.
                p != null ? p.getShipDate() : null,
                p != null ? p.getSystemSerialNo() : null,
                linkedProductsToDto(a),
                a.getFreeProductInfo(),
                p != null && p.getCustomer() != null ? p.getCustomer().getId() : null,
                p != null && p.getCustomer() != null ? p.getCustomer().getCustomerName() : null,
                p != null && p.getSite() != null ? p.getSite().getId() : null,
                p != null && p.getSite() != null ? p.getSite().getSiteName() : null,
                p != null && p.getSite() != null ? p.getSite().getRegion() : null,
                a.getDeliveryLocationSnapshot(),
                a.getIssueSummary(),
                a.getStatus(),
                handler != null ? handler.getId() : null,
                handler != null ? handler.getUserName() : null,
                a.getResolvedAt(),
                a.getCreatedAt(),
                a.getUpdatedAt(),
                salesUser != null ? salesUser.getId() : null,
                salesUser != null ? salesUser.getUserName() : null,
                // 연결된 제품의 조립자/QC 담당자 — 파생(컬럼 없음). product 가 null(자유접수)이면 전부 null.
                p != null && p.getAssembleUser() != null ? p.getAssembleUser().getId() : null,
                p != null && p.getAssembleUser() != null ? p.getAssembleUser().getUserName() : null,
                p != null && p.getQcUser() != null ? p.getQcUser().getId() : null,
                p != null && p.getQcUser() != null ? p.getQcUser().getUserName() : null,
                a.getServiceType(),
                sc != null ? sc.getId() : null,
                cc != null ? cc.getId() : null,
                // 연결된 고객사 담당자(CustomerContact)에서 파생 — 컬럼 없음. 미연결(자유입력)이면 3개 모두 null.
                cc != null ? cc.getContactName() : null,
                cc != null ? cc.getPhoneNumber() : null,
                cc != null ? cc.getPosition() : null,
                firstNonBlank(a.getSiteContactNameSnapshot(), sc != null ? sc.getContactName() : null),
                firstNonBlank(a.getSiteContactPhoneSnapshot(), sc != null ? sc.getPhoneNumber() : null),
                firstNonBlank(a.getSiteContactPositionSnapshot(), sc != null ? sc.getPosition() : null),
                a.getInboundAt(),
                a.getVisitDate(),
                a.getWorkReport(),
                // 추가 담당자(여러 명) → {userId, userName} 리스트. LAZY 컬렉션을 per-entity 로딩해 매핑.
                // 항상 non-null(빈 리스트 가능). 삽입 순서(LinkedHashSet) 보존.
                a.getAdditionalHandlers().stream()
                        .map(h -> new HandlerRef(h.getId(), h.getUserName()))
                        .toList(),
                recentHandlerChange != null ? recentHandlerChange.change() : null,
                recentHandlerChange != null ? recentHandlerChange.byName() : null,
                recentHandlerChange != null ? recentHandlerChange.at() : null,
                a.getCreatedBy() != null ? a.getCreatedBy().getUserName() : null,
                a.getCreatedBy() != null ? a.getCreatedBy().getId() : null,
                a.getTicket() != null ? a.getTicket().getId() : null
        );
    }

    private String firstNonBlank(String first, String fallback) {
        return first != null && !first.isBlank() ? first : fallback;
    }

    /** 대표 제품의 납품 사이트를 A/S 표시용 한 줄 위치로 만든다. 사이트가 없으면 직접입력을 기다린다. */
    private String deliveryLocationFromProduct(Product product) {
        if (product == null || product.getSite() == null) return null;
        String siteName = trimToNull(product.getSite().getSiteName());
        String region = trimToNull(product.getSite().getRegion());
        if (siteName == null) return region;
        return region == null ? siteName : siteName + " (" + region + ")";
    }

    /** 대표 제품과 다중 선택 목록을 합쳐 중복 없는 순서 보존 id 목록으로 만든다. */
    private List<Long> requestedProductIds(Long primaryProductId, List<Long> productIds) {
        List<Long> ids = new ArrayList<>();
        if (primaryProductId != null) ids.add(primaryProductId);
        if (productIds != null) ids.addAll(productIds);
        return distinctIds(ids);
    }

    private List<Long> distinctIds(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return List.of();
        return ids.stream().filter(Objects::nonNull).distinct().toList();
    }

    /** findAllById 결과의 DB 반환 순서에 의존하지 않고 요청 순서를 보존한다. */
    private List<Product> resolveProducts(List<Long> productIds) {
        if (productIds == null || productIds.isEmpty()) return List.of();
        Map<Long, Product> byId = new LinkedHashMap<>();
        productRepository.findAllById(productIds).forEach(product -> byId.put(product.getId(), product));
        List<Product> products = new ArrayList<>();
        for (Long productId : productIds) {
            Product product = byId.get(productId);
            if (product == null) {
                throw new ResourceNotFoundException("Product not found: " + productId);
            }
            products.add(product);
        }
        return products;
    }

    private int linkedProductCount(AsRequest entity) {
        if (entity.getLinkedProducts() != null && !entity.getLinkedProducts().isEmpty()) {
            return entity.getLinkedProducts().size();
        }
        return entity.getProduct() == null ? 0 : 1;
    }

    private List<AsProductRef> linkedProductsToDto(AsRequest entity) {
        Set<Product> products = new LinkedHashSet<>();
        if (entity.getProduct() != null) products.add(entity.getProduct());
        if (entity.getLinkedProducts() != null) products.addAll(entity.getLinkedProducts());
        return products.stream()
                .map(product -> new AsProductRef(
                        product.getId(),
                        product.getProductCode(),
                        product.getProductName(),
                        product.getSystemSerialNo(),
                        product.getCustomer() != null ? product.getCustomer().getCustomerName() : null,
                        product.getSite() != null ? product.getSite().getSiteName() : null,
                        product.getShipDate()
                ))
                .toList();
    }

    private AsRequestModificationLogDto toLogDto(AsRequestModificationLog log) {
        AppUser modifier = log.getModifiedByUser();
        return new AsRequestModificationLogDto(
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

    /** 대상 제품 라벨: 실제 제품이면 제품명(코드), 없으면 자유정보, 둘 다 없으면 "(제품 미지정)". */
    private String productLabel(AsRequest entity) {
        Product p = entity.getProduct();
        if (p != null) {
            String name = firstNonBlank(p.getProductName(), p.getProductCode());
            return name != null ? name : "(제품 미지정)";
        }
        String free = normalize(entity.getFreeProductInfo());
        return free != null ? free : "(제품 미지정)";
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
}
