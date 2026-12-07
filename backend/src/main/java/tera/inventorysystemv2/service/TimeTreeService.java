package tera.inventorysystemv2.service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.LinkedHashSet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.dto.TimeTreeScheduleDto;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.UserStatus;
import tera.inventorysystemv2.domain.TimetreeHandledEvent;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.AsRequestRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.TimetreeHandledEventRepository;

/**
 * TimeTree(비공식 web API) "테라텍" 캘린더에서 현재 사용자의 당일 업무 일정을 읽어
 * AS접수 prefill 후보(TimeTreeScheduleDto)로 변환한다. 읽기 전용, DB write 없음.
 *
 * <p>RestTemplate 은 {@link ProductPdfImportService} 와 동일하게 직접 생성(Bean 아님).
 */
@Service
public class TimeTreeService {

    private static final Logger log = LoggerFactory.getLogger(TimeTreeService.class);

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    /** 제목 노이즈(업무 외 일정) 키워드 — 하나라도 포함되면 제외. */
    private static final List<String> NOISE_KEYWORDS = List.of(
            "휴가", "연차", "반차", "예비군", "민방위", "교육", "회의",
            "건강검진", "경조", "병가", "워크샵", "워크숍");

    /** 고객사 별칭 → 정식 고객사명(실측 초기치). 그 외는 원문 그대로. */
    private static final Map<String, String> CUSTOMER_ALIASES = Map.of(
            "가람정보", "가람정보기술",
            "한울대", "한울대학교",
            "한울대학교", "한울대학교");

    private final String email;
    private final String password;
    private final String calId;
    private final CustomerRepository customerRepository;
    private final AsRequestRepository asRequestRepository;
    private final TimetreeHandledEventRepository handledRepo;
    private final AppUserRepository appUserRepository;
    private final ProductService productService;
    private final RestTemplate restTemplate;

    public TimeTreeService(
            @Value("${app.timetree.email:}") String email,
            @Value("${app.timetree.password:}") String password,
            @Value("${app.timetree.cal-id:}") String calId,
            CustomerRepository customerRepository,
            AsRequestRepository asRequestRepository,
            TimetreeHandledEventRepository handledRepo,
            AppUserRepository appUserRepository,
            // @Lazy: NotificationService→TimeTreeService→ProductService→NotificationService 순환 차단.
            @org.springframework.context.annotation.Lazy ProductService productService
    ) {
        this.email = email;
        this.password = password;
        this.calId = calId;
        this.customerRepository = customerRepository;
        this.asRequestRepository = asRequestRepository;
        this.handledRepo = handledRepo;
        this.appUserRepository = appUserRepository;
        this.productService = productService;
        this.restTemplate = new RestTemplate();
    }

    // ── 공개 API ──────────────────────────────────────────────────

    /** 미처리 일정 조회 날짜창 길이(오늘 포함). [오늘-13, 오늘] = 14일. */
    private static final int PENDING_WINDOW_DAYS = 14;

    /** getMyPending 캐시 TTL(1분). 알림 벨 60초 폴링과 맞물려 ~1분 내 자동 반영. */
    private static final long CACHE_TTL_MILLIS = 1 * 60 * 1000L;

    /** TimeTree 세션(_session_id) 재사용 TTL(30분). 1분 캐시로 자주 조회해도 로그인은 가끔만 → 봇탐지/차단 억제. */
    private static final long SESSION_TTL_MILLIS = 30 * 60 * 1000L;

    /** userName → (조회 시각, 결과) 캐시 엔트리. */
    private record CacheEntry(Instant fetchedAt, List<TimeTreeScheduleDto> schedules) {}

    // ponytail: 1분 TTL 인메모리 캐시, 단일 인스턴스 전제. 다중 인스턴스/더 빠른 실시간 필요시 외부 캐시.
    private final Map<String, CacheEntry> pendingCache = new ConcurrentHashMap<>();

