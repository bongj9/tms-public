import { useMemo, useState } from 'react';

import { createAppUser, deleteAppUser, updateAppUser } from '../../api';
import type { AppUserDto, InventoryBundle } from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';
import { matchesSearchAliases } from '../../utils/search';
import { JOB_TITLES } from '../../utils/permissions';

export function UserRegistryView({
  apiBaseUrl,
  bundle,
  onRefresh,
  onNotify,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  onRefresh: (options?: RefreshOptions) => Promise<InventoryBundle>;
  onNotify: NotifyHandler;
}) {
  const [userForm, setUserForm] = useState<AppUserDto>({
    loginId: '',
    password: '',
    userName: '',
    jobTitle: '',
    role: 'SALES',
    initialCode: '',
    status: 'ACTIVE',
  });
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 등록 폼은 [+ 신규 등록]을 눌렀을 때만 펼친다 — 평소엔 사용자 목록이 화면의 주인공.
  const [showForm, setShowForm] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<number | null>(null);

  // 수정 모달 — 이름·직급·역할·이니셜·상태·비밀번호 한 화면에서 편집.
  // 비밀번호 필드는 빈 값이면 백엔드(AppUserService)가 기존 해시를 유지한다.
  const [editingUser, setEditingUser] = useState<AppUserDto | null>(null);
  const [editDraft, setEditDraft] = useState<AppUserDto | null>(null);
  const [editPasswordRaw, setEditPasswordRaw] = useState('');
  const [isEditSaving, setIsEditSaving] = useState(false);

  const filteredUsers = useMemo(() => {
    const normalized = search.trim();
    return bundle.users
      .filter(user =>
        !normalized
          ? true
          : matchesSearchAliases(
              normalized,
              user.id,
              user.loginId,
              user.userName,
              user.jobTitle,
              user.initialCode,
              user.role,
            ),
      )
      .sort((left, right) => Number(right.id ?? 0) - Number(left.id ?? 0));
  }, [bundle.users, search]);

  const handleSubmit = async () => {
    if (!userForm.loginId.trim() || !userForm.userName.trim() || !userForm.password?.trim()) {
      const nextMessage = '아이디, 비밀번호, 이름은 필수입니다.';
      setMessage(nextMessage);
      onNotify(nextMessage, 'error');
      return;
    }

    try {
      setIsSubmitting(true);
      await createAppUser(apiBaseUrl, userForm);
      setMessage('사용자 등록이 완료되었습니다.');
      setUserForm({
        loginId: '',
        password: '',
        userName: '',
        jobTitle: '',
        role: 'SALES',
        initialCode: '',
        status: 'ACTIVE',
      });
      await onRefresh({ silent: true, tab: 'user_registry' });
      onNotify('사용자가 등록되었습니다.', 'success');
      setShowForm(false);
    } catch (error) {
      const nextMessage =
        error instanceof Error ? `사용자 등록 실패: ${error.message}` : '사용자 등록 중 오류가 발생했습니다.';
      setMessage(nextMessage);
      onNotify(nextMessage, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (user: AppUserDto) => {
    if (!user.id) {
      return;
    }

    const nextStatus = user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await updateAppUser(apiBaseUrl, user.id, {
        ...user,
        password: null,
        status: nextStatus,
      });
      await onRefresh({ silent: true, tab: 'user_registry' });
      onNotify(`계정 상태를 ${nextStatus === 'ACTIVE' ? '활성' : '비활성'}으로 변경했습니다.`, 'success');
    } catch (error) {
      onNotify(
        error instanceof Error ? `상태 변경 실패: ${error.message}` : '상태 변경 중 오류가 발생했습니다.',
        'error',
      );
    }
  };

  const handleDelete = async (user: AppUserDto) => {
    if (!user.id) {
      return;
    }
    if (!window.confirm(`${user.userName} 계정을 삭제할까요?`)) {
      return;
    }

    try {
      setDeletingUserId(user.id);
      await deleteAppUser(apiBaseUrl, user.id);
      await onRefresh({ silent: true, tab: 'user_registry' });
      onNotify('사용자 계정이 삭제되었습니다.', 'success');
    } catch (error) {
      onNotify(
        error instanceof Error ? `삭제 실패: ${error.message}` : '사용자 삭제 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setDeletingUserId(null);
    }
  };

  const openEdit = (user: AppUserDto) => {
    setEditingUser(user);
    setEditDraft({ ...user, password: '' });
    setEditPasswordRaw('');
  };

  const closeEdit = () => {
    setEditingUser(null);
    setEditDraft(null);
    setEditPasswordRaw('');
  };

  const handleSaveEdit = async () => {
    if (!editingUser?.id || !editDraft) return;
    if (!editDraft.userName.trim()) {
      onNotify('이름은 필수입니다.', 'error');
      return;
    }
    setIsEditSaving(true);
    try {
      await updateAppUser(apiBaseUrl, editingUser.id, {
        ...editDraft,
        userName: editDraft.userName.trim(),
        jobTitle: editDraft.jobTitle?.trim() ?? '',
        initialCode: editDraft.initialCode?.trim() ?? '',
        // 입력했을 때만 비번 갱신. 빈 문자열이면 백엔드가 기존 해시 유지.
        password: editPasswordRaw.trim() ? editPasswordRaw.trim() : null,
      });
      await onRefresh({ silent: true, tab: 'user_registry' });
      onNotify(
        `${editDraft.userName} 계정 수정 완료${editPasswordRaw.trim() ? ' (비밀번호 변경됨)' : ''}`,
        'success',
      );
      closeEdit();
    } catch (error) {
      onNotify(
        error instanceof Error ? `수정 실패: ${error.message}` : '사용자 수정 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsEditSaving(false);
    }
  };

  return (
    <section className="part-registry-layout">
      {showForm ? (
      <article className="panel user-registry-panel">
        <div className="panel-heading">
          <div>
            <h3>사용자 등록</h3>
            <p>시스템 접근 계정과 권한을 등록합니다.</p>
          </div>
          <div className="summary-badge">관리자 전용</div>
        </div>

        <div className="part-registry-form user-registry-form">
          <label className="field">
            <span>아이디</span>
            <input
              onChange={event => setUserForm(current => ({ ...current, loginId: event.target.value }))}
              value={userForm.loginId}
            />
          </label>
          <label className="field">
            <span>비밀번호</span>
            <input
              onChange={event => setUserForm(current => ({ ...current, password: event.target.value }))}
              type="password"
              value={userForm.password ?? ''}
            />
          </label>
          <label className="field">
            <span>이름</span>
            <input
              onChange={event => setUserForm(current => ({ ...current, userName: event.target.value }))}
              value={userForm.userName}
            />
          </label>
          <label className="field">
            <span>직급</span>
            <select
              className="select-input"
              onChange={event => setUserForm(current => ({ ...current, jobTitle: event.target.value }))}
              value={userForm.jobTitle ?? ''}
            >
              <option value="">선택 안 함</option>
              {JOB_TITLES.map(title => (
                <option key={title} value={title}>{title}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>부서</span>
            <select
              className="select-input"
              onChange={event =>
                setUserForm(current => ({
                  ...current,
                  role: event.target.value as AppUserDto['role'],
                }))
              }
              value={userForm.role ?? 'SALES'}>
              <option value="ADMIN">ADMIN</option>
              <option value="SALES">SALES</option>
              <option value="ENGINEER">ENGINEER</option>
              <option value="PRODUCTION">생산팀</option>
            </select>
          </label>
          <label className="field">
            <span>이니셜</span>
            <input
              onChange={event => setUserForm(current => ({ ...current, initialCode: event.target.value }))}
              value={userForm.initialCode ?? ''}
            />
          </label>
        </div>

        <div className="action-row part-registry-action-row user-registry-submit-row">
          <button
            className="primary-button legacy-save-button"
            disabled={isSubmitting}
            onClick={handleSubmit}
            type="button">
            {isSubmitting ? '등록 중...' : '사용자 등록'}
          </button>
          <button
            className="ghost-button"
            disabled={isSubmitting}
            onClick={() => {
              setShowForm(false);
              setMessage(null);
            }}
            type="button">
            취소
          </button>
          {message ? <div className="inline-message">{message}</div> : null}
        </div>
      </article>
      ) : null}

      <article className="panel user-registry-panel">
        <div className="panel-heading">
          <div>
            <h3>등록된 사용자</h3>
            <p>이름, 아이디, 역할 기준으로 계정을 찾고 상태를 관리합니다.</p>
          </div>
          <div className="panel-heading-actions">
            {!showForm ? (
              <button
                className="primary-button is-small"
                onClick={() => setShowForm(true)}
                type="button">
                + 신규 등록
              </button>
            ) : null}
            <div className="summary-badge">{filteredUsers.length}명</div>
          </div>
        </div>
        <div className="part-registry-filter-bar">
          <input
            onChange={event => setSearch(event.target.value)}
            placeholder="이름, 아이디, 역할, 이니셜 검색"
            value={search}
          />
        </div>
        <div className="user-registry-list" aria-label="등록된 사용자 목록">
          {filteredUsers.map(user => (
            <div className="user-registry-card" key={user.id ?? user.loginId}>
              <div className="user-registry-card-main">
                <div className="user-registry-card-title">
                  <strong>{user.userName}</strong>
                  <span>{user.loginId}</span>
                </div>
                <div className="user-registry-card-meta">
                  <span>#{user.id ?? '-'}</span>
                  <span>{user.jobTitle || '직급 미입력'}</span>
                  <span>{user.initialCode || '이니셜 미입력'}</span>
                </div>
              </div>
              <div className="user-registry-badges">
                <span className="user-role-badge">{user.role ?? '-'}</span>
                <span className={`user-status-badge ${user.status === 'ACTIVE' ? 'is-active' : 'is-inactive'}`}>
                  {user.status === 'ACTIVE' ? '활성' : '비활성'}
                </span>
              </div>
              <span className="user-registry-actions">
                <button
                  className="ghost-button is-small"
                  onClick={() => openEdit(user)}
                  type="button">
                  수정
                </button>
                <button
                  className="ghost-button is-small"
                  onClick={() => void handleToggleStatus(user)}
                  type="button">
                  {user.status === 'ACTIVE' ? '비활성' : '활성'}
                </button>
                <button
                  className="ghost-button is-small system-delete-button"
                  disabled={deletingUserId === user.id}
                  onClick={() => void handleDelete(user)}
                  type="button">
                  {deletingUserId === user.id ? '삭제 중...' : '삭제'}
                </button>
              </span>
            </div>
          ))}
          {filteredUsers.length === 0 ? (
            <div className="part-search-empty">등록된 사용자가 없습니다.</div>
          ) : null}
        </div>
      </article>

      {editingUser && editDraft && (
        <div
          className="customer-modal-backdrop"
          onClick={() => !isEditSaving && closeEdit()}
          role="presentation">
          <div
            className="customer-modal-card user-edit-modal"
            onClick={e => e.stopPropagation()}
            role="dialog">
            <header className="customer-modal-header">
              <div>
                <span className="customer-modal-eyebrow">사용자 수정</span>
                <h2>{editingUser.userName}<small> · {editingUser.loginId}</small></h2>
              </div>
              <button
                className="customer-modal-close"
                onClick={closeEdit}
                type="button"
                aria-label="닫기">
                ✕
              </button>
            </header>

            <section className="customer-modal-body">
              <div className="customer-modal-field-grid">
                <label className="customer-modal-field">
                  <span>아이디 (변경 불가)</span>
                  <input disabled value={editDraft.loginId} />
                </label>
                <label className="customer-modal-field is-required">
                  <span>이름 <em>*</em></span>
                  <input
                    onChange={e => setEditDraft(d => d ? { ...d, userName: e.target.value } : d)}
                    value={editDraft.userName}
                  />
                </label>
                <label className="customer-modal-field">
                  <span>직급</span>
                  <select
                    className="select-input"
                    onChange={e => setEditDraft(d => d ? { ...d, jobTitle: e.target.value } : d)}
                    value={editDraft.jobTitle ?? ''}
                  >
                    <option value="">선택 안 함</option>
                    {JOB_TITLES.map(title => (
                      <option key={title} value={title}>{title}</option>
                    ))}
                    {/* 기존 값이 8개 목록에 없는 legacy(오타 등)면 그 값을 보존해 노출 — 무심코 비워지지 않게. */}
                    {editDraft.jobTitle && !JOB_TITLES.includes(editDraft.jobTitle as (typeof JOB_TITLES)[number]) ? (
                      <option value={editDraft.jobTitle}>{editDraft.jobTitle} (미표준)</option>
                    ) : null}
                  </select>
                </label>
                <label className="customer-modal-field">
                  <span>역할</span>
                  <select
                    className="select-input"
                    onChange={e => setEditDraft(d => d ? { ...d, role: e.target.value as AppUserDto['role'] } : d)}
                    value={editDraft.role ?? 'SALES'}>
                    <option value="ADMIN">ADMIN</option>
                    <option value="SALES">SALES</option>
                    <option value="ENGINEER">ENGINEER</option>
                    <option value="PRODUCTION">생산팀</option>
                  </select>
                </label>
                <label className="customer-modal-field">
                  <span>이니셜</span>
                  <input
                    onChange={e => setEditDraft(d => d ? { ...d, initialCode: e.target.value } : d)}
                    placeholder="예: HGD"
                    value={editDraft.initialCode ?? ''}
                  />
                </label>
                <label className="customer-modal-field">
                  <span>계정 상태</span>
                  <select
                    className="select-input"
                    onChange={e => setEditDraft(d => d ? { ...d, status: e.target.value as AppUserDto['status'] } : d)}
                    value={editDraft.status ?? 'ACTIVE'}>
                    <option value="ACTIVE">활성</option>
                    <option value="INACTIVE">비활성</option>
                  </select>
                </label>
                <label className="customer-modal-field customer-modal-col2">
                  <span>새 비밀번호 (변경 시에만 입력)</span>
                  <input
                    autoComplete="new-password"
                    onChange={e => setEditPasswordRaw(e.target.value)}
                    placeholder="비워두면 기존 비밀번호 유지"
                    type="password"
                    value={editPasswordRaw}
                  />
                </label>
              </div>
              <p className="user-edit-hint">
                ※ 아이디는 로그인 식별자라 변경할 수 없습니다. 비밀번호는 입력했을 때만 갱신됩니다.
              </p>
            </section>

            <footer className="customer-modal-footer">
              <span />
              <div className="customer-modal-footer-right">
                <button
                  className="ghost-button"
                  disabled={isEditSaving}
                  onClick={closeEdit}
                  type="button">
                  취소
                </button>
                <button
                  className="primary-button"
                  disabled={isEditSaving || !editDraft.userName.trim()}
                  onClick={() => void handleSaveEdit()}
                  type="button">
                  {isEditSaving ? '저장 중…' : '수정 저장'}
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
    </section>
  );
}
