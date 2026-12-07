import { useState } from 'react';

import {
  createSiteContact,
  deleteSiteContact,
  updateSiteContact,
} from '../../api';
import { useSiteContacts } from '../../hooks/useSiteContacts';
import type { SiteContactDto } from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { formatPhoneNumberInput } from '../../utils/phoneFormat';

export function SiteContactManagerModal({
  apiBaseUrl,
  siteId,
  onClose,
  onNotify,
}: {
  apiBaseUrl: string;
  siteId: number;
  onClose: () => void;
  onNotify: NotifyHandler;
}) {
  const { contacts, isLoading, reload } = useSiteContacts({ apiBaseUrl, siteId, onNotify });
  const [draft, setDraft] = useState<SiteContactDto>({
    siteId,
    contactName: '',
    phoneNumber: '',
    position: '',
    isPrimary: 'N',
  });
  const [editingId, setEditingId] = useState<number | null>(null);
  // 저장/삭제 진행 중 — 연타로 같은 담당자가 중복 등록·중복 삭제되는 것을 막는다.
  const [isBusy, setIsBusy] = useState(false);

  const resetDraft = () => {
    setDraft({ siteId, contactName: '', phoneNumber: '', position: '', isPrimary: 'N' });
    setEditingId(null);
  };

  const handleSave = async () => {
    if (!draft.contactName.trim() || !draft.phoneNumber.trim()) {
      onNotify('이름과 연락처는 필수입니다', 'error');
      return;
    }
    if (isBusy) return;
    setIsBusy(true);
    try {
      if (editingId != null) {
        await updateSiteContact(apiBaseUrl, editingId, { ...draft, id: editingId });
        onNotify('담당자 수정 완료', 'success');
      } else {
        await createSiteContact(apiBaseUrl, draft);
        onNotify('담당자 등록 완료', 'success');
      }
      resetDraft();
      await reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '저장 실패';
      onNotify(msg, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (isBusy) return;
    if (!window.confirm('이 담당자를 삭제하시겠습니까?')) return;
    setIsBusy(true);
    try {
      await deleteSiteContact(apiBaseUrl, id);
      onNotify('담당자 삭제 완료', 'success');
      await reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '삭제 실패';
      onNotify(msg, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card" style={{ minWidth: '560px' }}>
        <header className="modal-header">
          <h3>현장 담당자 관리</h3>
          <button type="button" className="ghost-button" onClick={onClose}>✕</button>
        </header>
        <div className="modal-body" style={{ display: 'grid', gap: '12px' }}>
          <section>
            <h4 style={{ margin: '0 0 8px 0', fontSize: '0.85rem', fontWeight: 800, color: 'var(--v2-ink-2)' }}>등록된 담당자</h4>
            {isLoading ? (
              <p style={{ color: 'var(--v2-ink-3)' }}>불러오는 중…</p>
            ) : contacts.length === 0 ? (
              <p style={{ color: 'var(--v2-ink-3)' }}>등록된 담당자가 없습니다.</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', padding: '8px 6px', fontSize: '0.74rem', fontWeight: 700, color: 'var(--v2-ink-3)', borderBottom: '1px solid var(--v2-line)' }}>이름</th>
                    <th style={{ textAlign: 'left', padding: '8px 6px', fontSize: '0.74rem', fontWeight: 700, color: 'var(--v2-ink-3)', borderBottom: '1px solid var(--v2-line)' }}>연락처</th>
                    <th style={{ textAlign: 'left', padding: '8px 6px', fontSize: '0.74rem', fontWeight: 700, color: 'var(--v2-ink-3)', borderBottom: '1px solid var(--v2-line)' }}>직급</th>
                    <th style={{ textAlign: 'center', padding: '8px 6px', fontSize: '0.74rem', fontWeight: 700, color: 'var(--v2-ink-3)', borderBottom: '1px solid var(--v2-line)' }}>주담당</th>
                    <th style={{ borderBottom: '1px solid var(--v2-line)' }} />
                  </tr>
                </thead>
                <tbody>
                  {contacts.map(c => (
                    <tr key={c.id}>
                      <td style={{ padding: '8px 6px', color: 'var(--v2-ink)', borderBottom: '1px solid var(--v2-line)' }}>{c.contactName}</td>
                      <td style={{ padding: '8px 6px', color: 'var(--v2-ink-2)', borderBottom: '1px solid var(--v2-line)' }}>{c.phoneNumber}</td>
                      <td style={{ padding: '8px 6px', color: 'var(--v2-ink-2)', borderBottom: '1px solid var(--v2-line)' }}>{c.position || '-'}</td>
                      <td style={{ padding: '8px 6px', textAlign: 'center', color: 'var(--v2-orange)', borderBottom: '1px solid var(--v2-line)' }}>{c.isPrimary === 'Y' ? '●' : ''}</td>
                      <td style={{ padding: '8px 6px', textAlign: 'right', borderBottom: '1px solid var(--v2-line)' }}>
                        <button
                          type="button"
                          className="ghost-button is-small"
                          onClick={() => {
                            setDraft({ ...c, siteId });
                            setEditingId(c.id ?? null);
                          }}>
                          수정
                        </button>
                        <button
                          type="button"
                          className="ghost-button is-small"
                          disabled={isBusy}
                          onClick={() => c.id != null && handleDelete(c.id)}>
                          삭제
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section style={{ borderTop: '1px solid var(--v2-line)', paddingTop: '12px' }}>
            <h4 style={{ margin: '0 0 8px 0', fontSize: '0.85rem', fontWeight: 800, color: 'var(--v2-ink-2)' }}>{editingId != null ? '담당자 수정' : '담당자 추가'}</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <label className="reg-info-field">
                <span>이름 <em>*</em></span>
                <input
                  value={draft.contactName}
                  onChange={e => setDraft(d => ({ ...d, contactName: e.target.value }))}
                  placeholder="홍길동"
                />
              </label>
              <label className="reg-info-field">
                <span>연락처 <em>*</em></span>
                <input
                  value={draft.phoneNumber}
                  onChange={e => setDraft(d => ({ ...d, phoneNumber: formatPhoneNumberInput(e.target.value) }))}
                  inputMode="numeric"
                  maxLength={13}
                  placeholder="010-1234-5678"
                />
              </label>
              <label className="reg-info-field">
                <span>직급/부서</span>
                <input
                  value={draft.position ?? ''}
                  onChange={e => setDraft(d => ({ ...d, position: e.target.value }))}
                  placeholder="예: 팀장, 운영자"
                />
              </label>
              {/* 옆 칸은 라벨+입력 2줄 스택이라, 체크박스는 입력칸 줄 높이에 맞춰
                  아래 정렬해야 나란히 보인다(위에 뜨던 위치 이상 수정). */}
              <label
                className="reg-info-field"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: '6px',
                  alignSelf: 'end',
                  minHeight: '44px',
                  cursor: 'pointer',
                }}>
                <input
                  type="checkbox"
                  checked={draft.isPrimary === 'Y'}
                  onChange={e => setDraft(d => ({ ...d, isPrimary: e.target.checked ? 'Y' : 'N' }))}
                />
                <span style={{ fontWeight: 600, color: 'var(--v2-ink-2)' }}>주 담당자로 설정</span>
              </label>
            </div>
          </section>
        </div>
        <footer className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          {editingId != null && (
            <button type="button" className="ghost-button" onClick={resetDraft}>
              수정 취소
            </button>
          )}
          <button type="button" className="primary-button" disabled={isBusy} onClick={handleSave}>
            {isBusy ? '저장 중…' : editingId != null ? '수정 저장' : '추가'}
          </button>
          <button type="button" className="ghost-button" onClick={onClose}>
            닫기
          </button>
        </footer>
      </div>
    </div>
  );
}
