import React from 'react';
import ReactDOM from 'react-dom/client';

import App from './App';
import './styles-light.css';
import './styles-v2.css'; /* UI 리뉴얼: 토스/당근 톤 전역 적용 (styles-light 뒤에 로드해 오버라이드) */
import { setupFetchMonitor } from './utils/fetchMonitor';

// 운영에서 간헐적으로 발생하는 failed to fetch / 5xx / 401·403 응답을 누적 측정하기 위한
// 자가 진단 모듈. 1분마다 콘솔에 OK/FAIL 카운트를 출력하고 최근 30개 실패는 localStorage 에
// 보존한다. F12 콘솔에서 window.fetchMonitorDump() 로 즉시 확인 가능.
setupFetchMonitor();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