    // 세션 재사용: 로그인으로 받은 _session_id 를 SESSION_TTL 동안 재사용. 만료/거부 시 무효화 후 재로그인.
    private volatile String cachedSessionId;
    private volatile long sessionFetchedAt;

    /**
     * 현재 사용자(userName)의 최근 {@value #PENDING_WINDOW_DAYS}일(오늘 포함, 미래 제외) 중 "미처리" 업무 일정 목록.
     *
     * <p>등록자(author) 기준 필터: 제목 맨 앞 이름이 아니라 TimeTree 이벤트 {@code author_id} → 등록자 이름을
     * 매핑해, 그 이름의 첫 공백 토큰이 userName 과 일치하는 일정만 채택한다("홍길동 부장" → "홍길동").
     * 이미 AS접수된 이벤트(uuid 가 {@code as_request.timetree_event_uuid} 에 존재)는 제외한다(=처리완료).
     *
     * <p>결과는 userName 별 10분 TTL 캐시(폴링하는 알림 벨이 매번 TimeTree 를 호출하지 않도록).
     * 신선하면 캐시 반환, 만료/미존재면 재조회 후 저장.
     */
    public List<TimeTreeScheduleDto> getMyPending(String userName) {
        // 진입 시 납품 자동배정 스캔을 곁들인다(신규 폴링 0). 60초 스로틀 + 예외 삼킴이라
        // 유저마다 재실행되거나 본연 동작을 막지 않는다.
        syncDeliveryAssignments();
        CacheEntry cached = pendingCache.get(userName);
        if (cached != null
                && Instant.now().toEpochMilli() - cached.fetchedAt().toEpochMilli() < CACHE_TTL_MILLIS) {
            return cached.schedules();
        }
        List<TimeTreeScheduleDto> fresh = fetchPending(userName);
        pendingCache.put(userName, new CacheEntry(Instant.now(), fresh));
        return fresh;
    }

    /**
     * 특정 사용자의 미처리 일정 캐시를 즉시 무효화한다.
     * AS접수로 일정이 처리완료된 직후 호출하면 1분 TTL 을 기다리지 않고 다음 조회에서 바로 반영된다.
     */
    public void evictPending(String userName) {
        if (userName != null) {
            pendingCache.remove(userName);
        }
    }

    /**
     * 일정을 처리완료로 기록한다(이슈접수='ISSUE' / 특이사항없음='NONE'). 이후 getMyPending 제외 집합에 포함된다.
     * eventUuid 가 blank 면 무시하고, 이미 기록된 uuid 면 skip(멱등, UNIQUE 제약 대비). 캐시 무효화는 호출자(evictPending)가.
     */
    @Transactional
    public void markHandled(String eventUuid, Long userId, String type) {
        if (eventUuid == null || eventUuid.isBlank()) return;
        if (handledRepo.existsByEventUuid(eventUuid)) return;
        TimetreeHandledEvent handled = new TimetreeHandledEvent();
        handled.setEventUuid(eventUuid);
        handled.setUserId(userId);
        handled.setHandledType(type);
        handledRepo.save(handled);
    }

    // ── 납품 담당자 자동배정 스캔 ────────────────────────────────

    /** 자동배정 스캔 스로틀(마지막 스캔 후 이 시간 이내면 skip). 유저마다 재실행 방지. */
    private static final long DELIVERY_SYNC_THROTTLE_MILLIS = 60 * 1000L;

    /** 마지막 자동배정 스캔 시각(epoch ms). CAS 로 동시 진입 시 1회만 실행. */
    private final AtomicLong lastDeliverySyncAt = new AtomicLong(0L);

