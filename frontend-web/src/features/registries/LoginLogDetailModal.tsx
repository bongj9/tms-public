import { useCallback, useEffect, useState } from 'react';

import { fetchLoginLogs } from '../../api';
import type { LoginLogDto, LoginUserSummary } from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { formatDateTime, formatRelativeDateTime } from '../../utils/format';

const PAGE_SIZE = 20;

/**
 * 특정 사용자의 로그인 이력 상세 모달.
 *
 * 공용 modal-* 셸(개정 이력 모달 ProductRevisionHistoryModal 패턴)을 따른다:
 *   .modal-backdrop > .modal-card(.modal-header / .modal-body / .modal-footer).
 * 닫기: 헤더 ✕ 버튼 + 푸터 닫기 버튼 + ESC 키 + backdrop 클릭. body 스크롤 잠금.
 *
 * 이력은 GET /api/login-logs?userId=&page=&size= (PageResponse<LoginLogDto>, 최근순)로
 * 로드하고, "더 보기"로 다음 페이지를 누적한다(기존 LoginLogView 더보기 로직 재사용).
 */
export function LoginLogDetailModal({
  apiBaseUrl,
  user,
  onClose,
  onNotify,
}: {
  apiBaseUrl: string;
  user: LoginUserSummary;
  onClose: () => void;
  onNotify: NotifyHandler;
}) {
  const [logs, setLogs] = useState<LoginLogDto[]>([]);
  const [page, setPage] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (nextPage: number) => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetchLoginLogs(apiBaseUrl, {
          userId: user.userId,
          page: nextPage,
          size: PAGE_SIZE,
        });
        setLogs(current =>
          nextPage === 0 ? response.content : [...current, ...response.content],
        );
        setPage(response.page);
        setTotalElements(response.totalElements);
        setTotalPages(response.totalPages);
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
    },
    [apiBaseUrl, user.userId, onNotify],
  );

  // 사용자가 바뀌면(모달 재오픈) 첫 페이지부터 다시 로드.
  useEffect(() => {
    void loadPage(0);
  }, [loadPage]);

  // ESC 키로 닫기 + body 스크롤 잠금(공용 modal 동작 규칙).
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const hasMore = page + 1 < totalPages;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        style={{ width: 'min(560px, 100%)' }}
        onClick={e => e.stopPropagation()}>
        <header className="modal-header">
          <h3>
            {user.userName}{' '}
            <span style={{ color: 'var(--v2-ink-3)', fontWeight: 600, fontSize: '0.85rem' }}>
              · {user.loginId}
            </span>
          </h3>
          <button type="button" className="ghost-button" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>
        <div className="modal-body">
          <div
            style={{
              marginBottom: '12px',
              fontSize: '0.82rem',
              color: 'var(--v2-ink-3)',
            }}>
            전체 {totalElements.toLocaleString('ko-KR')}회 로그인 · 최근순
          </div>
          {logs.length === 0 && !isLoading ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--v2-ink-3)' }}>
              {error ?? '로그인 이력이 없습니다.'}
            </div>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
              {logs.map(log => (
                <li
                  key={log.id}
                  style={{
                    border: '1px solid var(--v2-line)',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    background: '#fff',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}>
                  {/* 상대시간을 주로 보여 주고, 정확한 시각은 호버 툴팁으로(감사용 정밀도 보존). */}
                  <span style={{ color: 'var(--v2-ink-2)', fontSize: '0.86rem' }} title={formatDateTime(log.loginAt)}>
                    {formatRelativeDateTime(log.loginAt)}
                  </span>
                  <span style={{ color: 'var(--v2-ink-3)', fontSize: '0.74rem' }}>
                    {formatDateTime(log.loginAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div style={{ marginTop: '12px', textAlign: 'center' }}>
            {hasMore ? (
              <button
                className="ghost-button"
                disabled={isLoading}
                onClick={() => void loadPage(page + 1)}
                type="button">
                {isLoading ? '불러오는 중...' : '더 보기'}
              </button>
            ) : (
              <span style={{ color: 'var(--v2-ink-3)', fontSize: '0.78rem' }}>
                {isLoading
                  ? '불러오는 중...'
                  : logs.length > 0
                    ? '마지막 페이지입니다.'
                    : ''}
              </span>
            )}
          </div>
        </div>
        <footer className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="ghost-button" onClick={onClose}>
            닫기
          </button>
        </footer>
      </div>
    </div>
  );
}
