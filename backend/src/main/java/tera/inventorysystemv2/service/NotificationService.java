package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Stream;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Notification;
import tera.inventorysystemv2.domain.NotificationType;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.dto.BroadcastRefDto;
import tera.inventorysystemv2.dto.NotificationDto;
import tera.inventorysystemv2.dto.TimeTreeScheduleDto;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.NotificationRepository;
import tera.inventorysystemv2.repository.ProductRepository;

/**
 * 알림 생성/조회 서비스.
 *
 * <p>설계(하이브리드):
 * <ul>
 *   <li>배정 알림(DELIVERY_ASSIGNED / AS_ASSIGNED)은 이벤트 시점에 DB 영속. 읽음 상태 보유.</li>
 *   <li>납품일 임박(DELIVERY_DUE)은 영속하지 않고 조회 시 실시간 합성. 완료/날짜경과 시 자동 소멸.</li>
 * </ul>
 *
 * <p>본인이 본인을 배정한 경우(actor == recipient)에는 알림을 만들지 않는다.
 */
@Service
@Transactional(readOnly = true)
public class NotificationService {

    /** 영속 알림 목록 상한(최근 N). DUE 합성과 머지하기 전 기준. */
    private static final int RECENT_LIMIT = 50;

    /** 기본 이동 힌트 — 프론트 "내 작업(my_tasks)" 화면으로 보낸다. */
    private static final String LINK_MY_TASKS = "my_tasks";

    /** 상급자 브로드캐스트 알림의 이동 힌트 겸 탭 배지 그룹 키(A/S 관리 탭). */
    private static final String LINK_AS_MANAGEMENT = "as_management";

    /** 상급자 브로드캐스트 알림의 이동 힌트 겸 탭 배지 그룹 키(이슈 관리 탭). */
    private static final String LINK_ISSUE_MANAGEMENT = "issue_management";

    /** 브로드캐스트(탭) linkType 화이트리스트 — actor 집계·refs 조회 공용. */
    private static final List<String> TAB_LINKS = List.of(LINK_AS_MANAGEMENT, LINK_ISSUE_MANAGEMENT);

    /**
     * A/S·이슈 신규 접수/상태변경을 브로드캐스트로 받는 상급자 직급 화이트리스트.
     * jobTitle 은 자유 텍스트라 정확히 일치하는 값만 대상으로 한다.
     */
    private static final Set<String> SUPERVISOR_JOB_TITLES = Set.of("부장", "상무");

    private final NotificationRepository notificationRepository;
    private final AppUserRepository appUserRepository;
    private final ProductRepository productRepository;
    private final TimeTreeService timeTreeService;

    public NotificationService(
            NotificationRepository notificationRepository,
            AppUserRepository appUserRepository,
            ProductRepository productRepository,
            TimeTreeService timeTreeService
    ) {
        this.notificationRepository = notificationRepository;
        this.appUserRepository = appUserRepository;
        this.productRepository = productRepository;
        this.timeTreeService = timeTreeService;
    }

    // ─────────────────────────────────────────────────────────────
    //  생성(이벤트 훅에서 호출) — 모두 actor != recipient 일 때만 행 생성
    // ─────────────────────────────────────────────────────────────

    /**
     * 납품 담당자 배정 알림(단건). 배정 대기→납품중 전이로 deliveredByUser 가 정해질 때 호출.
     * actor(전이를 일으킨 사용자)가 본인을 배정한 경우엔 생략한다.
     */
    @Transactional
    public void notifyDeliveryAssigned(Long recipientUserId, Long actorUserId, Product product) {
        if (skip(recipientUserId, actorUserId)) return;
        AppUser recipient = appUserRepository.findById(recipientUserId).orElse(null);
        if (recipient == null) return;

        String message = deliveryMessage(product, 1);
        Notification n = base(recipient, NotificationType.DELIVERY_ASSIGNED,
                "납품이 배정됐습니다", message);
        n.setLinkRef(product.getId() != null ? String.valueOf(product.getId()) : null);
        notificationRepository.save(n);
    }

