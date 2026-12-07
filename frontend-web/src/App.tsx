import { Fragment, useEffect, useMemo, useRef, useState } from 'react';

import {
  fetchCurrentUser,
  fetchDashboardSummary,
  getUnreadCount,
  getUnreadCountByTab,
  loginInventoryUser,
  logoutInventoryUser,
  markTabNotificationsRead,
} from './api';
import { NotificationBell } from './features/notifications/NotificationBell';
import { searchProducts } from './api/productQueryApi';
import sidebarLogo from './assets/logo.png';
import { loadInventoryBundle } from './services/inventoryRepository';
import { getAuthToken, normalizeApiBaseUrl, setAuthToken, setForbiddenHandler, setUnauthorizedHandler } from './services/liveInventoryApi';
import type {
  AppUserDto,
  DashboardSummaryDto,
  InventoryBundle,
  ProductGroupRow,
} from './types/inventory';
import type { AppMode, AppTab, RefreshOptions } from './types/uiTypes';
import { allTabs, enterpriseTabs, tabDataEndpoints, tabs } from './config/tabs';
import { defaultApiBaseUrl } from './config/apiBaseUrl';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useToast } from './hooks/useToast';
import { DashboardView } from './features/dashboard/DashboardView';
import { EngineerDashboardView } from './features/dashboard/EngineerDashboardView';
import { MyTasksView } from './features/my-tasks/MyTasksView';
import { LoginScreen } from './features/auth/LoginScreen';
import { ChangePasswordModal } from './features/auth/ChangePasswordModal';
import { PatchNotesPanel } from './features/auth/PatchNotesPanel';
import { navIcons, navIconFallback } from './components/navIcons';
import { TaiWidget } from './components/TaiWidget';
import { LATEST_PATCH_NOTE, hasSeenPatchNotes, markPatchNotesSeen } from './data/patchNotes';
import { UserMenu } from './features/auth/UserMenu';
import { PartRegistryView } from './features/registries/PartRegistryView';
import { PartCategoryAdminView } from './features/registries/PartCategoryAdminView';
import { CustomerRegistryView } from './features/registries/CustomerRegistryView';
import { SpecTemplateRegistryView } from './features/registries/SpecTemplateRegistryView';
import { UserRegistryView } from './features/registries/UserRegistryView';
import { LoginLogView } from './features/registries/LoginLogView';
import { ActivityLogView } from './features/activity/ActivityLogView';
import { canViewActivityLog } from './utils/permissions';
import { AsManagementView } from './features/as-management/AsManagementView';
import type { AsFormState } from './features/as-management/AsManagementView';
import type { SearchSelection } from './components/ProductSearchBox';
import { IssueManagementView } from './features/issue-management/IssueManagementView';
import type { IssueFormState } from './features/issue-management/IssueCreateForm';
import { BmtManagementView } from './features/bmt-management/BmtManagementView';
import { DeliveriesView } from './features/deliveries/DeliveriesView';
import { GroupDetailModal } from './features/deliveries/GroupDetailModal';
import { ServerRegistrationView } from './features/server-registration/ServerRegistrationView';
import { EnterpriseAssetsView, type EnterpriseSearchFilter } from './features/enterprise/EnterpriseAssetsView';
import { EnterpriseDashboardView } from './features/enterprise/EnterpriseDashboardView';
import { EnterpriseAsManagementView } from './features/enterprise/EnterpriseAsManagementView';
import { EnterpriseExcelViewer } from './features/enterprise/EnterpriseExcelViewer';
import { AttachmentViewer, type AttachmentScope } from './features/as-management/AttachmentViewer';
import { MobileShell } from './features/mobile/MobileShell';


// 라이브 배경화면용 캘린더 전용(키오스크) 모드. ?view=calendar 로 열면 사이드바·헤더 없이
// 납품 일정 달력만 풀스크린으로 렌더한다. 로그인은 그대로 필요(토큰은 localStorage 에 유지).
const KIOSK_CALENDAR = new URLSearchParams(window.location.search).get('view') === 'calendar';

