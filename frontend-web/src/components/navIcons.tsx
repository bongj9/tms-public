import type { ReactElement } from 'react';

/**
 * 사이드바 메뉴 아이콘 — 라이브러리 없이 인라인 SVG(달력 as-date-icon 과 같은 방식).
 * stroke: currentColor 라 활성/비활성 색이 메뉴 글자색을 자동으로 따라간다.
 * 16px 뷰박스·stroke 1.6 으로 통일 — 굵기가 섞이면 정돈감이 깨진다.
 */
function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden>
      {children}
    </svg>
  );
}

export const navIcons: Record<string, ReactElement> = {
  dashboard: (
    <Icon>
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </Icon>
  ),
  my_tasks: (
    <Icon>
      <rect x="2" y="2" width="12" height="12" rx="2" />
      <path d="M5.5 8.2l1.8 1.8 3.4-3.8" />
    </Icon>
  ),
  server_registration: (
    <Icon>
      <rect x="2" y="2.5" width="12" height="4.5" rx="1" />
      <rect x="2" y="9" width="12" height="4.5" rx="1" />
      <path d="M4.5 4.75h.01M4.5 11.25h.01" strokeWidth="2" />
    </Icon>
  ),
  deliveries: (
    <Icon>
      <path d="M1.5 3.5h8v7h-8zM9.5 6h2.8l2.2 2.4v2.1h-5" />
      <circle cx="4.5" cy="12.3" r="1.4" />
      <circle cx="11.8" cy="12.3" r="1.4" />
    </Icon>
  ),
  as_management: (
    <Icon>
      <path d="M9.3 4.6a3 3 0 0 1 3.9-3.4L11 3.4l1.6 1.6 2.2-2.2a3 3 0 0 1-3.4 3.9L5.6 12.5a1.5 1.5 0 0 1-2.1-2.1z" />
    </Icon>
  ),
  issue_management: (
    <Icon>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5v3.4M8 11h.01" strokeWidth="1.8" />
    </Icon>
  ),
  bmt_management: (
    <Icon>
      <path d="M2.5 8a5.5 5.5 0 1 1 1.6 3.9" />
      <path d="M2.5 12V8.6h3.4" />
    </Icon>
  ),
  customer_registry: (
    <Icon>
      <path d="M2.5 13.5v-10a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v10M9.5 6h3a1 1 0 0 1 1 1v6.5M2 13.5h12.5" />
      <path d="M4.8 5h.01M7.2 5h.01M4.8 7.6h.01M7.2 7.6h.01M4.8 10.2h.01M7.2 10.2h.01" strokeWidth="1.8" />
    </Icon>
  ),
  spec_template_registry: (
    <Icon>
      <path d="M4 1.8h5.5L12.5 5v9.2h-8.5z" />
      <path d="M9.5 1.8V5h3M6 8h4.5M6 10.6h4.5" />
    </Icon>
  ),
  part_registry: (
    <Icon>
      <rect x="4.5" y="4.5" width="7" height="7" rx="1" />
      <path d="M6.5 1.5v3M9.5 1.5v3M6.5 11.5v3M9.5 11.5v3M1.5 6.5h3M1.5 9.5h3M11.5 6.5h3M11.5 9.5h3" />
    </Icon>
  ),
  part_category_admin: (
    <Icon>
      <path d="M2 3.5h4.2l1.5 1.8H14v7.2a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
    </Icon>
  ),
  user_registry: (
    <Icon>
      <circle cx="6" cy="5.5" r="2.5" />
      <path d="M1.8 13.5c.5-2.4 2.2-3.6 4.2-3.6s3.7 1.2 4.2 3.6" />
      <path d="M11.5 6.8a2 2 0 1 0 .1-3.9M11.9 10.2c1.4.3 2.4 1.3 2.8 3" />
    </Icon>
  ),
  login_log: (
    <Icon>
      <circle cx="5.2" cy="8" r="3.2" />
      <path d="M8.4 8h5.8M11.8 8v2.4M14.2 8v1.6" />
    </Icon>
  ),
  activity_log: (
    <Icon>
      <path d="M1.5 8h3l1.6-4.2 2.8 8 1.6-3.8h3.9" />
    </Icon>
  ),
};

// 엔터프라이즈 탭 — 성격이 같은 아이콘 재사용(별도 세트를 만들 만큼 다르지 않다).
navIcons.enterprise_dashboard = navIcons.dashboard;
navIcons.enterprise_registration = navIcons.server_registration;
navIcons.enterprise_search = (
  <Icon>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.4 10.4l3.6 3.6" />
  </Icon>
);
navIcons.enterprise_as_management = navIcons.as_management;

/** 정의 안 된 탭용 폴백 — 새 탭이 생겨도 빈칸 대신 점이라도 보이게. */
export const navIconFallback: ReactElement = (
  <Icon>
    <circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none" />
  </Icon>
);