    /**
     * 납품 담당자 배정 알림(그룹). 라벨 그룹 N대를 한 번에 납품중으로 보낼 때 대표 정보로 1건.
     * representative 는 그룹 내 임의의 product(고객사/제품명 추출용), totalQty 는 그룹 총 대수.
     */
    @Transactional
    public void notifyDeliveryAssignedGroup(
            Long recipientUserId, Long actorUserId, Product representative, int totalQty) {
        if (skip(recipientUserId, actorUserId)) return;
        AppUser recipient = appUserRepository.findById(recipientUserId).orElse(null);
        if (recipient == null) return;

        String message = deliveryMessage(representative, totalQty);
        Notification n = base(recipient, NotificationType.DELIVERY_ASSIGNED,
                "납품이 배정됐습니다", message);
        // 그룹은 대표 product id 로 이동(프론트가 my_tasks 에서 그룹을 펼친다).
        n.setLinkRef(representative.getId() != null ? String.valueOf(representative.getId()) : null);
        notificationRepository.save(n);
    }

    /**
     * A/S 접수/담당자 변경 알림. 주 담당자 + 추가 담당자(여러 명)에게.
     * actor 본인은 제외한다. recipientUserIds 의 null/중복은 정리한다.
     *
     * @param asId       링크 참조용 A/S id
     * @param customerLabel 고객사/제품 요약(예: "가람정보기술 · TS-2400") — 없으면 null 허용
     */
    @Transactional
    public void notifyAsAssigned(
            Collection<Long> recipientUserIds, Long actorUserId, Long asId, String customerLabel) {
        if (recipientUserIds == null || recipientUserIds.isEmpty()) return;

        // null/중복 제거 + actor 본인 제외(순서 보존).
        Set<Long> targets = new LinkedHashSet<>();
        for (Long id : recipientUserIds) {
            if (id == null) continue;
            if (Objects.equals(id, actorUserId)) continue;
            targets.add(id);
        }
        if (targets.isEmpty()) return;

        String message = (customerLabel != null && !customerLabel.isBlank())
                ? customerLabel
                : "담당 기술지원이 등록됐습니다";
        String linkRef = asId != null ? String.valueOf(asId) : null;

        // 한 번에 수신자 조회(미존재 id 는 조용히 건너뜀 — 알림은 부가기능이라 본 흐름을 막지 않는다).
        Map<Long, AppUser> byId = new LinkedHashMap<>();
        appUserRepository.findAllById(targets).forEach(u -> byId.put(u.getId(), u));

        List<Notification> batch = new ArrayList<>();
        for (Long id : targets) {
            AppUser recipient = byId.get(id);
            if (recipient == null) continue;
            Notification n = base(recipient, NotificationType.AS_ASSIGNED,
                    "기술지원 담당자로 지정됐습니다", message);
            n.setLinkRef(linkRef);
            batch.add(n);
        }
        if (!batch.isEmpty()) {
            notificationRepository.saveAll(batch);
        }
    }

    /**
     * 이슈 접수/담당자 변경 알림. 주 담당자 + 추가 담당자(여러 명)에게.
     * actor 본인은 제외한다. recipientUserIds 의 null/중복은 정리한다. notifyAsAssigned 거울.
     *
     * @param issueId    링크 참조용 이슈 id
     * @param issueLabel 고객사/제품 요약(예: "가람정보기술 · TS-2400") — 없으면 null 허용
     */
    @Transactional
    public void notifyIssueAssigned(
            Collection<Long> recipientUserIds, Long actorUserId, Long issueId, String issueLabel) {
        if (recipientUserIds == null || recipientUserIds.isEmpty()) return;

        // null/중복 제거 + actor 본인 제외(순서 보존).
        Set<Long> targets = new LinkedHashSet<>();
        for (Long id : recipientUserIds) {
            if (id == null) continue;
            if (Objects.equals(id, actorUserId)) continue;
            targets.add(id);
        }
        if (targets.isEmpty()) return;

        String message = (issueLabel != null && !issueLabel.isBlank())
                ? issueLabel
                : "담당 이슈가 등록됐습니다";
        String linkRef = issueId != null ? String.valueOf(issueId) : null;

        Map<Long, AppUser> byId = new LinkedHashMap<>();
        appUserRepository.findAllById(targets).forEach(u -> byId.put(u.getId(), u));

        List<Notification> batch = new ArrayList<>();
        for (Long id : targets) {
            AppUser recipient = byId.get(id);
            if (recipient == null) continue;
            Notification n = base(recipient, NotificationType.ISSUE_ASSIGNED,
                    "이슈 담당자로 지정됐습니다", message);
            n.setLinkRef(linkRef);
            batch.add(n);
        }
        if (!batch.isEmpty()) {
            notificationRepository.saveAll(batch);
        }
    }

