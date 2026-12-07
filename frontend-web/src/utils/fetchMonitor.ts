/**
 * 브라우저 fetch 실패를 누적 카운트해 콘솔과 localStorage 에 기록한다.
 *
 * <p>운영 중 간헐적으로 발생하는 'failed to fetch' / 5xx 응답을 객관적으로 측정하기 위한
 * 가벼운 자체 모니터. 인프라/필터 튜닝(JWT 캐시, nginx HTTP/2 off 등) 전·후로
 * 빈도가 줄었는지 비교하는 데 사용. SaaS(예: Sentry)를 도입하지 않는 사내 ERP 단계에서
 * 가장 비용이 적은 진단법.
 *
 * <p>사용:
 *  - 페이지 로드 직후 한 번 {@code setupFetchMonitor()} 호출 (main.tsx)
 *  - 콘솔에 1분마다 누적 OK/FAIL 카운트가 출력됨
 *  - 실패 발생 즉시 console.warn 으로 URL, 상태, 메시지 출력
 *  - localStorage 의 'fetchMonitor.lastFailures' 에 최근 30개 실패 기록 보존
 *    → F12 → Application → Local Storage 에서 확인 가능
 */

type FailureEntry = {
  at: string;          // ISO timestamp
  url: string;
  kind: 'network' | 'http';
  status?: number;     // http 인 경우
  message?: string;    // network 인 경우
};

const LS_KEY = 'fetchMonitor.lastFailures';
const MAX_KEEP = 30;
const LOG_INTERVAL_MS = 60_000;

let installed = false;

export function setupFetchMonitor(): void {
  if (installed) return;
  installed = true;

  let okCount = 0;
  let failCount = 0;
  const startedAt = Date.now();
  const originalFetch = window.fetch.bind(window);

  function recordFailure(entry: FailureEntry) {
    failCount += 1;
    try {
      const raw = localStorage.getItem(LS_KEY);
      const arr: FailureEntry[] = raw ? JSON.parse(raw) : [];
      arr.push(entry);
      const trimmed = arr.slice(-MAX_KEEP);
      localStorage.setItem(LS_KEY, JSON.stringify(trimmed));
    } catch {
      // localStorage 접근 실패는 무시 (시크릿 모드 등)
    }
    if (entry.kind === 'http') {
      console.warn(
        `[fetchMonitor] HTTP ${entry.status} #${failCount} ${entry.url}`,
      );
    } else {
      console.warn(
        `[fetchMonitor] NETWORK FAIL #${failCount} ${entry.url} — ${entry.message ?? 'unknown'}`,
      );
    }
  }

  window.fetch = async function patchedFetch(input: RequestInfo | URL, init?: RequestInit) {
    const url = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
    try {
      const response = await originalFetch(input, init);
      // 4xx 는 인증 만료/입력값 오류 등 정상 흐름인 경우가 많으니 5xx 만 실패로 카운트.
      // 다만 401/403 은 인증 관련이라 함께 기록(failed-to-fetch 진단에 가장 중요).
      if (response.status >= 500 || response.status === 401 || response.status === 403) {
        recordFailure({
          at: new Date().toISOString(),
          url,
          kind: 'http',
          status: response.status,
        });
      } else {
        okCount += 1;
      }
      return response;
    } catch (err) {
      recordFailure({
        at: new Date().toISOString(),
        url,
        kind: 'network',
        message: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  };

  setInterval(() => {
    const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60_000));
    const failRate = okCount + failCount === 0
      ? 0
      : ((failCount / (okCount + failCount)) * 100).toFixed(2);
    console.log(
      `[fetchMonitor] ${minutes}분 누적: OK ${okCount} / FAIL ${failCount} (실패율 ${failRate}%)`,
    );
  }, LOG_INTERVAL_MS);

  console.log('[fetchMonitor] armed — 1분마다 누적 카운트 출력, 실패는 즉시 warn');
}

/**
 * 콘솔에서 직접 호출해 최근 실패 기록을 확인할 수 있다.
 * 예) window.fetchMonitorDump()
 */
declare global {
  interface Window {
    fetchMonitorDump?: () => FailureEntry[];
    fetchMonitorClear?: () => void;
  }
}

if (typeof window !== 'undefined') {
  window.fetchMonitorDump = () => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      const arr: FailureEntry[] = raw ? JSON.parse(raw) : [];
      console.table(arr);
      return arr;
    } catch {
      return [];
    }
  };
  window.fetchMonitorClear = () => {
    localStorage.removeItem(LS_KEY);
    console.log('[fetchMonitor] 기록 초기화');
  };
}
