import { useRef, useState } from 'react';
import type { FormEvent } from 'react';

import whiteLogo from '../../assets/logo_w.gif';

/**
 * 로그인 화면. Backend URL 은 config/apiBaseUrl.ts 의 resolveDefaultApiBaseUrl 이
 * 빌드/실행 환경에 맞춰 자동 결정하므로 사용자가 직접 입력할 필요가 없다.
 * (env: VITE_API_BASE_URL → localhost dev → 그 외엔 현재 origin)
 */
export function LoginScreen({
  errorMessage,
  isLoading,
  onSubmit,
}: {
  errorMessage: string | null;
  isLoading: boolean;
  onSubmit: (loginId: string, password: string) => void;
}) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  // 입력 안내 경고(모달 아님) — 한글 입력 감지 / Caps Lock 켜짐. 원인을 보여주기만 하고 입력을 막지 않는다.
  // (한→영 자동 변환은 IME 조합 중 값을 갈아끼워 글자가 씹히는 문제로 제거 — 걸러내기 + 안내로 회귀)
  const [hangulWarning, setHangulWarning] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const hangulWarningTimerRef = useRef<number | null>(null);

  const handleLoginIdChange = (raw: string) => {
    const hasHangul = /[ㄱ-ㆎ가-힣]/.test(raw);
    if (hangulWarningTimerRef.current != null) window.clearTimeout(hangulWarningTimerRef.current);
    if (hasHangul) {
      // 한글은 조용히 걸러내고 안내를 켠다. 1초는 손을 뗐을 때의 자동 소멸용.
      setHangulWarning(true);
      hangulWarningTimerRef.current = window.setTimeout(() => setHangulWarning(false), 1000);
    } else {
      // 정상(영문) 입력이 들어오는 즉시 안내 해제 — 한/영 전환하고 치기 시작하면 바로 사라진다.
      setHangulWarning(false);
    }
    setLoginId(raw.replace(/[ㄱ-ㆎ가-힣]/g, ''));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    // 기본 폼 제출(페이지 새로고침)을 막고 기존 onSubmit 흐름을 그대로 사용한다.
    event.preventDefault();
    if (isLoading) return;
    onSubmit(loginId, password);
  };

  return (
    <div className="login-shell">
      <section className="login-hero">
        <div className="login-brand-mark">
          <img alt="TERATEC" src={whiteLogo} />
        </div>
        <h1>
          <span>Tera</span>
          <strong>Inventory management system</strong>
        </h1>
      </section>

      <section className="login-panel">
        <h2>로그인</h2>
        {/*
          display:contents 로 form 자체는 레이아웃에서 사라지고 내부 input/버튼이
          .login-panel(display:grid; gap:1rem)의 직접 자식처럼 배치된다 → 기존 간격 유지.
          진짜 <form>+submit 이라 브라우저 비밀번호 저장/자동완성이 동작한다.
        */}
        <form onSubmit={handleSubmit} style={{ display: 'contents' }}>
          <label className="field">
            <span>아이디</span>
            <input
              onChange={event => handleLoginIdChange(event.target.value)}
              onKeyDown={event => setCapsLockOn(event.getModifierState('CapsLock'))}
              onBlur={() => setCapsLockOn(false)}
              placeholder="본인 이니셜 (영문)"
              value={loginId}
              autoFocus
              autoComplete="username"
              name="username"
              autoCapitalize="off"
              spellCheck={false}
              inputMode="text"
              lang="en"
            />
            {hangulWarning ? (
              <span className="login-input-warning" role="status">
                한글 입력 상태예요 — 한/영 키를 눌러 영문으로 전환해주세요
              </span>
            ) : capsLockOn ? (
              <span className="login-input-warning" role="status">
                Caps Lock이 켜져 있습니다
              </span>
            ) : null}
          </label>
          <label className="field">
            <span>비밀번호</span>
            <input
              onChange={event => setPassword(event.target.value)}
              placeholder="비밀번호"
              type="password"
              value={password}
              autoComplete="current-password"
              name="password"
            />
          </label>
          {errorMessage ? <div className="inline-message">{errorMessage}</div> : null}
          <button
            className="primary-button"
            disabled={isLoading}
            type="submit">
            {isLoading ? '로그인 중...' : '데스크톱 콘솔 열기'}
          </button>
        </form>
      </section>
    </div>
  );
}
