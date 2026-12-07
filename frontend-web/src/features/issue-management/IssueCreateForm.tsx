import React, { useCallback, useState } from 'react';

import { createIssueRequest, uploadIssueRequestAttachment } from '../../api';
import { suggestProducts } from '../../api/productQueryApi';
import { useAutocomplete } from '../../hooks/useAutocomplete';
import { useFloatingDrag } from '../../hooks/useFloatingDrag';
import type {
  IssueCategory,
  IssueRequestDto,
  ProductSuggestionDto,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { ISSUE_CATEGORY_LABEL } from './issueListShared';
import { ATTACHMENT_ACCEPT, ATTACHMENT_HINT } from '../as-management/attachmentKind';

// 단순화된 이슈 등록 폼 — 제목/분류/이슈 내용/첨부 파일 + 서버 연결만.
// 담당자(처리/추가/영업/현장/고객사) 입력은 제거: 작성자는 백엔드가 로그인 사용자로 자동 세팅.
export type IssueFormState = {
  productId: number | null;
  // '제품 모름' 모드. true 면 productId 대신 freeProductInfo 자유 입력으로 등록.
  productUnknown: boolean;
  freeProductInfo: string;
  // 화면 라벨 '제목'. 실제 필드는 issueSummary.
  issueSummary: string;
  // 이슈 분류. '' = 미지정.
  category: IssueCategory | '';
  // 화면 라벨 '이슈 내용'. 실제 필드는 workReport(여러 줄).
  workReport: string;
  // 등록일(YYYY-MM-DD). 기본값=오늘, 사용자가 바꿀 수 있다.
  issueDate: string;
  // TimeTree 출장 보고→이슈 접수 시 원본 일정 uuid. prefill 로만 주입, 폼 UI 없음. 기본 null.
  timetreeEventUuid?: string | null;
};

// 오늘 날짜를 'YYYY-MM-DD' 로(로컬 타임존 기준).
function todayDateInput() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

const INITIAL_FORM: IssueFormState = {
  productId: null,
  productUnknown: false,
  freeProductInfo: '',
  issueSummary: '',
  category: '',
  workReport: '',
  issueDate: todayDateInput(),
  timetreeEventUuid: null,
};

/**
 * 이슈 등록 폼 — 드래그 가능 + 배경 블러/딤 없는 플로팅 카드.
 * IssueDetailPanel(as-detail-floating) / GroupDetailModal(group-detail-floating) 과 동일 계열.
 */
export function IssueCreateForm({
  apiBaseUrl,
  onNotify,
  onClose,
  onCreated,
  initialValues,
  initialProductLabel,
  zIndex = 90,
}: {
  apiBaseUrl: string;
  onNotify: NotifyHandler;
  onClose: () => void;
  // 등록 성공 후 부모가 목록을 재조회하도록 위임.
  onCreated: (created: IssueRequestDto) => void;
  // 외부(내 일정→이슈 접수)에서 폼을 미리 채워 열 때의 시드값. 마운트 시 1회 반영.
  initialValues?: Partial<IssueFormState>;
  // productId 를 미리 채울 때 제품 검색칸에 보여줄 이름(납품 상세 SN 행에서 열 때).
  initialProductLabel?: string;
  // 다른 모달 위에서 열 때 쌓임 순서.
  zIndex?: number;
}) {
  const [form, setForm] = useState<IssueFormState>(() => ({ ...INITIAL_FORM, ...initialValues }));
  const [productSearchQuery, setProductSearchQuery] = useState(initialProductLabel ?? '');
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // 헤더를 잡고 옮기는 드래그 — 블러/딤 없이 떠 있는 카드.
  const { cardRef, pos, startDrag } = useFloatingDrag({ defaultWidth: 672 });

  const productSuggestFetcher = useCallback(
    (q: string, signal: AbortSignal) =>
      suggestProducts(apiBaseUrl, q, 10, signal).then(items =>
        items.filter(s => s.type === 'PRODUCT' || s.type === 'LABEL'),
      ),
    [apiBaseUrl],
  );
  const handleSuggestError = useCallback(
    (e: unknown) => onNotify(e instanceof Error ? `제품 검색 실패: ${e.message}` : '제품 검색 실패', 'error'),
    [onNotify],
  );
  const { results: productSuggestions, setResults: setProductSuggestions } =
    useAutocomplete<ProductSuggestionDto>({
      query: productSearchQuery,
      fetcher: productSuggestFetcher,
      delay: 250,
      onError: handleSuggestError,
    });

  const appendPendingPhotos = useCallback((files: FileList | null) => {
    const nextFiles = Array.from(files ?? []);
    if (nextFiles.length === 0) return;
    setPendingPhotos(current => {
      const seen = new Set(current.map(file => `${file.name}-${file.size}-${file.lastModified}`));
      const merged = [...current];
      nextFiles.forEach(file => {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(file);
        }
      });
      return merged;
    });
  }, []);

  const handleProductSearch = useCallback((q: string) => {
    setProductSearchQuery(q);
    setSuggestionIndex(-1);
  }, []);

  const selectSuggestion = useCallback((s: ProductSuggestionDto) => {
    setForm(f => ({ ...f, productId: s.id }));
    setProductSearchQuery(s.subLabel ? `${s.label} · ${s.subLabel}` : s.label);
    setProductSuggestions([]);
    setSuggestionIndex(-1);
  }, [setProductSuggestions]);

  const handleProductKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (productSuggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSuggestionIndex(i => Math.min(i + 1, productSuggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSuggestionIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestionIndex >= 0 && suggestionIndex < productSuggestions.length) {
        selectSuggestion(productSuggestions[suggestionIndex]);
      }
    } else if (e.key === 'Escape') {
      setProductSuggestions([]);
      setSuggestionIndex(-1);
    }
  }, [productSuggestions, suggestionIndex, selectSuggestion, setProductSuggestions]);

  const handleCreate = async () => {
    // 제품 모름 모드면 자유 입력값이 필수, 아니면 productId 가 필수.
    if (form.productUnknown) {
      if (!form.freeProductInfo.trim()) { onNotify('제품 정보를 입력해주세요.', 'error'); return; }
    } else if (!form.productId) {
      onNotify('제품을 선택해주세요.', 'error'); return;
    }
    // 이슈 제목(issueSummary) 필수.
    if (!form.issueSummary.trim()) { onNotify('이슈 제목을 입력해주세요.', 'error'); return; }
    setIsSaving(true);
    try {
      // 작성자(handledBy)는 보내지 않는다 → 백엔드가 로그인 사용자로 자동 세팅.
      const created = await createIssueRequest(apiBaseUrl, {
        productId: form.productUnknown ? null : form.productId,
        freeProductInfo: form.productUnknown ? form.freeProductInfo.trim() : null,
        issueSummary: form.issueSummary,
        // 이슈 분류 — 미지정이면 null.
        category: form.category || null,
        // 등록일 — 사용자가 지정(기본 오늘). 비우면 null → 백엔드가 오늘로 처리.
        issueDate: form.issueDate || null,
        // 이슈 내용 — workReport.
        workReport: form.workReport || null,
        // TimeTree 출장 보고에서 열렸으면 원본 일정 uuid 전달 → 접수 후 목록에서 제외.
        timetreeEventUuid: form.timetreeEventUuid ?? null,
      });
      for (const photo of pendingPhotos) {
        await uploadIssueRequestAttachment(apiBaseUrl, created.id, photo);
      }
      onNotify('이슈 등록 완료', 'success');
      onCreated(created);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '이슈 등록 실패', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      ref={cardRef}
      className="as-detail-floating issue-create-floating"
      role="dialog"
      aria-modal="false"
      style={pos ? { left: pos.x, top: pos.y, zIndex } : { zIndex, visibility: 'hidden' }}
    >
      <div className="as-detail-panel">
        {/* 헤더 = 드래그 핸들. 헤더 안의 버튼/입력은 드래그 시작에서 제외(useFloatingDrag). */}
        <div className="as-detail-header" onMouseDown={startDrag}>
          <div className="as-detail-title">
            <strong>이슈 추가</strong>
            <span>이슈 제목을 한 줄로 적어주세요. 제품·분류·메모는 선택입니다.</span>
          </div>
          <div className="as-detail-header-actions">
            <button type="button" className="as-detail-close" onClick={onClose} aria-label="닫기">✕</button>
          </div>
        </div>

        <div className="as-detail-body">
          {/* 주역 — 이슈 제목 한 줄(issueSummary). 크고 진하게. */}
          <div className="as-form-row issue-hero-row">
            <label className="as-form-label issue-hero-label">이슈 제목 *</label>
            <input
              className="text-input issue-hero-input"
              placeholder="예: RAM 불량, 부팅 불가, NIC 인식 안 됨"
              value={form.issueSummary}
              onChange={e => setForm(f => ({ ...f, issueSummary: e.target.value }))}
              maxLength={500}
              autoFocus
            />
          </div>

          <div className="as-form-row">
            <label className="as-form-label">제품 연결</label>
            <div className="as-product-search-wrap">
              <label className="as-product-unknown-check">
                <input
                  type="checkbox"
                  checked={form.productUnknown}
                  onChange={e => {
                    const productUnknown = e.target.checked;
                    setForm(f => ({
                      ...f,
                      productUnknown,
                      productId: null,
                      freeProductInfo: productUnknown ? f.freeProductInfo : '',
                    }));
                    setProductSearchQuery('');
                    setProductSuggestions([]);
                    setSuggestionIndex(-1);
                  }}
                />
                대상 제품을 모름 · 직접 입력 (추후 제품 지정 가능)
              </label>
              {form.productUnknown ? (
                <input
                  className="text-input"
                  placeholder="아는 정보를 자유롭게 입력 (예: 고객사 A 1U 서버, S/N 일부 등) — 나중에 제품으로 교체 가능"
                  value={form.freeProductInfo}
                  onChange={e => setForm(f => ({ ...f, freeProductInfo: e.target.value }))}
                  maxLength={255}
                  autoComplete="off"
                />
              ) : (
                <input
                  className="text-input"
                  placeholder="서버명, 업체명, 시리얼 입력 후 목록에서 선택"
                  value={productSearchQuery}
                  onChange={e => handleProductSearch(e.target.value)}
                  onKeyDown={handleProductKeyDown}
                  autoComplete="off"
                />
              )}
              {!form.productUnknown && productSuggestions.length > 0 && (
                <ul className="as-product-suggestions">
                  {productSuggestions.map((s, idx) => (
                    <li
                      key={`${s.type}-${s.id}`}
                      className={`as-product-suggestion-item${idx === suggestionIndex ? ' is-active' : ''}`}
                      onMouseEnter={() => setSuggestionIndex(idx)}
                      onClick={() => selectSuggestion(s)}
                    >
                      <strong>{s.label}</strong>
                      {s.subLabel && <span>{s.subLabel}</span>}
                      {s.productCode && s.type !== 'LABEL' ? (
                        <span className="as-row-label-code" title="납품 라벨 번호">
                          SN : {s.productCode}
                        </span>
                      ) : null}
                      {s.systemSerialNo ? (
                        <span className="as-suggestion-serial" title="시스템 시리얼 넘버">
                          SN : {s.systemSerialNo}
                        </span>
                      ) : null}
                      <span className="as-suggestion-type-badge">
                        {s.type === 'LABEL' ? 'SN' : s.type === 'SITE' ? '사이트' : '서버'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {form.productId && (
                <span className="as-selected-badge">선택됨</span>
              )}
            </div>
          </div>

          <div className="as-form-row">
            <label className="as-form-label">분류</label>
            <select
              className="text-input as-date-input"
              value={form.category}
              onChange={e => setForm(f => ({ ...f, category: (e.target.value || '') as IssueCategory | '' }))}
            >
              <option value="">미지정</option>
              {(Object.keys(ISSUE_CATEGORY_LABEL) as IssueCategory[]).map(key => (
                <option key={key} value={key}>{ISSUE_CATEGORY_LABEL[key]}</option>
              ))}
            </select>
          </div>

          <div className="as-form-row">
            <label className="as-form-label">등록일</label>
            <input
              className="text-input as-date-input"
              type="date" max="9999-12-31"
              value={form.issueDate}
              onChange={e => setForm(f => ({ ...f, issueDate: e.target.value }))}
            />
          </div>

          <div className="as-form-row">
            <label className="as-form-label">메모</label>
            <textarea
              className="text-input as-memo-input"
              placeholder="필요하면 자세히 — 증상, 발생 상황, 재현 방법 등 (선택)"
              value={form.workReport}
              onChange={e => setForm(f => ({ ...f, workReport: e.target.value }))}
              rows={5}
            />
          </div>

          <div className="as-form-row">
            <label className="as-form-label">첨부 파일</label>
            <div className="as-create-photo-field">
              <input
                className="text-input"
                type="file"
                accept={ATTACHMENT_ACCEPT}
                multiple
                onChange={e => {
                  appendPendingPhotos(e.target.files);
                  e.currentTarget.value = '';
                }}
              />
              <span className="as-attachment-hint">여러 개를 한 번에 선택할 수 있습니다. {ATTACHMENT_HINT}</span>
              {pendingPhotos.length > 0 && (
                <div className="as-create-photo-list">
                  {pendingPhotos.map(photo => (
                    <span key={`${photo.name}-${photo.size}-${photo.lastModified}`}>
                      {photo.name}
                      <button
                        type="button"
                        onClick={() => setPendingPhotos(current => current.filter(item => item !== photo))}
                        aria-label={`${photo.name} 제거`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="as-detail-actions">
          <button className="primary-button is-small" onClick={() => void handleCreate()} disabled={isSaving}>
            {isSaving ? '저장중…' : '등록 저장'}
          </button>
          <button className="ghost-button is-small" type="button" onClick={onClose} disabled={isSaving}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
