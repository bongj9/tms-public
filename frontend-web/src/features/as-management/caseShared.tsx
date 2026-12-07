import type { ReactNode } from 'react';

import type { AsServiceType, AsStatus } from '../../types/inventory';
import { AS_SERVICE_TYPE_LABEL, AS_SERVICE_TYPE_TAG_CLASS } from './asListShared';

// 기술지원 케이스 공용 조각 — Teratec(as_request)·TeraEnt(enterprise_as_request) 둘 다 쓴다.
// 두 DTO 가 공통으로 가진 최소 필드만 본다.
export type CaseEntry = {
  id: number;
  status: AsStatus;
  serviceType?: AsServiceType | null;
  issueSummary: string;
  handledByName?: string | null;
  visitDate?: string | null;
  inboundAt?: string | null;
  createdAt?: string | null;
  ticketId?: number | null;
};

export type CaseSummary = {
  id: number;
  title: string;
  status: 'OPEN' | 'CLOSED';
  entryCount: number;
  firstDate?: string | null;
  lastActivityDate?: string | null;
};

export type ServiceTypeTag = (t: AsServiceType) => { label: string; className: string };

// 기본 = Teratec 3종(현장지원·입고지원·일반대응). TeraEnt 는 자기 라벨을 넘긴다.
const teratecTypeTag: ServiceTypeTag = t => ({ label: AS_SERVICE_TYPE_LABEL[t], className: AS_SERVICE_TYPE_TAG_CLASS[t] });

// 행 날짜: 방문일 → 입고일 → 접수일.
export function caseEntryDate(item: CaseEntry): string {
  return (item.visitDate ?? item.inboundAt ?? item.createdAt ?? '').slice(0, 10);
}

// 한 줄 지원 건 — 상태 점·#번호+날짜·증상·대상·처리자. target 을 안 주면 대상 칸 없이 그린다.
export function CaseRow({
  item,
  target,
  targetTitle,
  targetMuted = false,
  isSelected = false,
  onClick,
}: {
  item: CaseEntry;
  target?: ReactNode;
  targetTitle?: string;
  targetMuted?: boolean;
  isSelected?: boolean;
  onClick?: () => void;
}) {
  const showTarget = target !== undefined;
  return (
    <div
      className={`as-row eas-row${showTarget ? '' : ' eas-row--no-target'}${isSelected ? ' is-selected' : ''}`}
      onClick={onClick}>
      <span
        className={`eas-dot${item.status === 'RECEIVED' ? ' is-received' : ''}`}
        title={item.status === 'RECEIVED' ? '진행중' : '완료'}
      />
      <span className="eas-date">
        {item.ticketId != null ? <span className="etk-no-sm">#{item.ticketId}</span> : null}
        {caseEntryDate(item) || '-'}
      </span>
      <span className="eas-summary" title={item.issueSummary}>{item.issueSummary}</span>
      {showTarget ? (
        <span className={`eas-target${targetMuted ? ' is-muted' : ''}`} title={targetTitle}>{target}</span>
      ) : null}
      <span className="eas-handler">{item.handledByName || '-'}</span>
    </div>
  );
}

// 케이스 지원 타임라인(세로선+점). 최근 먼저로 받은 순서 그대로 그린다.
// isHere: 서버 상세에서 이 서버에 연결된 건을 표시. renderDetail: 건 아래 제자리 펼침 내용.
export function TicketTimeline<T extends CaseEntry>({
  entries,
  selectedId,
  onEntryClick,
  isHere,
  renderDetail,
  typeTag = teratecTypeTag,
}: {
  entries: T[];
  selectedId: number | null;
  onEntryClick: (entry: T) => void;
  isHere?: (entry: T) => boolean;
  renderDetail?: (entry: T) => ReactNode;
  typeTag?: ServiceTypeTag;
}) {
  return (
    <ol className="etk-timeline">
      {entries.map(entry => {
        const here = isHere?.(entry) ?? false;
        const tag = entry.serviceType ? typeTag(entry.serviceType) : null;
        return (
          <li key={entry.id} className={`etk-entry-wrap${here ? ' is-here' : ''}`}>
            <div
              className={`etk-entry${selectedId === entry.id ? ' is-selected' : ''}`}
              onClick={() => onEntryClick(entry)}>
              <span className={`etk-entry-dot${entry.status === 'RECEIVED' ? ' is-received' : ''}`} />
              <span className="etk-entry-date">{caseEntryDate(entry) || '-'}</span>
              <span className="etk-entry-tag">
                {tag ? <span className={`as-row-type-tag ${tag.className}`}>{tag.label}</span> : null}
              </span>
              <span className="etk-entry-summary" title={entry.issueSummary}>
                {here ? <span className="etk-here">이 서버</span> : null}
                {entry.issueSummary}
              </span>
              <span className="etk-entry-handler">{entry.handledByName || '-'}</span>
            </div>
            {renderDetail?.(entry)}
          </li>
        );
      })}
    </ol>
  );
}

// 케이스 두 줄 — 1줄: 상태 점·#번호·제목·지원 n건 / 2줄: place(사업명·국사 또는 고객사·사이트)·첫~마지막 날짜.
export function TicketLine({ ticket, place }: { ticket: CaseSummary; place: (string | null | undefined)[] }) {
  const isOpen = ticket.status === 'OPEN';
  const { firstDate, lastActivityDate } = ticket;
  const period = firstDate && lastActivityDate && firstDate !== lastActivityDate
    ? `${firstDate} ~ ${lastActivityDate}`
    : firstDate || lastActivityDate || '';
  const meta = [...place, period].filter(Boolean).join(' · ');
  return (
    <>
      <span className={`eas-dot${isOpen ? ' is-received' : ''}`} title={isOpen ? '진행중' : '완료'} />
      <strong className="etk-no">#{ticket.id}</strong>
      <span className="etk-title" title={ticket.title}>{ticket.title}</span>
      <span className="etk-count">지원 {ticket.entryCount}건</span>
      <span className="etk-meta">{meta}</span>
    </>
  );
}
