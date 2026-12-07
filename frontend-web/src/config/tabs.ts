import type { InventoryEndpointName } from '../services/liveInventoryApi';
import type { AppTab } from '../types/uiTypes';

// group: 왼쪽 내비 구역 라벨. 같은 group 이 연속되면 첫 항목 위에 한 번만 렌더된다.
// key 는 라우팅·권한 게이팅 기준이므로 라벨을 바꿔도 key 는 유지한다.
export const tabs: { key: AppTab; label: string; description: string; group?: string }[] = [
  {
    key: 'dashboard',
    label: '대시보드',
    description: '월별 출고량과 주요 납품 지표',
    group: '업무',
  },
  {
    key: 'my_tasks',
    label: '내 업무',
    description: '내 역할에 맞춰 지금 처리해야 할 일을 모아 봅니다',
    group: '업무',
  },
  {
    key: 'server_registration',
    label: '서버 등록',
    description: '제품 정보 입력 후 등록된 부품을 검색해서 시스템 저장',
    group: '업무',
  },
  {
    key: 'deliveries',
    label: '납품 관리',
    description: '납품 담당 배정·상태 처리와 납품 이력 조회',
    group: '업무',
  },
  {
    key: 'as_management',
    label: '기술지원 이력',
    description: '고객 요청으로 접수된 기술지원(현장지원·입고지원·일반대응)을 등록·처리',
    group: '업무',
  },
  {
    key: 'issue_management',
    label: '이슈 관리',
    description: '내부에서 발견해 추적하는 문제(이슈)를 등록·추적',
    group: '업무',
  },
  {
    key: 'bmt_management',
    label: '대여 장비 회수 (BMT)',
    description: '미회수 BMT 장비 조회와 회수 처리',
    group: '업무',
  },
  {
    key: 'customer_registry',
    label: '고객사·사이트',
    description: '고객사와 사이트(설치처) 등록·수정·삭제',
    group: '기준 정보',
  },
  {
    key: 'spec_template_registry',
    label: '표준 구성 템플릿',
    description: 'MODEL-1000 처럼 고정 BOM 을 미리 등록해 서버 등록 시 불러오기',
    group: '기준 정보',
  },
  {
    key: 'part_registry',
    label: '부품 관리',
    description: 'CPU, RAM, SSD 등 부품 등록',
    group: '기준 정보',
  },
  {
    key: 'part_category_admin',
    label: '부품 분류 설정',
    description: '부품 분류(카테고리) 추가·수정·정렬·비활성',
    group: '기준 정보',
  },
  {
    key: 'user_registry',
    label: '사용자 관리',
    description: '아이디, 비밀번호, 역할, 이니셜을 관리',
    group: '시스템',
  },
  {
    key: 'login_log',
    label: '로그인 이력',
    description: '사용자별 로그인 성공 시각을 최근순으로 확인',
    group: '시스템',
  },
  {
    key: 'activity_log',
    label: '활동 기록',
    description: '누가 언제 무엇을 했는지 최신순으로 확인',
    group: '시스템',
  },
];

export const enterpriseTabs: { key: AppTab; label: string; description: string; group?: string }[] = [
  {
    key: 'enterprise_dashboard',
    label: '대시보드',
    description: '엔터프라이즈 서버·유지보수 현황 요약',
  },
  {
    key: 'enterprise_registration',
    label: '서버 등록',
    description: 'CI 엑셀 업로드와 수기 등록으로 고객 보유 서버 저장',
  },
  {
    key: 'enterprise_search',
    label: '서버 조회',
    description: '일련번호·호스트명·설치위치 기준 서버 조회',
  },
  {
    key: 'enterprise_as_management',
    label: '기술지원 이력',
    description: '엔터프라이즈 서버 기술지원 이력 조회 및 등록',
  },
];

export const allTabs = [...tabs, ...enterpriseTabs];

// part-categories 는 분류 select / 색상 칩 / BOM 편집 등 거의 모든 탭에서 참조하는 마스터
// 데이터이므로, 탭 전환 시 silent refresh 가 그 탭의 fetch 목록만 다시 받아 다른 키를
// 빈 배열로 초기화하지 않도록 모든 탭에 함께 포함시킨다.
export const tabDataEndpoints: Record<AppTab, readonly InventoryEndpointName[]> = {
  dashboard: ['customers', 'parts', 'users', 'part-categories'],
  my_tasks: ['customers', 'parts', 'users', 'part-categories'],
  deliveries: ['customers', 'parts', 'users', 'part-categories'],
  part_registry: ['parts', 'part-categories'],
  part_category_admin: ['part-categories'],
  customer_registry: ['customers', 'parts', 'users', 'sites', 'part-categories'],
  server_registration: ['customers', 'parts', 'users', 'part-categories'],
  as_management: ['customers', 'parts', 'users', 'part-categories'],
  issue_management: ['customers', 'parts', 'users', 'part-categories'],
  bmt_management: ['customers', 'parts', 'users', 'part-categories'],
  spec_template_registry: ['parts', 'part-categories'],
  user_registry: ['users', 'part-categories'],
  login_log: ['part-categories'],
  activity_log: ['users', 'part-categories'],
  enterprise_dashboard: ['part-categories'],
  enterprise_registration: ['part-categories'],
  enterprise_search: ['part-categories'],
  enterprise_as_management: ['users', 'part-categories'], // users: 처리자 셀렉트
};
