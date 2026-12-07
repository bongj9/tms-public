import { useEffect, useMemo, useRef, useState } from 'react';

import { createComponentRecord, createSpecTemplate, fetchSpecTemplates } from '../../api';
import { componentConfigs } from '../../config/componentConfigs';
import type {
  ComponentCategory,
  InventoryBundle,
  PartCategoryDefDto,
  ProductLabelPreviewDto,
  ProductSpecTemplateDto,
  ProductStatus,
} from '../../types/inventory';
import type {
  NotifyHandler,
  RefreshOptions,
  SelectedServerPart,
  ServerPartCandidate,
} from '../../types/uiTypes';
import { matchesSearchAliases } from '../../utils/search';
import {
  compareServerPartOrder,
  componentCategoryLabels,
  formatServerPartDisplayName,
  guessPartCategory,
} from '../../utils/serverParts';
import type { ServerSpecDraft } from './types';

export function ServerSpecEditor({
  apiBaseUrl,
  spec,
  specIndex,
  hasMatchedCustomer,
  allPartCandidates,
  partCategories,
  canRemove,
  labelPreview,
  labelPreviewError,
  isLoadingLabelPreview,
  onPatchSpec,
  onRemoveSpec,
  onRefresh,
  onNotify,
}: {
  apiBaseUrl: string;
  shipDate: string;
  spec: ServerSpecDraft;
  specIndex: number;
  hasMatchedCustomer: boolean;
  allPartCandidates: ServerPartCandidate[];
  partCategories: PartCategoryDefDto[];
  canRemove: boolean;
  labelPreview: ProductLabelPreviewDto | null;
  labelPreviewError: string | null;
  isLoadingLabelPreview: boolean;
  onPatchSpec: (specId: string, patch: Partial<ServerSpecDraft>) => void;
  onRemoveSpec: (specId: string) => void;
  onRefresh: (options?: RefreshOptions) => Promise<InventoryBundle>;
  onNotify: NotifyHandler;
}) {
  const [partSearchInput, setPartSearchInput] = useState('');
  // 치는 즉시 검색한다(Enter·검색 버튼 불필요).
  const partSearch = partSearchInput.trim();
  // 강조된 결과 행. -1 = 기본(맨 위 결과, 결과가 없으면 아무것도 강조하지 않음).
  // 결과 다음 칸(index = 결과 수)은 '새 부품으로 등록' 줄이다.
  const [activeIndex, setActiveIndex] = useState(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [showQuickPartForm, setShowQuickPartForm] = useState(false);
  const [quickPartCategory, setQuickPartCategory] = useState<string>('cpu');
  const [quickPartName, setQuickPartName] = useState('');
  const [quickPartCode, setQuickPartCode] = useState('');
  const [quickPartManufacturer, setQuickPartManufacturer] = useState('');
  const [isQuickSavingPart, setIsQuickSavingPart] = useState(false);

  // ── 사양 템플릿 ────────────────────────────────────────────────────────────
  // MODEL-1000 처럼 고정 BOM 을 매번 새로 입력하지 않도록 "템플릿 불러오기/저장" 기능.
  const [templates, setTemplates] = useState<ProductSpecTemplateDto[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [templateNameDraft, setTemplateNameDraft] = useState('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [templateSearch, setTemplateSearch] = useState('');

  const reloadTemplates = async () => {
    setIsLoadingTemplates(true);
    try {
      const list = await fetchSpecTemplates(apiBaseUrl);
      setTemplates(list);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '사양 템플릿 조회 실패', 'error');
    } finally {
      setIsLoadingTemplates(false);
    }
  };

  useEffect(() => {
    void reloadTemplates();
    // 첫 로드만. apiBaseUrl 변경 시에는 그대로(앱 라이프타임 내 고정).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyTemplate = (template: ProductSpecTemplateDto) => {
    // partId 로 현재 등록된 부품 후보 매칭. 못 찾으면 알림(legacy/비활성 부품일 수 있음).
    const candidateById = new Map(allPartCandidates.map(c => [c.partId, c]));
    const matchedRows: SelectedServerPart[] = [];
    const missingNames: string[] = [];
    template.parts.forEach(item => {
      const candidate = candidateById.get(item.partId);
      if (candidate) {
        matchedRows.push({ ...candidate, quantity: String(item.requiredQty) });
      } else {
        missingNames.push(item.partName);
      }
    });
    onPatchSpec(spec.id, {
      productName: template.productName,
      selectedPartRows: matchedRows,
      // 완본체 모드는 자동 해제 (템플릿은 BOM 기반)
      isFinishedUnit: false,
      finishedUnitPdf: null,
    });
    if (missingNames.length > 0) {
      const preview = missingNames.slice(0, 3).join(', ');
      const suffix = missingNames.length > 3 ? '…' : '';
      onNotify(
        `'${template.templateName}' 적용 — 후보에 없는 ${missingNames.length}개 부품 건너뜀: ${preview}${suffix}`,
        'info',
      );
    } else {
      onNotify(`'${template.templateName}' 적용 (${matchedRows.length}개 부품)`, 'success');
    }
    setShowLoadModal(false);
    setTemplateSearch('');
  };

  const handleSaveCurrentAsTemplate = async () => {
    const name = templateNameDraft.trim();
    if (!name) {
      onNotify('템플릿 이름을 입력하세요.', 'error');
      return;
    }
    if (!spec.productName.trim()) {
      onNotify('제품명을 먼저 입력하세요.', 'error');
      return;
    }
    if (spec.isFinishedUnit) {
      onNotify('완본체 사양은 BOM 이 없어 템플릿으로 저장할 수 없습니다.', 'error');
      return;
    }
    if (spec.selectedPartRows.length === 0) {
      onNotify('부품을 1개 이상 선택해야 템플릿으로 저장할 수 있습니다.', 'error');
      return;
    }
    setIsSavingTemplate(true);
    try {
      const platformRow = spec.selectedPartRows.find(row => row.categoryKey === 'platform');
      await createSpecTemplate(apiBaseUrl, {
        templateName: name,
        productName: spec.productName.trim(),
        manufacturerName: platformRow?.manufacturer ?? spec.selectedPartRows[0]?.manufacturer ?? null,
        notes: null,
        parts: spec.selectedPartRows.map(row => ({
          partId: row.partId,
          requiredQty: Math.max(1, Number(row.quantity) || 1),
        })),
      });
      onNotify(`'${name}' 템플릿 저장 완료. 다음부터 '템플릿 불러오기' 로 바로 채울 수 있습니다.`, 'success');
      setShowSaveModal(false);
      setTemplateNameDraft('');
      void reloadTemplates();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '템플릿 저장 실패', 'error');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(t =>
      t.templateName.toLowerCase().includes(q)
      || t.productName.toLowerCase().includes(q)
      || (t.manufacturerName ?? '').toLowerCase().includes(q),
    );
  }, [templates, templateSearch]);

  // 신속등록: 분류 선택에 따라 파트명 예시(placeholder)를 V017 정규화 패턴으로 갈아끼움.
  const quickPartNamePlaceholder = useMemo(() => {
    const config = componentConfigs.find(c => c.key === quickPartCategory);
    const field = config?.fields.find(f => f.key === 'partName');
    return field?.placeholder ?? '부품명';
  }, [quickPartCategory]);

  // 활성 카테고리 (마스터 기준, display_order 순) — 신속등록 분류 select 옵션 소스.
  const activeCategories = useMemo(
    () => partCategories.filter(c => !c.deletedAt),
    [partCategories],
  );

  // 자주 쓰는 제조사 자동완성 옵션 — 이미 선택지에 들어온 후보들의 제조사 집합.
  const quickManufacturerOptions = useMemo(() => {
    const set = new Set<string>();
    allPartCandidates.forEach(candidate => {
      const name = candidate.manufacturer?.trim();
      if (name) set.add(name);
    });
    return [...set].sort((a, b) => a.localeCompare(b, 'ko'));
  }, [allPartCandidates]);

  const filteredPartCandidates = useMemo(() => {
    if (!partSearch) {
      return [];
    }

    // 분류 이름·코드와 딱 맞는 후보 → 부품명이 검색어로 시작하는 후보 → 나머지.
    // "cpu" 를 쳤을 때 이름에 WOCPU 가 든 플랫폼이 먼저 나오지 않게 한다.
    const query = partSearch.toLowerCase();
    const tokens = query.split(/\s+/);
    const rank = (candidate: ServerPartCandidate) =>
      tokens.some(token => token === candidate.categoryKey || token === candidate.categoryLabel.toLowerCase())
        ? 0
        : candidate.title.toLowerCase().startsWith(query) ? 1 : 2;

    return allPartCandidates
      .filter(candidate =>
        matchesSearchAliases(
          partSearch,
          candidate.categoryLabel,
          candidate.manufacturer,
          candidate.title,
          candidate.partCode,
          candidate.partId,
        ),
      )
      .sort((left, right) => rank(left) - rank(right) || compareServerPartOrder(left, right))
      .slice(0, 20);
  }, [allPartCandidates, partSearch]);
  const registerIndex = filteredPartCandidates.length;
  // 기본은 아무 줄도 강조하지 않는다. 예전 습관대로 "치고 Enter" 를 눌러도 맨 위 부품이 담기지 않게 한다.
  // 결과 수가 줄어 강조 칸이 범위를 벗어나면 강조를 푼다(등록 줄로 옮겨가 Enter 한 번에 등록되지 않게).
  const activeRow = activeIndex > registerIndex ? -1 : activeIndex;
  const isRegisterRowActive = Boolean(partSearch) && activeRow === registerIndex;
  const guessedCategory = partSearch
    ? guessPartCategory(partSearch, activeCategories.map(category => category.code))
    : 'other';
  const guessedCategoryLabel =
    activeCategories.find(category => category.code === guessedCategory)?.label
      ?? componentCategoryLabels[guessedCategory as ComponentCategory]
      ?? guessedCategory;

  useEffect(() => {
    if (activeRow < 0) return;
    resultsRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [activeRow]);
  // 부품 목록이 새로 고쳐지면(다른 사양에서 새 부품 등록 등) 강조를 푼다.
  useEffect(() => {
    setActiveIndex(-1);
  }, [allPartCandidates]);
  const sortedSelectedPartRows = useMemo(
    () => [...spec.selectedPartRows].sort(compareServerPartOrder),
    [spec.selectedPartRows],
  );
  const previewLabels = labelPreview?.labels ?? [];
  const serialSummary =
    previewLabels.length > 1
      ? `${previewLabels[0]} ~ ${previewLabels[previewLabels.length - 1]}`
      : previewLabels[0] ?? '라벨 생성 중';
  const systemReadinessItems = [
    { label: '제품명', ready: Boolean(spec.productName.trim()) },
    { label: '고객사', ready: hasMatchedCustomer },
    spec.isFinishedUnit
      ? { label: 'PDF', ready: Boolean(spec.finishedUnitPdf) }
      : { label: '부품', ready: spec.selectedPartRows.length > 0 },
    { label: '라벨', ready: Boolean(labelPreview) && !labelPreviewError },
  ];
  const pendingReadinessLabels = systemReadinessItems.filter(item => !item.ready).map(item => item.label);

  const handleAddPart = (candidate: ServerPartCandidate) => {
    if (spec.selectedPartRows.some(item => item.partId === candidate.partId)) {
      return;
    }

    onPatchSpec(spec.id, {
      selectedPartRows: [
        ...spec.selectedPartRows,
        {
          ...candidate,
          quantity: '1',
        },
      ],
    });
  };

  // 부품 추가 폼과 빠른 입력칸의 '새 부품으로 등록' 줄이 같이 쓴다. 성공하면 true.
  const handleQuickSavePart = async (
    part: { category: string; name: string; partCode?: string; manufacturer?: string },
  ): Promise<boolean> => {
    const partName = part.name.trim();
    if (!partName || isQuickSavingPart) return false;
    try {
      setIsQuickSavingPart(true);
      const trimmedCode = part.partCode?.trim() || null;
      const trimmedManufacturer = part.manufacturer?.trim() || null;
      const saved = await createComponentRecord(apiBaseUrl, part.category, {
        partName,
        partCode: trimmedCode,
        manufacturer: trimmedManufacturer,
        stockQty: 0,
      }) as { id: number; partName: string; category: ComponentCategory; manufacturer?: string | null };
      const newCandidate: ServerPartCandidate = {
        partId: saved.id,
        categoryKey: part.category as ComponentCategory,
        categoryLabel:
          activeCategories.find(c => c.code === part.category)?.label
            ?? componentCategoryLabels[part.category as ComponentCategory]
            ?? part.category,
        partCode: trimmedCode,
        manufacturer: saved.manufacturer ?? trimmedManufacturer,
        title: saved.partName,
      };
      handleAddPart(newCandidate);
      await onRefresh({ silent: true });
      onNotify(`"${saved.partName}" 부품이 DB에 등록되고 목록에 추가되었습니다.`, 'success');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '부품 등록에 실패했습니다.';
      onNotify(msg, 'error');
      return false;
    } finally {
      setIsQuickSavingPart(false);
    }
  };

  const handleQuickFormSave = async () => {
    const saved = await handleQuickSavePart(
      {
        category: quickPartCategory,
        name: quickPartName,
        partCode: quickPartCode,
        manufacturer: quickPartManufacturer,
      },
    );
    if (!saved) return;
    setShowQuickPartForm(false);
    setQuickPartName('');
    setQuickPartCode('');
    setQuickPartManufacturer('');
  };

  const changeQuickInput = (value: string) => {
    setPartSearchInput(value);
    setActiveIndex(-1);
  };

  // 등록 줄: 강조돼 있지 않으면 강조만, 강조된 상태에서 한 번 더 누르면 등록(오타로 쓰레기 부품이 생기지 않게).
  const handleRegisterRow = () => {
    if (!isRegisterRowActive) {
      setActiveIndex(registerIndex);
      return;
    }
    const raw = partSearchInput;
    void handleQuickSavePart({ category: guessedCategory, name: partSearch }).then(saved => {
      if (!saved) return;
      // 저장 중에 다음 줄을 치기 시작했으면 지우지 않는다.
      setPartSearchInput(current => (current === raw ? '' : current));
      setActiveIndex(-1);
    });
  };

  const handleQuickInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // 한글 조합 중 키는 무시한다(조합 확정 Enter 가 담기로 두 번 처리되는 것을 막는다).
    // keyCode 229: Safari 는 조합 확정 Enter 를 isComposing=false 로 보낸다.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || !partSearch) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(Math.min(activeRow + 1, registerIndex));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (activeRow >= 0) setActiveIndex(activeRow - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      // 등록 중에는 Enter 를 막는다(중복 등록·담긴 목록 덮어쓰기 방지).
      if (isQuickSavingPart) return;
      if (activeRow < 0) {
        // 고른 줄이 없으면 담지 않는다. 결과가 없을 때만 등록 줄을 강조한다(등록은 한 번 더 눌러야 한다).
        if (registerIndex === 0) handleRegisterRow();
        return;
      }
      if (activeRow === registerIndex) {
        handleRegisterRow();
        return;
      }
      handleAddPart(filteredPartCandidates[activeRow]);
      changeQuickInput('');
    }
  };

  return (
    <div className="server-spec-card">
      <section className="legacy-reg-section server-spec-meta-section">
        <div className="server-spec-card-head">
          <div className="server-spec-title-block">
            <span>사양 {specIndex + 1}</span>
            <strong>제품 정보</strong>
          </div>
          <div className="server-spec-head-actions">
            <button
              className="ghost-button is-small"
              onClick={() => setShowLoadModal(true)}
              type="button"
              title="등록된 사양 템플릿에서 골라 채우기">
              📋 템플릿 불러오기
              {templates.length > 0 ? <span className="spec-template-count"> · {templates.length}</span> : null}
            </button>
            <button
              className="ghost-button is-small"
              onClick={() => {
                setTemplateNameDraft(spec.productName.trim());
                setShowSaveModal(true);
              }}
              type="button"
              title="현재 사양을 템플릿으로 저장">
              💾 템플릿으로 저장
            </button>
            {canRemove ? (
              <button
                className="ghost-button is-small"
                onClick={() => onRemoveSpec(spec.id)}
                type="button">
                이 사양 삭제
              </button>
            ) : null}
          </div>
        </div>
        <div className="reg-info-compact-grid">
          <label className="reg-info-field reg-info-col2">
            <span>제품명 <em>*</em></span>
            <input
              id={`reg-spec-${spec.id}-name`}
              onChange={event => onPatchSpec(spec.id, { productName: event.target.value })}
              placeholder="RS5300 AI Server"
              value={spec.productName}
            />
          </label>
          <label className="reg-info-field">
            <span>수량</span>
            <input
              onChange={event => onPatchSpec(spec.id, { productQty: event.target.value })}
              min="1"
              placeholder="1"
              type="number"
              value={spec.productQty}
            />
          </label>
          <label className="reg-info-field">
            <span>상태</span>
            <select
              onChange={event =>
                onPatchSpec(spec.id, {
                  status: event.target.value as Exclude<ProductStatus, 'CANCELED'>,
                })
              }
              value={spec.status}>
              <option value="PENDING">QC대기</option>
              <option value="COMPLETED">QC완료</option>
              <option value="DELIVERY_PENDING">배정 대기</option>
              <option value="IN_DELIVERY">납품중</option>
              <option value="DELIVERED">납품완료</option>
              <option value="FAILED">불량</option>
            </select>
          </label>
          <label className="reg-info-field reg-info-col3">
            <span>메모</span>
            <textarea
              onChange={event => onPatchSpec(spec.id, { memo: event.target.value })}
              placeholder="사양별 메모를 입력하세요."
              rows={2}
              value={spec.memo}
            />
          </label>
          {/* 컨테이너를 div 로 둔다(label 이면 빈 영역 클릭이 첫 input=완본체를 토글하는 버그). */}
          <div className="reg-info-field reg-info-col3 finished-unit-toggle">
            <span>완본체</span>
            <div className="finished-unit-toggle-body">
              <label className="finished-unit-checkbox">
                <input
                  type="checkbox"
                  checked={spec.isFinishedUnit}
                  onChange={event =>
                    onPatchSpec(spec.id, {
                      isFinishedUnit: event.target.checked,
                      // 완본체 해제 시 PDF 도 초기화
                      finishedUnitPdf: event.target.checked ? spec.finishedUnitPdf : null,
                    })
                  }
                />
                <span className="finished-unit-check-text">
                  <strong className="finished-unit-check-name">완본체로 등록</strong>
                  <small className="finished-unit-check-desc">부품 입력 대신 사양서 PDF 1장을 첨부합니다</small>
                </span>
              </label>
              {!spec.isFinishedUnit ? (
                <label className="finished-unit-checkbox">
                  <input
                    type="checkbox"
                    checked={spec.attachPdf}
                    onChange={event =>
                      onPatchSpec(spec.id, {
                        attachPdf: event.target.checked,
                        // 체크 해제 시 선택했던 PDF 도 초기화
                        finishedUnitPdf: event.target.checked ? spec.finishedUnitPdf : null,
                      })
                    }
                  />
                  <span className="finished-unit-check-text">
                    <strong className="finished-unit-check-name">PDF 첨부</strong>
                    <small className="finished-unit-check-desc">완본체가 아니어도 사양서·문서 PDF 1장을 첨부합니다</small>
                  </span>
                </label>
              ) : null}
              <label className="finished-unit-checkbox">
                <input
                  type="checkbox"
                  checked={spec.isDirectDelivery}
                  onChange={event =>
                    onPatchSpec(spec.id, { isDirectDelivery: event.target.checked })
                  }
                />
                <span className="finished-unit-check-text">
                  <strong className="finished-unit-check-name">직접납품</strong>
                  <small className="finished-unit-check-desc">시리얼번호와 라벨을 만들지 않습니다</small>
                </span>
              </label>
            </div>
          </div>
        </div>
        <div className={`reg-serial-bar ${labelPreview ? 'is-ready' : ''}`}>
          <span className="reg-serial-label">
            {isLoadingLabelPreview ? '계산 중…' : (labelPreview ? serialSummary : '생산일 입력 시 자동 생성')}
          </span>
          {pendingReadinessLabels.length === 0 ? (
            <span className="reg-serial-status is-ready">✓ 입력 완료</span>
          ) : (
            <span className="reg-serial-status is-pending">남은 입력: {pendingReadinessLabels.join(' · ')}</span>
          )}
        </div>
        {labelPreviewError ? <div className="inline-message legacy-message">{labelPreviewError}</div> : null}
      </section>

      {spec.isFinishedUnit || spec.attachPdf ? (
        <section className="legacy-reg-section finished-unit-pdf-section">
          <div className="picker-section-head">
            <div>
              <span>{spec.isFinishedUnit ? '완본체' : 'PDF 첨부'}</span>
              <strong>사양서 PDF 첨부</strong>
            </div>
            <em>{spec.finishedUnitPdf ? '1개 선택됨' : '미선택'}</em>
          </div>
          <div className="finished-unit-pdf-body">
            <label className="finished-unit-pdf-dropzone">
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={event => {
                  const file = event.target.files?.[0] ?? null;
                  onPatchSpec(spec.id, { finishedUnitPdf: file });
                  event.target.value = '';
                }}
              />
              {spec.finishedUnitPdf ? (
                <>
                  <strong>{spec.finishedUnitPdf.name}</strong>
                  <small>
                    {(spec.finishedUnitPdf.size / 1024 / 1024).toFixed(2)} MB · 클릭해서 다른 파일 선택
                  </small>
                </>
              ) : (
                <>
                  <strong>+ PDF 파일 선택</strong>
                  <small>완본체 사양서 1장 (최대 20MB). 같은 그룹 N대 시스템이 같은 PDF를 공유합니다.</small>
                </>
              )}
            </label>
            {spec.finishedUnitPdf ? (
              <button
                className="ghost-button is-small finished-unit-pdf-remove"
                onClick={() => onPatchSpec(spec.id, { finishedUnitPdf: null })}
                type="button">
                선택 해제
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
      {/* 부품 선택칸: 완본체가 아니면 항상 표시. 'PDF 첨부'는 추가 첨부 개념이라
          위 PDF 섹션과 함께 보이고, 부품 선택칸을 가리지 않는다. */}
      {!spec.isFinishedUnit ? (
      <section className="legacy-reg-section picker-section">
        <div className="picker-section-head">
          <div>
            <span>부품 선택</span>
            <strong>사양 {specIndex + 1} 구성</strong>
          </div>
          <em>{spec.selectedPartRows.length}개 선택</em>
        </div>
        <div className="picker-layout">
          <div className="picker-left">
            <div className="picker-search-row">
              <input
                className="picker-search-input"
                id={`reg-spec-${spec.id}-part-search`}
                onChange={event => changeQuickInput(event.target.value)}
                onKeyDown={handleQuickInputKeyDown}
                placeholder="부품명 검색 (예: ddr5 32g)"
                ref={searchInputRef}
                value={partSearchInput}
              />
              {/* 치는 즉시 검색되므로 이 버튼은 입력칸으로 돌아가는 일만 한다. */}
              <button className="primary-button" onClick={() => searchInputRef.current?.focus()} type="button">검색</button>
            </div>

            <div className="picker-results" ref={resultsRef}>
              {!partSearch && (
                <div className="picker-empty">
                  <span>부품명을 치면 바로 나옵니다.</span>
                  <span>눌러서 담거나, ↓ 로 고른 뒤 Enter 를 누릅니다.</span>
                </div>
              )}
              {partSearch && filteredPartCandidates.length === 0 && (
                <div className="picker-no-results">
                  <span>"{partSearch}" 검색 결과 없음</span>
                </div>
              )}
              {filteredPartCandidates.map((candidate, index) => {
                const isSelected = spec.selectedPartRows.some(row => row.partId === candidate.partId);
                const isActive = index === activeRow;
                return (
                  <div
                    aria-current={isActive ? 'true' : undefined}
                    className={`picker-result-row ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''}`}
                    key={`${spec.id}-${candidate.categoryKey}-${candidate.partId}`}
                    onClick={() => handleAddPart(candidate)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        handleAddPart(candidate);
                      }
                    }}
                    role="button"
                    tabIndex={0}>
                    <span className={`picker-result-cat is-${candidate.categoryKey}`}>{candidate.categoryLabel}</span>
                    <span className="picker-result-name">
                      {formatServerPartDisplayName(candidate)}
                    </span>
                    {isSelected
                      ? <span className="picker-result-check">✓</span>
                      : <span className="picker-result-add">+</span>}
                  </div>
                );
              })}
              {/* 검색어가 있으면 항상 맨 아래에 '새 부품으로 등록' 줄. 기본 강조는 되지 않는다. */}
              {partSearch && (
                <div
                  aria-current={isRegisterRowActive ? 'true' : undefined}
                  className={`picker-register-row ${isRegisterRowActive ? 'is-active' : ''}`}>
                  <button
                    className="picker-register-main"
                    disabled={isQuickSavingPart}
                    onClick={() => {
                      handleRegisterRow();
                      searchInputRef.current?.focus();
                    }}
                    type="button">
                    <span className="picker-register-title">
                      + 새 부품으로 등록
                    </span>
                    <span className="picker-register-name">
                      '{partSearch}' · 분류 {guessedCategoryLabel}
                    </span>
                    {isQuickSavingPart ? (
                      <small>등록 중…</small>
                    ) : isRegisterRowActive ? (
                      <small>한 번 더 누르면 등록됩니다</small>
                    ) : null}
                  </button>
                  <button
                    className="ghost-button is-small picker-register-change"
                    onClick={() => {
                      setQuickPartName(partSearch);
                      setQuickPartCategory(guessedCategory);
                      setShowQuickPartForm(true);
                    }}
                    type="button">
                    분류 바꾸기
                  </button>
                </div>
              )}
            </div>

            {showQuickPartForm && (
              <div className="picker-quick-form">
                <div className="picker-quick-form-head">
                  <strong>부품 추가</strong>
                  <button className="picker-quick-close" onClick={() => setShowQuickPartForm(false)} type="button">✕</button>
                </div>
                <label className="picker-quick-field">
                  <span>카테고리</span>
                  <select value={quickPartCategory} onChange={e => setQuickPartCategory(e.target.value)}>
                    {activeCategories.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
                  </select>
                </label>
                <label className="picker-quick-field">
                  <span>부품명</span>
                  <input
                    placeholder={`예: ${quickPartNamePlaceholder}`}
                    value={quickPartName}
                    onChange={e => setQuickPartName(e.target.value)}
                  />
                </label>
                <label className="picker-quick-field">
                  <span>제조사 <small>(선택)</small></span>
                  <input
                    list="picker-quick-manufacturer-options"
                    placeholder="예: Intel"
                    value={quickPartManufacturer}
                    onChange={e => setQuickPartManufacturer(e.target.value)}
                  />
                  <datalist id="picker-quick-manufacturer-options">
                    {quickManufacturerOptions.map(name => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </label>
                <label className="picker-quick-field">
                  <span>사내코드 <small>(선택)</small></span>
                  <input
                    placeholder="사내 관리 코드"
                    value={quickPartCode}
                    onChange={e => setQuickPartCode(e.target.value)}
                  />
                </label>
                <button
                  className="primary-button"
                  disabled={!quickPartName.trim() || isQuickSavingPart}
                  onClick={() => void handleQuickFormSave()}
                  type="button">
                  {isQuickSavingPart ? '저장 중...' : '저장 후 선택'}
                </button>
              </div>
            )}
          </div>

          <div className="picker-right">
            <div className="picker-right-head">
              <strong>구성 부품</strong>
              <span className="picker-count">{spec.selectedPartRows.length}개</span>
            </div>
            {spec.selectedPartRows.length === 0 ? (
              <div className="picker-basket-empty">왼쪽에서 부품을 검색해 추가하세요</div>
            ) : (
              <div className="picker-basket">
                {sortedSelectedPartRows.map(row => (
                  <div className="picker-basket-row" key={`${spec.id}-${row.categoryKey}-${row.partId}`}>
                    <span className={`picker-basket-cat is-${row.categoryKey}`}>{row.categoryLabel}</span>
                    <span className="picker-basket-name">{formatServerPartDisplayName(row)}</span>
                    <input
                      className="picker-basket-qty"
                      min="1"
                      type="number"
                      value={row.quantity}
                      onChange={event =>
                        onPatchSpec(spec.id, {
                          selectedPartRows: spec.selectedPartRows.map(item =>
                            item.partId === row.partId
                              ? { ...item, quantity: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                    <button
                      className="picker-basket-del"
                      onClick={() =>
                        onPatchSpec(spec.id, {
                          selectedPartRows: spec.selectedPartRows.filter(item => item.partId !== row.partId),
                        })
                      }
                      type="button">
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
      ) : null}

      {showLoadModal && (
        <div
          className="customer-modal-backdrop"
          onClick={() => setShowLoadModal(false)}
          role="presentation">
          <div
            className="customer-modal-card spec-template-modal"
            onClick={e => e.stopPropagation()}
            role="dialog">
            <header className="customer-modal-header">
              <div>
                <span className="customer-modal-eyebrow">사양 템플릿 불러오기</span>
                <h2>등록된 템플릿 ({templates.length}개)</h2>
              </div>
              <button
                className="customer-modal-close"
                onClick={() => setShowLoadModal(false)}
                type="button"
                aria-label="닫기">
                ✕
              </button>
            </header>
            <section className="customer-modal-body">
              <input
                className="text-input"
                onChange={e => setTemplateSearch(e.target.value)}
                placeholder="템플릿명·제품명·제조사 검색"
                value={templateSearch}
              />
              {isLoadingTemplates ? (
                <div className="customer-modal-sites-empty">불러오는 중…</div>
              ) : filteredTemplates.length === 0 ? (
                <div className="customer-modal-sites-empty">
                  {templates.length === 0
                    ? '등록된 사양 템플릿이 없습니다. 현재 사양에서 [💾 템플릿으로 저장] 으로 첫 템플릿을 만드세요.'
                    : '검색 조건에 맞는 템플릿이 없습니다.'}
                </div>
              ) : (
                <ul className="spec-template-list">
                  {filteredTemplates.map(template => (
                    <li className="spec-template-row" key={template.id}>
                      <div className="spec-template-row-main">
                        <strong>{template.templateName}</strong>
                        <span>
                          {template.productName}
                          {template.manufacturerName ? ` · ${template.manufacturerName}` : ''}
                          {` · 부품 ${template.parts.length}개`}
                        </span>
                      </div>
                      <button
                        className="primary-button is-small"
                        onClick={() => applyTemplate(template)}
                        type="button">
                        적용
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <footer className="customer-modal-footer">
              <span />
              <div className="customer-modal-footer-right">
                <button
                  className="ghost-button"
                  onClick={() => setShowLoadModal(false)}
                  type="button">
                  닫기
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}

      {showSaveModal && (
        <div
          className="customer-modal-backdrop"
          onClick={() => setShowSaveModal(false)}
          role="presentation">
          <div
            className="customer-modal-card spec-template-modal"
            onClick={e => e.stopPropagation()}
            role="dialog">
            <header className="customer-modal-header">
              <div>
                <span className="customer-modal-eyebrow">사양 템플릿으로 저장</span>
                <h2>현재 사양을 템플릿으로 등록</h2>
              </div>
              <button
                className="customer-modal-close"
                onClick={() => setShowSaveModal(false)}
                type="button"
                aria-label="닫기">
                ✕
              </button>
            </header>
            <section className="customer-modal-body">
              <label className="customer-modal-field is-required">
                <span>템플릿 이름 <em>*</em></span>
                <input
                  autoFocus
                  onChange={e => setTemplateNameDraft(e.target.value)}
                  placeholder="예: MODEL-1000 표준 사양"
                  value={templateNameDraft}
                />
              </label>
              <div className="spec-template-save-summary">
                <div><span>제품명</span><strong>{spec.productName.trim() || '(미입력)'}</strong></div>
                <div><span>부품 수</span><strong>{spec.selectedPartRows.length}개</strong></div>
                <div className="spec-template-save-hint">
                  ※ 이 템플릿은 부품 목록만 저장합니다. 시스템 등록 시 자동완성됩니다.
                </div>
              </div>
            </section>
            <footer className="customer-modal-footer">
              <span />
              <div className="customer-modal-footer-right">
                <button
                  className="ghost-button"
                  disabled={isSavingTemplate}
                  onClick={() => setShowSaveModal(false)}
                  type="button">
                  취소
                </button>
                <button
                  className="primary-button"
                  disabled={isSavingTemplate || !templateNameDraft.trim()}
                  onClick={() => void handleSaveCurrentAsTemplate()}
                  type="button">
                  {isSavingTemplate ? '저장 중…' : '저장'}
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
