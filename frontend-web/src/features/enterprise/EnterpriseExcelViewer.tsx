import { useEffect, useMemo, useRef, useState } from 'react';

import { downloadEnterpriseAssetImportFile, fetchEnterpriseImportSheet } from '../../api';
import { getAuthToken } from '../../services/liveInventoryApi';
import type { EnterpriseImportSheetDto } from '../../types/inventory';

type Props = {
  apiBaseUrl: string;
  fileId: number;
  serial: string;
};

const LOGIN_MESSAGE = 'TMS 에 먼저 로그인해 주세요. 로그인한 뒤 이 탭을 새로고침하면 됩니다.';

// 대소문자·공백 무시 비교용
const norm = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, '').toLowerCase();

/** 원본 엑셀을 새 탭에서 표로 보여준다(#excel-view/{fileId}/{serial}). 사이드바·탭 없이 이 화면만. */
export function EnterpriseExcelViewer({ apiBaseUrl, fileId, serial }: Props) {
  const [sheet, setSheet] = useState<EnterpriseImportSheetDto | null>(null);
  const [error, setError] = useState<string | null>(getAuthToken() ? null : LOGIN_MESSAGE);
  const [hideEmpty, setHideEmpty] = useState(true);
  const highlightRef = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    if (!getAuthToken()) return;
    fetchEnterpriseImportSheet(apiBaseUrl, fileId)
      .then(setSheet)
      .catch((e: Error & { status?: number }) => setError(e.status === 401 ? LOGIN_MESSAGE : e.message || '원본 엑셀을 불러오지 못했습니다.'));
  }, [apiBaseUrl, fileId]);

  useEffect(() => {
    document.title = sheet ? `${sheet.fileName} — 원본 엑셀` : '원본 엑셀';
  }, [sheet]);

  const target = norm(serial);
  const highlightIndex = useMemo(
    () => (sheet && target ? sheet.rows.findIndex(r => norm(r.serialNumber) === target) : -1),
    [sheet, target],
  );

  // 보이는 열 인덱스. 빈 열 숨기기 = 모든 행에서 값이 빈 열 제외(강조 행에 값이 있으면 다른 행이 비어도 보임 — 자연히 포함됨).
  const visibleCols = useMemo(() => {
    if (!sheet) return [];
    const count = Math.max(sheet.headers.length, ...sheet.rows.map(r => r.cells.length));
    const all = Array.from({ length: count }, (_, i) => i);
    if (!hideEmpty) return all;
    return all.filter(i => sheet.rows.some(r => (r.cells[i] ?? '').trim() !== ''));
  }, [sheet, hideEmpty]);

  // 1행 그룹명: 보이는 열 중 이웃한 같은 그룹을 하나로 합친다.
  const groupSpans = useMemo(() => {
    if (!sheet) return [];
    const spans: Array<{ name: string; span: number }> = [];
    for (const i of visibleCols) {
      const name = sheet.headerGroups[i] ?? '';
      const last = spans[spans.length - 1];
      if (last && last.name === name) last.span += 1;
      else spans.push({ name, span: 1 });
    }
    return spans;
  }, [sheet, visibleCols]);

  useEffect(() => {
    highlightRef.current?.scrollIntoView({ block: 'center' });
  }, [highlightIndex]);

  const handleDownload = () => {
    downloadEnterpriseAssetImportFile(apiBaseUrl, fileId, sheet?.fileName || '원본.xlsx').catch((e: Error) =>
      window.alert(e.message || '다운로드 실패'),
    );
  };

  return (
    <div className="exv-page">
      <header className="exv-head">
        <div>
          <h1>{sheet?.fileName ?? '원본 엑셀'}</h1>
          <p>
            {sheet ? `시트: ${sheet.sheetName} · ${sheet.rows.length}행` : ''}
            {serial ? ` · 서버 시리얼 ${serial}` : ''}
            {sheet && serial && highlightIndex < 0 ? ' (이 파일에서 찾지 못함)' : ''}
          </p>
        </div>
        <div className="exv-actions">
          <label className="exv-toggle">
            <input type="checkbox" checked={hideEmpty} onChange={e => setHideEmpty(e.target.checked)} /> 빈 열 숨기기
          </label>
          <button type="button" className="ghost-button is-small" onClick={handleDownload} disabled={!!error && !sheet}>
            다운로드
          </button>
        </div>
      </header>

      {error ? (
        <div className="exv-message">{error}</div>
      ) : !sheet ? (
        <div className="exv-message">불러오는 중…</div>
      ) : (
        <div className="exv-scroll">
          <table className="exv-table">
            <thead>
              <tr>
                <th className="exv-rownum" rowSpan={2}>행</th>
                {groupSpans.map((g, i) => (
                  <th key={i} colSpan={g.span} className="exv-group">{g.name}</th>
                ))}
              </tr>
              <tr>
                {visibleCols.map(i => (
                  <th key={i} className="exv-col">{sheet.headers[i] ?? ''}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, idx) => (
                <tr
                  key={row.rowNumber}
                  ref={idx === highlightIndex ? highlightRef : undefined}
                  className={idx === highlightIndex ? 'is-target' : undefined}
                >
                  <th className="exv-rownum">{row.rowNumber}</th>
                  {visibleCols.map(i => (
                    <td key={i}>{row.cells[i] ?? ''}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
