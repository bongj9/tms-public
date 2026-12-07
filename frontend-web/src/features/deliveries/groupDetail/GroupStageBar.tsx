import { StatusPill } from '../../../components/StatusPill';
import { isDeliverableStatus, statusLabel } from '../../../utils/format';

// 납품 흐름 단계 순서. DONE 은 이 흐름을 다 지난 뒤 끝에 "완료"로 붙는다.
const FLOW = ['PENDING', 'COMPLETED', 'DELIVERY_PENDING', 'IN_DELIVERY', 'DELIVERED'] as const;

/**
 * 납품 상세 창 머리 아래 고정 단계 줄 — 읽기 전용 스테퍼 + "다음 할 일" 안내/버튼.
 * 현재 단계는 StatusPill 로 그려 목록의 상태 표시와 같은 점 색을 쓴다.
 * FAILED/CANCELED 등 흐름 밖 값은 스테퍼 대신 칩 하나만 보여 준다.
 */
export function GroupStageBar({
  status,
  assigneeNames,
  hasAssignee,
  canAssign,
  canConfirm,
  confirming,
  onConfirm,
  onGoAssign,
}: {
  status: string;
  assigneeNames: string;
  hasAssignee: boolean;
  canAssign: boolean;
  canConfirm: boolean;
  confirming: boolean;
  onConfirm: () => void;
  onGoAssign: () => void;
}) {
  const upper = status.toUpperCase();
  const isDone = upper === 'DONE';
  const current = isDone ? FLOW.length : FLOW.indexOf(upper as (typeof FLOW)[number]);

  if (current < 0) {
    return (
      <div className="group-stage-bar">
        <StatusPill value={status} />
      </div>
    );
  }

  const isFinished = current >= FLOW.length - 1;
  let hint: string | null = null;
  if (isFinished) hint = '납품이 끝났습니다.';
  else if (upper === 'PENDING') hint = 'QC 완료 처리가 남았습니다.';
  // 지정 권한이 없는 사람에게 "지정하세요"라고 하지 않는다.
  else if (!hasAssignee) hint = canAssign ? '납품 담당을 지정하세요.' : '납품 담당 지정을 기다리고 있습니다.';
  else if (!canConfirm)
    hint = assigneeNames
      ? `담당자 ${assigneeNames} 님이 납품완료 처리합니다.`
      : '지정된 담당자가 납품완료 처리합니다.';
  const showAssign = !hasAssignee && canAssign && (upper === 'COMPLETED' || upper === 'DELIVERY_PENDING');
  // 목록(DeliveriesView) 납품완료 체크와 같은 조건: 납품완료 가능 단계 + (ADMIN·주/추가 담당자 본인).
  const showConfirm = isDeliverableStatus(upper) && canConfirm;

  return (
    <div className="group-stage-bar">
      <ol className="group-stage-steps" aria-label="납품 진행 단계">
        {FLOW.map((s, i) =>
          i === current ? (
            <li key={s} aria-current="step">
              <StatusPill value={s} />
            </li>
          ) : (
            <li key={s} className={i < current ? 'is-past' : 'is-todo'}>
              {i < current ? <span className="group-stage-check" aria-hidden="true">✓</span> : null}
              {statusLabel(s)}
            </li>
          ),
        )}
        {isDone ? (
          <li aria-current="step">
            <StatusPill value="DONE" />
          </li>
        ) : null}
      </ol>
      {hint || showAssign || showConfirm ? (
        <div className="group-stage-next">
          {hint ? <span>{hint}</span> : null}
          {showAssign ? (
            <button type="button" className="ghost-button is-small" onClick={onGoAssign}>
              담당 지정
            </button>
          ) : null}
          {showConfirm ? (
            <button type="button" className="primary-button is-small" onClick={onConfirm} disabled={confirming}>
              {confirming ? '처리 중...' : '납품완료 처리'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
