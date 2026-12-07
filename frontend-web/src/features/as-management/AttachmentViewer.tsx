import { useEffect, useState } from 'react';

import {
  fetchAsRequestAttachmentBlob,
  fetchAsRequestAttachmentPreview,
  fetchEnterpriseAsRequestAttachmentBlob,
  fetchEnterpriseAsRequestAttachmentPreview,
  fetchIssueRequestAttachmentBlob,
  fetchIssueRequestAttachmentPreview,
} from '../../api';
import { getAuthToken } from '../../services/liveInventoryApi';
import type { AttachmentPreviewDto } from '../../types/inventory';
import { downloadBlobUrl, fileKind } from './attachmentKind';

export type AttachmentScope = 'teratec' | 'enterprise' | 'issue';

const FETCHERS = {
  teratec: { blob: fetchAsRequestAttachmentBlob, preview: fetchAsRequestAttachmentPreview },
  enterprise: { blob: fetchEnterpriseAsRequestAttachmentBlob, preview: fetchEnterpriseAsRequestAttachmentPreview },
  issue: { blob: fetchIssueRequestAttachmentBlob, preview: fetchIssueRequestAttachmentPreview },
};

/** 첨부 파일 새 탭 열기 주소 — 상세 카드의 [보기] 가 쓴다. */
export function attachmentViewUrl(scope: AttachmentScope, id: number, fileName: string) {
  return `${window.location.origin}${window.location.pathname}#attach-view/${scope}/${id}/${encodeURIComponent(fileName)}`;
}

const LOGIN_MESSAGE = 'TMS 에 먼저 로그인해 주세요. 로그인한 뒤 이 탭을 새로고침하면 됩니다.';

/**
 * 기술지원 첨부를 새 탭에서 보여준다(#attach-view/{scope}/{id}/{파일명}). 사이드바 없이 이 화면만.
 *  - 사진: 그대로 / PDF: 브라우저 내장 뷰어 / 엑셀·워드·PPT: 서버가 뽑은 텍스트(시트 표·줄 목록)
 *  - 구형 doc/ppt 등: 미리보기 없음 → 다운로드 안내
 */
export function AttachmentViewer({ apiBaseUrl, scope, id, fileName }: { apiBaseUrl: string; scope: AttachmentScope; id: number; fileName: string }) {
  const kind = fileKind(fileName);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [preview, setPreview] = useState<AttachmentPreviewDto | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [error, setError] = useState<string | null>(getAuthToken() ? null : LOGIN_MESSAGE);

  const { blob: fetchBlob, preview: fetchPreview } = FETCHERS[scope];
  const needsPreview = kind.key === 'excel' || kind.key === 'docx' || kind.key === 'ppt';

  useEffect(() => { document.title = `${fileName} — 첨부 파일`; }, [fileName]);

  useEffect(() => {
    if (!getAuthToken()) return;
    let url: string | null = null;
    const onError = (e: Error & { status?: number }) =>
      setError(e.status === 401 ? LOGIN_MESSAGE : e.message || '첨부 파일을 불러오지 못했습니다.');
    // 다운로드용 원본은 항상 받아 둔다. 문서는 텍스트 미리보기도 같이.
    fetchBlob(apiBaseUrl, id).then(blob => { url = URL.createObjectURL(blob); setBlobUrl(url); }).catch(onError);
    if (needsPreview) fetchPreview(apiBaseUrl, id).then(setPreview).catch(onError);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [apiBaseUrl, id, needsPreview, fetchBlob, fetchPreview]);

  const sheet = preview?.sheets[sheetIdx];
  const width = sheet ? Math.max(0, ...sheet.rows.map(r => r.length)) : 0;
  const subtitle = preview?.kind === 'SHEET' && sheet
    ? `시트 ${preview.sheets.length}개 · ${sheet.name} ${sheet.rows.length}행${preview.truncated ? ' · 일부만 표시' : ''}`
    : preview?.kind === 'TEXT'
      ? `${preview.blocks.reduce((n, b) => n + b.lines.length, 0)}줄${preview.truncated ? ' · 일부만 표시' : ''}`
      : kind.label;

  return (
    <div className="exv-page">
      <header className="exv-head">
        <div>
          <h1>{fileName}</h1>
          <p>{subtitle}</p>
        </div>
        <div className="exv-actions">
          {preview?.kind === 'SHEET' && preview.sheets.length > 1 ? (
            <div className="atv-tabs">
              {preview.sheets.map((s, i) => (
                <button key={s.name} type="button" className={i === sheetIdx ? 'is-active' : undefined} onClick={() => setSheetIdx(i)}>{s.name}</button>
              ))}
            </div>
          ) : null}
          <button type="button" className="primary-button is-small" disabled={!blobUrl} onClick={() => blobUrl && downloadBlobUrl(blobUrl, fileName)}>
            다운로드
          </button>
        </div>
      </header>

      {error ? (
        <div className="exv-message">{error}</div>
      ) : kind.key === 'image' ? (
        blobUrl ? <div className="atv-stage"><img src={blobUrl} alt={fileName} /></div> : <div className="exv-message">불러오는 중…</div>
      ) : kind.key === 'pdf' ? (
        blobUrl ? <iframe className="atv-frame" src={blobUrl} title={fileName} /> : <div className="exv-message">불러오는 중…</div>
      ) : !needsPreview ? (
        <div className="exv-message">이 형식은 화면에서 바로 볼 수 없습니다. [다운로드]로 받아서 열어 주세요.</div>
      ) : !preview ? (
        <div className="exv-message">불러오는 중…</div>
      ) : preview.kind === 'UNSUPPORTED' ? (
        <div className="exv-message">구형 오피스 형식(.doc/.ppt)은 화면에서 바로 볼 수 없습니다. [다운로드]로 받아서 열어 주세요.</div>
      ) : preview.kind === 'SHEET' ? (
        <div className="exv-scroll">
          {sheet ? (
            <table className="exv-table">
              <thead>
                <tr>
                  <th className="exv-rownum">행</th>
                  {Array.from({ length: width }, (_, i) => <th key={i} className="exv-col">{columnName(i)}</th>)}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row, r) => (
                  <tr key={r}>
                    <th className="exv-rownum">{r + 1}</th>
                    {Array.from({ length: width }, (_, c) => <td key={c}>{row[c] ?? ''}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="exv-message">내용이 없는 파일입니다.</div>}
        </div>
      ) : (
        <div className="exv-scroll atv-text">
          {preview.blocks.map((b, i) => (
            <section key={i}>
              {b.title ? <h2>{b.title}</h2> : null}
              {b.lines.map((line, j) => <p key={j}>{line || ' '}</p>)}
            </section>
          ))}
          {preview.blocks.every(b => b.lines.length === 0) ? <div className="exv-message">글자가 없는 파일입니다(그림만 있거나 비어 있음).</div> : null}
        </div>
      )}
    </div>
  );
}

// 0 → A, 25 → Z, 26 → AA
function columnName(i: number) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
