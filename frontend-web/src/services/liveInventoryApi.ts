type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
type JsonObject = { [key: string]: JsonValue };

const TOKEN_KEY = 'inventory_auth_token';
let authToken: string | null = localStorage.getItem(TOKEN_KEY);

export const inventoryEndpoints = ['customers', 'parts', 'users', 'sites', 'products', 'part-categories'] as const;

export type InventoryEndpointName = (typeof inventoryEndpoints)[number];

export function normalizeApiBaseUrl(rawBaseUrl: string) {
  const trimmed = rawBaseUrl.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/api')) {
    return trimmed.slice(0, -4);
  }
  return trimmed || 'http://localhost:8080';
}

export function setAuthToken(token: string | null) {
  authToken = token && token.trim() ? token.trim() : null;
  if (authToken) localStorage.setItem(TOKEN_KEY, authToken);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getAuthToken() {
  return authToken;
}

/**
 * 401(인증 만료/미로그인) 응답을 받았을 때 호출되는 훅. App 이 마운트 시 등록해
 * 세션 리셋(로그인 화면 복귀) + 안내를 처리한다. 저수준 fetch 레이어가 React 상태를
 * 직접 몰라도 되도록 콜백으로 분리한다(순환 import 회피).
 */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

// 403(권한/직급 부족) 응답 시 서버가 준 한글 메시지로 전역 안내 모달을 띄운다.
// 각 호출부 catch 의 토스트는 스쳐 지나가 사용자가 "그냥 안 된다"고 오인하므로 모달로 명확히.
let onForbidden: ((message: string) => void) | null = null;
export function setForbiddenHandler(handler: ((message: string) => void) | null) {
  onForbidden = handler;
}

/**
 * 네트워크 단계 실패('Failed to fetch')만 짧게 재시도한다.
 *
 * <p>운영(IP 자체서명 인증서) 환경에서 브라우저(특히 Edge)가 TLS 커넥션을 간헐적으로
 * 끊어 in-flight 요청이 'Failed to fetch' 로 죽는 일이 있다. 이는 응답을 받기 전 커넥션이
 * 끊긴 것이라, 새 커넥션으로 곧바로 다시 시도하면 대부분 성공한다 → 사용자에게는 끊김이
 * 보이지 않게 된다.
 *
 * <p>재시도 조건을 엄격히 제한한다:
 *  - fetch() 자체가 throw 한 네트워크 오류만. HTTP 4xx/5xx 응답은 재시도하지 않는다
 *    (서버가 이미 처리한 것이라 403/500 만 반복됨).
 *  - 멱등한 메서드(GET/HEAD)만. POST/PUT/PATCH/DELETE 는 요청이 서버에 도달했을 수 있어
 *    재시도 시 중복 처리 위험이 있으므로 한 번만 시도한다.
 *  - 사용자가 abort 한 요청(자동완성 취소 등)은 재시도하지 않는다.
 */
const RETRYABLE_METHODS = new Set(['GET', 'HEAD']);

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const maxAttempts = RETRYABLE_METHODS.has(method) ? 3 : 1;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (error) {
      // 사용자가 취소(abort)한 요청은 재시도하지 않는다.
      if (init.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        throw error;
      }
      lastError = error;
      if (attempt < maxAttempts) {
        await delay(attempt * 300); // 300ms → 600ms 백오프
      }
    }
  }
  // 브라우저는 연결이 왜 끊겼는지(ERR_CONNECTION_REFUSED 등)를 코드에 알려주지 않는다.
  // 'Failed to fetch'(Chrome/Edge) · 'Load failed'(Safari) 한 줄뿐이라, 구분 가능한 건 오프라인 여부뿐.
  console.error('네트워크 요청 실패', url, lastError);
  throw new Error(
    navigator.onLine
      ? '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'
      : '인터넷 연결이 끊겼습니다. 네트워크 상태를 확인해 주세요.',
  );
}

/** 서버가 한글 메시지를 주지 않은 실패 응답(nginx 502 HTML, 빈 본문 등)에 쓰는 안내 문구. */
export function httpStatusMessage(status: number) {
  const text =
    status === 400 ? '요청 내용이 올바르지 않습니다.'
    : status === 401 ? '로그인이 만료되었습니다. 다시 로그인해 주세요.'
    : status === 403 ? '이 작업을 수행할 권한이 없습니다.'
    : status === 404 ? '요청한 정보를 찾을 수 없습니다.'
    : status === 409 ? '다른 변경과 겹쳐 처리하지 못했습니다. 새로고침 후 다시 시도해 주세요.'
    : status === 413 ? '파일이 너무 큽니다.'
    : status === 502 || status === 503 || status === 504
      ? '서버가 응답하지 않습니다. 배포 중일 수 있으니 잠시 후 다시 시도해 주세요.'
    : status >= 500 ? '서버에서 오류가 발생했습니다.'
    : '요청을 처리하지 못했습니다.';
  return `${text} (오류 코드 ${status})`;
}

