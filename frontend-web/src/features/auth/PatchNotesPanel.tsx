import { useState } from 'react';

import { PATCH_NOTES, type PatchNote } from '../../data/patchNotes';

/**
 * 패치 내역 패널. 화면을 덮지 않는 우하단 카드라 뒤 화면을 그대로 쓰면서 읽을 수 있다.
 *
 * - initialNote 가 있으면 그 항목 상세로 열린다(로그인 직후 최신 공지 자동 노출).
 * - initialNote 가 null 이면 전체 내역 목록으로 열린다(상단 [패치 내역] 버튼).
 */
export function PatchNotesPanel({
  initialNote,
  onClose,
}: {
  initialNote: PatchNote | null;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<PatchNote | null>(initialNote);

  return (
    <aside className="patch-panel" role="dialog" aria-modal="false" aria-label="패치 내역">
      <header className="patch-panel-header">
        <div>
          <span className="patch-panel-eyebrow">{selected ? selected.version : '패치 내역'}</span>
          <h3>{selected ? selected.title : '그동안의 업데이트'}</h3>
        </div>
        <button className="patch-panel-close" onClick={onClose} type="button" aria-label="닫기">
          ✕
        </button>
      </header>

      <div className="patch-panel-body">
        {selected ? (
          <ul className="patch-note-list">
            {selected.items.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <ul className="patch-panel-index">
            {PATCH_NOTES.map(note => (
              <li key={note.version}>
                <button type="button" onClick={() => setSelected(note)}>
                  <span className="patch-panel-index-date">{note.version}</span>
                  <span className="patch-panel-index-title">{note.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="patch-panel-footer">
        {selected ? (
          <button className="ghost-button" type="button" onClick={() => setSelected(null)}>
            ← 전체 내역
          </button>
        ) : (
          <span className="patch-panel-hint">항목을 누르면 자세히 볼 수 있습니다.</span>
        )}
        <button className="primary-button" type="button" onClick={onClose} autoFocus>
          닫기
        </button>
      </footer>
    </aside>
  );
}