    // ─────────────────────────────────────────────────────────────
    //  상급자(부장/상무) 브로드캐스트 — 신규 접수 / 상태 변경
    //  actor(그 일을 한 사람)가 상급자여도 본인은 제외한다(자기 행동 알림 불필요).
    // ─────────────────────────────────────────────────────────────

    /** A/S 신규 접수 → 상급자 전원에게. label 예: "가람정보기술 · TS-2400". */
    @Transactional
    public void notifyAsCreated(Long actorUserId, Long asId, String label) {
        AppUser actor = findUser(actorUserId);
        broadcastToSupervisors(NotificationType.AS_CREATED, LINK_AS_MANAGEMENT, actor, asId,
                "기술지원이 접수됐습니다", createdMessage(nameOf(actor), label));
    }

    /** A/S 상태 변경(예: 접수→완료) → 상급자 전원에게. statusLabel 예: "완료". */
    @Transactional
    public void notifyAsStatusChanged(Long actorUserId, Long asId, String label, String statusLabel) {
        AppUser actor = findUser(actorUserId);
        broadcastToSupervisors(NotificationType.AS_STATUS_CHANGED, LINK_AS_MANAGEMENT, actor, asId,
                "기술지원 상태가 변경됐습니다", statusMessage(label, statusLabel, nameOf(actor)));
    }

    /** 이슈 신규 등록 → 상급자 전원에게. notifyAsCreated 거울. */
    @Transactional
    public void notifyIssueCreated(Long actorUserId, Long issueId, String label) {
        AppUser actor = findUser(actorUserId);
        broadcastToSupervisors(NotificationType.ISSUE_CREATED, LINK_ISSUE_MANAGEMENT, actor, issueId,
                "이슈가 등록됐습니다", createdMessage(nameOf(actor), label));
    }

    /** 이슈 상태 변경(예: 활성→해결) → 상급자 전원에게. notifyAsStatusChanged 거울. */
    @Transactional
    public void notifyIssueStatusChanged(Long actorUserId, Long issueId, String label, String statusLabel) {
        AppUser actor = findUser(actorUserId);
        broadcastToSupervisors(NotificationType.ISSUE_STATUS_CHANGED, LINK_ISSUE_MANAGEMENT, actor, issueId,
                "이슈 상태가 변경됐습니다", statusMessage(label, statusLabel, nameOf(actor)));
    }

    /**
     * 상급자(부장/상무) 전원에게 같은 알림을 1건씩 생성한다. actor 본인은 제외.
     * actor(등록자/상태변경자)를 각 알림에 함께 기록해 직원별 신규건수 집계를 가능케 한다.
     * 알림은 부가기능이라 수신자가 0명이면 조용히 종료(본 흐름을 막지 않는다).
     */
    private void broadcastToSupervisors(
            NotificationType type, String linkType, AppUser actor, Long refId, String title, String message) {
        List<AppUser> supervisors = appUserRepository.findActiveByJobTitleIn(SUPERVISOR_JOB_TITLES);
        if (supervisors.isEmpty()) return;
        Long actorUserId = actor != null ? actor.getId() : null;
        String linkRef = refId != null ? String.valueOf(refId) : null;
        List<Notification> batch = new ArrayList<>();
        for (AppUser recipient : supervisors) {
            if (recipient.getId() == null) continue;
            if (Objects.equals(recipient.getId(), actorUserId)) continue;
            Notification n = base(recipient, type, title, message);
            n.setActor(actor);
            n.setLinkType(linkType);
            n.setLinkRef(linkRef);
            batch.add(n);
        }
        if (!batch.isEmpty()) {
            notificationRepository.saveAll(batch);
        }
    }

    /** actor userId → AppUser(없으면 null). 브로드캐스트 문구·FK 기록 공용. */
    private AppUser findUser(Long userId) {
        if (userId == null) return null;
        return appUserRepository.findById(userId).orElse(null);
    }

