import { useEffect, useRef, useState } from 'react';

import {
  dismissNotification,
  getNotifications,
  getUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api';
import type { NotificationDto, NotificationType } from '../../types/inventory';

/**
 * 상단바 알림 종(bell) UI.
 *
 * 설계(NOTIF_be_contract 연동):
 *  - 배지: 안읽음 카운트(count>0 일 때만 숫자). 폴링은 부모(App)가 담당하고,
 *    여기서는 props 로 받은 unreadCount 를 그린다.
 *  - 클릭 → 드롭다운 패널: 알림 목록(title 굵게 + message + 상대시간).
 *    안읽음은 점/배경으로 강조. 합성 DELIVERY_DUE(id=null)는 "임박" 태그 + "읽음" 없음.
 *  - 항목 클릭: id 있으면 markNotificationRead(낙관적 읽음) 후 onNavigate(내 업무로).
 *    id=null(DUE)은 읽음 없이 이동만.
 *  - 헤더 "모두 읽음" → markAllNotificationsRead → 목록/배지 갱신.
 *  - 바깥 클릭 시 닫힘(document mousedown — DeliveredByCombobox 패턴).
 *
 * 드롭다운을 열 때마다 목록을 새로 로드한다.
 */
export function NotificationBell({
  apiBaseUrl,
  unreadCount,
  onCountChange,
  onNavigate,
  onNotify,
}: {
  apiBaseUrl: string;
  /** 부모(App) 폴링이 채우는 안읽음 배지 수. */
  unreadCount: number;
  /** 읽음/모두읽음 후 부모 배지 즉시 갱신용. */
  onCountChange: (count: number) => void;
  /** 클릭한 알림 항목 기준으로 관련 탭 이동(타입별 매핑은 부모가 담당). */
  onNavigate: (item: NotificationDto) => void;
  onNotify?: (message: string, tone: 'success' | 'error') => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // 바깥 클릭 시 닫기.
  useEffect(() => {
    if (!open) return;
    function handleClickOutside(event: globalThis.MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  async function loadList() {
    setLoading(true);
    try {
      const list = await getNotifications(apiBaseUrl);
      setItems(list);
      // 목록을 받은 김에 배지도 서버 기준으로 맞춘다(폴링 사이 지연 보정).
      try {
        onCountChange(await getUnreadCount(apiBaseUrl));
      } catch {
        // 배지 갱신 실패는 무시(목록은 이미 표시됨).
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? `알림을 불러오지 못했습니다: ${err.message}` : '알림을 불러오지 못했습니다.',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }

  function toggleOpen() {
    setOpen(prev => {
      const next = !prev;
      if (next) void loadList();
      return next;
    });
  }

  async function handleItemClick(item: NotificationDto) {
    // 일반 앱 알림처럼: 클릭 → 목록에서 제거 + 배지 -1(낙관적) 후 이동. 실패 시 롤백.
    // 영속(id 있음)=markNotificationRead, 합성(id=null)=dismiss({type, linkRef}).
    const removed = item;
    const matches = (n: NotificationDto) =>
      removed.id != null
        ? n.id === removed.id
        : n.id == null && n.type === removed.type && n.linkRef === removed.linkRef;

    setItems(prev => prev.filter(n => !matches(n)));
    onCountChange(Math.max(0, unreadCount - 1));

    const rollback = () => {
      // 원위치(정렬 유지) 후 배지 원복.
      setItems(prev => (prev.some(matches) ? prev : [...prev, removed]));
      onCountChange(unreadCount);
    };

    const request =
      removed.id != null
        ? markNotificationRead(apiBaseUrl, removed.id)
        : dismissNotification(apiBaseUrl, removed.type, removed.linkRef);
    void request.catch(rollback);

    setOpen(false);
    onNavigate(removed);
  }

  async function handleMarkAll() {
    try {
      await markAllNotificationsRead(apiBaseUrl);
      // 영속·합성 모두 로컬에서 읽음 처리(합성은 서버 watermark 로 다음 조회부터 반영됨).
      setItems(prev => prev.map(n => ({ ...n, isRead: true })));
      onCountChange(await getUnreadCount(apiBaseUrl));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? `모두 읽음 처리 실패: ${err.message}` : '모두 읽음 처리에 실패했습니다.',
        'error',
      );
    }
  }

  const badge = unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : null;
  // 목록엔 안읽은 알림만 노출 — 읽거나 '모두 읽음' 처리하면 목록에서도 사라진다(쌓임 방지).
  const visibleItems = items.filter(n => !n.isRead);

  return (
    <div ref={wrapRef} className={`notif-bell${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="notif-bell-trigger"
        onClick={toggleOpen}
        aria-label={badge ? `알림 ${badge}건` : '알림'}
        aria-haspopup="true"
        aria-expanded={open}>
        <span className="notif-bell-icon" aria-hidden="true">🔔</span>
        {badge ? <span className="notif-bell-badge">{badge}</span> : null}
      </button>

      {open ? (
        <div className="notif-panel" role="menu">
          <div className="notif-panel-head">
            <span className="notif-panel-title">알림</span>
            <button
              type="button"
              className="notif-markall"
              onClick={handleMarkAll}
              disabled={unreadCount === 0 && !items.some(n => !n.isRead)}>
              모두 읽음
            </button>
          </div>

          <div className="notif-list">
            {loading ? (
              <div className="notif-empty">불러오는 중…</div>
            ) : visibleItems.length === 0 ? (
              <div className="notif-empty">새 알림이 없습니다</div>
            ) : (
              visibleItems.map((item, idx) => {
                const tag = synthTag(item.type);
                const unread = !item.isRead;
                return (
                  <button
                    key={item.id ?? `due-${idx}`}
                    type="button"
                    className={`notif-item${unread ? ' is-unread' : ''}`}
                    role="menuitem"
                    onClick={() => handleItemClick(item)}>
                    <span className="notif-item-dot" aria-hidden="true" />
                    <span className="notif-item-body">
                      <span className="notif-item-top">
                        <span className="notif-item-title">{item.title}</span>
                        {tag ? <span className="notif-item-tag">{tag}</span> : null}
                      </span>
                      <span className="notif-item-message">{item.message}</span>
                      <span className="notif-item-time">{formatRelativeTime(item.createdAt)}</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 합성(id=null) 알림 타입별 태그 라벨. 영속 알림(null 반환)은 태그 없음. */
function synthTag(type: NotificationType): string | null {
  if (type === 'DELIVERY_DUE') return '임박';
  if (type === 'TIMETREE_AS_PENDING') return '접수필요';
  return null;
}

/** createdAt(ISO) → "방금 전 / N분 전 / N시간 전 / N일 전 / 날짜" 상대 표기. */
function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const diffMs = Date.now() - then;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return '방금 전';
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}일 전`;
  const d = new Date(then);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}.${mm}.${dd}`;
}
