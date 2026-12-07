import { useState } from 'react';

import { changeMyPassword } from '../../api';

/**
 * 본인 비밀번호 변경 모달. 로그인 사용자가 현재 비밀번호 확인 후 새 비밀번호로 바꾼다.
 * (관리자가 남의 비밀번호를 재설정하는 것은 '사용자 관리' 화면에서 별도로 처리됨)
 */
export function ChangePasswordModal({
  apiBaseUrl,
  onClose,
  onNotify,
}: {
  apiBaseUrl: string;
  onClose: () => void;
  onNotify: (message: string, tone: 'success' | 'error') => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const submit = async () => {
    setError(null);
    if (!current || !next || !confirm) {
      setError('모든 항목을 입력하세요.');
      return;
    }
    if (next.length < 4) {
      setError('새 비밀번호는 4자 이상이어야 합니다.');
      return;
    }
    if (next !== confirm) {
      setError('새 비밀번호가 서로 일치하지 않습니다.');
      return;
    }
    if (next === current) {
      setError('새 비밀번호가 현재 비밀번호와 같습니다.');
      return;
    }

    setIsSaving(true);
    try {
      await changeMyPassword(apiBaseUrl, current, next);
      onNotify('비밀번호가 변경되었습니다.', 'success');
      onClose();
    } catch (e) {
      // 백엔드 400(현재 비밀번호 불일치 등)의 한글 메시지를 그대로 노출한다.
      setError(e instanceof Error ? e.message : '비밀번호 변경에 실패했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="customer-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="customer-modal-card"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true">
        <header className="customer-modal-header">
          <div>
            <span className="customer-modal-eyebrow">내 계정</span>
            <h2>비밀번호 변경</h2>
          </div>
          <button className="customer-modal-close" onClick={onClose} type="button" aria-label="닫기">
            ✕
          </button>
        </header>

        <section className="customer-modal-body">
          <label className="customer-modal-field">
            <span>현재 비밀번호</span>
            <input
              type="password"
              value={current}
              autoFocus
              autoComplete="current-password"
              onChange={e => setCurrent(e.target.value)}
            />
          </label>
          <label className="customer-modal-field">
            <span>새 비밀번호</span>
            <input
              type="password"
              value={next}
              autoComplete="new-password"
              onChange={e => setNext(e.target.value)}
            />
          </label>
          <label className="customer-modal-field">
            <span>새 비밀번호 확인</span>
            <input
              type="password"
              value={confirm}
              autoComplete="new-password"
              onChange={e => setConfirm(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && void submit()}
            />
          </label>

          {error ? <div className="warning-banner">{error}</div> : null}
        </section>

        <footer className="customer-modal-footer">
          <div className="customer-modal-footer-right">
            <button className="ghost-button" onClick={onClose} type="button" disabled={isSaving}>
              취소
            </button>
            <button className="primary-button" onClick={() => void submit()} type="button" disabled={isSaving}>
              {isSaving ? '변경 중…' : '변경'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