    private String nameOf(AppUser user) {
        return user != null ? user.getUserName() : null;
    }

    /** 신규 접수 문구: "홍길동님 · 가람정보기술 · TS-2400"(가능한 부분만). */
    private String createdMessage(String actor, String label) {
        StringBuilder sb = new StringBuilder();
        if (actor != null && !actor.isBlank()) {
            sb.append(actor).append("님");
        }
        if (label != null && !label.isBlank()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(label);
        }
        return sb.length() > 0 ? sb.toString() : "새 접수 건이 있습니다";
    }

    /** 상태 변경 문구: "가람정보기술 · TS-2400 · 완료 (홍길동님)". */
    private String statusMessage(String label, String statusLabel, String actor) {
        StringBuilder sb = new StringBuilder();
        if (label != null && !label.isBlank()) {
            sb.append(label);
        }
        if (statusLabel != null && !statusLabel.isBlank()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(statusLabel);
        }
        if (actor != null && !actor.isBlank() && sb.length() > 0) {
            sb.append(" (").append(actor).append("님)");
        }
        return sb.length() > 0 ? sb.toString() : "상태가 변경됐습니다";
    }

    // ─────────────────────────────────────────────────────────────
    //  조회 — 영속 + DELIVERY_DUE 합성 머지
    // ─────────────────────────────────────────────────────────────

    /**
     * 내 알림 목록 = 안읽은 것만(읽은 알림은 목록에서 숨김 — '모두 읽음' 후 쌓여 보이지 않게).
     * 안읽은 영속 알림 + watermark 이후(=안읽음) 합성(DELIVERY_DUE·TimeTree)을 createdAt desc 로 머지.
     */
    public List<NotificationDto> getMyNotifications(Long userId) {
        LocalDateTime readAt = watermark(userId);
        List<NotificationDto> result = new ArrayList<>();
        notificationRepository
                .findByRecipient_IdOrderByCreatedAtDesc(userId, PageRequest.of(0, RECENT_LIMIT))
                .stream().filter(n -> !n.isRead())
                .forEach(n -> result.add(toDto(n)));
        Stream.concat(buildDeliveryDue(userId).stream(), buildTimetreePending(userId).stream())
                .filter(d -> isUnreadSynth(d, readAt))
                .forEach(result::add);
        // 합성 알림이 섞였으므로 최종 createdAt desc 재정렬(null createdAt 은 없음 — 합성은 기준일 사용).
        result.sort((a, b) -> b.createdAt().compareTo(a.createdAt()));
        return result;
    }

    /** 안읽음 배지 수 = 안읽음 영속 알림 + watermark 이후의 합성 알림(납품임박 + TimeTree 미처리) 건수. */
    public long unreadCount(Long userId) {
        LocalDateTime readAt = watermark(userId);
        long unreadPersistent = notificationRepository.countByRecipient_IdAndIsReadFalse(userId);
        long dueCount = buildDeliveryDue(userId).stream().filter(d -> isUnreadSynth(d, readAt)).count();
        long timetreeCount = buildTimetreePending(userId).stream().filter(d -> isUnreadSynth(d, readAt)).count();
        return unreadPersistent + dueCount + timetreeCount;
    }

    /**
     * 탭별 안읽음 배지 수 — 상급자 브로드캐스트 알림을 linkType(=탭) 단위로 집계한다.
     * 항상 두 키를 0 으로 초기화해 내려 프론트가 키 존재를 가정할 수 있게 한다.
     * 예: {"as_management": 3, "issue_management": 1}. 합성 알림(DELIVERY_DUE 등)은 탭 소관이 아니라 제외.
     */
    public Map<String, Long> unreadCountByTab(Long userId) {
        Map<String, Long> result = new LinkedHashMap<>();
        result.put(LINK_AS_MANAGEMENT, 0L);
        result.put(LINK_ISSUE_MANAGEMENT, 0L);
        for (Object[] row : notificationRepository.countUnreadByLinkType(userId, result.keySet(), weekStart())) {
            result.put((String) row[0], (Long) row[1]);
        }
        return result;
    }

