import type { CollectedSpec } from '../../../types/inventory';
import type { NotifyHandler } from '../../../types/uiTypes';
import { formatDate } from '../../../utils/format';

/** HTML 특수문자 이스케이프 — 원문을 <pre> 안에 안전하게 렌더하기 위함(스크립트 주입 방지). */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 부품 상세 원문(verbatim txt)을 새 창에 그대로 보여준다.
 * - charset utf-8 + white-space: pre 로 한글/탭/CRLF 가 깨지지 않게 한다.
 * - 원문은 HTML 이스케이프 후 <pre> 로 렌더(주입 방지).
 * - 팝업 차단되면(window.open === null) onNotify 로 안내.
 */
function openRawViewer(raw: string, fileName: string | null, onNotify?: NotifyHandler) {
  const win = window.open('', '_blank');
  if (!win) {
    onNotify?.('팝업이 차단되었습니다. 브라우저의 팝업 허용 후 다시 시도하세요.', 'error');
    return;
  }
  const title = fileName ? `원본 — ${fileName}` : '부품 상세 원본';
  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; background: #0f172a; color: #e2e8f0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  header { position: sticky; top: 0; padding: 10px 16px; background: #1e293b; border-bottom: 1px solid #334155; font-size: 13px; font-weight: 700; color: #93c5fd; }
  pre { margin: 0; padding: 16px; white-space: pre; overflow: auto; font-size: 13px; line-height: 1.5; tab-size: 8; }
</style>
</head>
<body>
<header>${escapeHtml(fileName ?? '부품 상세 원본')}</header>
<pre>${escapeHtml(raw)}</pre>
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

/**
 * 서버 상세 펼침 영역에서 "부품 상세"(collectedSpec) 을 보기 좋게 렌더한다.
 *
 * - collectedSpec 은 백엔드가 verbatim 저장한 JSON 문자열. 여기서 JSON.parse 한다.
 * - 없거나 JSON.parse 실패 시 null 반환 → 안전하게 미표시.
 * - 표시 항목: CPU(모델×개수), RAM(총량 + 64G×24 식), 디스크, NIC(모델×개수), GPU, RAID.
 * - collectedSpecRaw 가 있으면 "📄 원본 txt 보기" 버튼을 노출 → 새 창으로 원문 표시.
 */
export function CollectedSpecView({
  collectedSpec,
  collectedSpecAt,
  collectedSpecRaw,
  sourceFileName,
  onNotify,
}: {
  collectedSpec?: string | null;
  collectedSpecAt?: string | null;
  collectedSpecRaw?: string | null;
  sourceFileName?: string | null;
  onNotify?: NotifyHandler;
}) {
  const hasRaw =
    typeof collectedSpecRaw === 'string' && collectedSpecRaw.trim().length > 0;

  if (!collectedSpec || typeof collectedSpec !== 'string' || collectedSpec.trim().length === 0) {
    return null;
  }

  let spec: CollectedSpec;
  try {
    spec = JSON.parse(collectedSpec) as CollectedSpec;
  } catch {
    return null; // 파싱 실패 시 안전하게 미표시.
  }
  if (!spec || typeof spec !== 'object') return null;

  const memoryText = spec.memory
    ? `${spec.memory.totalGb}GB` +
      (spec.memory.modules.length > 0
        ? ` (${spec.memory.modules.map(m => `${m.sizeGb}G×${m.count}`).join(', ')})`
        : '')
    : null;

  const rows: { label: string; value: string }[] = [];
  if (spec.cpu) rows.push({ label: 'CPU', value: `${spec.cpu.model} ×${spec.cpu.count}` });
  if (memoryText) rows.push({ label: 'RAM', value: memoryText });
  if (spec.disks && spec.disks.length > 0) {
    rows.push({
      label: '디스크',
      value: spec.disks.map(d => (d.size ? `${d.model} (${d.size})` : d.model)).join(', '),
    });
  }
  if (spec.nics && spec.nics.length > 0) {
    rows.push({ label: 'NIC', value: spec.nics.map(n => `${n.model} ×${n.count}`).join(', ') });
  }
  if (spec.gpus && spec.gpus.length > 0) {
    rows.push({ label: 'GPU', value: spec.gpus.map(g => g.model).join(', ') });
  }
  if (spec.raids && spec.raids.length > 0) {
    rows.push({ label: 'RAID', value: spec.raids.map(r => r.model).join(', ') });
  }

  // 표시할 사양이 하나도 없으면(식별만 있고 사양 비어있음) 섹션 자체를 숨긴다.
  if (rows.length === 0) return null;

  return (
    <div className="collected-spec-section">
      <div className="collected-spec-title">
        부품 상세
        {(spec.manufacturer || spec.productName) && (
          <span className="collected-spec-subtitle">
            {[spec.manufacturer, spec.productName].filter(Boolean).join(' · ')}
          </span>
        )}
        {collectedSpecAt && (
          <span className="collected-spec-at">수집일시 {formatDate(collectedSpecAt) || collectedSpecAt}</span>
        )}
        {hasRaw && (
          <button
            type="button"
            className="collected-spec-raw-button"
            onClick={() => openRawViewer(collectedSpecRaw as string, sourceFileName ?? null, onNotify)}
            title="부품 상세 원문(txt)을 새 창으로 보기">
            📄 원본 txt 보기
          </button>
        )}
      </div>
      <div className="collected-spec-grid">
        {rows.map(row => (
          <div className="collected-spec-row" key={row.label}>
            <span className="collected-spec-label">{row.label}</span>
            <strong className="collected-spec-value">{row.value}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
