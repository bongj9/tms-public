import { useEffect, useRef, useState } from 'react';

interface DisabledHintProps {
  /** 비활성 사유. null/undefined 면 활성 상태로 보고 아무것도 감싸지 않는다. */
  reason?: string | null;
  children: React.ReactNode;
}

/**
 * 비활성 입력 위에 흰 배경 말풍선으로 "왜 안 되는지"를 알려준다.
 * 네이티브 title 은 검정 배경이라 잘 안 보이고 클릭에는 반응하지 않아 대체했다.
 * 클릭해도 반응이 없던 자리가 목적이므로 hover 뿐 아니라 클릭에도 뜬다.
 * 클릭은 토글이 아니라 항상 열기 — 마우스는 클릭 직전 반드시 hover 상태라 토글이면 클릭이 늘 닫는 꼴이 된다.
 * 닫기는 mouseleave 와 바깥 mousedown 이 담당한다(터치는 바깥 탭).
 * disabled 요소는 포커스를 못 받아 키보드 경로가 없다 — 필요해지면 aria-describedby 로 입력과 연결할 것.
 */
export default function DisabledHint({ reason, children }: DisabledHintProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open]);

  // 활성화됐다 다시 비활성화될 때 이전 open 이 남아 말풍선이 저절로 떠 있는 걸 막는다.
  useEffect(() => {
    if (!reason) setOpen(false);
  }, [reason]);

  // 활성 상태면 래핑 자체를 하지 않아 기존 레이아웃/이벤트에 영향이 없다.
  if (!reason) return <>{children}</>;

  return (
    <span
      ref={wrapRef}
      className="disabled-hint"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onClick={() => setOpen(true)}
    >
      {/* disabled 폼 요소는 마우스 이벤트를 삼키므로 pointer-events 를 꺼서 래퍼가 받게 한다. */}
      <span className="disabled-hint-target">{children}</span>
      {open && <span className="disabled-hint-bubble" role="tooltip">{reason}</span>}
    </span>
  );
}
