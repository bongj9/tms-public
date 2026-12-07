import { useEffect, useMemo, useState } from 'react';

import {
  createSpecTemplate,
  deleteSpecTemplate,
  fetchSpecTemplates,
  updateSpecTemplate,
} from '../../api';
import type {
  InventoryBundle,
  PartDto,
  ProductSpecTemplateDto,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';

type DraftPart = {
  partId: number;
  partName: string;
  category: string;
  manufacturer: string | null;
  requiredQty: string;
};

type Draft = {
  id: number | null;
  templateName: string;
  productName: string;
  manufacturerName: string;
  notes: string;
  parts: DraftPart[];
};

const emptyDraft: Draft = {
  id: null,
  templateName: '',
  productName: '',
  manufacturerName: '',
  notes: '',
  parts: [],
};

/**
 * 사양 템플릿(MODEL-1000 같은 고정 BOM) 등록/수정/삭제 화면.
 * 시스템 등록 화면의 [📋 템플릿 불러오기] 가 여기서 만든 데이터를 사용한다.
 */
export function SpecTemplateRegistryView({
  apiBaseUrl,
  bundle,
  onNotify,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  onNotify: NotifyHandler;
}) {
  const [templates, setTemplates] = useState<ProductSpecTemplateDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [partSearch, setPartSearch] = useState('');

  // bundle.catalogs 는 카테고리별 분류라서 평탄화.
  const allParts = useMemo<PartDto[]>(() => {
    return Object.values(bundle.catalogs ?? {}).flat();
  }, [bundle.catalogs]);

  const partsById = useMemo(() => new Map(allParts.map(p => [p.id, p])), [allParts]);

  const reload = async () => {
    setIsLoading(true);
    try {
      const list = await fetchSpecTemplates(apiBaseUrl);
      setTemplates(list);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '사양 템플릿 조회 실패', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBaseUrl]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(t =>
      t.templateName.toLowerCase().includes(q)
      || t.productName.toLowerCase().includes(q)
      || (t.manufacturerName ?? '').toLowerCase().includes(q),
    );
  }, [templates, search]);

  const partSuggestions = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    if (!q) return [];
    const selectedIds = new Set(draft.parts.map(p => p.partId));
    return allParts
      .filter(p => !selectedIds.has(p.id))
      .filter(p =>
        p.partName.toLowerCase().includes(q)
        || (p.manufacturer ?? '').toLowerCase().includes(q)
        || (p.partCode ?? '').toLowerCase().includes(q)
        || p.category.toLowerCase().includes(q),
      )
      .slice(0, 15);
  }, [allParts, partSearch, draft.parts]);

  const openCreate = () => {
    setDraft(emptyDraft);
    setPartSearch('');
    setEditorOpen(true);
  };

  const openEdit = (template: ProductSpecTemplateDto) => {
    setDraft({
      id: template.id,
      templateName: template.templateName,
      productName: template.productName,
      manufacturerName: template.manufacturerName ?? '',
      notes: template.notes ?? '',
      parts: template.parts.map(p => {
        const fallback = partsById.get(p.partId);
        return {
          partId: p.partId,
          partName: p.partName || fallback?.partName || `#${p.partId}`,
          category: p.category || fallback?.category || 'other',
          manufacturer: fallback?.manufacturer ?? null,
          requiredQty: String(p.requiredQty),
        };
      }),
    });
    setPartSearch('');
    setEditorOpen(true);
  };

  const addPart = (part: PartDto) => {
    setDraft(d => ({
      ...d,
      parts: [
        ...d.parts,
        {
          partId: part.id,
          partName: part.partName,
          category: part.category,
          manufacturer: part.manufacturer ?? null,
          requiredQty: '1',
        },
      ],
    }));
    setPartSearch('');
  };

  const updatePartQty = (partId: number, value: string) => {
    setDraft(d => ({
      ...d,
      parts: d.parts.map(p => p.partId === partId ? { ...p, requiredQty: value } : p),
    }));
  };

  const removePart = (partId: number) => {
    setDraft(d => ({ ...d, parts: d.parts.filter(p => p.partId !== partId) }));
  };

  const handleSave = async () => {
    if (!draft.templateName.trim()) {
      onNotify('템플릿 이름을 입력하세요.', 'error');
      return;
    }
    if (!draft.productName.trim()) {
      onNotify('제품명을 입력하세요.', 'error');
      return;
    }
    if (draft.parts.length === 0) {
      onNotify('부품을 1개 이상 선택하세요.', 'error');
      return;
    }
    const payload = {
      templateName: draft.templateName.trim(),
      productName: draft.productName.trim(),
      manufacturerName: draft.manufacturerName.trim() || null,
      notes: draft.notes.trim() || null,
      parts: draft.parts.map(p => ({
        partId: p.partId,
        requiredQty: Math.max(1, Number(p.requiredQty) || 1),
      })),
    };
    setIsSaving(true);
    try {
      if (draft.id != null) {
        await updateSpecTemplate(apiBaseUrl, draft.id, payload);
        onNotify(`'${payload.templateName}' 수정 완료`, 'success');
      } else {
        await createSpecTemplate(apiBaseUrl, payload);
        onNotify(`'${payload.templateName}' 등록 완료`, 'success');
      }
      setEditorOpen(false);
      await reload();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '저장 실패', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (template: ProductSpecTemplateDto) => {
    if (!window.confirm(`'${template.templateName}' 템플릿을 삭제하시겠습니까?`)) return;
    setDeletingId(template.id);
    try {
      await deleteSpecTemplate(apiBaseUrl, template.id);
      onNotify(`'${template.templateName}' 삭제 완료`, 'success');
      await reload();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '삭제 실패', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="customer-registry-view">
      <div className="customer-registry-toolbar">
        <div className="customer-registry-toolbar-title">
          <h2>사양 템플릿</h2>
          <span className="customer-registry-count">
            {isLoading ? '불러오는 중…' : `${filteredTemplates.length}건`}
          </span>
        </div>
        <input
          className="text-input customer-registry-search"
          onChange={e => setSearch(e.target.value)}
          placeholder="템플릿명·제품명·제조사 검색"
          value={search}
        />
        <button className="primary-button" onClick={openCreate} type="button">
          + 신규 템플릿
        </button>
      </div>

      <div className="customer-registry-table-wrap">
        <table className="customer-registry-table">
          <thead>
            <tr>
              <th>템플릿명</th>
              <th>제품명</th>
              <th>제조사</th>
              <th className="is-center">부품</th>
              <th>수정일</th>
              <th className="is-right">관리</th>
            </tr>
          </thead>
          <tbody>
            {filteredTemplates.length === 0 ? (
              <tr>
                <td className="customer-registry-empty" colSpan={6}>
                  {isLoading
                    ? '불러오는 중입니다.'
                    : templates.length === 0
                      ? '등록된 사양 템플릿이 없습니다. [+ 신규 템플릿] 또는 시스템 등록 화면의 [💾 템플릿으로 저장] 으로 추가하세요.'
                      : '검색 결과가 없습니다.'}
                </td>
              </tr>
            ) : (
              filteredTemplates.map(template => (
                <tr
                  className="customer-registry-row"
                  key={template.id}
                  onClick={() => openEdit(template)}>
                  <td><strong>{template.templateName}</strong></td>
                  <td>{template.productName}</td>
                  <td>{template.manufacturerName ?? '-'}</td>
                  <td className="is-center">{template.parts.length}개</td>
                  <td>{template.updatedAt?.slice(0, 10) ?? '-'}</td>
                  <td className="is-right" onClick={e => e.stopPropagation()}>
                    <button
                      className="ghost-button is-small system-delete-button"
                      disabled={deletingId === template.id}
                      onClick={() => void handleDelete(template)}
                      type="button">
                      {deletingId === template.id ? '삭제 중…' : '삭제'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editorOpen && (
        <div
          className="customer-modal-backdrop"
          onClick={() => !isSaving && setEditorOpen(false)}
          role="presentation">
          <div
            className="customer-modal-card spec-template-editor-modal"
            onClick={e => e.stopPropagation()}
            role="dialog">
            <header className="customer-modal-header">
              <div>
                <span className="customer-modal-eyebrow">
                  {draft.id != null ? '사양 템플릿 수정' : '신규 사양 템플릿'}
                </span>
                <h2>{draft.id != null ? draft.templateName : '새 템플릿'}</h2>
              </div>
              <button
                className="customer-modal-close"
                onClick={() => setEditorOpen(false)}
                type="button"
                aria-label="닫기">
                ✕
              </button>
            </header>

            <section className="customer-modal-body">
              <div className="customer-modal-field-grid">
                <label className="customer-modal-field is-required">
                  <span>템플릿 이름 <em>*</em></span>
                  <input
                    onChange={e => setDraft(d => ({ ...d, templateName: e.target.value }))}
                    placeholder="예: MODEL-1000 표준 사양"
                    value={draft.templateName}
                  />
                </label>
                <label className="customer-modal-field is-required">
                  <span>제품명 <em>*</em></span>
                  <input
                    onChange={e => setDraft(d => ({ ...d, productName: e.target.value }))}
                    placeholder="예: MODEL-1000"
                    value={draft.productName}
                  />
                </label>
                <label className="customer-modal-field">
                  <span>제조사</span>
                  <input
                    onChange={e => setDraft(d => ({ ...d, manufacturerName: e.target.value }))}
                    placeholder="예: TERATEC"
                    value={draft.manufacturerName}
                  />
                </label>
                <label className="customer-modal-field customer-modal-col2">
                  <span>메모</span>
                  <textarea
                    onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))}
                    placeholder="이 템플릿에 대한 설명·주의사항"
                    rows={2}
                    value={draft.notes}
                  />
                </label>
              </div>

              <div className="spec-template-parts-section">
                <div className="spec-template-parts-head">
                  <strong>부품 구성 (BOM)</strong>
                  <span>{draft.parts.length}개</span>
                </div>

                <div className="spec-template-parts-search">
                  <input
                    className="text-input"
                    onChange={e => setPartSearch(e.target.value)}
                    placeholder="부품명·제조사·카테고리 검색 후 클릭하여 추가"
                    value={partSearch}
                  />
                  {partSuggestions.length > 0 && (
                    <ul className="spec-template-parts-suggestions">
                      {partSuggestions.map(part => (
                        <li key={part.id} onClick={() => addPart(part)}>
                          <strong>{part.partName}</strong>
                          <span>
                            [{part.category}]
                            {part.manufacturer ? ` · ${part.manufacturer}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {draft.parts.length === 0 ? (
                  <div className="customer-modal-sites-empty">
                    선택된 부품이 없습니다. 위 검색창에서 부품을 찾아 추가하세요.
                  </div>
                ) : (
                  <ul className="spec-template-parts-list">
                    {draft.parts.map(part => (
                      <li className="spec-template-parts-row" key={part.partId}>
                        <div className="spec-template-parts-info">
                          <strong>{part.partName}</strong>
                          <span>
                            [{part.category}]
                            {part.manufacturer ? ` · ${part.manufacturer}` : ''}
                          </span>
                        </div>
                        <div className="spec-template-parts-controls">
                          <label className="spec-template-qty-label">
                            <span>수량</span>
                            <input
                              className="text-input spec-template-qty-input"
                              min="1"
                              onChange={e => updatePartQty(part.partId, e.target.value)}
                              type="number"
                              value={part.requiredQty}
                            />
                          </label>
                          <button
                            className="ghost-button is-small system-delete-button"
                            onClick={() => removePart(part.partId)}
                            type="button">
                            제거
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <footer className="customer-modal-footer">
              <span />
              <div className="customer-modal-footer-right">
                <button
                  className="ghost-button"
                  disabled={isSaving}
                  onClick={() => setEditorOpen(false)}
                  type="button">
                  취소
                </button>
                <button
                  className="primary-button"
                  disabled={isSaving || !draft.templateName.trim() || !draft.productName.trim() || draft.parts.length === 0}
                  onClick={() => void handleSave()}
                  type="button">
                  {isSaving ? '저장 중…' : draft.id != null ? '수정 저장' : '등록'}
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
