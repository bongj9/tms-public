import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export type ViewerPhoto = { id: number; name: string; url: string };

// 기술지원 보고서 사진 보기 — Teratec·TeraEnt 상세가 같이 쓴다.
// 화면 맞춤으로 열고, 확대/축소·원본 크기·다운로드·새 탭·이전/다음(←/→, Esc 닫기).
export function PhotoViewer({
  photos,
  currentId,
  onChange,
  onClose,
}: {
  photos: ViewerPhoto[];
  currentId: number;
  onChange: (id: number) => void;
  onClose: () => void;
}) {
  // 'fit' = 화면에 맞춤. 숫자 = 원본 대비 배율(1 = 원본 크기).
  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [naturalWidth, setNaturalWidth] = useState(0);
  const index = Math.max(0, photos.findIndex(p => p.id === currentId));
  const photo = photos[index];

  useEffect(() => { setZoom('fit'); }, [currentId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && index > 0) onChange(photos[index - 1].id);
      else if (e.key === 'ArrowRight' && index < photos.length - 1) onChange(photos[index + 1].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, photos, onChange, onClose]);

  if (!photo) return null;
  const scale = zoom === 'fit' ? 1 : zoom;
  const step = (dir: 1 | -1) => setZoom(z => {
    const cur = z === 'fit' ? 1 : z;
    return Math.min(4, Math.max(0.25, Math.round((cur + dir * 0.25) * 100) / 100));
  });

  return createPortal(
    <div className="pv-backdrop" onClick={onClose} role="presentation">
      <div className="pv" onClick={e => e.stopPropagation()} role="dialog" aria-label="사진 보기">
        <header className="pv-bar">
          <strong className="pv-name" title={photo.name}>{photo.name}</strong>
          {photos.length > 1 ? <span className="pv-count">{index + 1} / {photos.length}</span> : null}
          <div className="pv-tools">
            <button type="button" onClick={() => step(-1)} aria-label="축소">−</button>
            <button type="button" className={zoom === 'fit' ? 'is-active' : undefined} onClick={() => setZoom('fit')}>화면 맞춤</button>
            <button type="button" className={zoom === 1 ? 'is-active' : undefined} onClick={() => setZoom(1)}>원본 크기</button>
            <button type="button" onClick={() => step(1)} aria-label="확대">+</button>
            {zoom !== 'fit' ? <span className="pv-zoom">{Math.round(scale * 100)}%</span> : null}
            <a className="pv-btn" href={photo.url} download={photo.name}>다운로드</a>
            <button type="button" onClick={() => window.open(photo.url, '_blank', 'noopener')}>새 탭</button>
            <button type="button" className="pv-close" onClick={onClose} aria-label="닫기">✕</button>
          </div>
        </header>
        <div className={`pv-stage${zoom === 'fit' ? ' is-fit' : ''}`}>
          <img
            src={photo.url}
            alt={photo.name}
            style={zoom === 'fit' || !naturalWidth ? undefined : { width: naturalWidth * scale, maxWidth: 'none', maxHeight: 'none' }}
            onLoad={e => setNaturalWidth(e.currentTarget.naturalWidth)}
            onDoubleClick={() => setZoom(z => (z === 'fit' ? 1 : 'fit'))}
            title="두 번 누르면 화면 맞춤 ↔ 원본 크기"
          />
          {index > 0 ? (
            <button type="button" className="pv-nav is-prev" onClick={() => onChange(photos[index - 1].id)} aria-label="이전 사진">‹</button>
          ) : null}
          {index < photos.length - 1 ? (
            <button type="button" className="pv-nav is-next" onClick={() => onChange(photos[index + 1].id)} aria-label="다음 사진">›</button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
