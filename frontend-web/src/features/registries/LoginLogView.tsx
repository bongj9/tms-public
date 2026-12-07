import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';

import { fetchLoginUsers } from '../../api';
import type { AppUserRole, LoginUserSummary } from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { formatDateTime, formatRelativeDateTime } from '../../utils/format';
import { LoginLogDetailModal } from './LoginLogDetailModal';

// 역할(부서) 한글 라벨 — 필터 칩과 배지에서 공통 사용.
const ROLE_LABEL: Record<AppUserRole, string> = {
  ADMIN: '관리자',
  SALES: '영업',
  ENGINEER: '기술지원',
  PRODUCTION: '생산',
};

type RoleFilter = 'ALL' | AppUserRole;

// 필터 칩 노출 순서(전체 + 부서별).
const ROLE_FILTERS: { key: RoleFilter; label: string }[] = [
  { key: 'ALL', label: '전체' },
  { key: 'ENGINEER', label: '기술지원' },
  { key: 'PRODUCTION', label: '생산' },
  { key: 'ADMIN', label: '관리자' },
];

// 필터 칩 스타일 — 선택 시 파랑 강조, 평시 중립(테마 토큰 사용).
// 토스 톤: 패딩·폰트를 한 단계 줄여 컴팩트하게.
function chipStyle(active: boolean): CSSProperties {
  return {
    padding: '5px 13px',
    borderRadius: 999,
    border: '1px solid',
    borderColor: active ? 'var(--v2-blue)' : 'var(--v2-line-2)',
    background: active ? 'var(--v2-blue-soft)' : 'var(--v2-surface)',
    color: active ? 'var(--v2-blue)' : 'var(--v2-ink-2)',
    fontSize: 12.5,
    fontWeight: 700,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  };
}

// 로그인 이력 — 마스터(사용자 목록) + 디테일(사용자별 이력 모달) 구성.
// GET /api/login-logs/users 가 사용자 요약 배열을 이미 정렬해 내려준다
// (마지막 로그인 내림차순, 미로그인 맨 아래, 동률 userName 오름차순) → 프론트 재정렬 불필요.
// 역할(부서) 필터는 이미 받아온 목록을 클라이언트에서 거른다(사용자 수십 명 규모 → 추가 호출 불필요).
// 행 클릭 시 그 사용자의 로그인 이력 상세 모달을 연다.
export function LoginLogView({
  apiBaseUrl,
  onNotify,
}: {
  apiBaseUrl: string;
  onNotify: NotifyHandler;
}) {
  const [users, setUsers] = useState<LoginUserSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<LoginUserSummary | null>(null);
  // 화면 진입 시 전체(모든 부서)부터 보이게 — 기본 필터 '전체'.
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await fetchLoginUsers(apiBaseUrl);
      // 영업(SALES)은 우선 로그인 이력에서 제외 — 목록·필터('전체' 포함) 어디에도 노출하지 않는다.
      setUsers(list.filter(user => user.role !== 'SALES'));
    } catch (err) {
      const message =
        err instanceof Error
          ? `로그인 이력 조회 실패: ${err.message}`
          : '로그인 이력 조회 중 오류가 발생했습니다.';
      setError(message);
      onNotify(message, 'error');
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, onNotify]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  // 역할 필터 적용(백엔드 정렬은 그대로 유지).
  const visibleUsers = useMemo(
    () => (roleFilter === 'ALL' ? users : users.filter(user => user.role === roleFilter)),
    [users, roleFilter],
  );

  return (
    <section className="part-registry-layout">
      <article className="panel user-registry-panel">
        <div className="panel-heading">
          <div>
            <h3>로그인 이력</h3>
          </div>
          <div className="summary-badge">{visibleUsers.length}명</div>
        </div>

        {/* 부서(역할) 필터 칩 */}
        <div
          role="tablist"
          aria-label="부서 필터"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 16px' }}>
          {ROLE_FILTERS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={roleFilter === key}
              style={chipStyle(roleFilter === key)}
              onClick={() => setRoleFilter(key)}>
              {label}
            </button>
          ))}
        </div>

        {/* 토스풍 컴팩트 리스트 행 — 큰 카드 대신 정보 밀도 높은 한 행.
            좌측: 이름 + 아이디(보조 회색). 우측: 마지막 로그인 상대시간 + 역할/상태 배지. */}
        <div className="login-log-list" aria-label="사용자 로그인 요약 목록">
          {visibleUsers.map(user => (
            <div
              className="login-log-row"
              key={user.userId}
              role="button"
              tabIndex={0}
              title="클릭하면 이 사용자의 로그인 이력을 엽니다"
              onClick={() => setSelectedUser(user)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedUser(user);
                }
              }}>
              <div className="login-log-row-identity">
                <strong className="login-log-row-name">{user.userName}</strong>
                <span className="login-log-row-id">{user.loginId}</span>
              </div>
              <div className="login-log-row-side">
                {/* 상대시간을 주로 보여 주고, 정확한 시각은 호버 툴팁으로(감사용 정밀도 보존). */}
                {user.lastLoginAt ? (
                  <span className="login-log-row-time" title={formatDateTime(user.lastLoginAt)}>
                    {formatRelativeDateTime(user.lastLoginAt)}
                  </span>
                ) : (
                  <span className="login-log-row-time is-empty">기록 없음</span>
                )}
                <span className="login-log-badge is-role">{ROLE_LABEL[user.role] ?? user.role}</span>
                <span
                  className={`login-log-badge ${user.status === 'ACTIVE' ? 'is-active' : 'is-inactive'}`}>
                  {user.status === 'ACTIVE' ? '활성' : '비활성'}
                </span>
              </div>
            </div>
          ))}
          {visibleUsers.length === 0 && !isLoading ? (
            <div className="part-search-empty">
              {error ?? '표시할 사용자가 없습니다.'}
            </div>
          ) : null}
        </div>

        <div className="action-row part-registry-action-row">
          <span className="inline-message">
            {isLoading ? '불러오는 중...' : ''}
          </span>
        </div>
      </article>

      {selectedUser ? (
        <LoginLogDetailModal
          apiBaseUrl={apiBaseUrl}
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
          onNotify={onNotify}
        />
      ) : null}
    </section>
  );
}
