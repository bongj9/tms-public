// TAI(사내 AI 도우미) 위젯이 /tai/widget.js 를 로드한 뒤 붙이는 전역.
// TAI 가 아직 안 떴거나 스크립트가 404 면 아예 없으므로 항상 옵셔널 체이닝으로 부른다.
interface Window {
  TAI?: {
    /** 로그인 후·토큰 갱신 때마다 호출. null 이면 로그아웃(패널 닫고 iframe 재로드). */
    setToken(token: string | null): void;
  };
}
