import { useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';

/**
 * 헤더를 잡고 끌어 옮기는 플로팅 카드용 드래그/위치 훅.
 *
 * GroupDetailModal 의 드래그 패턴(pos 상태 + dragRef + startDrag + window mousemove/up)을
 * 그대로 추출한 것. 배경 블러/딤 없이 position:fixed 카드를 여러 개 동시에 띄워 옮길 수 있다.
 *
 * 사용:
 *   const { cardRef, pos, startDrag } = useFloatingDrag({ index, defaultWidth: 460 });
 *   <div ref={cardRef} style={pos ? { left: pos.x, top: pos.y } : { visibility: 'hidden' }}>
 *     <div onMouseDown={startDrag}> ...header... </div>
 *   </div>
 *
 * - 초기 위치: 화면 가운데(+ index*30 계단식)로 띄운다(GroupDetailModal 과 동일).
 * - 헤더의 button/input 위에서 시작한 클릭은 드래그로 보지 않는다(닫기 버튼 등 보호).
 * - 드래그 중 body.is-dragging-window 클래스로 전역 커서를 grabbing 으로.
 */
export function useFloatingDrag(options?: {
  /** 동시에 여러 카드를 띄울 때 계단식 오프셋용 인덱스. 기본 0. */
  index?: number;
  /** 초기 가운데 정렬 계산용 카드 폭(px). 실제 폭을 모를 때의 폴백. 기본 460. */
  defaultWidth?: number;
  /** 드래그 시작 시 호출(예: zIndex 끌어올리기). */
  onFocus?: () => void;
}) {
  const index = options?.index ?? 0;
  const defaultWidth = options?.defaultWidth ?? 460;
  const onFocus = options?.onFocus;

  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  // 최초 1회 — 화면 가운데(+ index 계단식)로 배치.
  useEffect(() => {
    if (pos) return;
    const w = cardRef.current?.offsetWidth ?? defaultWidth;
    const x = Math.max(16, Math.round((window.innerWidth - w) / 2) + index * 30);
    const y = 72 + index * 30;
    setPos({ x, y });
  }, [index, defaultWidth, pos]);

  // 전역 mousemove/up — 드래그 중에만 위치 갱신.
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const x = Math.max(8, e.clientX - dragRef.current.dx);
      const y = Math.max(8, e.clientY - dragRef.current.dy);
      setPos({ x, y });
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.classList.remove('is-dragging-window');
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const startDrag = (e: ReactMouseEvent) => {
    if (e.button !== 0) return;
    // 헤더의 버튼/입력 위에서 시작한 클릭은 드래그로 보지 않는다(닫기 버튼 보호).
    if ((e.target as HTMLElement).closest('button, input, textarea, select, a')) return;
    const rect = cardRef.current?.getBoundingClientRect();
    const baseX = pos?.x ?? rect?.left ?? 0;
    const baseY = pos?.y ?? rect?.top ?? 0;
    dragRef.current = { dx: e.clientX - baseX, dy: e.clientY - baseY };
    document.body.classList.add('is-dragging-window');
    onFocus?.();
    e.preventDefault();
  };

  return { cardRef, pos, startDrag };
}