/**
 * 인증 헤더·재시도·실패 응답 처리(401 세션 리셋, 403 모달, 한글 메시지)까지 끝낸 Response 를 돌려준다.
 * JSON 이 아닌 본문(파일 다운로드 등)은 이걸 직접 쓴다.
 */
export async function requestResponse(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers ?? {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const response = await fetchWithRetry(url, {
    ...init,
    headers,
  });

  if (!response.ok) {
    // 401 = 토큰 만료/미인증. 죽은 토큰을 즉시 폐기하고 세션 리셋 훅을 호출한다.
    // (403 = 권한/직급 부족은 로그인 상태를 유지한 채 아래에서 메시지만 던진다.)
    if (response.status === 401) {
      setAuthToken(null);
      onUnauthorized?.();
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const payload = (await response.json()) as { message?: string; error?: string } | null;
      const message =
        (payload && typeof payload.message === 'string' && payload.message) ||
        (payload && typeof payload.error === 'string' && payload.error) ||
        httpStatusMessage(response.status);
      // 구조화된 에러 바디(예: 409 ProductCodeConflictError)를 Error 에 실어 던진다.
      // 기존 호출부는 그대로 .message 만 쓰면 되고, 필요한 곳만 (err as ...).body 로 필드 접근.
      const error = new Error(message) as Error & { status?: number; body?: unknown };
      error.status = response.status;
      error.body = payload;
      if (response.status === 403) onForbidden?.(message);
      throw error;
    }

    // HTML 본문은 nginx 오류 페이지(502 Bad Gateway 등)라 그대로 보여주면 태그가 화면에 찍힌다.
    const text = contentType.includes('text/html') ? '' : await response.text();
    const message = text || httpStatusMessage(response.status);
    if (response.status === 403) onForbidden?.(message);
    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }

  return response;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await requestResponse(url, init);

  if (response.status === 204) {
    return undefined as T;
  }

  const contentLength = response.headers.get('content-length');
  if (contentLength === '0') {
    return undefined as T;
  }

  return (await response.json()) as T;
}

/**
 * 같은 GET URL 이 짧은 시간에 여러 컴포넌트에서 동시 호출될 때 네트워크 요청을 1번으로 합치는
 * in-flight dedupe 맵. 진행 중인 Promise 가 있으면 그 Promise 를 그대로 반환한다.
 *
 * <p>같은 마스터 데이터(customers, parts, users 등)를 여러 hook 이 useEffect 마운트 시
 * 동시에 호출하는 패턴이 잦은데, 백엔드/네트워크 일시 불안정 시 그 중복 요청들이 동시에
 * 실패하면 화면 곳곳에서 'failed to fetch' 가 무더기로 보임. 같은 URL 을 묶어 보내면
 * 그런 증폭 효과를 차단하고 백엔드 부하도 줄어든다.
 *
 * <p>주의: 호출 측이 AbortController 의 signal 을 넘긴 경우엔 dedupe 하지 않는다.
 * 한 쪽이 abort() 하면 공유 Promise 가 끊겨 다른 호출까지 같이 죽기 때문.
 */
const inflightGetMap = new Map<string, Promise<unknown>>();

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (init?.signal) {
    return requestJson<T>(url, init);
  }
  const existing = inflightGetMap.get(url);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = requestJson<T>(url, init).finally(() => {
    inflightGetMap.delete(url);
  });
  inflightGetMap.set(url, promise);
  return promise as Promise<T>;
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export async function postFormData<T>(url: string, formData: FormData): Promise<T> {
  return requestJson<T>(url, {
    method: 'POST',
    body: formData,
  });
}

export async function putJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export async function patchJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function deleteJson(url: string): Promise<void> {
  await requestJson(url, {
    method: 'DELETE',
  });
}

// DELETE 후 갱신된 리소스 본문을 돌려받아야 할 때(예: 담당 제외 후 ProductDto).
export async function deleteJsonReturning<T>(url: string): Promise<T> {
  return requestJson<T>(url, { method: 'DELETE' });
}

export async function fetchInventoryBundlePayloads(
  rawBaseUrl: string,
  endpoints: readonly InventoryEndpointName[] = inventoryEndpoints,
) {
  const apiBaseUrl = normalizeApiBaseUrl(rawBaseUrl);

  const entries = await Promise.all(
    endpoints.map(async endpoint => {
      const value = await getJson<JsonValue>(`${apiBaseUrl}/api/${endpoint}`);
      return [endpoint, value] as const;
    }),
  );

  return {
    apiBaseUrl,
    payloads: Object.fromEntries(entries) as Partial<Record<InventoryEndpointName, JsonValue>>,
  };
}
