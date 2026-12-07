import { GroupFinishedUnitPdf } from './GroupFinishedUnitPdf';

/**
 * 납품 상세의 사양서 PDF 관리 블록(표시 전용).
 * 업로드/삭제/파일선택 로직은 모달이 소유(편집모드 체크박스와 공유). 여기선 트리거만 호출한다.
 * previewVersion 을 미리보기 컴포넌트 key 로 써서, 교체 시 pdfId 가 그대로여도(백엔드 row 재사용)
 * 강제 리마운트 → blob 재조회. 언마운트 시 objectURL 은 컴포넌트가 revoke.
 */
export function GroupFinishedUnitPdfManager({
  apiBaseUrl,
  pdfId,
  originalFileName,
  previewVersion,
  busy,
  isEditing,
  onPick,
  onDelete,
}: {
  apiBaseUrl: string;
  pdfId?: number | null;
  originalFileName?: string | null;
  previewVersion: number;
  busy: 'upload' | 'delete' | null;
  // 변경/삭제/첨부 버튼은 편집 모드에서만 노출 — 조회 모드는 미리보기 전용.
  isEditing: boolean;
  onPick: () => void;
  onDelete: () => void;
}) {
  const hasPdf = pdfId != null;

  return (
    <div className="group-detail-section finished-unit-pdf-manager">
      {hasPdf ? (
        <GroupFinishedUnitPdf
          key={previewVersion}
          apiBaseUrl={apiBaseUrl}
          pdfId={pdfId as number}
          originalFileName={originalFileName}
        />
      ) : (
        <div className="finished-unit-pdf-empty">첨부된 PDF 없음</div>
      )}

      {isEditing ? (
        <div className="finished-unit-pdf-actions">
          <button
            className="ghost-button is-small"
            type="button"
            disabled={busy != null}
            onClick={onPick}>
            {busy === 'upload' ? '업로드 중…' : hasPdf ? 'PDF 변경' : 'PDF 첨부'}
          </button>
          {hasPdf ? (
            <button
              className="ghost-button is-small is-danger"
              type="button"
              disabled={busy != null}
              onClick={onDelete}>
              {busy === 'delete' ? '삭제 중…' : 'PDF 삭제'}
            </button>
          ) : null}
          <em className="finished-unit-pdf-hint">PDF 파일, 최대 20MB</em>
        </div>
      ) : null}
    </div>
  );
}
