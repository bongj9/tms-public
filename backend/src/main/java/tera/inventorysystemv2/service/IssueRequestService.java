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
import tera.inventorysystemv2.domain.CustomerContact;
import tera.inventorysystemv2.domain.IssueCategory;
import tera.inventorysystemv2.domain.ActivityAction;
import tera.inventorysystemv2.domain.IssueRequest;
import tera.inventorysystemv2.domain.IssueRequestModificationLog;
import tera.inventorysystemv2.domain.IssueStatus;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.SiteContact;
import tera.inventorysystemv2.dto.HandlerRef;
import tera.inventorysystemv2.dto.IssueRequestCreateRequest;
import tera.inventorysystemv2.dto.IssueRequestDto;
import tera.inventorysystemv2.dto.IssueRequestModificationLogDto;
import tera.inventorysystemv2.dto.IssueRequestUpdateRequest;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.security.UserPermissionPolicy;
import tera.inventorysystemv2.repository.CustomerContactRepository;
import tera.inventorysystemv2.repository.IssueRequestModificationLogRepository;
import tera.inventorysystemv2.repository.IssueRequestRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteContactRepository;

/**
 * 이슈관리 서비스. A/S(AsRequestService) 거울이되 차이점 반영:
 *   * status 2단계(OPEN=활성/DONE=해결) — DONE 전환 시 resolvedAt=now, DONE 이 아니면 resolvedAt=null.
 *   * category(이슈 분류) 추가.
 *   * serviceType / inboundAt / visitDate 자동로직 제거.
 *   * Create/Update 시 담당자 알림 + 변경 한글 요약 수정로그는 그대로.
 */
@Service
@Transactional(readOnly = true)
public class IssueRequestService {

    private final IssueRequestRepository issueRequestRepository;
    private final ProductRepository productRepository;
    private final AppUserRepository appUserRepository;
    private final SiteContactRepository siteContactRepository;
    private final CustomerContactRepository customerContactRepository;
    private final IssueRequestModificationLogRepository modificationLogRepository;
    private final NotificationService notificationService;
    private final TimeTreeService timeTreeService;
    private final ActivityLogService activityLogService;

    public IssueRequestService(
            IssueRequestRepository issueRequestRepository,
            ProductRepository productRepository,
            AppUserRepository appUserRepository,
            SiteContactRepository siteContactRepository,
            CustomerContactRepository customerContactRepository,
            IssueRequestModificationLogRepository modificationLogRepository,
            NotificationService notificationService,
            TimeTreeService timeTreeService,
            ActivityLogService activityLogService
    ) {
        this.issueRequestRepository = issueRequestRepository;
        this.productRepository = productRepository;
        this.appUserRepository = appUserRepository;
        this.siteContactRepository = siteContactRepository;
        this.customerContactRepository = customerContactRepository;
        this.modificationLogRepository = modificationLogRepository;
        this.notificationService = notificationService;
        this.timeTreeService = timeTreeService;
        this.activityLogService = activityLogService;
    }

    public List<IssueRequestDto> search(String query, Long siteId, Long handledById) {
        return toDtos(issueRequestRepository.search(query == null ? "" : query.trim(), siteId, handledById));
    }

    public List<IssueRequestDto> findByProductId(Long productId) {
        return toDtos(issueRequestRepository.findByProductId(productId));
    }

    public List<IssueRequestDto> findByProductIds(List<Long> productIds) {
        if (productIds == null || productIds.isEmpty()) return List.of();
        return toDtos(issueRequestRepository.findByProductIds(productIds));
    }

    public IssueRequestDto findById(Long id) {
        return toDto(requireIssue(id));
    }

