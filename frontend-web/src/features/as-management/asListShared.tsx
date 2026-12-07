import type { AsRequestDto, AsServiceType } from '../../types/inventory';

// 기술지원 처리 유형 — 라벨·선택지 순서·날짜 규칙의 단일 출처(Teratec·TeraEnt 공유).
export const AS_SERVICE_TYPE_LABEL: Record<AsServiceType, string> = {
  FIELD_VISIT: '현장지원',
  INBOUND: '입고지원',
  GENERAL: '일반대응',
};
export const AS_SERVICE_TYPES = Object.keys(AS_SERVICE_TYPE_LABEL) as AsServiceType[];

// 목록 행·상세 요약 유형 태그 색 클래스 — 현장지원=파랑, 입고지원=주황, 일반대응=회색.
export const AS_SERVICE_TYPE_TAG_CLASS: Record<AsServiceType, string> = {
  FIELD_VISIT: 'is-visit',
  INBOUND: 'is-inbound',
  GENERAL: 'is-general',
};

/** 방문일(visitDate)을 쓰는 유형: 현장지원. */
export function usesVisitDate(t: AsServiceType | '' | null | undefined): boolean {
  return t === 'FIELD_VISIT';
}
/** inboundAt 을 쓰는 유형: 입고지원(입고일)·일반대응(기술지원일). */
export function usesInboundAt(t: AsServiceType | '' | null | undefined): boolean {
  return t === 'INBOUND' || t === 'GENERAL';
}
/** inboundAt 칸의 화면 이름 — 입고지원=입고일, 일반대응=기술지원일. */
export function inboundAtLabel(t: AsServiceType | '' | null | undefined): string {
  return t === 'GENERAL' ? '기술지원일' : '입고일';
}
/** inboundAt 은 날짜만 입력한다(시각 없음). API 값 → <input type="date"> 값. */
export function inboundAtToDateInput(value?: string | null): string {
  return value ? value.slice(0, 10) : '';
}
/** <input type="date"> 값 'YYYY-MM-DD' → API 값 'YYYY-MM-DDT00:00:00'. 빈 값이면 null. */
export function dateInputToInboundAt(date: string): string | null {
  return date ? `${date.slice(0, 10)}T00:00:00` : null;
}

export type AsDateChip = { label: string; value: string; kind: 'primary' | 'done' };

/**
 * 목록 행에 표시할 날짜 칩 목록을 만든다(AsManagementView · 엔지니어 대시보드 공유).
 * - INBOUND/GENERAL: 입고일·기술지원일 = inboundAt(없으면 createdAt 폴백).
 * - FIELD_VISIT: 방문일 = visitDate.
 * - serviceType 미지정: 접수일 = createdAt 폴백.
 * - COMPLETED(완료): 위 유형별 날짜에 더해 완료일 = resolvedAt 칩을 함께 추가.
 * 값이 없는 칩은 생략한다.
 */
export function buildAsDateChips(as: AsRequestDto): AsDateChip[] {
  const chips: AsDateChip[] = [];
  const ymd = (value?: string | null) => (value ? value.slice(0, 10) : null);

  if (usesInboundAt(as.serviceType)) {
    const inbound = ymd(as.inboundAt) ?? ymd(as.createdAt);
    if (inbound) chips.push({ label: as.serviceType === 'GENERAL' ? '대응' : '입고', value: inbound, kind: 'primary' });
  } else if (usesVisitDate(as.serviceType)) {
    const visit = ymd(as.visitDate);
    if (visit) chips.push({ label: '방문', value: visit, kind: 'primary' });
  } else {
    const received = ymd(as.inboundAt) ?? ymd(as.createdAt);
    if (received) chips.push({ label: '접수', value: received, kind: 'primary' });
  }

  if (as.status === 'COMPLETED') {
    const resolved = ymd(as.resolvedAt);
    if (resolved) chips.push({ label: '완료', value: resolved, kind: 'done' });
  }

  return chips;
}

type AsListRowProps = {
  as: AsRequestDto;
  // 선택 하이라이트(`.is-selected`). AsManagementView 는 열린 상세 목록 기준, 대시보드는 단일 선택 기준.
  isSelected?: boolean;
  onClick: () => void;
};

