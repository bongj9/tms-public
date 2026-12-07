import { useEffect, useRef } from 'react';

/**
 * TAI(사내 AI 도우미) 위젯 로더.
 *
 * 도우미는 TMS 밖의 독립 서비스(TAI)라 TMS 는 스크립트 한 줄만 끼워 넣는다.
 * 오른쪽 아래 ✨ 버튼과 대화 패널은 widget.js 가 직접 그리므로 이 컴포넌트는 아무것도 렌더하지 않는다.
 *
 * 기본 경로는 `/tai` — TMS nginx 가 같은 출처로 프록시한다(nginx/default.conf).
 * 개발 중 다른 주소의 TAI 를 보려면 frontend-web/.env 에 한 줄 넣는다
 * (frontend-web 에는 .env.example 이 없어 여기 적어 둔다):
 *
 *     VITE_TAI_BASE=http://localhost:8090/tai
 *
 * TAI 가 아직 배포 전이면 widget.js 가 404 라 버튼이 안 생길 뿐, TMS 화면은 그대로 동작한다.
 */
const TAI_BASE: string = (import.meta.env.VITE_TAI_BASE ?? '/tai').replace(/\/+$/, '');

export function TaiWidget({ token }: { token: string | null }) {
  // 스크립트는 defer 라 늦게 뜬다. 그 사이 토큰이 바뀌어도 최신 값을 넘기려고 ref 로 들고 있는다.
  const tokenRef = useRef(token);
  tokenRef.current = token;

  useEffect(() => {
    let script = document.querySelector<HTMLScriptElement>('script[data-tai]');
    if (!script) {
      script = document.createElement('script');
      script.dataset.tai = '';
      script.src = `${TAI_BASE}/widget.js`;
      script.defer = true;
      document.head.appendChild(script);
    }
    // 이미 로드가 끝난 뒤면 load 가 안 뜬다 — 그 경우는 아래 [token] 이펙트가 토큰을 넘긴다.
    const sendToken = () => window.TAI?.setToken(tokenRef.current);
    script.addEventListener('load', sendToken);
    return () => {
      script?.removeEventListener('load', sendToken);
      // 언마운트 = 로그아웃/세션 만료. 열려 있던 대화를 끊는다.
      window.TAI?.setToken(null);
    };
  }, []);

  useEffect(() => {
    window.TAI?.setToken(token);
  }, [token]);

  return null;
}