    /**
     * 직원(actor)별 안읽음 브로드캐스트 수 — 로그인 상급자 기준. {actorUserId: count}.
     * 부장/상무 직원 선택 드롭다운에서 "이름 옆 신규건수" 배지용. 신규건이 없는 직원은 키가 없다(프론트 0 처리).
     * 이번 주(월요일 00:00 이후)만 집계 — 주간 리셋.
     */
    public Map<Long, Long> unreadCountByActor(Long userId) {
        Map<Long, Long> result = new LinkedHashMap<>();
        for (Object[] row : notificationRepository.countUnreadByActor(userId, TAB_LINKS, weekStart())) {
            result.put((Long) row[0], (Long) row[1]);
        }
        return result;
    }

    /**
     * 이번 주 안읽음 브로드캐스트의 {linkType, linkRef, actorId} 목록 — 로스터 점(●)/카운트용.
     * linkRef 는 asId/issueId 문자열. actor null 인 과거 알림은 제외.
     */
    public List<BroadcastRefDto> unreadBroadcastRefs(Long userId) {
        List<BroadcastRefDto> result = new ArrayList<>();
        for (Object[] row : notificationRepository.findUnreadBroadcastRefs(userId, TAB_LINKS, weekStart())) {
            result.add(new BroadcastRefDto((String) row[0], (String) row[1], (Long) row[2]));
        }
        return result;
    }