/** "2026-07-23T…" → "7/23". 담당 변경 툴팁용 짧은 날짜. */
function shortDate(iso: string | null | undefined) {
  if (!iso) return '';
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${Number(m)}/${Number(d)}`;
}

/**
 * 기술지원 목록 한 행(.as-row-grid). 엔지니어 대시보드 드릴이 쓴다.
 * - 좌측: 상태(접수/완료) pill + 처리 유형 태그
 * - 가운데: 증상 요약(말줄임)
 * - 우측: 담당자, 날짜 칩(유형/완료)
 * 선택/열린상태는 isSelected props 로 외부에서 주입해 화면별 동작을 보존한다.
 */
export function AsListRow({ as, isSelected = false, onClick }: AsListRowProps) {
  const isDone = as.status === 'COMPLETED';
  // 유형별 주 날짜: 입고·일반=inboundAt(없으면 createdAt 폴백), 현장지원=visitDate.
  // 완료(COMPLETED) 면 완료일(resolvedAt)을 추가 칩으로 함께 보여준다.
  const dateChips = buildAsDateChips(as);
  const dateTitle =
    dateChips.length > 0
      ? dateChips.map(c => `${c.label} ${c.value}`).join(' · ')
      : '날짜 없음';

  return (
    <div
      className={`as-row as-row-grid ${isDone ? 'is-done' : 'is-open'} ${isSelected ? 'is-selected' : ''}`}
      onClick={onClick}
    >
      {/* 좌측: 상태(완료여부) pill + 처리 유형 태그 */}
      <span className="as-row-status-cell">
        <span className={`as-row-status ${isDone ? 'is-completed' : 'is-received'}`}>
          {isDone ? '완료' : '진행중'}
        </span>
        {as.serviceType ? (
          <span
            className={`as-row-type-tag ${AS_SERVICE_TYPE_TAG_CLASS[as.serviceType]}`}
            title={AS_SERVICE_TYPE_LABEL[as.serviceType]}
          >
            {AS_SERVICE_TYPE_LABEL[as.serviceType]}
          </span>
        ) : null}
      </span>
      {/* 가운데: 증상요약(유연 영역, 말줄임) */}
      <span className="as-row-issue" title={as.issueSummary}>{as.issueSummary}</span>
      {/* 우측: 작성자 — 이 건을 접수한 사람. 담당자와 다를 수 있어 담당 왼쪽에 따로 둔다.
          활동 기록으로 백필했으나 그 도입(2026-07-20) 이전 건은 비어 있어 '-' 로 뜬다(상세에서 채울 수 있다). */}
      <span className="as-row-author" title={as.createdByName ? `작성자 ${as.createdByName}` : '작성자 기록 없음'}>
        <span className="as-meta-label" aria-hidden>작성</span>
        {as.createdByName || '-'}
      </span>
      {/* 우측: 담당자 — 사람 라벨 + 이름(추가 담당자 전원 표시, 축약 안 함).
          주 담당이 바뀐 진행 중 건은 "이전이름 → 새이름"으로 교체 사실을 보여주고, 완료되면 사라진다. */}
      <span
        className="as-row-handler"
        title={
          (as.recentHandlerChange
            ? `담당 변경: ${as.recentHandlerChange}` +
              (as.recentHandlerChangeBy ? ` (변경: ${as.recentHandlerChangeBy}${as.recentHandlerChangeAt ? ` · ${shortDate(as.recentHandlerChangeAt)}` : ''})` : '') +
              ' · '
            : '') +
          [as.handledByName, ...as.additionalHandlers.map(h => h.userName)].filter(Boolean).join(', ')
        }
      >
        <span className="as-meta-label" aria-hidden>담당</span>
        {as.recentHandlerChange ? (
          <>
            <span className="as-handler-prev">{as.recentHandlerChange.split(' → ')[0]}</span>
            <span className="as-handler-arrow" aria-hidden> → </span>
            <strong>{as.recentHandlerChange.split(' → ')[1]}</strong>
            {as.additionalHandlers.length > 0
              ? `, ${as.additionalHandlers.map(h => h.userName).join(', ')}`
              : null}
          </>
        ) : (
          [as.handledByName, ...as.additionalHandlers.map(h => h.userName)].filter(Boolean).join(', ')
        )}
      </span>
      {/* 우측: 날짜 — 달력 아이콘 + 유형/완료 라벨이 붙은 날짜 칩(복수 가능) */}
      <span className="as-row-date" title={dateTitle}>
        <svg className="as-date-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden>
          <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M2 6h12M5 2v2M11 2v2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        {dateChips.length === 0 ? (
          <span className="as-row-date-chip">-</span>
        ) : (
          dateChips.map(chip => (
            <span
              key={chip.label}
              className={`as-row-date-chip ${chip.kind === 'done' ? 'is-done' : ''}`}
            >
              <span className="as-row-date-label">{chip.label}</span>
              {chip.value}
            </span>
          ))
        )}
      </span>
    </div>
  );
}