    /**
     * TimeTree 전체 이벤트를 스캔해 "납품" 이벤트를 Product 그룹에 자동배정한다.
     * getMyPending 진입마다 호출되지만 {@value #DELIVERY_SYNC_THROTTLE_MILLIS}ms 스로틀 + CAS 로
     * 대부분 즉시 반환한다. 예외는 삼켜(log) getMyPending 본연 동작을 막지 않는다(신규 폴링/스케줄 없음).
     */
    void syncDeliveryAssignments() {
        long now = Instant.now().toEpochMilli();
        long prev = lastDeliverySyncAt.get();
        if (now - prev < DELIVERY_SYNC_THROTTLE_MILLIS) return;
        if (!lastDeliverySyncAt.compareAndSet(prev, now)) return; // 다른 스레드가 방금 선점
        try {
            doSyncDeliveryAssignments();
        } catch (Exception e) {
            log.warn("TimeTree 납품 자동배정 스캔 실패(무시): {}", e.getMessage());
        }
    }

    private void doSyncDeliveryAssignments() {
        String sessionId = getSession();
        Map<String, String> authorNames = fetchCalendarUsers(sessionId); // author_id → 이름
        List<Map<String, Object>> events = fetchEvents(sessionId);
        Set<String> handled = handledRepo.findAllEventUuids();

        LocalDate today = LocalDate.now(SEOUL);
        LocalDate from = today.minusDays(PENDING_WINDOW_DAYS - 1L);

        for (Map<String, Object> event : events) {
            if (event.get("deactivated_at") != null) continue;

            Object startAt = event.get("start_at");
            if (!(startAt instanceof Number startMs)) continue;
            LocalDate eventDate = Instant.ofEpochMilli(startMs.longValue()).atZone(SEOUL).toLocalDate();
            if (eventDate.isBefore(from) || eventDate.isAfter(today)) continue;

            String eventUuid = asString(event.get("uuid"));
            if (eventUuid == null) continue;
            if (handled.contains(eventUuid)) continue; // 이미 처리(멱등).

            String title = (String) event.get("title");
            if (title == null || title.isBlank()) continue;
            if (isNoiseTitle(title)) continue;

            ParsedTitle parsed = parseTitle(title);
            // 납품 판별: 제목 3번째 칸(작업내용)에 "납품" 포함.
            if (parsed.workSummary() == null || !parsed.workSummary().contains("납품")) continue;
            if (parsed.normalizedCustomer() == null) continue;

            Customer customer = customerRepository
                    .findFirstByCustomerNameIgnoreCaseOrderByIdAsc(parsed.normalizedCustomer())
                    .orElse(null);
            if (customer == null) continue;

            // 정담당 = 작성자(author_id → 이름 → firstToken → AppUser 매칭).
            String authorToken = firstToken(authorNames.get(asKey(event.get("author_id"))));
            AppUser deliveredBy = authorToken != null
                    ? appUserRepository.findByUserNameIgnoreCaseAndStatus(authorToken, UserStatus.ACTIVE).orElse(null)
                    : null;

            // 부담당 = 제목 people 중 작성자 제외, AppUser 에 있는 이름만(동명이인은 첫 매칭 1명).
            List<AppUser> additional = new ArrayList<>();
            Set<Long> seen = new LinkedHashSet<>();
            if (deliveredBy != null) seen.add(deliveredBy.getId());
            for (String person : parsed.people()) {
                String token = firstToken(person);
                if (token == null) continue;
                if (authorToken != null && token.equals(authorToken)) continue; // 작성자 제외
                AppUser matched = appUserRepository.findByUserNameIgnoreCaseAndStatus(token, UserStatus.ACTIVE).orElse(null);
                if (matched == null) continue;
                if (matched.getId() != null && !seen.add(matched.getId())) continue; // 중복/동명이인
                additional.add(matched);
            }

            if (deliveredBy == null && additional.isEmpty()) continue; // 아무도 못 뽑음 — 전부 스킵.

            Long actorUserId = deliveredBy != null ? deliveredBy.getId() : null;
            boolean assigned = productService.assignDeliveryFromTimeTree(
                    customer.getId(), eventDate, deliveredBy, additional, actorUserId);
            if (assigned) {
                markHandled(eventUuid, actorUserId, "DELIVERY");
            }
        }
    }