// 원본 엑셀 바로 보기 새 탭(#excel-view/{fileId}/{serial}). 사이드바·탭 없이 뷰어만 렌더.
// 토큰은 같은 출처 localStorage 를 그대로 쓴다.
const EXCEL_VIEW = window.location.hash.match(/^#excel-view\/(\d+)\/?(.*)$/);
// 기술지원·이슈 첨부 새 탭 보기: #attach-view/{teratec|enterprise|issue}/{id}/{파일명}
const ATTACH_VIEW = window.location.hash.match(/^#attach-view\/(teratec|enterprise|issue)\/(\d+)\/(.*)$/);

function App() {
  const [bundle, setBundle] = useState<InventoryBundle | null>(null);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummaryDto | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUserDto | null>(null);
  // 시작 탭 — 주소 해시(#탭키)가 유효하면 그 탭으로(새로고침 시 보던 탭 유지), 아니면 대시보드.
  const [activeMode, setActiveMode] = useState<AppMode>(() =>
    window.location.hash.slice(1).startsWith('enterprise_') ? 'enterprise' : 'erp',
  );
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const key = window.location.hash.slice(1) as AppTab;
    return allTabs.some(t => t.key === key) ? key : 'dashboard';
  });
  const [isLoading, setIsLoading] = useState(false);
  // 빌드/실행 환경에 맞춰 자동 결정 (resolveDefaultApiBaseUrl).
  // 사용자가 로그인 화면에서 직접 바꾸지 않으므로 setter 는 받지 않는다.
  const [apiBaseUrl] = useState(defaultApiBaseUrl);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [dashboardSelectedGroupRow, setDashboardSelectedGroupRow] = useState<ProductGroupRow | null>(null);
  // TimeTree 일정 → AS접수: 대시보드에서 만든 prefill 을 AS 탭으로 넘기는 1회성 시드.
  const [asPrefill, setAsPrefill] = useState<Partial<AsFormState> | null>(null);
  // 고객사 모달 [더보기] → 납품 관리 탭으로 넘기는 1회성 검색 시드.
  const [deliveryPrefill, setDeliveryPrefill] = useState<SearchSelection | null>(null);
  // 활동 기록 행 클릭 → A/S·이슈 탭으로 넘기는 1회성 포커스 신호(nonce 로 같은 건 재클릭도 발화).
  const [asFocus, setAsFocus] = useState<{ id: number; nonce: number } | null>(null);
  const [issueFocus, setIssueFocus] = useState<{ id: number; nonce: number } | null>(null);
  const [issuePrefill, setIssuePrefill] = useState<Partial<IssueFormState> | null>(null);
  // 엔터프라이즈 대시보드 설치 위치 클릭 → 서버 조회 탭으로 넘기는 1회성 필터.
  const [enterpriseSearchFilter, setEnterpriseSearchFilter] = useState<EnterpriseSearchFilter | null>(null);
  // 서버 상세 기술지원 이력 [기술지원 화면에서 열기] → TeraEnt 기술지원 탭에서 열 건(1회성). 티켓이 있으면 그 티켓만 거른다.
  const [enterpriseAsOpen, setEnterpriseAsOpen] = useState<{ id: number; ticketId: number | null } | null>(null);
  // 새로고침(F5) 시 localStorage 토큰으로 세션을 복원하는 동안의 부팅 로딩 플래그.
  // 토큰이 애초에 없으면 복원할 게 없으므로 false → 즉시 로그인 화면(불필요한 스플래시 없음).
  // 토큰이 있으면 true 로 시작해 복원이 끝날 때까지 로그인 폼이 번쩍이지 않도록 스플래시를 띄운다.
  const [isBootstrapping, setIsBootstrapping] = useState(() => Boolean(getAuthToken()));
  // React 19 StrictMode 는 개발 모드에서 마운트 effect 를 두 번 실행한다. 세션 복원은 1회만
  // 수행되면 충분하므로(중복 GET /me·bundle 로드가 상태를 덮어쓰지 않게) ref 가드로 멱등화한다.
  const sessionRestoredRef = useRef(false);
  // 알림 종 안읽음 배지 수. 로그인 상태에서 마운트 시 1회 + 60초 폴링으로 갱신.
  const [notifUnreadCount, setNotifUnreadCount] = useState(0);
  // 로스터에서 브로드캐스트 알림을 읽음처리하면 이 값을 올려 탭 배지 폴링을 즉시 재실행한다.
  const [notifTick, setNotifTick] = useState(0);
  // 탭별(A/S 관리·이슈 관리) 안읽음 브로드캐스트 수 — 탭 라벨 옆 배지용. 벨 폴링과 함께 갱신.
  const [unreadByTab, setUnreadByTab] = useState<{ as_management: number; issue_management: number }>({
    as_management: 0,
    issue_management: 0,
  });
  // 알림 클릭으로 내 업무 탭에 들어올 때 특정 섹션을 자동으로 펼치기 위한 신호.
  // nonce 는 매 클릭 증가 → 같은 알림 연타에도 재발화. 일반 탭 이동 시 handleTabChange 에서 null 로 소거.
  const [taskFocus, setTaskFocus] = useState<{ section: string; nonce: number } | null>(null);
  const { toast, showToast } = useToast();
  // 배포로 새 버전이 올라갔는지 — 열어둔 화면이 구버전이면 상단 배너로 새로고침을 안내한다.
  const { hasUpdate, dismiss: dismissUpdate } = useAppUpdate();
  // 403 권한 안내 모달 본문(null=닫힘).
  const [forbiddenMsg, setForbiddenMsg] = useState<string | null>(null);

  // 배경화면 키오스크: 달력 자연 크기를 재서 뷰포트에 통째로 맞추는 축소 비율(내용 잘림/스크롤 없이).
  const kioskFitRef = useRef<HTMLDivElement>(null);
  const [kioskScale, setKioskScale] = useState(1);
  // 본인 비밀번호 변경 모달 표시 여부.
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  // 패치노트: 아직 안 본 버전이면 로그인(또는 세션 복구)으로 메인이 뜬 직후 1회 표시.
  // 닫은 계정을 loginId 로 들고 있는다 — 로그아웃 후 다른 계정으로 갈아타면 그 사람에겐 다시 뜬다.
  const [patchNotesClosedFor, setPatchNotesClosedFor] = useState<string | null>(null);
  // 상단 [패치 내역] 버튼으로 직접 연 경우 — 자동 노출과 달리 '봤음' 기록을 남기지 않는다.
  const [patchNotesListOpen, setPatchNotesListOpen] = useState(false);
  // 모바일 뷰포트(<=768px) 여부 — 로그인 후 데스크톱 레이아웃 대신 MobileShell 로 분기.
  // 서버측 기기 감지 없이 클라이언트에서만 판단하며, 리스너로 리사이즈/회전에 반응한다.
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia('(max-width: 768px)').matches,
  );

  const currentYear = new Date().getFullYear();

  const visibleTabs = useMemo(
    () => (activeMode === 'erp' ? tabs : enterpriseTabs)
      .filter(tab => tab.key !== 'user_registry' || currentUser?.role === 'ADMIN')
      // 활동 기록은 감사 목적 — 백엔드 UserPermissionPolicy.canViewActivityLog(ADMIN·부장급·지명 예외)와 거울.
      .filter(tab => tab.key !== 'activity_log' || canViewActivityLog(currentUser))
      // '내 업무'는 생산팀/기술지원팀/관리자에게만 의미가 있어 영업(SALES)에는 숨긴다.
      .filter(tab => tab.key !== 'my_tasks' || currentUser?.role !== 'SALES'),
    [activeMode, currentUser],
  );

  const loadBundleForTab = async (
    baseUrl: string,
    tab: AppTab,
    options?: { silent?: boolean; successMessage?: string },
  ) => {
    setIsLoading(true);
    try {
      const bundlePromise = loadInventoryBundle(baseUrl, tabDataEndpoints[tab], {
        allowMockFallback: false,
      });
      const summaryPromise =
        tab === 'dashboard'
          ? fetchDashboardSummary(baseUrl, currentYear)
          : Promise.resolve(null);
      const [nextBundle, nextSummary] = await Promise.all([bundlePromise, summaryPromise]);
      setBundle(nextBundle);
      if (tab === 'dashboard') {
        setDashboardSummary(nextSummary);
      }

      if (!options?.silent) {
        showToast(options?.successMessage ?? '데이터를 불러왔습니다.', 'success');
      }

      return nextBundle;
    } catch (error) {
      if (!options?.silent) {
        showToast(
          error instanceof Error ? error.message : '데이터를 불러오지 못했습니다.',
          'error',
        );
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  // 마운트 시 1회: localStorage 에 살아있는 JWT 로 세션을 복원한다.
  // - 토큰이 있으면 GET /api/auth/me 로 currentUser 를 되살리고, 현재 탭 bundle 을 조용히 로드해
  //   메인 화면이 바로 뜨게 한다(handleLogin 과 동일한 loadBundleForTab 헬퍼 재사용).
  // - 토큰이 없거나 /me·bundle 로드가 인증 실패/에러를 던지면 setAuthToken(null) 로 깔끔히 정리하고
  //   기존대로 로그인 화면을 유지한다(사용자에게 토스트로 에러를 띄우지 않고 조용히).
  useEffect(() => {
    // StrictMode 이중 실행 가드 — 복원은 한 번만.
    if (sessionRestoredRef.current) {
      return;
    }
    sessionRestoredRef.current = true;

    const token = getAuthToken();
    if (!token) {
      // 복원할 토큰이 없으면 스플래시 없이 즉시 로그인 화면으로.
      setIsBootstrapping(false);
      return;
    }

    void (async () => {
      try {
        const user = await fetchCurrentUser(apiBaseUrl);
        // bundle 을 먼저 받아 채운 뒤 currentUser 를 세팅한다(silent: 부팅 중 토스트 억제).
        await loadBundleForTab(apiBaseUrl, activeTab, { silent: true });
        setCurrentUser(user);
      } catch {
        // 토큰 만료/무효 또는 초기 데이터 로딩 실패 → 토큰 폐기 후 로그인 화면 유지.
        setAuthToken(null);
        setCurrentUser(null);
        setBundle(null);
      } finally {
        setIsBootstrapping(false);
      }
    })();
    // 마운트 시 1회만 실행한다(부팅 복원). activeTab/apiBaseUrl 의 초기값을 캡처해 사용하며,
    // 이후 탭 전환은 handleTabChange 가 담당하므로 의존성에 넣지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 401(토큰 만료/미인증) 응답 시 세션을 리셋하고 로그인 화면으로 돌려보낸다.
  // 저수준 fetch 레이어(liveInventoryApi)가 이미 토큰은 폐기했으므로 여기선 React 상태만 정리.
  // 안내는 토스트가 아니라 loginError 로 띄운다 — setBundle(null) 즉시 LoginScreen 으로 전환되는데
  // 토스트 JSX 는 메인 화면(bundle 존재)에만 렌더되므로 토스트를 쓰면 보이지 않기 때문.
  // LoginScreen 은 errorMessage={loginError} 를 표시하므로 사용자가 사유를 바로 본다.
  // 인가 실패(403)는 로그인 상태를 유지하므로 여기 걸리지 않고, 서버가 준 한글 메시지가
  // 각 호출부의 catch → showToast('...', 'error') 로 그대로 노출된다.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser(null);
      setBundle(null);
      setLoginError('세션이 만료되었습니다. 다시 로그인해 주세요.');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // 403(권한/직급 부족) — 로그인 상태 유지. 토스트는 스쳐 지나가 오인되므로 전역 모달로 명확히 안내.
  useEffect(() => {
    setForbiddenHandler(message => setForbiddenMsg(message || '이 작업을 수행할 권한이 없습니다.'));
    return () => setForbiddenHandler(null);
  }, []);

  // 뷰포트 폭 변화(리사이즈/회전)에 맞춰 모바일 여부를 갱신한다.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // 배경화면 키오스크: 달력 자연 크기(scrollWidth/Height, transform 영향 안 받음)를 재서
  // 뷰포트에 맞는 축소 비율을 구한다. 확대는 하지 않는다(최대 1) — '넘칠 때만 축소'.
  // deps 에 bundle: 마운트 직후엔 bundle 로딩 중이라 .kiosk-fit 이 아직 DOM 에 없다.
  // bundle 이 채워져 .kiosk-fit 이 실제로 붙은 뒤 effect 가 다시 돌아 ResizeObserver 를 건다.
  // 그러면 이후 달력 데이터 로드·월 이동으로 내용 높이가 커질 때마다 옵저버가 재계산한다.
  useEffect(() => {
    if (!KIOSK_CALENDAR) return;
    const el = kioskFitRef.current;
    if (!el) return;
    const fit = () => {
      const availW = window.innerWidth - 32; // .kiosk-shell 좌우 패딩(16*2) 여유
      const availH = window.innerHeight - 32;
      const w = el.scrollWidth;
      const h = el.scrollHeight;
      if (w <= 0 || h <= 0) return;
      setKioskScale(Math.min(1, availW / w, availH / h));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [bundle]);

  // 알림 배지 폴링: 로그인 상태(currentUser != null)일 때만, 마운트(또는 로그인) 시 1회 +
  // 이후 60초마다 안읽음 수를 갱신한다. 로그아웃/언마운트 시 interval 정리.
  useEffect(() => {
    if (!currentUser) {
      setNotifUnreadCount(0);
      setUnreadByTab({ as_management: 0, issue_management: 0 });
      return;
    }
    let cancelled = false;
    const poll = () => {
      getUnreadCount(apiBaseUrl)
        .then(count => {
          if (!cancelled) setNotifUnreadCount(count);
        })
        .catch(() => {
          /* 배지 폴링 실패는 조용히 무시(본 흐름 차단 안 함). */
        });
      getUnreadCountByTab(apiBaseUrl)
        .then(counts => {
          if (!cancelled) setUnreadByTab(counts);
        })
        .catch(() => {
          /* 탭 배지 폴링 실패도 조용히 무시. */
        });
    };
    poll();
    const timer = window.setInterval(poll, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [currentUser, apiBaseUrl, notifTick]);

  // 알림 실시간(초인종 SSE): 내 알림이 생기면 서버가 refresh 를 밀어준다.
  // 내용은 안 받고 notifTick 만 올려 위 폴링 effect 를 즉시 재실행(= 재조회)시킨다.
  // 60초 폴링은 SSE 가 끊겼을 때의 안전망으로 그대로 둔다. (달력 SSE 와 동일 패턴)
  useEffect(() => {
    if (!currentUser) return;
    const token = getAuthToken();
    if (!token) return;
    const es = new EventSource(
      `${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications/stream?token=${encodeURIComponent(token)}`,
    );
    const onSignal = () => setNotifTick(t => t + 1);
    es.onmessage = onSignal;
    es.addEventListener('refresh', onSignal);
    return () => es.close();
  }, [currentUser, apiBaseUrl]);

  const handleLogin = async (loginId: string, password: string) => {
    setLoginError(null);
    setIsLoading(true);

    try {
      const response = await loginInventoryUser(apiBaseUrl, loginId, password);
      const nextTab = response.user.role === 'ADMIN' ? activeTab : 'dashboard';
      setCurrentUser(response.user);

      try {
        await loadBundleForTab(apiBaseUrl, nextTab, {
          successMessage: `${response.user.userName}님, 로그인되었습니다.`,
        });
        setActiveTab(nextTab);
      } catch (error) {
        logoutInventoryUser();
        setCurrentUser(null);
        setBundle(null);
        setLoginError(
          error instanceof Error
            ? `로그인은 성공했지만 초기 데이터 로딩에 실패했습니다: ${error.message}`
            : '로그인은 성공했지만 초기 데이터 로딩 중 오류가 발생했습니다.',
        );
      }
    } catch (error) {
      logoutInventoryUser();
      setCurrentUser(null);
      setBundle(null);
      setLoginError(error instanceof Error ? error.message : '로그인 중 오류가 발생했습니다.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRefresh = async (options?: RefreshOptions) => {
    try {
      return await loadBundleForTab(apiBaseUrl, options?.tab ?? activeTab, {
        silent: options?.silent,
        successMessage: options?.successMessage ?? '데이터를 새로고침했습니다.',
      });
    } catch {
      return bundle as InventoryBundle;
    }
  };

  const openDashboardDeliveryDetail = async (productId: number) => {
    try {
      const result = await searchProducts(apiBaseUrl, {
        productId,
        page: 0,
        size: 1,
        sort: 'shipDate,desc',
      });
      const row = result.content[0] ?? null;
      if (!row) {
        showToast('해당 납품 상세를 찾지 못했습니다.', 'error');
        return;
      }
      setDashboardSelectedGroupRow(row);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '납품 상세를 불러오지 못했습니다.', 'error');
    }
  };

  // 뒤로가기/앞으로가기(popstate) → 해시의 탭으로 복원. pushState 는 안 하므로(브라우저가 이미 이동)
  // 무한 루프 없음. 유효하지 않은 해시(로그인 전 등)는 무시.
  useEffect(() => {
    const onPopState = () => {
      const key = window.location.hash.slice(1) as AppTab;
      if (!allTabs.some(t => t.key === key)) return;
      setActiveMode(key.startsWith('enterprise_') ? 'enterprise' : 'erp');
      setActiveTab(key);
      if (bundle) void loadBundleForTab(apiBaseUrl, key, { silent: true });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBaseUrl, bundle]);

  /** 탭 전환을 브라우저 방문 기록(#해시)에 쌓는다 — 뒤로가기가 앱 이탈이 아니라 이전 탭 복귀가 되게. */
  const pushTabHistory = (tab: AppTab) => {
    if (window.location.hash.slice(1) !== tab) {
      window.history.pushState(null, '', `#${tab}`);
    }
  };

  const handleTabChange = async (nextTab: AppTab) => {
    if (nextTab === activeTab) {
      return;
    }
    // 일반 탭 이동이면 대시보드에서 넘긴 조회 필터를 버린다(이동 직후 다시 넣는 쪽이 이긴다).
    setEnterpriseSearchFilter(null);
    setEnterpriseAsOpen(null);
    pushTabHistory(nextTab);
    // 일반 탭 이동 시 알림 섹션 포커스 신호를 소거해, 나중에 사이드바로 내 업무에 재진입해도 자동 펼침이 안 되게.
    setTaskFocus(null);

    setActiveTab(nextTab);
    // 탭 배지(A/S 관리·이슈 관리)는 진입만 해도 소거 — 낙관적으로 먼저 0으로, 서버 반영은 뒤따라간다.
    if (nextTab === 'as_management' || nextTab === 'issue_management') {
      setUnreadByTab(prev => ({ ...prev, [nextTab]: 0 }));
      markTabNotificationsRead(apiBaseUrl, nextTab).catch(() => {
        // 배지 소거는 부가기능 — 실패해도 탭 전환 자체는 막지 않는다. 다음 폴링에서 자연 보정.
      });
    }
    if (bundle) {
      await loadBundleForTab(apiBaseUrl, nextTab, { silent: true });
    }
  };

  // 대시보드 TimeTree 일정의 [AS접수] → prefill 을 담고 AS 탭으로 전환.
  const handleStartAsIntake = (prefill: Partial<AsFormState>) => {
    setAsPrefill(prefill);
    void handleTabChange('as_management');
  };

  // 내 일정의 [이슈 접수] → prefill 을 담고 이슈관리 탭으로 전환.
  const handleStartIssueIntake = (prefill: Partial<IssueFormState>) => {
    setIssuePrefill(prefill);
    void handleTabChange('issue_management');
  };

  // 고객사 모달의 [더보기] → 검색 조건을 담고 납품 관리 탭으로 전환.
  const handleOpenDeliveriesSearch = (selection: SearchSelection) => {
    setDeliveryPrefill(selection);
    void handleTabChange('deliveries');
  };

  // 활동 기록 행 클릭 → 대상으로 이동.
  // 제품 건(my_tasks)은 납품 상세 모달을 바로, A/S·이슈는 해당 탭 전환 + 그 건 상세 자동 오픈.
  const handleOpenActivityTarget = (linkType: string, linkRef: string) => {
    const id = Number(linkRef);
    if (!Number.isFinite(id) || id <= 0) return;
    if (linkType === 'as_management') {
      setAsFocus(prev => ({ id, nonce: (prev?.nonce ?? 0) + 1 }));
      void handleTabChange('as_management');
    } else if (linkType === 'issue_management') {
      setIssueFocus(prev => ({ id, nonce: (prev?.nonce ?? 0) + 1 }));
      void handleTabChange('issue_management');
    } else {
      // my_tasks(제품 건) — linkRef 는 productId. 활동 기록 화면 위에 납품 상세 모달을 띄운다.
      void openDashboardDeliveryDetail(id);
    }
  };

  const handleModeChange = async (nextMode: AppMode) => {
    if (nextMode === activeMode) return;
    const nextTab: AppTab = nextMode === 'erp' ? 'dashboard' : 'enterprise_dashboard';
    pushTabHistory(nextTab);
    setActiveMode(nextMode);
    setActiveTab(nextTab);
    if (bundle) {
      await loadBundleForTab(apiBaseUrl, nextTab, { silent: true });
    }
  };

  const handleBrandClick = async () => {
    const nextTab: AppTab = 'dashboard';
    pushTabHistory(nextTab);
    setActiveMode('erp');
    setActiveTab(nextTab);
    if (bundle) {
      await loadBundleForTab(apiBaseUrl, nextTab, { silent: true });
    }
  };

  // 토큰으로 세션을 복원하는 중에는 로그인 폼이 한순간 번쩍이지 않도록 스플래시를 보여준다.
  // login-shell(로그인과 동일한 풀스크린 다크 배경)을 재사용해 배경 깜빡임도 없앤다.
  if (isBootstrapping) {
    return (
      <div className="login-shell">
        <section className="login-hero">
          <div className="login-brand-mark">
            <img alt="TERATEC" src={sidebarLogo} />
          </div>
        </section>
        <div className="loading-dot" />
      </div>
    );
  }

  if (!bundle) {
    return (
      <LoginScreen
        errorMessage={loginError}
        isLoading={isLoading}
        onSubmit={handleLogin}
      />
    );
  }

  // 캘린더 전용 키오스크: 사이드바/헤더 없이 납품 일정 달력만 풀스크린. 라이브 배경화면용.
  if (KIOSK_CALENDAR) {
    return (
      <div className="kiosk-shell">
        {/* 전체화면 → 앱으로 복귀(?view 제거). 배경화면으로 고정해두면 안 눌러도 됨. */}
        <button
          type="button"
          className="kiosk-exit"
          onClick={() => window.location.assign(window.location.pathname)}>
          ← 돌아가기
        </button>
        <div className="kiosk-fit" ref={kioskFitRef} style={{ transform: `scale(${kioskScale})` }}>
          <EngineerDashboardView
            apiBaseUrl={apiBaseUrl}
            bundle={bundle}
            currentUser={currentUser}
            onNotify={showToast}
            onRefresh={handleRefresh}
            calendarOnly
          />
        </div>
      </div>
    );
  }

  // 패치 내역 패널 — 데스크톱/모바일 두 렌더 경로에서 공통 사용.
  // 자동 노출은 '로그인 이벤트'가 아니라 'currentUser 가 있는 렌더'를 조건으로 삼는다.
  // 신규 로그인·세션 만료 후 재로그인·토큰 복구 세 경로가 모두 여기를 지나므로 분기마다 훅을 걸 필요가 없다.
  const patchNotesTarget =
    currentUser && patchNotesClosedFor !== currentUser.loginId && !hasSeenPatchNotes(currentUser.loginId)
      ? currentUser.loginId
      : null;

  const patchNotesModal = patchNotesTarget ? (
    <PatchNotesPanel
      initialNote={LATEST_PATCH_NOTE}
      onClose={() => {
        markPatchNotesSeen(patchNotesTarget);
        setPatchNotesClosedFor(patchNotesTarget);
      }}
    />
  ) : patchNotesListOpen ? (
    <PatchNotesPanel initialNote={null} onClose={() => setPatchNotesListOpen(false)} />
  ) : null;

  // 새 버전 배너 — 데스크톱/모바일 두 렌더 경로에서 공통 사용.
  // 토스트가 아니라 배너인 이유: 토스트는 몇 초 뒤 사라져 자리를 비운 사이 놓치고,
  // 이 프로젝트 토스트는 메인 화면에서만 뜬다. 새로고침은 누를 때만 — 작성 중이던 내용을 지우지 않는다.
  const updateBanner = hasUpdate ? (
    <div className="update-banner" role="status">
      <span className="update-banner-text">새로운 업데이트가 있습니다. 새로고침해주세요.</span>
      <button className="primary-button" type="button" onClick={() => window.location.reload()}>
        새로고침
      </button>
      <button className="update-banner-later" type="button" onClick={dismissUpdate}>
        나중에
      </button>
    </div>
  ) : null;

  // 403 권한 안내 모달 — 데스크톱/모바일 두 렌더 경로에서 공통 사용. 기존 engineer-detail-card 스타일 재사용.
  const forbiddenModal = forbiddenMsg ? (
    <div className="engineer-detail-backdrop" role="dialog" aria-modal="true" onClick={() => setForbiddenMsg(null)}>
      <div className="engineer-detail-card engineer-move-card" onClick={e => e.stopPropagation()}>
        <header className="engineer-detail-head">
          <div className="engineer-detail-title"><h3>권한 없음</h3></div>
          <button className="engineer-detail-close" type="button" aria-label="닫기" onClick={() => setForbiddenMsg(null)}>✕</button>
        </header>
        <div className="engineer-detail-body">
          <p className="engineer-move-summary">{forbiddenMsg}</p>
          <div className="engineer-detail-edit-buttons">
            <button className="primary-button" type="button" onClick={() => setForbiddenMsg(null)}>확인</button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  // 모바일 뷰포트: 데스크톱 셸 대신 읽기 전용 MobileShell 을 렌더한다(데스크톱 경로 무변경).
  // 토스트 인프라는 그대로 재사용 — toast JSX 를 함께 렌더해 onNotify(showToast)가 보이게 한다.
  if (isMobile) {
    return (
      <>
        <MobileShell
          apiBaseUrl={apiBaseUrl}
          currentUser={currentUser}
          onNotify={showToast}
          onLogout={() => {
            logoutInventoryUser();
            setBundle(null);
            setCurrentUser(null);
            setLoginError(null);
            setActiveMode('erp');
            setActiveTab('dashboard');
          }}
        />
        {toast ? (
          <div className="toast-stack" role="status">
            <div className={`toast-banner is-${toast.tone}`}>{toast.message}</div>
          </div>
        ) : null}
        {updateBanner}
        {forbiddenModal}
        {patchNotesModal}

        {/* 별도 서비스(TAI)의 AI 도우미 버튼 — 로그인한 화면에만 붙는다(로그인 화면 X). */}
        <TaiWidget token={getAuthToken()} />
      </>
    );
  }

  const activeTabInfo = allTabs.find(tab => tab.key === activeTab);
  return (
    <div className="desktop-shell">
      <aside className="sidebar">
        <div className="sidebar-card">
          <button
            className="sidebar-brand-lockup"
            onClick={() => void handleBrandClick()}
            type="button">
            <img alt="TERATEC 로고" className="sidebar-logo" src={sidebarLogo} />
            <div className="sidebar-brand-text">
              <div className="brand-chip">TERATEC</div>
              <h1 className="sidebar-title">TMS</h1>
            </div>
          </button>
        </div>

        <div className="mode-switcher" role="tablist" aria-label="업무 모드">
          <button
            className={`mode-switcher-button ${activeMode === 'erp' ? 'is-active' : ''}`}
            onClick={() => void handleModeChange('erp')}
            type="button">
            Teratec
          </button>
          <button
            className={`mode-switcher-button ${activeMode === 'enterprise' ? 'is-active' : ''}`}
            onClick={() => void handleModeChange('enterprise')}
            type="button">
            TeraEnt
          </button>
        </div>

        <nav className="nav-list">
          {visibleTabs.map((tab, index) => {
            // 그룹 구역 라벨 — 권한 필터 후 남은 목록 기준으로, 이전 항목과 그룹이 달라질 때만 렌더.
            const sectionLabel =
              tab.group && tab.group !== visibleTabs[index - 1]?.group ? tab.group : null;
            const tabBadge =
              tab.key === 'as_management'
                ? unreadByTab.as_management
                : tab.key === 'issue_management'
                  ? unreadByTab.issue_management
                  : tab.key === 'my_tasks'
                    ? notifUnreadCount
                    : 0;
            return (
              <Fragment key={tab.key}>
                {sectionLabel ? <div className="nav-section-label">{sectionLabel}</div> : null}
                <button
                  className={`nav-item ${tab.key === activeTab ? 'is-active' : ''}`}
                  onClick={() => void handleTabChange(tab.key)}
                  type="button">
                  <span className="nav-item-text">
                    <span className="nav-item-icon">{navIcons[tab.key] ?? navIconFallback}</span>
                    <strong>{tab.label}</strong>
                  </span>
                  {tabBadge > 0 ? (
                    <span
                      className={`nav-item-badge ${tab.key === 'my_tasks' ? 'is-orange' : ''}`}>
                      {tabBadge > 99 ? '99+' : tabBadge}
                    </span>
                  ) : null}
                </button>
              </Fragment>
            );
          })}
        </nav>

      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <div className="topbar-title">{activeTabInfo?.label}</div>
            <div className="topbar-subtitle">{activeTabInfo?.description}</div>
          </div>

          <div className="topbar-actions">
            {isLoading ? <div className="loading-dot" /> : null}
            <button
              className="light-button"
              onClick={() => handleRefresh({ successMessage: '데이터를 새로고침했습니다.' })}
              type="button">
              데이터 새로고침
            </button>
            <button
              className="light-button"
              onClick={() => setPatchNotesListOpen(true)}
              type="button">
              패치 내역
            </button>
            {currentUser ? (
              <NotificationBell
                apiBaseUrl={apiBaseUrl}
                unreadCount={notifUnreadCount}
                onCountChange={setNotifUnreadCount}
                onNavigate={item => {
                  // 타입별 이동: AS_* → A/S 관리, ISSUE_* → 이슈 관리, 그 외(DELIVERY_*/TIMETREE_*/미지) → 내 업무.
                  const target: AppTab = item.type.startsWith('AS_')
                    ? 'as_management'
                    : item.type.startsWith('ISSUE_')
                      ? 'issue_management'
                      : 'my_tasks';
                  void handleTabChange(target);
                  // 내 업무로 갈 때만 알림 종류에 맞는 섹션 포커스 신호를 건다(DELIVERY_*→내 납품, TIMETREE_*→출장 보고).
                  // handleTabChange 가 위에서 taskFocus 를 null 로 지우므로, 그 뒤에 덮어써 최종값을 신호로 만든다.
                  if (target === 'my_tasks') {
                    const section = item.type.startsWith('DELIVERY_')
                      ? 'delivery'
                      : item.type.startsWith('TIMETREE_')
                        ? 'schedule'
                        : null;
                    setTaskFocus(section ? prev => ({ section, nonce: (prev?.nonce ?? 0) + 1 }) : null);
                  }
                }}
                onNotify={showToast}
              />
            ) : null}
            {currentUser ? (
              <UserMenu
                userName={currentUser.userName}
                role={currentUser.role ?? ''}
                onChangePassword={() => setShowPasswordModal(true)}
                onLogout={() => {
                  logoutInventoryUser();
                  setBundle(null);
                  setCurrentUser(null);
                  setLoginError(null);
                  setActiveMode('erp');
                  setActiveTab('dashboard');
                }}
              />
            ) : null}
          </div>
        </header>

        {toast ? (
          <div className="toast-stack" role="status">
            <div className={`toast-banner is-${toast.tone}`}>{toast.message}</div>
          </div>
        ) : null}

        {updateBanner}
        {forbiddenModal}
        {patchNotesModal}

        {/* 별도 서비스(TAI)의 AI 도우미 버튼 — 로그인한 화면에만 붙는다(로그인 화면 X). */}
        <TaiWidget token={getAuthToken()} />

        {showPasswordModal ? (
          <ChangePasswordModal
            apiBaseUrl={apiBaseUrl}
            onClose={() => setShowPasswordModal(false)}
            onNotify={showToast}
          />
        ) : null}

        <section className="page-body">
          {bundle.errorMessage ? (
            <div className="warning-banner">
              <strong>백엔드 연결 상태 확인 필요</strong>
              <span>{bundle.errorMessage}</span>
            </div>
          ) : null}

          {activeTab === 'dashboard' ? (
            // 대시보드는 DashboardView 가 3개 뷰(요약/주간 조립·QC/납품 일정)를 호스팅한다.
            // 직군별 기본 뷰는 DashboardView 내부에서 role 로 결정(엔지니어=납품 일정, 그 외=요약).
            <DashboardView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              currentYear={currentYear}
              summary={dashboardSummary}
              users={bundle.users}
              currentUser={currentUser}
              onSelectProduct={openDashboardDeliveryDetail}
              onStartAsIntake={handleStartAsIntake}
              onNotify={showToast}
              onRefresh={handleRefresh}
            />
          ) : null}

          {/* productId 기반 납품 상세 모달 — 대시보드와 활동 기록이 공유(openDashboardDeliveryDetail). */}
          <GroupDetailModal
            apiBaseUrl={apiBaseUrl}
            bundle={bundle}
            currentUser={currentUser}
            groupRow={dashboardSelectedGroupRow}
            onClose={() => setDashboardSelectedGroupRow(null)}
            onNotify={showToast}
            onRefresh={handleRefresh}
          />

          {activeTab === 'my_tasks' ? (
            <MyTasksView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              currentUser={currentUser}
              users={bundle.users}
              onStartAsIntake={handleStartAsIntake}
              onStartIssueIntake={handleStartIssueIntake}
              onNotify={showToast}
              onRefresh={handleRefresh}
              onBroadcastRead={() => setNotifTick(t => t + 1)}
              focusSection={taskFocus}
            />
          ) : null}

          {activeTab === 'deliveries' ? (
            <DeliveriesView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              currentUser={currentUser}
              onNotify={showToast}
              onRefresh={handleRefresh}
              initialSelection={deliveryPrefill ?? undefined}
              onInitialSelectionConsumed={() => setDeliveryPrefill(null)}
            />
          ) : null}

          {activeTab === 'part_registry' ? (
            <PartRegistryView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              onRefresh={handleRefresh}
              onNotify={showToast}
            />
          ) : null}

          {activeTab === 'part_category_admin' ? (
            <PartCategoryAdminView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              onRefresh={handleRefresh}
              onNotify={showToast}
              currentUser={currentUser}
            />
          ) : null}

          {activeTab === 'customer_registry' ? (
            <CustomerRegistryView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              currentUser={currentUser}
              onRefresh={handleRefresh}
              onNotify={showToast}
              onOpenDeliveriesSearch={handleOpenDeliveriesSearch}
            />
          ) : null}

          {activeTab === 'spec_template_registry' ? (
            <SpecTemplateRegistryView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              onNotify={showToast}
            />
          ) : null}

          {activeTab === 'server_registration' ? (
            <ServerRegistrationView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              currentUser={currentUser}
              onRefresh={handleRefresh}
              onNotify={showToast}
            />
          ) : null}

          {activeTab === 'as_management' ? (
            <AsManagementView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              currentUser={currentUser}
              onNotify={showToast}
              initialForm={asPrefill ?? undefined}
              onPrefillConsumed={() => setAsPrefill(null)}
              focusItem={asFocus ?? undefined}
            />
          ) : null}

          {activeTab === 'issue_management' ? (
            <IssueManagementView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              currentUser={currentUser}
              onNotify={showToast}
              initialForm={issuePrefill ?? undefined}
              onPrefillConsumed={() => setIssuePrefill(null)}
              focusItem={issueFocus ?? undefined}
            />
          ) : null}

          {activeTab === 'bmt_management' ? (
            <BmtManagementView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              currentUser={currentUser}
              onNotify={showToast}
              onRefresh={handleRefresh}
            />
          ) : null}

          {activeTab === 'enterprise_dashboard' ? (
            <EnterpriseDashboardView
              apiBaseUrl={apiBaseUrl}
              onNotify={showToast}
              onOpenLocation={filter => {
                void handleTabChange('enterprise_search');
                setEnterpriseSearchFilter(filter);
              }}
            />
          ) : null}

          {activeTab === 'enterprise_registration' ? (
            <EnterpriseAssetsView
              apiBaseUrl={apiBaseUrl}
              onNotify={showToast}
              currentUser={currentUser}
              purpose="registration"
            />
          ) : null}

          {activeTab === 'enterprise_search' ? (
            <EnterpriseAssetsView
              apiBaseUrl={apiBaseUrl}
              onNotify={showToast}
              currentUser={currentUser}
              purpose="search"
              initialFilter={enterpriseSearchFilter}
              onOpenAs={(asId, ticketId) => {
                void handleTabChange('enterprise_as_management');
                setEnterpriseAsOpen({ id: asId, ticketId });
              }}
            />
          ) : null}

          {activeTab === 'enterprise_as_management' ? (
            <EnterpriseAsManagementView
              apiBaseUrl={apiBaseUrl}
              currentUser={currentUser}
              users={bundle?.users ?? []}
              onNotify={showToast}
              key={enterpriseAsOpen ? `open-${enterpriseAsOpen.id}` : 'list'}
              initialSelectedId={enterpriseAsOpen?.id ?? null}
              initialTicketId={enterpriseAsOpen?.ticketId ?? null}
            />
          ) : null}

          {activeTab === 'user_registry' && currentUser?.role === 'ADMIN' ? (
            <UserRegistryView
              apiBaseUrl={apiBaseUrl}
              bundle={bundle}
              onNotify={showToast}
              onRefresh={handleRefresh}
            />
          ) : null}

          {activeTab === 'login_log' ? (
            <LoginLogView apiBaseUrl={apiBaseUrl} onNotify={showToast} />
          ) : null}

          {activeTab === 'activity_log' && canViewActivityLog(currentUser) ? (
            <ActivityLogView
              apiBaseUrl={apiBaseUrl}
              users={bundle.users}
              onNotify={showToast}
              onOpenTarget={handleOpenActivityTarget}
            />
          ) : null}
        </section>
      </main>
    </div>
  );
}




function Root() {
  if (ATTACH_VIEW) {
    let name = ATTACH_VIEW[3];
    try { name = decodeURIComponent(name); } catch { /* 잘못 인코딩된 해시면 그대로 */ }
    return <AttachmentViewer apiBaseUrl={defaultApiBaseUrl} scope={ATTACH_VIEW[1] as AttachmentScope} id={Number(ATTACH_VIEW[2])} fileName={name} />;
  }
  if (EXCEL_VIEW) {
    let serial = EXCEL_VIEW[2];
    try {
      serial = decodeURIComponent(serial);
    } catch {
      // 잘못 인코딩된 해시면 그대로
    }
    return <EnterpriseExcelViewer apiBaseUrl={defaultApiBaseUrl} fileId={Number(EXCEL_VIEW[1])} serial={serial} />;
  }
  return <App />;
}

export default Root;
