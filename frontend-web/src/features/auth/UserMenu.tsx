import { useEffect, useRef, useState } from 'react';

/**
 * 상단바 사용자 메뉴. 이름/역할 칩을 클릭하면 드롭다운으로 "비밀번호 변경 / 로그아웃"을 연다.
 * 자주 쓰지 않는 계정 액션을 상단바에 상시 노출하지 않고 한 단계 안으로 넣는다.
 * 바깥 클릭 시 닫힘(알림 벨 NotificationBell 과 동일한 mousedown 패턴).
 */
export function UserMenu({
  userName,
  role,
  onChangePassword,
  onLogout,
}: {
  userName: string;
  role: string;
  onChangePassword: () => void;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open]);

  return (
    <div ref={wrapRef} className={`topbar-user${open ? ' is-open' : ''}`}>
      <button
        className="topbar-user-trigger"
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}>
        <span className="topbar-user-name">{userName}</span>
        <span className="topbar-user-role">{role}</span>
        <span className="topbar-user-caret" aria-hidden="true">▾</span>
      </button>

      {open ? (
        <div className="topbar-user-dropdown" role="menu">
          <button
            className="topbar-user-item"
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onChangePassword();
            }}>
            비밀번호 변경
          </button>
          <button
            className="topbar-user-item"
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}>
            로그아웃
          </button>
        </div>
      ) : null}
    </div>
  );
}