    /**
     * getMyPending 의 실제 TimeTree 조회(캐시 미스 시). 세션을 재사용하되,
     * 재사용한 세션이 만료/거부됐을 가능성(status 무관)을 대비해 1회 무효화 후 재로그인 재시도.
     */
    private List<TimeTreeScheduleDto> fetchPending(String userName) {
        boolean reusingSession = isSessionFresh();
        try {
            return doFetchPending(userName, getSession());
        } catch (IllegalStateException e) {
            if (!reusingSession) throw e; // 방금 새로 로그인한 세션이면 재시도 무의미
            invalidateSession();
            return doFetchPending(userName, getSession());
        }
    }

    private List<TimeTreeScheduleDto> doFetchPending(String userName, String sessionId) {
        LocalDate today = LocalDate.now(SEOUL);
        LocalDate from = today.minusDays(PENDING_WINDOW_DAYS - 1L);

        Map<String, String> authorNames = fetchCalendarUsers(sessionId); // author_id → 이름
        List<Map<String, Object>> events = fetchEvents(sessionId);
        // 제외 집합 = AS접수(as_request.timetree_event_uuid) ∪ 처리기록(timetree_handled_event).
        Set<String> usedUuids = new java.util.HashSet<>(asRequestRepository.findUsedTimetreeEventUuids());
        usedUuids.addAll(handledRepo.findAllEventUuids());

        List<TimeTreeScheduleDto> result = new ArrayList<>();
        for (Map<String, Object> event : events) {
            if (event.get("deactivated_at") != null) continue;

            Object startAt = event.get("start_at");
            if (!(startAt instanceof Number startMs)) continue;
            LocalDate eventDate = Instant.ofEpochMilli(startMs.longValue()).atZone(SEOUL).toLocalDate();
            // 날짜창 [오늘-13, 오늘] — 미래 제외.
            if (eventDate.isBefore(from) || eventDate.isAfter(today)) continue;

            // 등록자(author) 기준: author_id → 이름 매핑의 첫 토큰이 userName 과 일치해야 채택.
            String authorName = authorNames.get(asKey(event.get("author_id")));
            String authorToken = firstToken(authorName);
            if (authorToken == null || !authorToken.equals(userName)) continue;

            String title = (String) event.get("title");
            if (title == null || title.isBlank()) continue;
            if (isNoiseTitle(title)) continue;

            // 이미 AS접수된 이벤트(uuid)는 제외 = 처리완료.
            String eventUuid = asString(event.get("uuid"));
            if (eventUuid != null && usedUuids.contains(eventUuid)) continue;

            ParsedTitle parsed = parseTitle(title);

            // 납품 이벤트는 AS접수 후보에서 제외 — 납품 담당자 자동배정 경로(syncDeliveryAssignments)로만 처리한다.
            if (parsed.workSummary() != null && parsed.workSummary().contains("납품")) continue;

            // companions: 제목 내 이름 중 등록자(첫 토큰) 본인을 뺀 나머지.
            List<String> companions = parsed.people().stream()
                    .filter(p -> !p.equals(authorToken))
                    .toList();

            Customer matched = parsed.normalizedCustomer() != null
                    ? customerRepository.findFirstByCustomerNameIgnoreCaseOrderByIdAsc(parsed.normalizedCustomer()).orElse(null)
                    : null;

            result.add(new TimeTreeScheduleDto(
                    eventUuid,
                    eventDate,
                    title,
                    parsed.customerText(),
                    matched != null ? matched.getId() : null,
                    matched != null ? matched.getCustomerName() : null,
                    parsed.workSummary(),
                    companions));
        }
        // 최신 날짜 먼저(내림차순).
        result.sort((a, b) -> b.date().compareTo(a.date()));
        return result;
    }

    // ── TimeTree 호출 ─────────────────────────────────────────────

