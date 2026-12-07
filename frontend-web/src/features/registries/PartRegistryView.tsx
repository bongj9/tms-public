import { useMemo, useState } from 'react';

import {
  createComponentRecord,
  deleteComponentRecord,
  updateComponentRecord,
} from '../../api';
import { componentConfigs } from '../../config/componentConfigs';
import type { InventoryBundle } from '../../types/inventory';
import type {
  NotifyHandler,
  RefreshOptions,
} from '../../types/uiTypes';
import { matchesSearchAliases } from '../../utils/search';
import { formatRamPartName } from '../../utils/serverParts';

/**
 * 부품 마스터 관리 화면.
 *
 * UX 흐름:
 *   1) 상단 검색창에 파트명/제조사/내부코드 입력 → 매칭되는 등록 부품 카드 노출
 *   2) 검색 결과가 0건이면 같은 자리에 "+ '검색어' 등록" CTA 노출
 *      → 펼침형 폼에 검색어가 자동 prefill 되어 추가 타이핑 없이 등록 가능
 *   3) 직접 등록(검색 없이 새로 만들고 싶을 때)도 "+ 직접 등록" 토글로 진입 가능
 *
 * 이전에는 좌측 빈 등록 폼 + 우측 검색 결과 2-패널 구조였는데, "없는 거 확인 → 복붙" 이중 단계
 * 라는 피드백을 받아 단일 패널 + on-demand 폼으로 정리.
 */
