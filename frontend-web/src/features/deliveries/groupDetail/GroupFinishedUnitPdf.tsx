import { useEffect, useState } from 'react';

import { fetchFinishedUnitPdfBlob } from '../../../api';

/**
 * 완본체 라벨 그룹의 사양서 PDF 미리보기.
 * - 마운트 시 인증 fetch 로 Blob 을 받아 createObjectURL 로 iframe 에 표시.
 * - '자세히 보기' 버튼은 같은 blob URL 을 새 창으로 열어 전체 화면 표시.
 * - 컴포넌트가 사라질 때 revokeObjectURL 로 메모리 정리.
 */
export function GroupFinishedUnitPdf({
  apiBaseUrl,
  pdfId,
  originalFileName,
}: {
  apiBaseUrl: string;
  pdfId: number;
  originalFileName?: string | null;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setIsLoading(true);
    setLoadError(null);
    fetchFinishedUnitPdfBlob(apiBaseUrl, pdfId)
      .then(blob => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
        setIsLoading(false);
      })
      .catch(err => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'PDF 를 불러오지 못했습니다.');
        setIsLoading(false);
      });
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [apiBaseUrl, pdfId]);

  return (
    <div className="group-detail-section finished-unit-pdf-block">
      <div className="group-detail-section-title finished-unit-pdf-title">
        <span>완본체 사양서</span>
        {originalFileName ? <em>{originalFileName}</em> : null}
        {blobUrl ? (
          <button
            className="ghost-button is-small finished-unit-pdf-open"
            onClick={() => window.open(blobUrl, '_blank', 'noopener,noreferrer')}
            type="button">
            자세히 보기 (새 창)
          </button>
        ) : null}
      </div>
      {isLoading ? (
        <div className="finished-unit-pdf-state">PDF 불러오는 중…</div>
      ) : loadError ? (
        <div className="finished-unit-pdf-state is-error">{loadError}</div>
      ) : blobUrl ? (
        <iframe
          className="finished-unit-pdf-frame"
          src={blobUrl}
          title={originalFileName ?? `완본체 PDF #${pdfId}`}
        />
      ) : null}
    </div>
  );
}