    /** 세션 재사용: 신선하면 캐시된 _session_id, 아니면 새로 로그인해 캐시. */
    private synchronized String getSession() {
        if (isSessionFresh()) return cachedSessionId;
        String id = signIn();
        cachedSessionId = id;
        sessionFetchedAt = Instant.now().toEpochMilli();
        return id;
    }

    private boolean isSessionFresh() {
        return cachedSessionId != null
                && Instant.now().toEpochMilli() - sessionFetchedAt < SESSION_TTL_MILLIS;
    }

    private synchronized void invalidateSession() {
        cachedSessionId = null;
    }

    /** PUT signin → Set-Cookie 의 _session_id 추출. 실패 시 IllegalStateException. */
    private String signIn() {
        String uuid = UUID.randomUUID().toString().replace("-", "");
        Map<String, Object> body = Map.of("uid", email, "password", password, "uuid", uuid);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Timetreea", "web/2.1.0/en");

        try {
            ResponseEntity<String> response = restTemplate.exchange(
                    "https://timetreeapp.com/api/v1/auth/email/signin",
                    HttpMethod.PUT,
                    new HttpEntity<>(body, headers),
                    String.class);

            List<String> cookies = response.getHeaders().get(HttpHeaders.SET_COOKIE);
            if (cookies != null) {
                for (String cookie : cookies) {
                    for (String part : cookie.split(";")) {
                        String trimmed = part.trim();
                        if (trimmed.startsWith("_session_id=")) {
                            return trimmed.substring("_session_id=".length());
                        }
                    }
                }
            }
            throw new IllegalStateException("로그인 응답에 _session_id 쿠키가 없습니다.");
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            log.error("TimeTree 로그인 실패: {}", e.getMessage());
            throw new IllegalStateException("TimeTree 연동 실패: 로그인 실패 - " + e.getMessage());
        }
    }

    /** events/sync 페이지네이션으로 캘린더 이벤트 전체 수집. */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> fetchEvents(String sessionId) {
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.COOKIE, "_session_id=" + sessionId);
        headers.set("X-Timetreea", "web/2.1.0/en"); // TimeTree 는 모든 요청에 이 헤더 요구(없으면 400)
        HttpEntity<Void> entity = new HttpEntity<>(headers);

