import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  commitEnterpriseAssetImport,
  createEnterpriseAsset,
  deleteEnterpriseAsset,
  downloadEnterpriseAssetImportFile,
  fetchEnterpriseDashboard,
  fetchEnterpriseAsset,
  fetchEnterpriseAssetFieldValues,
  fetchEnterpriseAssetRevisions,
  fetchEnterpriseAsRequestsByAsset,
  fetchEnterpriseSupportTicket,
  previewEnterpriseAssetExcel,
  searchEnterpriseAssets,
  searchEnterpriseSupportTickets,
  updateEnterpriseAsset,
} from '../../api';
import type {
  AppUserDto,
  EnterpriseAssetComponentDto,
  EnterpriseAssetDto,
  EnterpriseAssetFieldValuesDto,
  EnterpriseAssetRevisionLogDto,
  EnterpriseAsRequestDto,
  EnterpriseComponentType,
  EnterpriseCompanyDashboardDto,
  EnterpriseSupportTicketDto,
  PageResponse,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { fileKind } from '../as-management/attachmentKind';
import { ENT_DATE_LABEL, EnterpriseAsRow, enterpriseAsDate, entServiceTypeLabel, TicketLine, TicketTimeline } from './EnterpriseAsManagementView';
import { groupBySite, NO_SITE_LABEL, zoneRackLabel } from './EnterpriseDashboardView';

const emptyAsset: EnterpriseAssetDto = {
  serialNumber: '',
  internalStatus: 'ACTIVE',
  projectName: null,
  components: [],
};

// 엑셀 파일명에서 사업명 추정. 예: '251222_ci_0000000000_25년_서버 구매 사업 (1).xlsx'
// → '25년_서버 구매 사업'. 사용자가 미리보기에서 고칠 수 있다.
function guessProjectNameFromFileName(fileName: string): string {
  let name = fileName.replace(/\.[^.]+$/, '');
  name = name.replace(/^\d{6,8}[_\s-]+/, '');
  name = name.replace(/^ci\s*_\s*(server\s*_\s*|\d+_)?/i, '');
  // 끝의 날짜/버전/복사본 꼬리를 남김없이 벗긴다 (예: '_v1.0 (1)')
  let prev;
  do {
    prev = name;
    name = name.replace(/(\s*\(\d+\)|[_\s-]+(\d{6}|\d{8}|v\d+(\.\d+)*))$/i, '');
  } while (name !== prev);
  return name.replace(/^[\s_]+|[\s_]+$/g, '');
}

// 엑셀 제목으로 납품처(엔드유저) 추정. ZETA 양식으로 받은 ZNET 건도 있으니 미리보기에서 꼭 확인한다.
// ponytail: ZETA/ZNET 두 고객만 판별. 고객사가 늘면 목록으로 바꾼다.
function guessEndUserFromFileName(fileName: string): string {
  if (/ZNET/i.test(fileName)) return 'ZetaNet';
  if (/ZETA/i.test(fileName)) return 'ZetaCorp';
  return '';
}

const componentTypes: EnterpriseComponentType[] = ['CPU', 'MEM', 'HDD', 'RAID', 'GPU', 'NIC'];

const textFields: { key: keyof EnterpriseAssetDto; label: string; placeholder?: string }[] = [
  { key: 'projectName', label: '사업명' },
  { key: 'serialNumber', label: '일련번호', placeholder: 'CI공통정보 > 일련번호' },
  { key: 'hostName', label: '호스트명' },
  { key: 'manufacturer', label: '제조사' },
  { key: 'model', label: '모델' },
  { key: 'ciNumber', label: 'CI번호' },
  { key: 'ownerAssetNumber', label: '고객 자산번호' },
  { key: 'extAssetNumber', label: 'EXT번호' },
  { key: 'hwType', label: 'H/W 타입' },
  { key: 'assetStatus', label: '상태' },
  { key: 'locationSite', label: '국사' },
  { key: 'locationZone', label: '존' },
  { key: 'locationRow', label: '열' },
  { key: 'locationRack', label: '랙' },
  { key: 'locationHall', label: '홀' },
  { key: 'maintenanceCompany', label: '유지보수 회사' },
  { key: 'ownerName', label: '소유자' },
  { key: 'serviceName', label: '서비스명' },
  { key: 'serverGroupName', label: '서버그룹명' },
  { key: 'systemManager', label: '시스템 담당자' },
  { key: 'usagePurpose', label: '사용용도' },
  { key: 'osVersion', label: 'OS버전' },
  { key: 'osArchitecture', label: 'OS 아키텍쳐' },
  { key: 'oobMac', label: 'OOB MAC' },
];

const dateFields: { key: keyof EnterpriseAssetDto; label: string }[] = [
  { key: 'maintenanceStartDate', label: '유지보수 시작일' },
  { key: 'maintenanceEndDate', label: '유지보수 종료일' },
  { key: 'receivedDate', label: '입고일' },
  { key: 'disposedDate', label: '폐기일' },
];

/** 서버 조회 필터. owner=업체명(대시보드 companyName 그대로), loc=위치 key, label=화면 표시용 위치 이름. */
export type EnterpriseSearchFilter = { owner: string; loc: string | null; label: string | null };

export function EnterpriseAssetsView({
  apiBaseUrl,
  onNotify,
  currentUser,
  purpose = 'registration',
  initialFilter = null,
  onOpenAs,
}: {
  apiBaseUrl: string;
  onNotify: NotifyHandler;
  currentUser: AppUserDto | null;
  purpose?: 'registration' | 'search';
  // 대시보드에서 위치를 눌러 들어올 때 넘어온다. 마운트 시 한 번만 읽는다.
  initialFilter?: EnterpriseSearchFilter | null;
  // 서버 상세 기술지원 이력 [기술지원 화면에서 열기] — App 이 기술지원 탭으로 전환하고 그 건을 연다.
  onOpenAs?: (asId: number, ticketId: number | null) => void;
}) {
  // 삭제는 백엔드가 ADMIN·ENGINEER·PRODUCTION 허용 — UI 정합상 버튼도 같은 조건에서만 노출.
  const canDelete =
    currentUser?.role === 'ADMIN' ||
    currentUser?.role === 'ENGINEER' ||
    currentUser?.role === 'PRODUCTION';
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [assets, setAssets] = useState<PageResponse<EnterpriseAssetDto> | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<EnterpriseAssetDto | null>(null);
  const [editingAsset, setEditingAsset] = useState<EnterpriseAssetDto>(emptyAsset);
  const [previewRows, setPreviewRows] = useState<EnterpriseAssetDto[]>([]);
  const [previewFileName, setPreviewFileName] = useState('');
  const [previewProjectName, setPreviewProjectName] = useState('');
  const [previewEndUser, setPreviewEndUser] = useState('');
  const [previewImportFileId, setPreviewImportFileId] = useState<number | null>(null);
  // 이미 등록된 서버(일련번호) — 기본은 건너뛰고, 체크하면 엑셀 내용으로 갱신한다.
  const [previewExisting, setPreviewExisting] = useState<string[]>([]);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [revisions, setRevisions] = useState<EnterpriseAssetRevisionLogDto[]>([]);
  const [mode, setMode] = useState<'list' | 'manual' | 'preview'>(() => purpose === 'registration' ? 'manual' : 'list');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // 업체·위치 필터는 조회 화면에서만 쓴다. owner '' = 전체.
  const [filter, setFilter] = useState<EnterpriseSearchFilter>(
    () => initialFilter ?? { owner: '', loc: null, label: null },
  );
  const [companies, setCompanies] = useState<EnterpriseCompanyDashboardDto[]>([]);
  // 고른 국사. 화면에서 랙 칩을 보여주는 단계로만 쓴다(백엔드는 loc 정확일치만 지원).
  const [pickedSite, setPickedSite] = useState<string | null>(null);

  // nextFilter·nextQuery 는 상태 반영 전에 바로 조회해야 할 때 넘긴다(업체·위치 변경, 초기화 직후).
  const loadAssets = useCallback(async (nextPage = page, nextFilter: EnterpriseSearchFilter = filter, nextQuery = query) => {
    setIsLoading(true);
    try {
      const data = await searchEnterpriseAssets(apiBaseUrl, {
        q: nextQuery,
        owner: purpose === 'search' ? nextFilter.owner : undefined,
        loc: purpose === 'search' ? nextFilter.loc ?? undefined : undefined,
        page: nextPage,
        size: 20,
      });
      setAssets(data);
      setPage(data.page);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '엔터프라이즈 서버 조회 실패', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, onNotify, page, query, purpose, filter]);

  const applyFilter = (next: EnterpriseSearchFilter) => {
    setFilter(next);
    void loadAssets(0, next);
  };

  useEffect(() => {
    if (purpose === 'search') {
      void loadAssets(0);
      // 업체·위치 목록은 대시보드 집계를 그대로 쓴다. 실패해도 검색은 된다.
      fetchEnterpriseDashboard(apiBaseUrl)
        .then(data => setCompanies(data.companies))
        .catch(() => setCompanies([]));
    }
  }, [purpose]);

  const filterCompany = companies.find(c => c.companyName === filter.owner);
  const siteGroups = groupBySite(filterCompany?.locations ?? []);
  // 대시보드에서 랙을 골라 들어오면 그 랙의 국사를 선택된 것으로 본다.
  const activeSite = pickedSite
    ?? siteGroups.find(g => g.site === filter.loc || g.items.some(loc => loc.key === filter.loc))?.site
    ?? null;
  const activeSiteGroup = siteGroups.find(g => g.site === activeSite);

  const pickOwner = (owner: string) => {
    setPickedSite(null);
    applyFilter({ owner, loc: null, label: null });
  };

  // 국사만 눌러도 그 국사로 거른다(loc 에 '|' 없이 국사명). 다시 누르면 해제.
  // ponytail: '국사 미지정' 묶음은 보낼 국사명이 없어 존/랙 칩으로만 거른다.
  const pickSite = (site: string) => {
    if (activeSite === site && filter.loc === site) {
      setPickedSite(null);
      applyFilter({ owner: filter.owner, loc: null, label: null });
      return;
    }
    setPickedSite(site);
    applyFilter(site === NO_SITE_LABEL
      ? { owner: filter.owner, loc: null, label: null }
      : { owner: filter.owner, loc: site, label: site });
  };

  const resetSearch = () => {
    const next = { owner: '', loc: null, label: null };
    setQuery('');
    setPickedSite(null);
    setFilter(next);
    void loadAssets(0, next, '');
  };

  const conditionText = [
    query.trim() ? `'${query.trim()}'` : null,
    filter.owner || '전체 업체',
    filter.label ?? activeSite,
  ].filter(Boolean).join(' · ');

  const selectAsset = async (assetId: number) => {
    try {
      const [detail, logs] = await Promise.all([
        fetchEnterpriseAsset(apiBaseUrl, assetId),
        fetchEnterpriseAssetRevisions(apiBaseUrl, assetId),
      ]);
      setSelectedAsset(detail);
      setEditingAsset(detail);
      setRevisions(logs);
      setMode('manual');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '상세 조회 실패', 'error');
    }
  };

  const handlePreviewExcel = async (file: File | null) => {
    if (!file) return;
    setIsLoading(true);
    try {
      const preview = await previewEnterpriseAssetExcel(apiBaseUrl, file);
      setPreviewRows(preview.rows);
      setPreviewFileName(preview.fileName);
      setPreviewImportFileId(preview.importFileId ?? null);
      setPreviewExisting(preview.existingSerials ?? []);
      setUpdateExisting(false);
      setPreviewProjectName(guessProjectNameFromFileName(preview.fileName || file.name));
      setPreviewEndUser(guessEndUserFromFileName(preview.fileName || file.name));
      setSelectedAsset(preview.rows[0] ?? null);
      setEditingAsset(preview.rows[0] ?? emptyAsset);
      setMode('preview');
      onNotify(`${preview.totalRows}건을 인식했습니다. 저장 전 내용을 확인하세요.`, 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '엑셀 인식 실패', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadSourceFile = async (asset: EnterpriseAssetDto) => {
    if (asset.sourceFileId == null) return;
    try {
      await downloadEnterpriseAssetImportFile(apiBaseUrl, asset.sourceFileId, asset.sourceFileName || '원본.xlsx');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '원본 엑셀 다운로드 실패', 'error');
    }
  };

  // 미리보기를 비우고 업로드 전 화면으로 — 저장 완료와 [업로드 취소]가 같이 쓴다.
  const resetPreview = async () => {
    setPreviewRows([]);
    setPreviewFileName('');
    setPreviewProjectName('');
    setPreviewEndUser('');
    setPreviewImportFileId(null);
    setPreviewExisting([]);
    setUpdateExisting(false);
    setSelectedAsset(null);
    setEditingAsset(emptyAsset);
    if (purpose === 'search') {
      setMode('list');
      await loadAssets(0);
    } else {
      setAssets(null);
      setMode('manual');
    }
  };

  const handleCancelPreview = () => {
    if (previewRows.length > 0 && !window.confirm('업로드한 내용을 저장하지 않고 취소할까요?')) return;
    void resetPreview();
  };

  const handleSavePreview = async () => {
    if (previewRows.length === 0) return;
    if (previewFileDupKeys.size > 0) {
      onNotify('파일 안에 같은 일련번호가 있습니다. 한 행만 남기고 ✕로 제외하세요.', 'error');
      return;
    }
    const targetRows = updateExisting ? previewRows : previewRows.filter(row => !isPreviewExisting(row));
    if (targetRows.length === 0) {
      onNotify('저장할 새 서버가 없습니다. 기존 서버를 갱신하려면 [이미 등록된 서버도 갱신]을 체크하세요.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const projectName = previewProjectName.trim() || null;
      const endUser = previewEndUser.trim();
      // 엑셀 소유자 칸이 비어 있는 행만 납품처로 채운다(엑셀에 적힌 소유자는 그대로 둔다).
      const rows = targetRows.map(row => ({ ...row, projectName, ownerName: row.ownerName?.trim() || endUser || null }));
      await commitEnterpriseAssetImport(apiBaseUrl, previewFileName, rows, previewImportFileId);
      const skipped = previewRows.length - targetRows.length;
      onNotify(`서버 ${rows.length}대 저장 완료${skipped ? ` · 이미 등록된 ${skipped}대는 건너뜀` : ''}`, 'success');
      await resetPreview();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '저장 실패', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveManual = async () => {
    if (!editingAsset.serialNumber.trim()) {
      onNotify('일련번호는 필수입니다.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const saved = editingAsset.id
        ? await updateEnterpriseAsset(apiBaseUrl, editingAsset.id, editingAsset)
        : await createEnterpriseAsset(apiBaseUrl, editingAsset);
      setSelectedAsset(saved);
      setEditingAsset(saved);
      onNotify(editingAsset.id ? '수정 이력을 저장했습니다.' : '서버를 등록했습니다.', 'success');
      if (purpose === 'search') {
        await loadAssets(0);
      } else if (!editingAsset.id) {
        setSelectedAsset(null);
        setEditingAsset(emptyAsset);
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '저장 실패', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingAsset.id || !window.confirm('이 엔터프라이즈 서버를 삭제 처리할까요?')) return;
    try {
      await deleteEnterpriseAsset(apiBaseUrl, editingAsset.id);
      onNotify('삭제 처리했습니다.', 'success');
      setSelectedAsset(null);
      setEditingAsset(emptyAsset);
      if (purpose === 'search') {
        setMode('list');
        await loadAssets(0);
      } else {
        setMode('manual');
        setAssets(null);
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '삭제 실패', 'error');
    }
  };

  const handleRemovePreviewRow = (asset: EnterpriseAssetDto) => {
    const key = asset.sourceRowNumber ?? asset.serialNumber;
    if (!window.confirm(`미리보기에서 ${asset.serialNumber || '선택한 시스템'} 행을 제외할까요?`)) return;

    setPreviewRows(prev => {
      const next = prev.filter(row => (row.sourceRowNumber ?? row.serialNumber) !== key);
      const nextSelected = next[0] ?? null;
      setSelectedAsset(nextSelected);
      setEditingAsset(nextSelected ?? emptyAsset);
      return next;
    });
    onNotify('미리보기에서 제외했습니다. 최종 저장에는 포함되지 않습니다.', 'info');
  };

  const updateEditingField = (key: keyof EnterpriseAssetDto, value: string | number | null) => {
    setEditingAsset(prev => ({ ...prev, [key]: value }));
    if (mode === 'preview' && selectedAsset?.sourceRowNumber != null) {
      setPreviewRows(prev => prev.map(row => (
        row.sourceRowNumber === selectedAsset.sourceRowNumber ? { ...row, [key]: value } : row
      )));
    }
  };

  const updateComponent = (index: number, patch: Partial<EnterpriseAssetComponentDto>) => {
    const components = editingAsset.components.map((item, i) => (i === index ? { ...item, ...patch } : item));
    setEditingAsset(prev => ({ ...prev, components }));
    if (mode === 'preview' && selectedAsset?.sourceRowNumber != null) {
      setPreviewRows(prev => prev.map(row => (
        row.sourceRowNumber === selectedAsset.sourceRowNumber ? { ...row, components } : row
      )));
    }
  };

  const addComponent = (type: EnterpriseComponentType = 'CPU') => {
    const next: EnterpriseAssetComponentDto = {
      componentType: type,
      slotName: type,
      quantity: 1,
      sortOrder: editingAsset.components.length + 1,
    };
    setEditingAsset(prev => ({ ...prev, components: [...prev.components, next] }));
  };

  const removeComponent = (index: number) => {
    setEditingAsset(prev => ({ ...prev, components: prev.components.filter((_, i) => i !== index) }));
  };

  const previewList = mode === 'preview' ? previewRows : assets?.content ?? [];
  // 중복 판정 — 일련번호 앞뒤 공백·대소문자 무시. 파일 안 중복은 행을 빼거나 고치면 바로 다시 계산된다.
  const serialKey = (v?: string | null) => (v ?? '').trim().toUpperCase();
  const previewExistingKeys = new Set(previewExisting.map(serialKey));
  const isPreviewExisting = (row: EnterpriseAssetDto) => previewExistingKeys.has(serialKey(row.serialNumber));
  const previewFileDupKeys = (() => {
    const seen = new Set<string>(), dup = new Set<string>();
    previewRows.forEach(row => {
      const k = serialKey(row.serialNumber);
      if (!k) return;
      if (seen.has(k)) dup.add(k); else seen.add(k);
    });
    return dup;
  })();
  const previewExistingCount = previewRows.filter(isPreviewExisting).length;
  const previewSaveCount = updateExisting ? previewRows.length : previewRows.length - previewExistingCount;
  const previewWarningCount = mode === 'preview'
    ? previewRows.reduce((acc, r) => acc + ((r.warnings?.length ?? 0) > 0 ? 1 : 0), 0)
    : 0;

  return (
    <div className="enterprise-view">
      {purpose === 'registration' ? (
        <div className="reg-mode-tabs enterprise-registration-tabs">
          <button
            className={`reg-mode-tab ${mode === 'manual' ? 'is-active' : ''}`}
            onClick={() => {
              setSelectedAsset(null);
              setEditingAsset(emptyAsset);
              setRevisions([]);
              setMode('manual');
            }}
            type="button">
            수기 등록
          </button>
          <label className="reg-mode-tab enterprise-upload-tab">
            엑셀 업로드
            <input
              hidden
              type="file"
              accept=".xlsx"
              onChange={e => {
                void handlePreviewExcel(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
            />
          </label>
        </div>
      ) : (
        <section className="panel delivery-search-panel">
          <div className="delivery-search-header">
            <div>
              <span className="delivery-kicker">서버 조회</span>
              <h2>엔터프라이즈 서버 조회</h2>
            </div>
            <div className="delivery-active-filter">
              <span>현재 조건</span>
              <strong>{conditionText}</strong>
            </div>
          </div>

          <div className="enterprise-search-row">
            <input
              className="text-input"
              placeholder="일련번호, 호스트명, 모델, 설치위치로 검색"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && void loadAssets(0)}
            />
            <button className="ghost-button is-small" type="button" onClick={() => void loadAssets(0)} disabled={isLoading}>
              {isLoading ? '검색 중...' : '검색'}
            </button>
          </div>

          <div className="delivery-preset-row">
            <span className="delivery-kicker enterprise-chip-label">업체</span>
            <button
              className={`date-preset-button ${filter.owner === '' ? 'is-active' : ''}`}
              type="button"
              onClick={() => pickOwner('')}
            >
              전체
            </button>
            {/* 목록에 없는 업체로 들어온 경우(대시보드 집계 실패 등)에도 선택 상태가 보이게 한다. */}
            {filter.owner && !filterCompany ? (
              <button className="date-preset-button is-active" type="button">{filter.owner}</button>
            ) : null}
            {companies.map(c => (
              <button
                key={c.companyName}
                className={`date-preset-button ${filter.owner === c.companyName ? 'is-active' : ''}`}
                type="button"
                onClick={() => pickOwner(c.companyName)}
              >
                {c.companyName} {c.totalAssets.toLocaleString()}
              </button>
            ))}
            <button className="date-preset-button reset-button" type="button" onClick={resetSearch}>
              초기화
            </button>
          </div>

          {siteGroups.length ? (
            <div className="delivery-preset-row enterprise-chip-scroll">
              <span className="delivery-kicker enterprise-chip-label">국사</span>
              {siteGroups.map(g => (
                <button
                  key={g.site}
                  className={`date-preset-button ${activeSite === g.site ? 'is-active' : ''}`}
                  type="button"
                  onClick={() => pickSite(g.site)}
                >
                  {g.site} {g.count.toLocaleString()}
                </button>
              ))}
            </div>
          ) : null}

          {activeSiteGroup ? (
            <div className="delivery-preset-row enterprise-chip-scroll">
              <span className="delivery-kicker enterprise-chip-label">존 / 랙</span>
              {activeSiteGroup.items.map(loc => {
                const isActive = filter.loc === loc.key;
                return (
                  <button
                    key={loc.key}
                    className={`date-preset-button ${isActive ? 'is-active' : ''}`}
                    type="button"
                    onClick={() => {
                      setPickedSite(activeSiteGroup.site);
                      // 랙을 다시 누르면 국사 필터로 돌아간다.
                      const siteOnly = activeSiteGroup.site === NO_SITE_LABEL
                        ? { owner: filter.owner, loc: null, label: null }
                        : { owner: filter.owner, loc: activeSiteGroup.site, label: activeSiteGroup.site };
                      applyFilter(isActive ? siteOnly : { owner: filter.owner, loc: loc.key, label: loc.label });
                    }}
                  >
                    {zoneRackLabel(loc)} {loc.count.toLocaleString()}
                  </button>
                );
              })}
            </div>
          ) : null}
        </section>
      )}

      {mode === 'preview' ? (
        <div className="enterprise-import-banner">
          <ol className="enterprise-import-steps">
            <li className="is-done">
              <span className="step-num">1</span>
              <span className="step-label">업로드</span>
            </li>
            <li className="is-active">
              <span className="step-num">2</span>
              <span className="step-label">검수 · 수정</span>
            </li>
            <li>
              <span className="step-num">3</span>
              <span className="step-label">저장</span>
            </li>
          </ol>

          <div className="enterprise-import-summary">
            <span className="chip chip-ok">인식 {previewRows.length}건</span>
            {previewWarningCount > 0 ? (
              <span className="chip chip-warn">⚠ 확인필요 {previewWarningCount}건</span>
            ) : (
              <span className="chip chip-ok-soft">확인필요 없음</span>
            )}
            {previewExistingCount > 0 ? (
              <span className="chip chip-warn" title="이미 TMS에 있는 서버입니다">이미 등록 {previewExistingCount}대</span>
            ) : null}
            {previewFileDupKeys.size > 0 ? (
              <span className="chip chip-warn">파일 내 중복 {previewFileDupKeys.size}건</span>
            ) : null}
            {previewFileName ? (
              <span className="enterprise-import-filename" title={previewFileName}>📄 {previewFileName}</span>
            ) : null}
            <label className="enterprise-import-project">
              <span>사업명</span>
              <input
                className="text-input"
                value={previewProjectName}
                onChange={e => setPreviewProjectName(e.target.value)}
                placeholder="전체 행에 적용됩니다"
              />
            </label>
            <label className="enterprise-import-project">
              <span>납품처(엔드유저)</span>
              <input
                className="text-input"
                value={previewEndUser}
                onChange={e => setPreviewEndUser(e.target.value)}
                placeholder="예: ZetaCorp, ZetaNet — 소유자가 빈 행에 적용"
              />
            </label>
          </div>

          <div className="enterprise-import-actions">
            {previewExistingCount > 0 ? (
              <label className="enterprise-import-update-existing" title="체크하지 않으면 이미 등록된 서버는 건너뜁니다. 체크하면 엑셀 내용으로 갱신되고 이전 값은 수정 기록에 남습니다.">
                <input type="checkbox" checked={updateExisting} onChange={e => setUpdateExisting(e.target.checked)} />
                이미 등록된 {previewExistingCount}대도 엑셀 내용으로 갱신
              </label>
            ) : null}
            <button className="ghost-button is-small" type="button" onClick={handleCancelPreview} disabled={isSaving}>
              업로드 취소
            </button>
            <label className="ghost-button is-small enterprise-import-reupload">
              ← 다시 업로드
              <input
                hidden
                type="file"
                accept=".xlsx"
                onChange={e => {
                  void handlePreviewExcel(e.target.files?.[0] ?? null);
                  e.currentTarget.value = '';
                }}
              />
            </label>
            <button
              className="primary-button enterprise-import-save"
              onClick={() => void handleSavePreview()}
              disabled={isSaving || previewSaveCount === 0 || previewFileDupKeys.size > 0}
              title={previewFileDupKeys.size > 0 ? '파일 안 중복 일련번호를 먼저 정리하세요' : undefined}>
              {isSaving ? '저장중...' : `저장 (${previewSaveCount}대)`}
            </button>
          </div>
        </div>
      ) : null}

      {purpose === 'registration' && mode === 'manual' ? (
        <EnterpriseManualRegistrationForm
          apiBaseUrl={apiBaseUrl}
          asset={editingAsset}
          isSaving={isSaving}
          onAddComponent={addComponent}
          onChangeComponent={updateComponent}
          onChangeField={updateEditingField}
          onRemoveComponent={removeComponent}
          onReplaceAsset={setEditingAsset}
          onSave={handleSaveManual}
        />
      ) : (

      <div className="enterprise-layout">
        <section className="panel delivery-result-panel enterprise-list-card">
          <div className="panel-heading delivery-result-heading">
            <div>
              <span className="delivery-kicker">{mode === 'preview' ? '엑셀 인식' : '조회 결과'}</span>
              <h3>{mode === 'preview' ? '인식된 서버' : '서버 목록'}</h3>
              <span className="search-condition-text">
                {(mode === 'preview' ? previewList.length : assets?.totalElements ?? 0).toLocaleString()}건
                {isLoading ? ' · 불러오는 중...' : ''}
              </span>
            </div>
          </div>
          {mode === 'preview' ? (
          <div className="enterprise-asset-list">
            {previewList.map(asset => {
                const isSelected = selectedAsset?.serialNumber === asset.serialNumber;
                const isFileDup = mode === 'preview' && previewFileDupKeys.has(serialKey(asset.serialNumber));
                const isExisting = mode === 'preview' && isPreviewExisting(asset);
                const hasWarning = (asset.warnings?.length ?? 0) > 0 || isFileDup;
                return (
                  <button
                    key={asset.id ?? asset.sourceRowNumber ?? asset.serialNumber}
                    className={`enterprise-asset-card${isSelected ? ' is-selected' : ''}${hasWarning ? ' is-warning-row' : ''}`}
                    type="button"
                    onClick={() => {
                      if (mode === 'preview') {
                        setSelectedAsset(asset);
                        setEditingAsset(asset);
                      } else if (asset.id) {
                        void selectAsset(asset.id);
                      }
                    }}
                  >
                    <span className="enterprise-asset-card-top">
                      <strong>{asset.serialNumber || '-'}</strong>
                      {isSelected ? <em>선택됨</em> : null}
                      {isFileDup ? <em className="is-warning">⚠ 파일 내 중복</em>
                        : hasWarning ? <em className="is-warning">⚠ 확인 필요</em> : null}
                      {isExisting ? <em className="is-existing">{updateExisting ? '이미 등록 · 갱신' : '이미 등록 · 건너뜀'}</em> : null}
                    </span>
                    <span className="enterprise-asset-card-main">
                      <b>{asset.hostName || asset.model || '호스트명 없음'}</b>
                      {asset.manufacturer || asset.model ? (
                        <small>· {asset.manufacturer || '-'}{asset.model ? ` · ${asset.model}` : ''}</small>
                      ) : null}
                    </span>
                    <span className="enterprise-asset-card-meta">
                      <small>{asset.ownerName || asset.maintenanceCompany || '업체 미지정'}{asset.projectName ? ` · ${asset.projectName}` : ''}</small>
                      <small>{formatLocation(asset)}</small>
                    </span>
                    {mode === 'preview' ? (
                      <span
                        className="enterprise-asset-card-remove"
                        role="button"
                        tabIndex={0}
                        title="이 행을 미리보기에서 제외"
                        aria-label="행 제외"
                        onClick={e => {
                          e.stopPropagation();
                          handleRemovePreviewRow(asset);
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            handleRemovePreviewRow(asset);
                          }
                        }}
                      >
                        ✕
                      </span>
                    ) : null}
                  </button>
                );
              })}
              {previewList.length === 0 ? (
                <div className="empty-state">엑셀 업로드 또는 수기 등록을 시작하세요.</div>
              ) : null}
          </div>
          ) : (
          <div className="table enterprise-table enterprise-asset-table">
            <div className="table-row table-head">
              <span>일련번호</span>
              <span>모델</span>
              <span>사업명</span>
              <span>설치위치</span>
            </div>
            {previewList.map(asset => (
              <div
                key={asset.id ?? asset.serialNumber}
                className={`table-row table-body-row dashboard-delivery-row${selectedAsset?.id != null && selectedAsset.id === asset.id ? ' is-selected' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => asset.id && void selectAsset(asset.id)}
                onKeyDown={e => {
                  if ((e.key === 'Enter' || e.key === ' ') && asset.id) {
                    e.preventDefault();
                    void selectAsset(asset.id);
                  }
                }}
              >
                <span title={asset.serialNumber}>{asset.serialNumber || '-'}</span>
                <span title={asset.model ?? undefined}>{asset.model || '-'}</span>
                <span title={asset.projectName ?? undefined}>{asset.projectName || '-'}</span>
                <span title={formatLocation(asset)}>{formatLocation(asset)}</span>
              </div>
            ))}
            {previewList.length === 0 ? (
              <div className="empty-state">{isLoading ? '불러오는 중...' : '검색 결과가 없습니다.'}</div>
            ) : null}
          </div>
          )}
          {mode !== 'preview' && assets ? (
            <div className="pagination-bar">
              <button className="ghost-button is-small" disabled={assets.page <= 0} onClick={() => void loadAssets(assets.page - 1)}>
                이전
              </button>
              <span>{assets.page + 1} / {Math.max(assets.totalPages, 1)}</span>
              <button className="ghost-button is-small" disabled={assets.page + 1 >= assets.totalPages} onClick={() => void loadAssets(assets.page + 1)}>
                다음
              </button>
            </div>
          ) : null}
        </section>

        <section className="enterprise-detail-card">
          {mode === 'list' && !selectedAsset ? (
            <div className="empty-state">
              {purpose === 'search' ? '조회할 시스템을 선택하세요.' : '서버를 선택하거나 수기 등록을 시작하세요.'}
            </div>
          ) : (
            <EnterpriseAssetEditor
              asset={editingAsset}
              revisions={revisions}
              asHistory={mode !== 'preview' && selectedAsset?.id != null
                ? <EnterpriseAsHistory key={selectedAsset.id} apiBaseUrl={apiBaseUrl} asset={selectedAsset} onNotify={onNotify} onOpenAs={onOpenAs} />
                : null}
              onAddComponent={addComponent}
              onChangeComponent={updateComponent}
              onChangeField={updateEditingField}
              onDelete={handleDelete}
              canDelete={canDelete}
              onRemoveComponent={removeComponent}
              onSave={handleSaveManual}
              onDownloadSourceFile={handleDownloadSourceFile}
              isSaving={isSaving}
              isPreview={mode === 'preview'}
            />
          )}
        </section>
      </div>
      )}
    </div>
  );
}

// 수기 등록 — 필수에 가까운 칸만 펼쳐 두고, 고객 관리번호·OS 같은 선택 칸은 [추가 정보]에 접어 둔다.
// 입력을 덜 하게: 기존 서버 복사, 사업명 고르면 같은 사업 서버의 고객·유지보수·국사 채우기, 칸마다 기존 값 자동완성.
const COPY_CLEARED_NOTE = '일련번호·호스트명·열·랙·홀·관리번호(CI·고객 자산·EXT)·OOB MAC·NIC IP/MAC은 비웠습니다.';

// 복사본 — 서버마다 달라야 하는 값과 리비전/파일 출처는 비운다.
function copyAssetForNew(src: EnterpriseAssetDto): EnterpriseAssetDto {
  return {
    ...src,
    id: null, originId: null, revisionId: null, isLatest: null,
    serialNumber: '', hostName: null, oobMac: null,
    locationRow: null, locationRack: null, locationHall: null, // 같은 국사·존이라도 자리는 서버마다 다르다
    ciNumber: null, ownerAssetNumber: null, extAssetNumber: null,
    sourceFileName: null, sourceFileId: null, sourceRowNumber: null, warnings: undefined,
    createdByUserId: null, createdByUserName: null, updatedByUserId: null, updatedByUserName: null,
    createdAt: null, updatedAt: null,
    internalStatus: 'ACTIVE',
    components: src.components.map((c, i) => ({ ...c, id: null, ipAddress: null, macAddress: null, sortOrder: i + 1 })),
  };
}

const EXTRA_FIELDS: { key: keyof EnterpriseAssetDto; label: string; wide?: boolean }[] = [
  { key: 'ciNumber', label: 'CI번호' },
  { key: 'ownerAssetNumber', label: '고객 자산번호' },
  { key: 'extAssetNumber', label: 'EXT번호' },
  { key: 'oobMac', label: 'OOB MAC' },
  { key: 'serviceName', label: '서비스명' },
  { key: 'serverGroupName', label: '서버그룹명' },
  { key: 'systemManager', label: '시스템 담당자' },
  { key: 'hwType', label: 'H/W 타입' },
  { key: 'osVersion', label: 'OS 버전' },
  { key: 'osArchitecture', label: 'OS 아키텍처' },
  { key: 'assetStatus', label: '서버 상태' },
  { key: 'usagePurpose', label: '사용 용도', wide: true },
];

function EnterpriseManualRegistrationForm({
  apiBaseUrl,
  asset,
  isSaving,
  onAddComponent,
  onChangeComponent,
  onChangeField,
  onRemoveComponent,
  onReplaceAsset,
  onSave,
}: {
  apiBaseUrl: string;
  asset: EnterpriseAssetDto;
  isSaving: boolean;
  onAddComponent: (type: EnterpriseComponentType) => void;
  onChangeComponent: (index: number, patch: Partial<EnterpriseAssetComponentDto>) => void;
  onChangeField: (key: keyof EnterpriseAssetDto, value: string | number | null) => void;
  onRemoveComponent: (index: number) => void;
  onReplaceAsset: (asset: EnterpriseAssetDto) => void;
  onSave: () => void;
}) {
  const [values, setValues] = useState<EnterpriseAssetFieldValuesDto | null>(null);
  useEffect(() => {
    fetchEnterpriseAssetFieldValues(apiBaseUrl).then(setValues).catch(() => setValues(null)); // 후보가 없어도 입력은 된다
  }, [apiBaseUrl]);

  // ── 기존 서버 복사 ──
  const [copyQuery, setCopyQuery] = useState('');
  const [copyResults, setCopyResults] = useState<EnterpriseAssetDto[]>([]);
  const [hint, setHint] = useState('');
  const debouncedCopyQuery = useDebouncedValue(copyQuery, 250);
  useEffect(() => {
    const q = debouncedCopyQuery.trim();
    if (q.length < 2) { setCopyResults([]); return; }
    let alive = true;
    searchEnterpriseAssets(apiBaseUrl, { q, size: 8 })
      .then(page => { if (alive) setCopyResults(page.content); })
      .catch(() => { if (alive) setCopyResults([]); });
    return () => { alive = false; };
  }, [apiBaseUrl, debouncedCopyQuery]);

  const copyFrom = (src: EnterpriseAssetDto) => {
    onReplaceAsset(copyAssetForNew(src));
    setCopyQuery('');
    setCopyResults([]);
    setHint(`${src.serialNumber} 정보를 복사했습니다. ${COPY_CLEARED_NOTE}`);
  };

  // ── 사업명을 기존 값으로 고르면 같은 사업 서버의 고객·유지보수·국사를 빈 칸에만 채운다 ──
  const fillFromProject = async (projectName: string) => {
    if (!values?.projectNames.includes(projectName)) return;
    try {
      const page = await searchEnterpriseAssets(apiBaseUrl, { q: projectName, size: 20 });
      const ref = page.content.find(a => a.projectName === projectName);
      if (!ref) return;
      const keys: (keyof EnterpriseAssetDto)[] = ['ownerName', 'maintenanceCompany', 'maintenanceStartDate', 'maintenanceEndDate', 'locationSite'];
      const filled = keys.filter(k => !asset[k] && ref[k]);
      filled.forEach(k => onChangeField(k, ref[k] as string));
      if (filled.length) setHint(`같은 사업의 기존 서버(${ref.serialNumber})에서 고객·유지보수 정보를 채웠습니다. 다르면 고쳐 주세요.`);
    } catch { /* 채우기는 편의 기능 — 실패해도 직접 입력하면 된다 */ }
  };

  const text = (key: keyof EnterpriseAssetDto, opts: { placeholder?: string; list?: string; onBlur?: (v: string) => void } = {}) => (
    <input
      className="ereg-input"
      value={(asset[key] as string | null | undefined) ?? ''}
      onChange={e => onChangeField(key, e.target.value || null)}
      onBlur={opts.onBlur ? e => opts.onBlur?.(e.target.value) : undefined}
      placeholder={opts.placeholder}
      list={opts.list}
      autoComplete="off"
    />
  );
  const date = (key: keyof EnterpriseAssetDto) => (
    <input
      className="ereg-input"
      type="date"
      max="9999-12-31"
      value={(asset[key] as string | null | undefined) ?? ''}
      onChange={e => onChangeField(key, e.target.value || null)}
    />
  );

  const extraFilled = EXTRA_FIELDS.filter(f => asset[f.key]).length + (asset.notes ? 1 : 0);
  const ready = [
    { label: '일련번호', ok: Boolean(asset.serialNumber.trim()) },
    { label: '사업명', ok: Boolean(asset.projectName?.trim()) },
    { label: '모델', ok: Boolean(asset.model?.trim()) },
    { label: '위치', ok: Boolean(asset.locationSite?.trim()) },
    { label: '고객', ok: Boolean(asset.ownerName?.trim()) },
    { label: '하드웨어', ok: asset.components.length > 0 },
  ];

  return (
    <div className="ereg">
      <datalist id="ereg-projects">{values?.projectNames.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="ereg-sites">{values?.sites.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="ereg-zones">{values?.zones.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="ereg-owners">{values?.owners.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="ereg-maint">{values?.maintenanceCompanies.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="ereg-makers">{values?.manufacturers.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="ereg-models">{values?.models.map(v => <option key={v} value={v} />)}</datalist>

      <div className="ereg-main">
        <section className="ereg-quick">
          <div className="ereg-quick-text">
            <strong>같은 구성의 서버가 이미 있나요?</strong>
            <span>기존 서버를 골라 복사하면 일련번호·호스트명·자리(열·랙·홀)만 새로 적으면 됩니다. 여러 대를 한 번에 넣을 땐 [엑셀 업로드]가 빠릅니다.</span>
          </div>
          <div className="ereg-copy">
            <input
              className="ereg-input"
              value={copyQuery}
              onChange={e => setCopyQuery(e.target.value)}
              placeholder="복사할 서버 — 일련번호·호스트명·모델·사업명으로 검색"
              autoComplete="off"
            />
            {copyResults.length > 0 ? (
              <ul className="ereg-copy-list">
                {copyResults.map(a => (
                  <li key={a.id ?? a.serialNumber}>
                    <button type="button" onClick={() => copyFrom(a)}>
                      <strong>{a.serialNumber}</strong>
                      <span>{[a.model, a.projectName].filter(Boolean).join(' · ')}</span>
                      <em>{formatLocation(a)}</em>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          {hint ? <p className="ereg-hint">{hint}</p> : null}
        </section>

        <section className="ereg-card">
          <h3>서버</h3>
          <div className="ereg-grid">
            <label><span>일련번호 <em>*</em></span>{text('serialNumber', { placeholder: '예: A1B2C3D4' })}</label>
            <label><span>호스트명</span>{text('hostName')}</label>
            <label>
              <span>유닛 수(U)</span>
              <input
                className="ereg-input"
                type="number"
                min="0"
                value={asset.unitSize ?? ''}
                onChange={e => onChangeField('unitSize', e.target.value ? Number(e.target.value) : null)}
              />
            </label>
            <label className="is-full"><span>사업명</span>{text('projectName', { list: 'ereg-projects', placeholder: '기존 사업은 목록에서 고르면 고객·유지보수 정보가 채워집니다', onBlur: v => void fillFromProject(v) })}</label>
            <label><span>제조사</span>{text('manufacturer', { list: 'ereg-makers' })}</label>
            <label className="is-span2"><span>모델</span>{text('model', { list: 'ereg-models' })}</label>
          </div>
        </section>

        <section className="ereg-card">
          <h3>설치 위치</h3>
          <div className="ereg-grid ereg-grid--loc">
            <label><span>국사</span>{text('locationSite', { list: 'ereg-sites', placeholder: '○○국사' })}</label>
            <label><span>존</span>{text('locationZone', { list: 'ereg-zones' })}</label>
            <label><span>열</span>{text('locationRow')}</label>
            <label><span>랙</span>{text('locationRack')}</label>
            <label><span>홀</span>{text('locationHall')}</label>
          </div>
        </section>

        <section className="ereg-card">
          <h3>고객 · 유지보수</h3>
          <div className="ereg-grid">
            <label><span>고객(납품처)</span>{text('ownerName', { list: 'ereg-owners' })}</label>
            <label><span>유지보수 회사</span>{text('maintenanceCompany', { list: 'ereg-maint' })}</label>
            <label><span>입고일</span>{date('receivedDate')}</label>
            <label className="is-span2">
              <span>유지보수 기간</span>
              <span className="ereg-range">{date('maintenanceStartDate')}<i>~</i>{date('maintenanceEndDate')}</span>
            </label>
          </div>
        </section>

        <section className="ereg-card">
          <div className="ereg-card-head">
            <h3>하드웨어 구성 <small>{asset.components.length ? `${asset.components.length}개` : ''}</small></h3>
            <div className="ereg-add">
              {componentTypes.map(type => (
                <button key={type} type="button" className={`ereg-add-chip is-${type.toLowerCase()}`} onClick={() => onAddComponent(type)}>
                  + {type}
                </button>
              ))}
            </div>
          </div>
          <HardwareEditCards
            components={asset.components}
            onChangeComponent={onChangeComponent}
            onRemoveComponent={onRemoveComponent}
          />
        </section>

        <details className="ereg-card ereg-extra">
          <summary>
            <h3>추가 정보 <small>선택 · 고객 관리번호, OS, 담당자, 비고{extraFilled ? ` · ${extraFilled}개 입력됨` : ''}</small></h3>
          </summary>
          <div className="ereg-grid">
            {EXTRA_FIELDS.map(f => (
              <label key={f.key} className={f.wide ? 'is-span2' : undefined}><span>{f.label}</span>{text(f.key)}</label>
            ))}
            <label>
              <span>내부 상태</span>
              <select
                className="ereg-input"
                value={asset.internalStatus ?? 'ACTIVE'}
                onChange={e => onChangeField('internalStatus', e.target.value)}>
                <option value="ACTIVE">운영</option>
                <option value="DISPOSED">폐기</option>
                <option value="CANCELED">삭제</option>
              </select>
            </label>
            <label className="is-full">
              <span>비고</span>
              <textarea
                className="ereg-input"
                rows={3}
                value={asset.notes ?? ''}
                onChange={e => onChangeField('notes', e.target.value || null)}
              />
            </label>
          </div>
        </details>
      </div>

      <aside className="ereg-side">
        <span className="ereg-side-kicker">등록 요약</span>
        <strong className="ereg-side-serial">{asset.serialNumber.trim() || '일련번호 미입력'}</strong>
        <span className="ereg-side-sub">{[asset.manufacturer, asset.model].filter(Boolean).join(' ') || '모델 미입력'}</span>
        <dl>
          <div><dt>사업명</dt><dd>{asset.projectName || '-'}</dd></div>
          <div><dt>위치</dt><dd>{formatLocation(asset)}</dd></div>
          <div><dt>고객</dt><dd>{asset.ownerName || '-'}</dd></div>
          <div><dt>유지보수</dt><dd>{formatRange(asset.maintenanceStartDate, asset.maintenanceEndDate) || '-'}</dd></div>
        </dl>
        <ul className="ereg-check">
          {ready.map(r => <li key={r.label} className={r.ok ? 'is-ok' : undefined}>{r.ok ? '✓' : '·'} {r.label}</li>)}
        </ul>
        <button className="primary-button ereg-save" disabled={isSaving} onClick={() => void onSave()} type="button">
          {isSaving ? '등록 중...' : '서버 등록'}
        </button>
      </aside>
    </div>
  );
}

function EnterpriseAssetEditor({
  asset,
  revisions,
  asHistory,
  isPreview,
  isSaving,
  onAddComponent,
  onChangeComponent,
  onChangeField,
  onDelete,
  canDelete,
  onRemoveComponent,
  onSave,
  onDownloadSourceFile,
}: {
  asset: EnterpriseAssetDto;
  revisions: EnterpriseAssetRevisionLogDto[];
  asHistory: ReactNode;
  isPreview: boolean;
  isSaving: boolean;
  onAddComponent: () => void;
  onChangeComponent: (index: number, patch: Partial<EnterpriseAssetComponentDto>) => void;
  onChangeField: (key: keyof EnterpriseAssetDto, value: string | number | null) => void;
  onDelete: () => void;
  canDelete: boolean;
  onRemoveComponent: (index: number) => void;
  onSave: () => void;
  onDownloadSourceFile: (asset: EnterpriseAssetDto) => void;
}) {
  const [isHardwareEditing, setIsHardwareEditing] = useState(false);

  return (
    <div className="enterprise-editor">
      <div className="detail-header panel-heading">
        <div>
          <h3>{asset.id ? '엔터프라이즈 서버 수정' : isPreview ? '엑셀 인식 결과 수정' : '엔터프라이즈 서버 등록'}</h3>
          <p>{asset.revisionId != null ? `revision ${asset.revisionId}` : '저장 전 데이터'}</p>
        </div>
        <div className="topbar-actions">
          {!isPreview ? (
            <button className="primary-button is-small" onClick={() => void onSave()} disabled={isSaving}>
              {isSaving ? '저장중...' : asset.id ? '수정 저장' : '등록'}
            </button>
          ) : null}
          {asset.id && canDelete ? <button className="ghost-button is-small" onClick={onDelete}>삭제</button> : null}
        </div>
      </div>

      {asset.warnings && asset.warnings.length > 0 ? (
        <div className="warning-banner">
          <strong>확인 필요</strong>
          <span>{asset.warnings.join(', ')}</span>
        </div>
      ) : null}

      <EnterpriseAssetSpec asset={asset} onDownloadSourceFile={onDownloadSourceFile} />

      <div className="detail-header panel-heading">
        <div>
          <h3>하드웨어 구성</h3>
          <p>{asset.components.length}개 품목이 인식되었습니다.</p>
        </div>
        <div className="topbar-actions">
          <button
            className="ghost-button is-small"
            onClick={() => setIsHardwareEditing(value => !value)}
            type="button">
            {isHardwareEditing ? '수정 닫기' : '하드웨어 수정'}
          </button>
          {isHardwareEditing ? (
            <button className="ghost-button is-small" onClick={() => onAddComponent()} type="button">부품 추가</button>
          ) : null}
        </div>
      </div>
      {isHardwareEditing ? (
        <HardwareEditCards
          components={asset.components}
          onChangeComponent={onChangeComponent}
          onRemoveComponent={onRemoveComponent}
        />
      ) : (
        <HardwareSummary components={asset.components} />
      )}

      <details className="enterprise-edit-panel" open={!asset.id && !isPreview}>
        <summary>상세 정보 수정</summary>
        <div className="enterprise-form-grid">
          {textFields.filter(field => !(isPreview && field.key === 'projectName')).map(field => (
            <label key={String(field.key)} className="field-stack">
              <span>{field.label}</span>
              <input
                className="text-input"
                placeholder={field.placeholder}
                value={String(asset[field.key] ?? '')}
                onChange={e => onChangeField(field.key, e.target.value || null)}
              />
            </label>
          ))}
          <label className="field-stack">
            <span>유닛 수</span>
            <input
              className="text-input"
              type="number"
              value={asset.unitSize ?? ''}
              onChange={e => onChangeField('unitSize', e.target.value ? Number(e.target.value) : null)}
            />
          </label>
          {dateFields.map(field => (
            <label key={String(field.key)} className="field-stack">
              <span>{field.label}</span>
              <input
                className="text-input"
                type="date" max="9999-12-31"
                value={String(asset[field.key] ?? '')}
                onChange={e => onChangeField(field.key, e.target.value || null)}
              />
            </label>
          ))}
        </div>

        <label className="field-stack">
          <span>비고</span>
          <textarea
            className="text-input"
            rows={3}
            value={asset.notes ?? ''}
            onChange={e => onChangeField('notes', e.target.value || null)}
          />
        </label>
      </details>

      {asHistory}

      {revisions.length > 0 ? (
        <div className="as-history-list">
          <h3>수정 기록</h3>
          {revisions.map(log => (
            <div key={log.id} className="as-history-card">
              <strong>rev {log.revisionId} · {log.actionType}</strong>
              <span>{log.changeSummary}</span>
              <small>{log.changedByUserName ?? '-'} · {log.createdAt ?? '-'}</small>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// 진행중 먼저, 그다음 마지막 조치일 최신순.
function sortTickets(list: EnterpriseSupportTicketDto[]): EnterpriseSupportTicketDto[] {
  return [...list].sort((a, b) =>
    Number(b.status === 'OPEN') - Number(a.status === 'OPEN')
    || (b.lastActivityDate ?? '').localeCompare(a.lastActivityDate ?? ''));
}

// 서버 상세의 기술지원 이력 — 티켓 단위.
// 이 서버 조치가 걸린 티켓(그 티켓의 모든 조치) + 티켓 없는 이 서버 조치 + 같은 사업의 서버 미확인 티켓.
function EnterpriseAsHistory({
  apiBaseUrl,
  asset,
  onNotify,
  onOpenAs,
}: {
  apiBaseUrl: string;
  asset: EnterpriseAssetDto;
  onNotify: NotifyHandler;
  onOpenAs?: (asId: number, ticketId: number | null) => void;
}) {
  const [ownTickets, setOwnTickets] = useState<EnterpriseSupportTicketDto[] | null>(null);
  const [noTicket, setNoTicket] = useState<EnterpriseAsRequestDto[]>([]);
  const [projectTickets, setProjectTickets] = useState<EnterpriseSupportTicketDto[]>([]);
  // 이 서버(모든 리비전)에 연결된 조치 id — 타임라인에서 '이 서버' 표시용.
  const [ownEntryIds, setOwnEntryIds] = useState<Set<number>>(() => new Set());
  const [expandedId, setExpandedId] = useState<number | null>(null);
  // 사용자가 누른 티켓 블록만 기억. 기본은 진행중=펼침, 완료=접힘, 같은 사업 블록=접힘.
  const [toggled, setToggled] = useState<Map<string, boolean>>(() => new Map());
  const assetId = asset.id;
  const projectName = asset.projectName?.trim() ?? '';

  useEffect(() => {
    if (assetId == null) return;
    let alive = true;
    const loadTickets = (ids: number[]) => Promise.all(ids.map(id => fetchEnterpriseSupportTicket(apiBaseUrl, id)));
    Promise.all([
      fetchEnterpriseAsRequestsByAsset(apiBaseUrl, assetId),
      projectName ? searchEnterpriseSupportTickets(apiBaseUrl, projectName) : Promise.resolve([]),
    ])
      .then(async ([byAsset, projectSummaries]) => {
        const ownIds = [...new Set(byAsset.map(item => item.ticketId).filter((id): id is number => id != null))];
        // 같은 사업 · 대상 서버 미확인 = 사업명이 정확히 같고 연결 서버가 없는 티켓.
        const projectIds = projectSummaries
          .filter(t => t.projectName === projectName && t.serials.length === 0 && !ownIds.includes(t.id))
          .map(t => t.id);
        const [own, project] = await Promise.all([loadTickets(ownIds), loadTickets(projectIds)]);
        if (!alive) return;
        const byDate = (a: EnterpriseAsRequestDto, b: EnterpriseAsRequestDto) => enterpriseAsDate(b).localeCompare(enterpriseAsDate(a));
        setOwnEntryIds(new Set(byAsset.map(item => item.id)));
        setOwnTickets(sortTickets(own));
        setProjectTickets(sortTickets(project));
        setNoTicket(byAsset.filter(item => item.ticketId == null).sort(byDate));
      })
      .catch(e => {
        if (alive) onNotify(e instanceof Error ? e.message : '기술지원 이력 조회 실패', 'error');
      });
    return () => { alive = false; };
  }, [apiBaseUrl, assetId, projectName, onNotify]);

  const toggleEntry = (item: EnterpriseAsRequestDto) => setExpandedId(prev => (prev === item.id ? null : item.id));

  // 조치 제자리 펼침 — 유형·요청자·처리자·날짜·요청/조치 내용 + [기술지원 화면에서 열기].
  const renderDetail = (item: EnterpriseAsRequestDto) => {
    if (expandedId !== item.id) return null;
    const ymd = (v?: string | null) => (v ? v.slice(0, 10) : '-');
    return (
      <div className="eah-detail">
        <dl className="eah-grid">
          <div><dt>지원 유형</dt><dd>{entServiceTypeLabel(item.serviceType)}</dd></div>
          <div><dt>요청자</dt><dd>{item.contactName || '-'}</dd></div>
          <div><dt>처리자</dt><dd>{item.handledByName || '-'}</dd></div>
          <div><dt>접수일</dt><dd>{ymd(item.createdAt)}</dd></div>
          <div><dt>{ENT_DATE_LABEL}</dt><dd>{ymd(item.inboundAt ?? item.visitDate)}</dd></div>
          <div><dt>완료일</dt><dd>{ymd(item.resolvedAt)}</dd></div>
        </dl>
        <div className="eah-block">
          <span>요청 내용</span>
          <p>{item.issueSummary || '-'}</p>
        </div>
        <div className="eah-block">
          <span>지원 내용</span>
          <p>{item.workReport?.trim() || '-'}</p>
        </div>
        {onOpenAs ? (
          <button type="button" className="ghost-button is-small eah-open" onClick={() => onOpenAs(item.id, item.ticketId ?? null)}>
            기술지원 화면에서 열기
          </button>
        ) : null}
      </div>
    );
  };

  const renderItem = (item: EnterpriseAsRequestDto) => (
    <div key={item.id} className={`eah-item${expandedId === item.id ? ' is-open' : ''}`}>
      <EnterpriseAsRow item={item} showTarget={false} isSelected={expandedId === item.id} onClick={() => toggleEntry(item)} />
      {renderDetail(item)}
    </div>
  );

  const renderTicket = (ticket: EnterpriseSupportTicketDto, group: 'own' | 'project') => {
    const key = `${group}-${ticket.id}`;
    const isOpen = toggled.get(key) ?? (group === 'own' && ticket.status === 'OPEN');
    return (
      <div className={`as-group-card eas-group etk-ticket${isOpen ? ' is-open' : ''}`} key={key}>
        <button
          className="etk-line"
          type="button"
          aria-expanded={isOpen}
          onClick={() => setToggled(prev => new Map(prev).set(key, !isOpen))}>
          <TicketLine ticket={ticket} />
        </button>
        {isOpen ? (
          <div className="etk-body">
            <TicketTimeline
              entries={ticket.entries}
              selectedId={expandedId}
              onEntryClick={toggleEntry}
              isHere={entry => ownEntryIds.has(entry.id)}
              renderDetail={renderDetail}
            />
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="as-history-list eas-history">
      <h3>기술지원 이력</h3>
      {ownTickets == null ? (
        <span className="eas-empty">불러오는 중…</span>
      ) : ownTickets.length === 0 && noTicket.length === 0 && projectTickets.length === 0 ? (
        <span className="eas-empty">기술지원 이력 없음</span>
      ) : (
        <>
          {ownTickets.map(t => renderTicket(t, 'own'))}
          {projectTickets.length > 0 ? (
            <>
              <h4 className="eas-subhead">같은 사업 · 대상 서버 미확인</h4>
              {projectTickets.map(t => renderTicket(t, 'project'))}
            </>
          ) : null}
          {noTicket.length > 0 ? (
            <>
              <h4 className="eas-subhead">케이스 없음</h4>
              {noTicket.map(renderItem)}
            </>
          ) : null}
        </>
      )}
    </div>
  );
}

function HardwareSummary({ components }: { components: EnterpriseAssetComponentDto[] }) {
  if (components.length === 0) {
    return <div className="empty-state">하드웨어 구성 정보가 없습니다.</div>;
  }

  // 부품 한 줄씩 표로 — 구분 색은 유지하고, 제조사는 모델 아래 작은 글씨, MAC/IP 는 그 아래 줄로.
  return (
    <div className="ehw-table" role="table">
      <div className="ehw-row ehw-head" role="row">
        <span>구분</span><span>모델</span><span>사양</span><span>수량</span>
      </div>
      {components.map((component, index) => {
        // 모델 칸은 앞부분만 굵게, 괄호 속 설명·제조사는 아래 작은 글씨로.
        const model = component.model || '-';
        const cut = model.indexOf(' (');
        const main = cut > 0 ? model.slice(0, cut) : model;
        const detail = [cut > 0 ? model.slice(cut + 2).replace(/\)$/, '') : null, component.manufacturer].filter(Boolean).join(' · ');
        const spec = formatComponentSpec(component);
        return (
        <div key={`${component.slotName}-${index}`} className="ehw-row" role="row">
          <span className={`ehw-type is-${component.componentType.toLowerCase()}`}>{component.slotName || component.componentType}</span>
          <span className="ehw-model">
            <strong>{main}</strong>
            {detail ? <small>{detail}</small> : null}
          </span>
          <span className="ehw-spec">{/미입력$/.test(spec) ? '-' : spec}</span>
          <span className="ehw-qty">{component.quantity != null ? `${component.quantity}` : '-'}</span>
          {(component.ipAddress || component.macAddress) ? (
            <span className="ehw-net">
              {component.ipAddress ? <span>IP {component.ipAddress}</span> : null}
              {component.macAddress?.split(',').map(mac => mac.trim()).filter(Boolean).map(mac => <code key={mac}>{mac}</code>)}
            </span>
          ) : null}
        </div>
        );
      })}
    </div>
  );
}

function HardwareEditCards({
  components,
  onChangeComponent,
  onRemoveComponent,
}: {
  components: EnterpriseAssetComponentDto[];
  onChangeComponent: (index: number, patch: Partial<EnterpriseAssetComponentDto>) => void;
  onRemoveComponent: (index: number) => void;
}) {
  if (components.length === 0) {
    return <div className="empty-state">부품 추가 버튼으로 하드웨어 구성을 등록하세요.</div>;
  }

  return (
    <div className="enterprise-hardware-edit-grid">
      {components.map((component, index) => (
        <article key={`${component.slotName}-${index}`} className={`enterprise-hardware-edit-card is-${component.componentType.toLowerCase()}`}>
          <div className="enterprise-hardware-edit-head">
            <select
              className="text-input"
              value={component.componentType}
              onChange={e => onChangeComponent(index, { componentType: e.target.value as EnterpriseComponentType })}>
              {componentTypes.map(type => <option key={type} value={type}>{type}</option>)}
            </select>
            <button className="ghost-button is-small" onClick={() => onRemoveComponent(index)} type="button">
              삭제
            </button>
          </div>

          <div className="enterprise-hardware-edit-fields">
            <label className="field-stack">
              <span>슬롯/구분</span>
              <input className="text-input" value={component.slotName ?? ''} onChange={e => onChangeComponent(index, { slotName: e.target.value })} />
            </label>
            <label className="field-stack">
              <span>제조사</span>
              <input className="text-input" value={component.manufacturer ?? ''} onChange={e => onChangeComponent(index, { manufacturer: e.target.value })} />
            </label>
            <label className="field-stack is-wide">
              <span>모델</span>
              <input className="text-input" value={component.model ?? ''} onChange={e => onChangeComponent(index, { model: e.target.value })} />
            </label>
            <label className="field-stack">
              <span>{component.componentType === 'CPU' ? '코어 수' : '용량(GB)'}</span>
              <input
                  className="text-input"
                  type="number"
                  value={component.capacityGb ?? component.coreCount ?? ''}
                  onChange={e => onChangeComponent(index, component.componentType === 'CPU'
                    ? { coreCount: e.target.value ? Number(e.target.value) : null }
                    : { capacityGb: e.target.value ? Number(e.target.value) : null })}
                />
            </label>
            {component.componentType === 'CPU' ? (
              <label className="field-stack">
                <span>클럭</span>
                <input className="text-input" value={component.clockValue ?? ''} onChange={e => onChangeComponent(index, { clockValue: e.target.value })} />
              </label>
            ) : null}
            {(component.componentType === 'HDD') ? (
              <>
                <label className="field-stack">
                  <span>인터페이스</span>
                  <input className="text-input" value={component.interfaceType ?? ''} onChange={e => onChangeComponent(index, { interfaceType: e.target.value })} />
                </label>
                <label className="field-stack">
                  <span>RAID</span>
                  <input className="text-input" value={component.raidType ?? ''} onChange={e => onChangeComponent(index, { raidType: e.target.value })} />
                </label>
              </>
            ) : null}
            {component.componentType === 'RAID' ? (
              <label className="field-stack">
                <span>펌웨어</span>
                <input className="text-input" value={component.firmwareVersion ?? ''} onChange={e => onChangeComponent(index, { firmwareVersion: e.target.value })} />
              </label>
            ) : null}
            <label className="field-stack">
              <span>수량</span>
              <input className="text-input" type="number" value={component.quantity ?? ''} onChange={e => onChangeComponent(index, { quantity: e.target.value ? Number(e.target.value) : null })} />
            </label>
            {component.componentType === 'NIC' ? (
              <>
                <label className="field-stack">
                  <span>IP</span>
                <input className="text-input" placeholder="IP" value={component.ipAddress ?? ''} onChange={e => onChangeComponent(index, { ipAddress: e.target.value })} />
                </label>
                <label className="field-stack">
                  <span>MAC</span>
                <input className="text-input" placeholder="MAC" value={component.macAddress ?? ''} onChange={e => onChangeComponent(index, { macAddress: e.target.value })} />
                </label>
              </>
            ) : null}
          </div>
        </article>
      ))}
    </div>
  );
}

function EnterpriseAssetSpec({
  asset,
  onDownloadSourceFile,
}: {
  asset: EnterpriseAssetDto;
  onDownloadSourceFile: (asset: EnterpriseAssetDto) => void;
}) {
  const summaryItems: Array<[string, string | null | undefined]> = [
    ['사업명', asset.projectName],
    ['일련번호', asset.serialNumber],
    ['호스트명', asset.hostName],
    ['제조사/모델', [asset.manufacturer, asset.model].filter(Boolean).join(' / ')],
    ['설치위치', formatLocation(asset)],
    ['유닛크기', asset.unitSize ? `${asset.unitSize}U` : null],
    ['유지보수', formatRange(asset.maintenanceStartDate, asset.maintenanceEndDate)],
    ['OS', [asset.osVersion, asset.osArchitecture].filter(Boolean).join(' / ')],
    ['OOB MAC', asset.oobMac],
  ];

  const operationItems: Array<[string, string | null | undefined]> = [
    ['CI번호', asset.ciNumber],
    ['고객 자산번호', asset.ownerAssetNumber],
    ['EXT번호', asset.extAssetNumber],
    ['상태', asset.assetStatus],
    ['서비스명', asset.serviceName],
    ['서버그룹', asset.serverGroupName],
    ['담당자', asset.systemManager],
    ['사용용도', asset.usagePurpose],
  ];

  return (
    <div className="enterprise-spec">
      <div>
        <div className="group-detail-section-title">서버 식별 / 설치위치</div>
        <div className="group-info-grid">
          {summaryItems.slice(0, 1).map(([label, value]) => <SpecItem key={label} label={label} value={value} />)}
          {/* 원본 엑셀: 파일 이름은 한 줄 글자(길면 말줄임, 전체는 툴팁), 동작은 [바로 보기]·[다운로드] 두 버튼. */}
          <div className="group-info-card eaf-card">
            <span>원본 엑셀</span>
            {asset.sourceFileId != null ? (
              <div className="eaf-body">
                {(() => {
                  const kind = fileKind(asset.sourceFileName);
                  return <span className={`eaf-icon is-${kind.key}`} aria-hidden="true">{kind.label}</span>;
                })()}
                <strong className="eaf-name" title={asset.sourceFileName || '원본 엑셀'}>
                  {asset.sourceFileName || '원본 엑셀'}
                </strong>
                <div className="eaf-actions">
                  <button
                    type="button"
                    className="primary-button is-small"
                    title="새 탭에서 표로 보기(이 서버 줄 강조)"
                    onClick={() =>
                      window.open(
                        `${window.location.origin}${window.location.pathname}#excel-view/${asset.sourceFileId}/${encodeURIComponent(asset.serialNumber ?? '')}`,
                        '_blank',
                      )
                    }
                  >
                    바로 보기
                  </button>
                  <button type="button" className="ghost-button is-small" onClick={() => onDownloadSourceFile(asset)}>
                    다운로드
                  </button>
                </div>
              </div>
            ) : (
              <strong>-</strong>
            )}
          </div>
          {summaryItems.slice(1).map(([label, value]) => <SpecItem key={label} label={label} value={value} />)}
        </div>
      </div>
      <div>
        <div className="group-detail-section-title">운영 정보</div>
        <div className="group-info-grid">
          {operationItems.map(([label, value]) => <SpecItem key={label} label={label} value={value} />)}
        </div>
      </div>
      {asset.notes ? (
        <div>
          <div className="group-detail-section-title">비고</div>
          <p className="enterprise-note">{asset.notes}</p>
        </div>
      ) : null}
    </div>
  );
}

function SpecItem({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="group-info-card">
      <span>{label}</span>
      <strong>{value || '-'}</strong>
    </div>
  );
}

function formatRange(start?: string | null, end?: string | null) {
  if (!start && !end) return null;
  return `${start || '-'} ~ ${end || '-'}`;
}

function formatComponentSpec(component: EnterpriseAssetComponentDto) {
  if (component.componentType === 'CPU') {
    return [
      component.clockValue,
      component.coreCount != null ? `${component.coreCount} Core` : null,
    ].filter(Boolean).join(' / ') || '스펙 미입력';
  }
  if (component.componentType === 'MEM') {
    return component.capacityGb != null ? `${component.capacityGb}GB` : '용량 미입력';
  }
  if (component.componentType === 'HDD') {
    return [
      component.capacityGb != null ? `${component.capacityGb}GB` : null,
      component.interfaceType,
      component.raidType ? (/^raid/i.test(component.raidType) ? component.raidType : `RAID ${component.raidType}`) : null,
    ].filter(Boolean).join(' / ') || '스펙 미입력';
  }
  if (component.componentType === 'RAID') {
    return component.firmwareVersion ? `FW ${component.firmwareVersion}` : '펌웨어 미입력';
  }
  return component.capacityGb != null ? `${component.capacityGb}GB` : '스펙 미입력';
}

// 파일 범주 표시: 확장자로 Excel·PPT·DOCX·PDF, 그 밖은 확장자 그대로.
function formatLocation(asset: EnterpriseAssetDto) {
  return [asset.locationSite, asset.locationZone, asset.locationRow, asset.locationRack, asset.locationHall]
    .filter(Boolean)
    .join(' / ') || '-';
}