export function PartRegistryView({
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
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('');

  // 등록/수정 폼 상태 — 검색어와 별개로 관리. CTA 또는 카드 "수정" 클릭으로 열림.
  //   * editingPartId === null  → 신규 등록 모드
  //   * editingPartId !== null  → 해당 id 의 부품 수정 모드 (PUT /api/parts/{id})
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPartId, setEditingPartId] = useState<number | null>(null);
  const [formCategory, setFormCategory] = useState<string>('cpu');
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formManufacturer, setFormManufacturer] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [deletingPartId, setDeletingPartId] = useState<number | null>(null);

  const isEditMode = editingPartId !== null;

  const activeCategories = useMemo(
    () => bundle.partCategories.filter(c => !c.deletedAt),
    [bundle.partCategories],
  );

  const allComponentItems = useMemo(() => {
    const labelByCode = new Map(bundle.partCategories.map(c => [c.code, c.label]));
    return Object.values(bundle.catalogs ?? {}).flat().map(item => ({
      ...item,
      categoryLabel: labelByCode.get(item.category) ?? item.category,
    }));
  }, [bundle.catalogs, bundle.partCategories]);

  const knownManufacturers = useMemo(() => {
    const set = new Set<string>();
    allComponentItems.forEach(item => {
      const name = item.manufacturer?.trim();
      if (name) set.add(name);
    });
    return [...set].sort((a, b) => a.localeCompare(b, 'ko'));
  }, [allComponentItems]);

  const partNamePlaceholder = useMemo(() => {
    const config = componentConfigs.find(c => c.key === formCategory);
    const field = config?.fields.find(f => f.key === 'partName');
    return field?.placeholder ?? '부품명';
  }, [formCategory]);

  const filteredItems = useMemo(() => {
    if (!search.trim()) return [];
    return allComponentItems
      .filter(item => !filterCategory || item.category === filterCategory)
      .filter(item =>
        matchesSearchAliases(
          search,
          item.id,
          item.manufacturer,
          item.partName,
          item.partCode,
          item.categoryLabel,
        ),
      )
      .sort((left, right) => right.id - left.id);
  }, [allComponentItems, filterCategory, search]);

  const trimmedSearch = search.trim();
  const showNoResultCta = trimmedSearch.length > 0 && filteredItems.length === 0 && !isFormOpen;

  // CTA 또는 "직접 등록" 토글로 폼을 열 때 검색어를 partName 에 자동 채움 → 복붙 제거.
  // 신규 모드는 editingPartId=null 로 시작한다.
  const openForm = (prefillName: string) => {
    setEditingPartId(null);
    setFormCategory('cpu');
    setFormName(prefillName);
    setFormCode('');
    setFormManufacturer('');
    setIsFormOpen(true);
    setMessage(null);
  };

  // 카드의 "수정" 버튼이 호출. 해당 부품의 모든 필드를 폼에 prefill 한 뒤 폼을 연다.
  const openEditForm = (item: {
    id: number;
    category: string;
    partName: string;
    partCode?: string | null;
    manufacturer?: string | null;
  }) => {
    setEditingPartId(item.id);
    setFormCategory(item.category);
    setFormName(item.partName);
    setFormCode(item.partCode ?? '');
    setFormManufacturer(item.manufacturer ?? '');
    setIsFormOpen(true);
    setMessage(null);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingPartId(null);
    setMessage(null);
  };

  const handleSubmit = async () => {
    setMessage(null);
    if (!formName.trim()) {
      setMessage('파트명을 입력하세요.');
      return;
    }
    if (!formCategory) {
      setMessage('분류를 선택하세요.');
      return;
    }
    try {
      setIsSubmitting(true);
      const payload = {
        id: editingPartId,
        partCode: formCode.trim() || null,
        partName: formName.trim(),
        manufacturer: formManufacturer.trim() || null,
        stockQty: null,
      };
      if (isEditMode && editingPartId !== null) {
        await updateComponentRecord(apiBaseUrl, editingPartId, formCategory, payload);
      } else {
        await createComponentRecord(apiBaseUrl, formCategory, payload);
      }
      const label = componentConfigs.find(c => c.key === formCategory)?.label ?? '부품';
      onNotify(
        isEditMode ? `${label} 수정이 완료되었습니다.` : `${label} 등록이 완료되었습니다.`,
        'success',
      );
      setEditingPartId(null);
      setFormName('');
      setFormCode('');
      setFormManufacturer('');
      setIsFormOpen(false);
      // 방금 등록/수정한 항목이 검색 결과에 자동 노출되도록 검색어 유지.
      await onRefresh({ silent: true });
    } catch (error) {
      const fallback = isEditMode ? '수정 중 오류가 발생했습니다.' : '등록 중 오류가 발생했습니다.';
      const verb = isEditMode ? '수정' : '등록';
      const msg = error instanceof Error ? `${verb} 실패: ${error.message}` : fallback;
      setMessage(msg);
      onNotify(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeletePart = async (partId: number, partName: string) => {
    if (!window.confirm(`'${partName}' 부품을 삭제할까요?`)) return;
    try {
      setDeletingPartId(partId);
      await deleteComponentRecord(apiBaseUrl, partId);
      onNotify('부품이 삭제되었습니다.', 'success');
      await onRefresh({ silent: true });
    } catch (error) {
      const msg = error instanceof Error ? `삭제 실패: ${error.message}` : '부품 삭제 중 오류가 발생했습니다.';
      onNotify(msg, 'error');
    } finally {
      setDeletingPartId(null);
    }
  };

  return (
    <section className="part-registry-single">
      <article className="panel part-registry-panel">
        <div className="panel-heading">
          <div>
            <div className="section-label">Parts Master</div>
            <h3>부품 검색 & 등록</h3>
            <p>먼저 검색해서 이미 등록된 부품인지 확인하고, 없으면 그 자리에서 바로 등록합니다.</p>
          </div>
          <div className="summary-badge">
            {trimmedSearch
              ? `${filteredItems.length}건`
              : !isFormOpen
                ? '검색하거나 + 직접 등록'
                : isEditMode
                  ? '부품 수정 중'
                  : '신규 등록 중'}
          </div>
        </div>

        <div className="part-registry-filter-bar compact-filter-bar">
          <input
            onChange={event => setSearch(event.target.value)}
            placeholder="파트명 / 제조사 / 내부코드 / 분류 검색"
            value={search}
            autoFocus
          />
          <select
            className="select-input"
            onChange={event => setFilterCategory(event.target.value)}
            value={filterCategory}>
            <option value="">전체 분류</option>
            {activeCategories.map(c => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
          {!isFormOpen && (
            <button
              className="ghost-button is-small"
              onClick={() => openForm(trimmedSearch)}
              type="button">
              + 직접 등록
            </button>
          )}
        </div>

        {showNoResultCta && (
          <div className="part-registry-no-result">
            <div className="part-registry-no-result-text">
              <strong>"{trimmedSearch}"</strong> 와(과) 일치하는 부품이 없습니다.
            </div>
            <button
              className="primary-button"
              onClick={() => openForm(trimmedSearch)}
              type="button">
              + "{trimmedSearch}" 신규 등록
            </button>
          </div>
        )}

        {isFormOpen && (
          <div className="part-registry-inline-form">
            <div className="part-registry-inline-form-head">
              <strong>{isEditMode ? `부품 수정 #${editingPartId}` : '새 부품 등록'}</strong>
              <button className="ghost-button is-small" onClick={closeForm} type="button">
                ✕ 닫기
              </button>
            </div>
            <div className="part-registry-form compact-registry-form part-compact-form">
              <label className="field">
                <span>파트명</span>
                <input
                  onChange={event => setFormName(event.target.value)}
                  placeholder={`예: ${partNamePlaceholder}`}
                  value={formName}
                  autoFocus
                />
              </label>
              <label className="field">
                <span>분류</span>
                <select
                  className="select-input"
                  onChange={event => setFormCategory(event.target.value)}
                  value={formCategory}>
                  <option value="">분류 선택</option>
                  {activeCategories.map(c => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>
                  제조사
                  <em className="field-optional">선택</em>
                </span>
                <input
                  list="part-registry-manufacturer-options"
                  onChange={event => setFormManufacturer(event.target.value)}
                  placeholder="예: Samsung"
                  value={formManufacturer}
                />
                <datalist id="part-registry-manufacturer-options">
                  {knownManufacturers.map(name => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <label className="field">
                <span>
                  내부코드
                  <em className="field-optional">선택</em>
                </span>
                <input
                  onChange={event => setFormCode(event.target.value)}
                  placeholder="아직 미정이면 비워두세요"
                  value={formCode}
                />
              </label>
            </div>
            <div className="action-row part-registry-action-row part-registry-submit-row">
              <button
                className="primary-button legacy-save-button"
                disabled={isSubmitting}
                onClick={handleSubmit}
                type="button">
                {isSubmitting
                  ? (isEditMode ? '수정 중...' : '등록 중...')
                  : (isEditMode ? '수정 저장' : '부품 등록')}
              </button>
              {message ? <div className="inline-message">{message}</div> : null}
            </div>
          </div>
        )}

        <div className="part-registry-card-list">
          {trimmedSearch ? (
            filteredItems.length > 0 ? (
              filteredItems.map(item => (
                <div className="part-registry-card" key={`${item.category}-${item.id}`}>
                  <div className="part-registry-card-main">
                    <div className="part-registry-card-title">
                      <strong>
                        {(() => {
                          const displayName = formatRamPartName(item.category, item.partName);
                          return item.manufacturer
                            ? `${item.manufacturer} ${displayName}`
                            : displayName;
                        })()}
                      </strong>
                      <span className={`part-category-chip is-${item.category}`}>{item.categoryLabel}</span>
                    </div>
                    {item.partCode ? (
                      <div className="part-registry-card-meta">
                        <span className="part-registry-code">{item.partCode}</span>
                      </div>
                    ) : null}
                  </div>
                  <span className="part-registry-action-cell">
                    <button
                      className="ghost-button is-small"
                      disabled={deletingPartId === item.id || isSubmitting}
                      onClick={() => openEditForm(item)}
                      type="button">
                      수정
                    </button>
                    <button
                      className="ghost-button is-small system-delete-button"
                      disabled={deletingPartId === item.id}
                      onClick={() => handleDeletePart(item.id, item.partName)}
                      type="button">
                      {deletingPartId === item.id ? '삭제 중...' : '삭제'}
                    </button>
                  </span>
                </div>
              ))
            ) : null
          ) : (
            <div className="part-search-empty">
              파트명을 입력하면 등록된 부품 목록이 표시됩니다.
            </div>
          )}
        </div>
      </article>
    </section>
  );
}