    /** 이번 주 월요일 00:00 — 주간 리셋 하한. */
    private static LocalDateTime weekStart() {
        return LocalDate.now()
                .with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY))
                .atStartOfDay();
    }

    @Transactional
    public void markRead(Long id, Long userId) {
        notificationRepository.markRead(id, userId);
    }

    /**
     * 합성 알림(DELIVERY_DUE / TIMETREE_AS_PENDING) 개별 해제.
     * 해제 표식(isRead=true) 1행을 notification 테이블에 남겨 이후 조회에서 그 ref 를 제외한다.
     * 멱등: 같은 (수신자, type, linkRef) 재호출은 무해(이미 표식 있으면 생략).
     * 화이트리스트 밖 type / 빈 linkRef 는 무시(실제 알림을 실수로 지우지 않게).
     */
    @Transactional
    public void dismissSynthetic(Long userId, String type, String linkRef) {
        if (userId == null || linkRef == null || linkRef.isBlank()) return;
        NotificationType nt;
        if ("DELIVERY_DUE".equals(type)) {
            nt = NotificationType.DELIVERY_DUE;
        } else if ("TIMETREE_AS_PENDING".equals(type)) {
            nt = NotificationType.TIMETREE_AS_PENDING;
        } else {
            return;
        }
        if (notificationRepository.existsByRecipient_IdAndTypeAndLinkRef(userId, nt, linkRef)) return;
        AppUser recipient = appUserRepository.findById(userId).orElse(null);
        if (recipient == null) return;

        // 해제 표식 행: isRead=true 라 안읽음 목록/카운트엔 잡히지 않고, 생성부 필터의 근거로만 쓰인다.
        Notification tombstone = base(recipient, nt, "(해제됨)", "(해제됨)");
        tombstone.setLinkRef(linkRef);
        tombstone.setRead(true);
        notificationRepository.save(tombstone);
    }

    /** 영속 알림 전부 읽음 + 합성 알림 watermark 를 now 로 올려 배지에서 사라지게 한다. */
    @Transactional
    public void markAllRead(Long userId) {
        notificationRepository.markAllRead(userId);
        // 직접 UPDATE — 엔티티 dirty-check flush 에 의존하지 않아 watermark 가 확실히 저장된다.
        appUserRepository.updateNotificationsReadAt(userId, LocalDateTime.now());
    }

    /**
     * 탭 진입 읽음 처리 — 해당 탭(linkType) 소관 브로드캐스트 알림만 읽음 처리해 탭 배지를 소거한다.
     * 화이트리스트(as_management/issue_management) 밖의 값은 무시(다른 탭·my_tasks 를 실수로 지우지 않게).
     */
    @Transactional
    public void markReadByTab(Long userId, String linkType) {
        if (!LINK_AS_MANAGEMENT.equals(linkType) && !LINK_ISSUE_MANAGEMENT.equals(linkType)) return;
        notificationRepository.markReadByLinkType(userId, linkType);
    }

    /** 사용자의 '모두 읽음' watermark(없으면 null = 아직 누른 적 없음). */
    private LocalDateTime watermark(Long userId) {
        return appUserRepository.findById(userId).map(AppUser::getNotificationsReadAt).orElse(null);
    }

    /** 합성 알림이 watermark 이후(=미읽음)인가. watermark 가 null 이면 전부 미읽음. */
    private static boolean isUnreadSynth(NotificationDto d, LocalDateTime readAt) {
        return readAt == null || d.createdAt().isAfter(readAt);
    }

    // ─────────────────────────────────────────────────────────────
    //  DELIVERY_DUE 합성 (영속 X)
    // ─────────────────────────────────────────────────────────────

    /**
     * 그 사용자의 IN_DELIVERY 중 납품 예정일이 오늘/내일인 건을 그룹 단위(고객사+제품명+예정일)로
     * 묶어 합성 알림으로 반환한다. 영속하지 않으므로 id=null, isRead=false.
     */
    private List<NotificationDto> buildDeliveryDue(Long userId) {
        LocalDate today = LocalDate.now();
        LocalDate tomorrow = today.plusDays(1);
        List<Product> due = productRepository.findDeliveryDueForAssignee(userId, today, tomorrow);
        if (due.isEmpty()) return List.of();

        // 그룹 키: 고객사명 + 제품명 + 예정일. 대수 합산.
        Map<String, DueGroup> groups = new LinkedHashMap<>();
        for (Product p : due) {
            String customerName = customerName(p.getCustomer());
            String productName = p.getProductName() != null ? p.getProductName() : "";
            LocalDate date = p.getDeliveryScheduledDate();
            String key = customerName + "" + productName + "" + date;
            DueGroup g = groups.computeIfAbsent(key,
                    k -> new DueGroup(customerName, productName, date));
            g.qty += 1;
            if (g.representativeProductId == null && p.getId() != null) {
                g.representativeProductId = p.getId();
            }
        }

        Set<String> dismissed = new LinkedHashSet<>(
                notificationRepository.findDismissedRefs(userId, NotificationType.DELIVERY_DUE));

        List<NotificationDto> result = new ArrayList<>();
        for (DueGroup g : groups.values()) {
            String ref = g.representativeProductId != null
                    ? String.valueOf(g.representativeProductId) : null;
            if (ref != null && dismissed.contains(ref)) continue; // 해제된 그룹은 제외
            boolean isToday = Objects.equals(g.date, today);
            String title = isToday ? "오늘 납품 예정" : "내일 납품 예정";
            String message = dueMessage(g);
            // createdAt(정렬·watermark 기준): 예정일 자정. 단 미래(내일 예정)는 '오늘'로 캡 —
            // '모두 읽음'(watermark=now)이 현재 떠 있는 임박 알림을 즉시 덮어 배지에서 사라지게 한다.
            LocalDate refDate = (g.date != null && !g.date.isAfter(today)) ? g.date : today;
            LocalDateTime sortAt = refDate.atStartOfDay();
            result.add(new NotificationDto(
                    null,
                    "DELIVERY_DUE",
                    title,
                    message,
                    LINK_MY_TASKS,
                    ref,
                    false,
                    sortAt
            ));
        }
        return result;
    }

    /** DELIVERY_DUE 그룹 누적용 가변 홀더. */
    private static final class DueGroup {
        final String customerName;
        final String productName;
        final LocalDate date;
        int qty = 0;
        Long representativeProductId;

        DueGroup(String customerName, String productName, LocalDate date) {
            this.customerName = customerName;
            this.productName = productName;
            this.date = date;
        }
    }

    // ─────────────────────────────────────────────────────────────
    //  TIMETREE_AS_PENDING 합성 (영속 X)
    // ─────────────────────────────────────────────────────────────

    /**
     * 사용자의 미처리 TimeTree 일정(14일창, 등록자 기준, AS접수 안 된 것)을 "AS·기술지원 접수 필요"
     * 가상 알림으로 합성한다. DELIVERY_DUE 와 동일하게 영속 X, id=null, isRead=false.
     *
     * <p>알림은 부가기능이므로 TimeTree 장애(IllegalStateException 등)가 벨 전체를 깨뜨리면 안 된다.
     * try/catch 로 감싸 실패 시 빈 목록을 반환한다.
     */
    private List<NotificationDto> buildTimetreePending(Long userId) {
        AppUser user = appUserRepository.findById(userId).orElse(null);
        if (user == null) return List.of();
        try {
            List<TimeTreeScheduleDto> pending = timeTreeService.getMyPending(user.getUserName());
            Set<String> dismissed = new LinkedHashSet<>(
                    notificationRepository.findDismissedRefs(userId, NotificationType.TIMETREE_AS_PENDING));
            List<NotificationDto> result = new ArrayList<>();
            for (TimeTreeScheduleDto s : pending) {
                String ref = s.eventUuid(); // 안정 키: TimeTree 이벤트 uuid
                if (ref != null && dismissed.contains(ref)) continue; // 해제된 일정은 제외
                result.add(new NotificationDto(
                        null,
                        "TIMETREE_AS_PENDING",
                        "기술지원 접수 필요",
                        timetreeMessage(s),
                        LINK_MY_TASKS,
                        ref,
                        false,
                        s.date().atStartOfDay()
                ));
            }
            return result;
        } catch (Exception e) {
            // TimeTree 장애 시 알림만 비운다(벨 전체는 정상 동작).
            return List.of();
        }
    }

    /** TimeTree 합성 메시지: "고객사 · 작업내용". 고객사 매칭명 → 원문 → '고객사 미상' 순. */
    private String timetreeMessage(TimeTreeScheduleDto s) {
        String customer = s.matchedCustomerName() != null ? s.matchedCustomerName()
                : (s.customerText() != null ? s.customerText() : "고객사 미상");
        if (s.workSummary() != null && !s.workSummary().isBlank()) {
            return customer + " · " + s.workSummary();
        }
        return customer;
    }

    // ─────────────────────────────────────────────────────────────
    //  공통 헬퍼
    // ─────────────────────────────────────────────────────────────

    /** actor == recipient 이거나 recipient 가 null 이면 알림 생략. */
    private boolean skip(Long recipientUserId, Long actorUserId) {
        return recipientUserId == null || Objects.equals(recipientUserId, actorUserId);
    }

    private Notification base(AppUser recipient, NotificationType type, String title, String message) {
        Notification n = new Notification();
        n.setRecipient(recipient);
        n.setType(type);
        n.setTitle(title);
        n.setMessage(message);
        n.setLinkType(LINK_MY_TASKS);
        n.setRead(false);
        return n;
    }

    /** 납품 배정 메시지: "고객사 · 제품명 N대". 고객사/제품명이 비면 가능한 부분만. */
    private String deliveryMessage(Product product, int qty) {
        String customer = customerName(product.getCustomer());
        String productName = product.getProductName();
        StringBuilder sb = new StringBuilder();
        if (customer != null && !customer.isBlank()) {
            sb.append(customer);
        }
        if (productName != null && !productName.isBlank()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(productName);
        }
        if (qty > 0) {
            if (sb.length() > 0) sb.append(" ");
            sb.append(qty).append("대");
        }
        return sb.length() > 0 ? sb.toString() : "납품 건이 배정됐습니다";
    }

    private String dueMessage(DueGroup g) {
        StringBuilder sb = new StringBuilder();
        if (g.customerName != null && !g.customerName.isBlank()) {
            sb.append(g.customerName);
        }
        if (g.productName != null && !g.productName.isBlank()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(g.productName);
        }
        if (g.qty > 0) {
            if (sb.length() > 0) sb.append(" ");
            sb.append(g.qty).append("대");
        }
        return sb.length() > 0 ? sb.toString() : "납품 예정 건이 있습니다";
    }

    private String customerName(Customer customer) {
        return customer != null ? customer.getCustomerName() : null;
    }

    private NotificationDto toDto(Notification n) {
        return new NotificationDto(
                n.getId(),
                n.getType().name(),
                n.getTitle(),
                n.getMessage(),
                n.getLinkType(),
                n.getLinkRef(),
                n.isRead(),
                n.getCreatedAt()
        );
    }
}