    @Transactional
    public IssueRequestDto create(IssueRequestCreateRequest req, Long currentUserId) {
        // 제품을 모를 때는 productId 없이 freeProductInfo 로 자유 접수 가능.
        // 둘 다 없으면 무엇에 대한 이슈인지 알 수 없으므로 거부(DTO @AssertTrue 와 이중 방어).
        String freeProductInfo = trimToNull(req.freeProductInfo());
        if (req.productId() == null && freeProductInfo == null) {
            throw new IllegalArgumentException("대상 제품(productId) 또는 자유 입력(freeProductInfo) 중 하나는 필요합니다.");
        }

        // productId 있을 때만 Product 로드/연결. 없으면 product=null 로 자유 접수.
        Product product = req.productId() != null
                ? productRepository.findById(req.productId())
                        .orElseThrow(() -> new ResourceNotFoundException("Product not found: " + req.productId()))
                : null;

        // 처리 담당자 지정 시 그 사용자로, 미지정 시 접수자(currentUser) 가 handledBy.
        Long effectiveHandlerId = req.handledById() != null ? req.handledById() : currentUserId;
        AppUser handler = appUserRepository.findById(effectiveHandlerId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + effectiveHandlerId));

        SiteContact siteContact = resolveSiteContact(req.siteContactId());

        IssueRequest entity = new IssueRequest();
        entity.setProduct(product);
        entity.setFreeProductInfo(freeProductInfo);
        entity.setIssueSummary(req.issueSummary());
        entity.setCategory(req.category());
        // 화면 등록일: 미지정이면 오늘로 채워 항상 표시되게 한다(시스템 createdAt 과 별개).
        entity.setIssueDate(req.issueDate() != null ? req.issueDate() : LocalDate.now());
        entity.setHandledBy(handler);
        entity.setStatus(IssueStatus.OPEN);

        entity.setSiteContact(siteContact);
        applySiteContactSnapshot(entity, siteContact, req.siteContactName(), req.siteContactPhone(), req.siteContactPosition());
        entity.setWorkReport(req.workReport());

        // 영업담당자: id 가 오면 연결, null 이면 미지정.
        entity.setSalesUser(resolveSalesUser(req.salesUserId()));
        // 선택한 고객사 담당자: id 가 오면 연결(연결 추적용), null 이면 자유입력(스냅샷이 진실).
        entity.setCustomerContact(resolveCustomerContact(req.customerContactId()));

        // 추가 담당자(여러 명): id 목록을 AppUser 로 조회해 집합으로 세팅. null/빈 리스트면 추가 담당자 없음.
        entity.setAdditionalHandlers(resolveAdditionalHandlers(req.additionalHandlerUserIds()));
        // 작성자 = 등록한 사람(로그인 사용자). 담당자를 따로 지정해도 작성자는 바뀌지 않는다.
        entity.setCreatedBy(currentUserId != null
                ? appUserRepository.findById(currentUserId).orElse(null)
                : null);

        IssueRequest saved = issueRequestRepository.save(entity);

        // 담당자(주 + 추가)에게 이슈 배정 알림. actor(접수자 currentUser) 본인은 서비스에서 제외된다.
        notifyIssueHandlers(saved, currentUserId, collectHandlerIds(saved));

        // 상급자(부장/상무)에게 신규 등록 브로드캐스트. actor 본인이 상급자여도 제외된다.
        notificationService.notifyIssueCreated(currentUserId, saved.getId(), issueLabel(saved));
        activityLogService.record(currentUserId, ActivityAction.ISSUE_CREATED,
                "이슈 등록 — " + issueLabel(saved), "issue_management",
                saved.getId() != null ? String.valueOf(saved.getId()) : null);

        // "출장 보고"에서 이슈접수된 건이면 출처 TimeTree 일정을 처리완료로 기록(handled_type=ISSUE) → 목록에서 제외.
        String timetreeEventUuid = trimToNull(req.timetreeEventUuid());
        if (timetreeEventUuid != null) {
            timeTreeService.markHandled(timetreeEventUuid, currentUserId, "ISSUE");
            appUserRepository.findById(currentUserId)
                    .ifPresent(u -> timeTreeService.evictPending(u.getUserName()));
        }