        List<Map<String, Object>> all = new ArrayList<>();
        long since = 0L;
        try {
            while (true) {
                String url = "https://timetreeapp.com/api/v1/calendar/" + calId
                        + "/events/sync?since=" + since;
                ResponseEntity<Map> response = restTemplate.exchange(
                        url, HttpMethod.GET, entity, Map.class);

                Map<String, Object> data = response.getBody();
                if (data == null) break;

                List<Map<String, Object>> events = (List<Map<String, Object>>) data.get("events");
                if (events != null) all.addAll(events);

                boolean chunk = Boolean.TRUE.equals(data.get("chunk"));
                Object nextSinceObj = data.get("since");
                long nextSince = nextSinceObj instanceof Number n ? n.longValue() : since;
                // chunk 이면서 since 가 전진할 때만 다음 페이지 요청(무한루프 방지).
                if (!chunk || nextSince <= since) break;
                since = nextSince;
            }
            return all;
        } catch (Exception e) {
            log.error("TimeTree 일정 조회 실패: {}", e.getMessage());
            throw new IllegalStateException("TimeTree 연동 실패: 일정 조회 실패 - " + e.getMessage());
        }
    }

    /**
     * v1 {@code GET /calendars?since=0} 의 calendar_users 로 author_id → 이름 맵을 만든다.
     * 이 id 체계가 이벤트 author_id 와 일치(검증됨). name 이 null 인 멤버(탈퇴)는 건너뛴다.
     * ponytail: 호출마다 1회 조회(세션 재사용). 저빈도라 캐시 불필요.
     */
    @SuppressWarnings("unchecked")
    private Map<String, String> fetchCalendarUsers(String sessionId) {
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.COOKIE, "_session_id=" + sessionId);
        headers.set("X-Timetreea", "web/2.1.0/en");
        HttpEntity<Void> entity = new HttpEntity<>(headers);

        Map<String, String> names = new HashMap<>();
        try {
            ResponseEntity<Map> response = restTemplate.exchange(
                    "https://timetreeapp.com/api/v1/calendars?since=0",
                    HttpMethod.GET, entity, Map.class);
            Map<String, Object> data = response.getBody();
            if (data == null) return names;

            List<Map<String, Object>> calendars = (List<Map<String, Object>>) data.get("calendars");
            if (calendars == null) return names;

            for (Map<String, Object> calendar : calendars) {
                List<Map<String, Object>> users = (List<Map<String, Object>>) calendar.get("calendar_users");
                if (users == null) continue;
                for (Map<String, Object> user : users) {
                    // id 는 user_id 또는 id 키로 온다.
                    Object idObj = user.get("user_id") != null ? user.get("user_id") : user.get("id");
                    String key = asKey(idObj);
                    String name = asString(user.get("name"));
                    if (key != null && name != null) {
                        names.put(key, name);
                    }
                }
            }
            return names;
        } catch (Exception e) {
            log.error("TimeTree 멤버 조회 실패: {}", e.getMessage());
            throw new IllegalStateException("TimeTree 연동 실패: 멤버 조회 실패 - " + e.getMessage());
        }
    }

    /** id 류 값(Number/String)을 맵 키 문자열로 정규화. null 안전. */
    private static String asKey(Object value) {
        if (value == null) return null;
        if (value instanceof Number n) return String.valueOf(n.longValue());
        return value.toString();
    }

    /** Object → String(빈/공백은 null). */
    private static String asString(Object value) {
        if (!(value instanceof String s)) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    /** 이름의 첫 공백 토큰("홍길동 부장" → "홍길동"). null/공백이면 null. */
    static String firstToken(String name) {
        if (name == null) return null;
        String trimmed = name.trim();
        if (trimmed.isEmpty()) return null;
        return trimmed.split("\\s+")[0];
    }

    // ── 제목 파싱(순수 함수, 단위 테스트 대상) ────────────────────

    /** 파싱 결과: people(쉼표 분리), 첫 고객사 원문, 별칭 정규화 고객사, 작업내용. */
    record ParsedTitle(List<String> people, String customerText, String normalizedCustomer, String workSummary) {}

    /** 노이즈 키워드 포함 여부. */
    static boolean isNoiseTitle(String title) {
        if (title == null) return false;
        return NOISE_KEYWORDS.stream().anyMatch(title::contains);
    }

    /**
     * 제목 파싱: {@code 이름[,이름2] - 고객사(지역)[,고객사2] - 작업내용}.
     * 구분자 {@code -}/{@code –}/{@code —}, 띄어쓰기 가변.
     */
    static ParsedTitle parseTitle(String title) {
        String[] parts = title.split("\\s*[-–—]\\s*", 3);

        List<String> people = splitComma(parts[0]);

        String customerText = null;
        String normalizedCustomer = null;
        if (parts.length > 1) {
            List<String> customers = splitComma(stripParens(parts[1]));
            if (!customers.isEmpty()) {
                customerText = customers.get(0);
                normalizedCustomer = CUSTOMER_ALIASES.getOrDefault(customerText, customerText);
            }
        }

        String workSummary = parts.length > 2 ? parts[2].trim() : "";

        return new ParsedTitle(people, customerText, normalizedCustomer, workSummary);
    }

    /** 쉼표 분리 후 trim, 빈 토큰 제거. */
    private static List<String> splitComma(String text) {
        List<String> out = new ArrayList<>();
        if (text == null) return out;
        for (String token : text.split(",")) {
            String t = token.trim();
            if (!t.isEmpty()) out.add(t);
        }
        return out;
    }

    /** {@code (지역)} 같은 괄호 구간 제거. */
    private static String stripParens(String text) {
        return text == null ? "" : text.replaceAll("\\([^)]*\\)", "").trim();
    }
}
