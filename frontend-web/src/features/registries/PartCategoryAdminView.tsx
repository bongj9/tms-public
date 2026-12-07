import { useEffect, useMemo, useRef, useState } from 'react';

import {
  createPartCategory,
  deletePartCategory,
  reorderPartCategories,
  restorePartCategory,
  updatePartCategory,
} from '../../api';
import type { AppUserDto, InventoryBundle, PartCategoryDefDto } from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';

const COLOR_TOKEN_HINTS = [
  'platform', 'cpu', 'ram', 'ssd', 'hdd', 'odd',
  'raid', 'nic', 'gbic', 'mcp', 'riser', 'cable', 'psu',
  'gpu', 'npu', 'sw', 'other',
];

// 라벨에서 code 자동 생성. ASCII 단어가 있으면 그걸 슬러그로, 한글뿐이면 익명 키(cat_xxx).
function deriveCode(label: string): string {
  const ascii = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (ascii && /^[a-z]/.test(ascii)) return ascii;
  return `cat_${Date.now().toString(36)}`;
}

type EditForm = { label: string; colorToken: string };

export function PartCategoryAdminView({
  apiBaseUrl,
  bundle,
  onRefresh,
  onNotify,
  currentUser,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  onRefresh: (options?: RefreshOptions) => Promise<InventoryBundle>;
  onNotify: NotifyHandler;
  currentUser: AppUserDto | null;
}) {
  // 삭제는 백엔드가 ADMIN·PRODUCTION 만 허용 — UI 정합상 버튼도 같은 조건에서만 노출.
  const canDelete = currentUser?.role === 'ADMIN' || currentUser?.role === 'PRODUCTION';
  // 정렬 카드 strip 의 로컬 순서 — 드래그 드롭으로 즉시 갱신, 일정 시간 후 백엔드 저장.
  const [order, setOrder] = useState<PartCategoryDefDto[]>([]);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);

  const [newLabel, setNewLabel] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ label: '', colorToken: '' });
  const [isBusy, setIsBusy] = useState(false);

  // 번들이 바뀌면 (서버 새로고침 등) 로컬 순서도 동기화.
  useEffect(() => {
    const sorted = [...bundle.partCategories].sort(
      (a, b) => a.displayOrder - b.displayOrder || a.id - b.id,
    );
    setOrder(sorted);
  }, [bundle.partCategories]);

  const visible = useMemo(
    () => showDeleted ? order : order.filter(c => !c.deletedAt),
    [order, showDeleted],
  );
  const activeCount = order.filter(c => !c.deletedAt).length;
  const deletedCount = order.length - activeCount;

  // 드래그-드롭 — 카드를 잡아 다른 카드 위에 떨어뜨리면 그 자리로 삽입.
  const persistOrderTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleOrderSave = (next: PartCategoryDefDto[]) => {
    if (persistOrderTimer.current) clearTimeout(persistOrderTimer.current);
    persistOrderTimer.current = setTimeout(async () => {
      try {
        await reorderPartCategories(apiBaseUrl, next.map(c => c.id));
        await onRefresh({ silent: true });
        onNotify('카테고리 순서가 저장되었습니다.', 'success');
      } catch (err) {
        onNotify(err instanceof Error ? `순서 저장 실패: ${err.message}` : '순서 저장 실패', 'error');
      }
    }, 350);
  };

  const handleDragStart = (id: number) => () => setDraggingId(id);
  const handleDragOver = (id: number) => (event: React.DragEvent) => {
    event.preventDefault();
    if (draggingId == null || draggingId === id) return;
    setOverId(id);
  };
  const handleDrop = (targetId: number) => (event: React.DragEvent) => {
    event.preventDefault();
    if (draggingId == null || draggingId === targetId) {
      setDraggingId(null); setOverId(null);
      return;
    }
    const next = [...order];
    const fromIdx = next.findIndex(c => c.id === draggingId);
    const toIdx = next.findIndex(c => c.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setOrder(next);
    setDraggingId(null);
    setOverId(null);
    scheduleOrderSave(next);
  };
  const handleDragEnd = () => { setDraggingId(null); setOverId(null); };

  // 카테고리 추가 — 이름만. code 는 자동 생성.
  const handleCreate = async () => {
    const label = newLabel.trim();
    if (!label) {
      onNotify('카테고리 이름을 입력하세요.', 'error');
      return;
    }
    const existingLabel = order.find(c => c.label === label && !c.deletedAt);
    if (existingLabel) {
      onNotify('같은 이름의 카테고리가 이미 있습니다.', 'error');
      return;
    }
    try {
      setIsBusy(true);
      const baseCode = deriveCode(label);
      // code 충돌 회피 — 자동 키가 우연히 겹치면 suffix.
      let code = baseCode;
      let i = 2;
      while (order.some(c => c.code === code)) {
        code = `${baseCode}_${i++}`;
      }
      await createPartCategory(apiBaseUrl, {
        code,
        label,
        displayOrder: activeCount, // 활성 카테고리 맨 끝.
        colorToken: null,
        cableSubtype: false,
      });
      setNewLabel('');
      await onRefresh({ silent: true });
      onNotify(`'${label}' 카테고리가 추가되었습니다.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '카테고리 추가 실패', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const beginEdit = (row: PartCategoryDefDto) => {
    setEditingId(row.id);
    setEditForm({ label: row.label, colorToken: row.colorToken ?? '' });
  };
  const cancelEdit = () => setEditingId(null);

  const handleSaveEdit = async (row: PartCategoryDefDto) => {
    const label = editForm.label.trim();
    if (!label) {
      onNotify('카테고리 이름을 입력하세요.', 'error');
      return;
    }
    try {
      setIsBusy(true);
      await updatePartCategory(apiBaseUrl, row.id, {
        code: row.code,
        label,
        displayOrder: row.displayOrder,
        colorToken: editForm.colorToken.trim() || null,
        cableSubtype: row.cableSubtype,
      });
      cancelEdit();
      await onRefresh({ silent: true });
      onNotify('카테고리가 수정되었습니다.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '수정 실패', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async (row: PartCategoryDefDto) => {
    if (!window.confirm(`'${row.label}' 카테고리를 비활성화할까요?\n(등록된 부품/BOM 데이터는 보존됩니다)`)) {
      return;
    }
    try {
      setIsBusy(true);
      await deletePartCategory(apiBaseUrl, row.id);
      await onRefresh({ silent: true });
      onNotify(`'${row.label}' 카테고리가 비활성화되었습니다.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '비활성화 실패', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRestore = async (row: PartCategoryDefDto) => {
    try {
      setIsBusy(true);
      await restorePartCategory(apiBaseUrl, row.id);
      await onRefresh({ silent: true });
      onNotify(`'${row.label}' 카테고리가 복구되었습니다.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '복구 실패', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="cat-admin-layout">
      <article className="panel cat-admin-panel">
        <div className="panel-heading">
          <div>
            <h3>카테고리 추가</h3>
            <p>부품을 분류하는 새 카테고리를 만듭니다. 이름만 입력하면 끝.</p>
          </div>
          <div className="summary-badge">활성 {activeCount}건</div>
        </div>

        <div className="cat-admin-add">
          <input
            className="cat-admin-add-input"
            onChange={e => setNewLabel(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
            placeholder="예: AI 가속기"
            value={newLabel}
          />
          <button
            className="primary-button"
            disabled={isBusy || !newLabel.trim()}
            onClick={handleCreate}
            type="button">
            {isBusy ? '추가 중...' : '카테고리 추가'}
          </button>
        </div>
      </article>

      <article className="panel cat-admin-panel">
        <div className="panel-heading">
          <div>
            <div className="section-label">Order & Manage</div>
            <h3>카테고리 정렬</h3>
            <p>카드를 끌어서 순서를 바꿔주세요. 셀렉트박스 표시 순서가 그대로 반영됩니다. 카드를 클릭하면 이름·색상을 수정할 수 있어요.</p>
          </div>
          <button
            className={`cat-admin-toggle-pill ${showDeleted ? 'is-on' : ''}`}
            onClick={() => setShowDeleted(v => !v)}
            type="button">
            {showDeleted ? `전체 (${order.length})` : `활성만 (${activeCount})`}
            {deletedCount > 0 && !showDeleted ? <em>+{deletedCount} 비활성</em> : null}
          </button>
        </div>

        <datalist id="part-category-color-tokens">
          {COLOR_TOKEN_HINTS.map(token => <option key={token} value={token} />)}
        </datalist>

        <div className="cat-admin-strip" onDragEnd={handleDragEnd}>
          {visible.length === 0 ? (
            <div className="cat-admin-empty">카테고리가 없습니다.</div>
          ) : visible.map(row => {
            const isEditing = editingId === row.id;
            const isDragging = draggingId === row.id;
            const isHover = overId === row.id && draggingId !== null && draggingId !== row.id;
            const cardClass = [
              'cat-admin-card',
              row.deletedAt ? 'is-deleted' : '',
              isDragging ? 'is-dragging' : '',
              isHover ? 'is-drop-target' : '',
              isEditing ? 'is-editing' : '',
            ].filter(Boolean).join(' ');
            return (
              <div
                className={cardClass}
                draggable={!isEditing && !row.deletedAt}
                key={row.id}
                onDragOver={handleDragOver(row.id)}
                onDragStart={handleDragStart(row.id)}
                onDrop={handleDrop(row.id)}>
                <div className="cat-admin-card-grip" aria-hidden>⋮⋮</div>

                {isEditing ? (
                  <div className="cat-admin-card-edit">
                    <label className="cat-admin-field">
                      <span className="cat-admin-field-label">이름</span>
                      <input
                        autoFocus
                        onChange={e => setEditForm(f => ({ ...f, label: e.target.value }))}
                        value={editForm.label}
                      />
                    </label>
                    <label className="cat-admin-field">
                      <span className="cat-admin-field-label">색상</span>
                      <div className="cat-admin-color-row">
                        <input
                          list="part-category-color-tokens"
                          onChange={e => setEditForm(f => ({ ...f, colorToken: e.target.value }))}
                          placeholder="없음 = 회색"
                          value={editForm.colorToken}
                        />
                        <span className={`part-category-chip is-${editForm.colorToken || 'other'}`}>
                          {editForm.colorToken || '미선택'}
                        </span>
                      </div>
                    </label>
                    <div className="cat-admin-card-edit-actions">
                      <button
                        className="primary-button is-small"
                        disabled={isBusy}
                        onClick={() => handleSaveEdit(row)}
                        type="button">
                        저장
                      </button>
                      <button className="ghost-button is-small" onClick={cancelEdit} type="button">
                        취소
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <span className={`part-category-chip is-${row.colorToken ?? 'other'}`}>
                      {row.label}
                    </span>
                    {row.deletedAt ? <span className="cat-admin-tag is-warn">비활성</span> : null}
                    <div className="cat-admin-card-actions">
                      {row.deletedAt ? (
                        <button
                          className="ghost-button is-xsmall"
                          disabled={isBusy}
                          onClick={() => handleRestore(row)}
                          type="button">
                          복구
                        </button>
                      ) : (
                        <>
                          <button
                            className="ghost-button is-xsmall"
                            onClick={() => beginEdit(row)}
                            type="button">
                            수정
                          </button>
                          {canDelete ? (
                            <button
                              className="ghost-button is-xsmall system-delete-button"
                              disabled={isBusy}
                              onClick={() => handleDelete(row)}
                              type="button">
                              삭제
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </article>
    </section>
  );
}