        return toDto(saved);
    }

    @Transactional
    public IssueRequestDto update(Long id, IssueRequestUpdateRequest req, Long modifierUserId) {
        IssueRequest entity = requireIssue(id);

        // 변경 감지를 위한 적용 전(old) 스냅샷 캡처. 적용 후 new 값과 비교해 바뀐 필드만 한글 요약을 만든다.
        String oldIssueSummary = entity.getIssueSummary();
        IssueStatus oldStatus = entity.getStatus();
        IssueCategory oldCategory = entity.getCategory();
        LocalDate oldIssueDate = entity.getIssueDate();
        String oldHandlerName = entity.getHandledBy() != null ? entity.getHandledBy().getUserName() : null;
        String oldSalesUserName = entity.getSalesUser() != null ? entity.getSalesUser().getUserName() : null;
        LocalDateTime oldResolvedAt = entity.getResolvedAt();
        String oldProductLabel = productLabel(entity);
        String oldFreeProductInfo = entity.getFreeProductInfo();
        String oldWorkReport = entity.getWorkReport();
        String oldSiteContactName = entity.getSiteContactNameSnapshot();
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
        // 이슈 분류 변경. null 이면 변경 안 함(부분 업데이트).
        if (req.category() != null) {
            entity.setCategory(req.category());
        }
        // 화면 등록일 변경. null 이면 변경 안 함(부분 업데이트, category 와 동일 패턴).
        if (req.issueDate() != null) {
            entity.setIssueDate(req.issueDate());
        }
        // 대상 제품 교체: productId 가 오면 해당 제품으로 연관을 교체(없는 id 면 404).
        if (req.productId() != null) {
            Product nextProduct = productRepository.findById(req.productId())
                    .orElseThrow(() -> new ResourceNotFoundException("Product not found: " + req.productId()));
            entity.setProduct(nextProduct);
        }
        // 자유 입력 메모 수정. null 이면 변경 안 함(부분 업데이트).
        if (req.freeProductInfo() != null) {
            entity.setFreeProductInfo(trimToNull(req.freeProductInfo()));
        }
        if (req.status() != null) {
            if (req.status() == IssueStatus.DONE) {
                // DONE 으로 전환 시 resolvedAt 자동 기록(명시 resolvedAt 이 함께 오면 그 값을 우선).
                if (entity.getResolvedAt() == null && req.resolvedAt() == null) {
                    entity.setResolvedAt(LocalDateTime.now());
                }
            } else {
                // DONE 이 아닌 상태(OPEN=활성)로 되돌리면 완료시각 해제.
                entity.setResolvedAt(null);
            }
            entity.setStatus(req.status());
        }
        if (req.resolvedAt() != null) {
            entity.setResolvedAt(req.resolvedAt());
        }
        if (req.siteContactId() != null) {
            SiteContact siteContact = resolveSiteContact(req.siteContactId());
            entity.setSiteContact(siteContact);
            applySiteContactSnapshot(entity, siteContact, null, null, null);
        } else if (req.siteContactName() != null || req.siteContactPhone() != null || req.siteContactPosition() != null) {
            applySiteContactSnapshot(entity, null, req.siteContactName(), req.siteContactPhone(), req.siteContactPosition());
        }
        if (req.workReport() != null) {
            entity.setWorkReport(req.workReport());
        }
        // 처리 담당자 변경. null 이면 유지.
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

        IssueRequest saved = issueRequestRepository.save(entity);

        // 변경 감지: 적용 후(new) 값과 적용 전(old) 값을 비교해 바뀐 필드만 한글 요약 라인을 만든다.
        List<String> changeLines = new ArrayList<>();
        appendChange(changeLines, "내용", oldIssueSummary, saved.getIssueSummary());
        appendChange(changeLines, "상태", statusLabel(oldStatus), statusLabel(saved.getStatus()));
        appendChange(changeLines, "분류", categoryLabel(oldCategory), categoryLabel(saved.getCategory()));
        appendChange(changeLines, "등록일", formatDate(oldIssueDate), formatDate(saved.getIssueDate()));
        appendChange(changeLines, "처리자", oldHandlerName,
                saved.getHandledBy() != null ? saved.getHandledBy().getUserName() : null);
        appendChange(changeLines, "영업담당자", oldSalesUserName,
                saved.getSalesUser() != null ? saved.getSalesUser().getUserName() : null);
        appendChange(changeLines, "완료일", formatDateTime(oldResolvedAt), formatDateTime(saved.getResolvedAt()));
        appendChange(changeLines, "대상 제품", oldProductLabel, productLabel(saved));
        appendChange(changeLines, "자유정보", oldFreeProductInfo, saved.getFreeProductInfo());
        appendWorkReportChange(changeLines, oldWorkReport, saved.getWorkReport());
        appendChange(changeLines, "현장담당자", oldSiteContactName, saved.getSiteContactNameSnapshot());
        appendChange(changeLines, "추가 담당자", oldAdditionalHandlers, additionalHandlersLabel(saved.getAdditionalHandlers()));
        appendChange(changeLines, "작성자", oldCreatedByName,
                saved.getCreatedBy() != null ? saved.getCreatedBy().getUserName() : null);

        // 바뀐 게 1개 이상일 때만 1행 INSERT. 바뀐 게 없으면 로그를 남기지 않는다.
        if (!changeLines.isEmpty()) {
            IssueRequestModificationLog log = new IssueRequestModificationLog();
            log.setIssueRequest(saved);
            log.setModifiedByUser(resolveModifier(modifierUserId));
            log.setChangeSummary(String.join("\n", changeLines));
            modificationLogRepository.save(log);
        }

        // 담당자 변경 알림: 이번 수정으로 '새로 추가된'(이전엔 없던) 담당자에게만 이슈 배정 알림.
        Set<Long> newlyAdded = new LinkedHashSet<>(collectHandlerIds(saved));
        newlyAdded.removeAll(oldHandlerIds);
        notifyIssueHandlers(saved, modifierUserId, newlyAdded);

        // 상태가 실제로 바뀐 경우에만 상급자(부장/상무)에게 상태 변경 브로드캐스트.
        if (oldStatus != saved.getStatus()) {
            notificationService.notifyIssueStatusChanged(
                    modifierUserId, saved.getId(), issueLabel(saved), statusLabel(saved.getStatus()));
            activityLogService.record(modifierUserId, ActivityAction.ISSUE_STATUS_CHANGED,
                    "이슈 상태변경 — " + issueLabel(saved) + " · " + statusLabel(saved.getStatus()), "issue_management",
                    saved.getId() != null ? String.valueOf(saved.getId()) : null);
        }

        return toDto(saved);
    }

    public List<IssueRequestModificationLogDto> findModifications(Long issueRequestId) {
        // 존재 검증(없으면 404). 최신순으로 수정 이력을 반환한다.
        requireIssue(issueRequestId);
        return modificationLogRepository.findByIssueRequest_IdOrderByCreatedAtDesc(issueRequestId)
                .stream()
                .map(this::toLogDto)
                .toList();
    }

    @Transactional
    public void delete(Long id) {
        IssueRequest entity = requireIssue(id);
        activityLogService.record(null, ActivityAction.ISSUE_DELETED,
                "이슈 삭제 — " + issueLabel(entity), "issue_management", String.valueOf(id));
        issueRequestRepository.delete(entity);
    }

    /**
     * 이슈의 담당자 id 집합(주 담당자 handledBy + 추가 담당자). null id 는 제외하고 삽입 순서를 보존한다.
     * 알림 대상/이전상태 캡처에 공용으로 쓴다.
     */
    private Set<Long> collectHandlerIds(IssueRequest entity) {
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

    /** 주어진 담당자 id 들에게 이슈 배정 알림. actor 본인 제외/미존재 정리는 NotificationService 가 처리. */
    private void notifyIssueHandlers(IssueRequest entity, Long actorUserId, Set<Long> recipientIds) {
        if (recipientIds == null || recipientIds.isEmpty()) return;
        notificationService.notifyIssueAssigned(recipientIds, actorUserId, entity.getId(), issueLabel(entity));
    }

    /** 알림 본문용 라벨: "고객사 · 제품명". 자유접수면 freeProductInfo, 둘 다 없으면 내용 요약. */
    private String issueLabel(IssueRequest entity) {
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
        return issue != null ? issue : "담당 이슈가 등록됐습니다";
    }

    private IssueRequest requireIssue(Long id) {
        return issueRequestRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("이슈 내역을 찾을 수 없습니다: " + id));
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
        List<Long> distinctIds = userIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (distinctIds.isEmpty()) {
            return new LinkedHashSet<>();
        }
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
            IssueRequest entity,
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

    private List<IssueRequestDto> toDtos(List<IssueRequest> rows) {
        return rows.stream().map(this::toDto).toList();
    }

    private IssueRequestDto toDto(IssueRequest i) {
        Product p = i.getProduct();
        SiteContact sc = i.getSiteContact();
        AppUser handler = i.getHandledBy();
        AppUser salesUser = i.getSalesUser();
        CustomerContact cc = i.getCustomerContact();
        return new IssueRequestDto(
                i.getId(),
                // 자유 텍스트 접수 건은 product 가 null → product* 필드 전부 null 로 안전 매핑.
                p != null ? p.getId() : null,
                p != null ? p.getProductCode() : null,
                p != null ? p.getProductName() : null,
                p != null ? p.getShipDate() : null,
                p != null ? p.getSystemSerialNo() : null,
                i.getFreeProductInfo(),
                p != null && p.getCustomer() != null ? p.getCustomer().getId() : null,
                p != null && p.getCustomer() != null ? p.getCustomer().getCustomerName() : null,
                p != null && p.getSite() != null ? p.getSite().getId() : null,
                p != null && p.getSite() != null ? p.getSite().getSiteName() : null,
                p != null && p.getSite() != null ? p.getSite().getRegion() : null,
                i.getIssueSummary(),
                i.getStatus(),
                i.getCategory(),
                i.getIssueDate(),
                handler != null ? handler.getId() : null,
                handler != null ? handler.getUserName() : null,
                i.getResolvedAt(),
                i.getCreatedAt(),
                i.getUpdatedAt(),
                salesUser != null ? salesUser.getId() : null,
                salesUser != null ? salesUser.getUserName() : null,
                // 연결된 제품의 조립자/QC 담당자 — 파생(컬럼 없음). product 가 null(자유접수)이면 전부 null.
                p != null && p.getAssembleUser() != null ? p.getAssembleUser().getId() : null,
                p != null && p.getAssembleUser() != null ? p.getAssembleUser().getUserName() : null,
                p != null && p.getQcUser() != null ? p.getQcUser().getId() : null,
                p != null && p.getQcUser() != null ? p.getQcUser().getUserName() : null,
                sc != null ? sc.getId() : null,
                cc != null ? cc.getId() : null,
                // 연결된 고객사 담당자(CustomerContact)에서 파생 — 컬럼 없음. 미연결(자유입력)이면 3개 모두 null.
                cc != null ? cc.getContactName() : null,
                cc != null ? cc.getPhoneNumber() : null,
                cc != null ? cc.getPosition() : null,
                firstNonBlank(i.getSiteContactNameSnapshot(), sc != null ? sc.getContactName() : null),
                firstNonBlank(i.getSiteContactPhoneSnapshot(), sc != null ? sc.getPhoneNumber() : null),
                firstNonBlank(i.getSiteContactPositionSnapshot(), sc != null ? sc.getPosition() : null),
                i.getWorkReport(),
                // 추가 담당자(여러 명) → {userId, userName} 리스트. LAZY 컬렉션을 per-entity 로딩해 매핑.
                i.getAdditionalHandlers().stream()
                        .map(h -> new HandlerRef(h.getId(), h.getUserName()))
                        .toList(),
                i.getCreatedBy() != null ? i.getCreatedBy().getUserName() : null,
                i.getCreatedBy() != null ? i.getCreatedBy().getId() : null
        );
    }

    private String firstNonBlank(String first, String fallback) {
        return first != null && !first.isBlank() ? first : fallback;
    }

    private IssueRequestModificationLogDto toLogDto(IssueRequestModificationLog log) {
        AppUser modifier = log.getModifiedByUser();
        return new IssueRequestModificationLogDto(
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
    private String productLabel(IssueRequest entity) {
        Product p = entity.getProduct();
        if (p != null) {
            String name = firstNonBlank(p.getProductName(), p.getProductCode());
            return name != null ? name : "(제품 미지정)";
        }
        String free = normalize(entity.getFreeProductInfo());
        return free != null ? free : "(제품 미지정)";
    }

    private String statusLabel(IssueStatus status) {
        if (status == null) return null;
        return switch (status) {
            case OPEN -> "활성";
            case DONE -> "해결";
        };
    }

    private String categoryLabel(IssueCategory category) {
        if (category == null) return null;
        return switch (category) {
            case HARDWARE -> "하드웨어";
            case SOFTWARE -> "소프트웨어";
            case BIOS -> "BIOS";
            case NETWORK -> "네트워크";
            case ETC -> "기타";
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
