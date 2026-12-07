package tera.inventorysystemv2.domain;

/**
 * 서버(시스템) 등록 상태 머신.
 *
 * <p>정상 흐름(서비스 레이어에서 전이 순서를 강제):
 *   PENDING(QC대기) → COMPLETED(QC완료) → DELIVERY_PENDING(납품대기)
 *     → IN_DELIVERY(납품중) → DELIVERED(납품완료, 최종)
 *   - QC대기·QC완료: 생산실. 새로 QC완료되는 건은 곧장 DELIVERY_PENDING 로 자동 전환된다.
 *   - 납품대기 → 납품중: 기술지원팀(deliveredByUser) 담당자를 지정하는 순간.
 *   - 납품중 → 납품완료: 지정된 담당자가 완료 체크. 납품완료가 최종 단계다.
 *
 * <p>기존 PENDING/COMPLETED 의 enum 이름과 의미(검수대기/검수완료)는 그대로 재사용한다.
 * 라벨만 'QC대기/QC완료' 로 바꿔 부르며, 기존 데이터·QC 플로우(qcConfirmedAt)와 100% 호환.
 *
 * <p>DONE(구 '완료')은 흐름에서 제거됐으나 레거시 데이터 호환을 위해 enum 값만 보존한다.
 * FAILED(불량) 과 CANCELED(취소=soft delete, @SQLRestriction 필터 대상)는 상태 머신 바깥의
 * 종결 상태로, 의미를 절대 바꾸지 않는다.
 */
public enum ProductStatus {
    PENDING,           // QC대기 (구 검수대기) — 생산실
    COMPLETED,         // QC완료 (구 검수완료) — 생산실. 새 QC완료 건은 곧장 DELIVERY_PENDING 로 자동 전환.
    DELIVERY_PENDING,  // 납품대기 (기술지원팀 담당자 지정 대기)
    IN_DELIVERY,       // 납품중 (기술지원팀 담당자 지정됨 — 납품 진행 중)
    DELIVERED,         // 납품완료 (최종 종결 — 담당자가 완료 체크)
    DONE,              // (구) 완료 — 흐름에서 제거. 레거시 호환용으로 enum 값만 보존.
    FAILED,            // 불량
    CANCELED           // 취소 (soft delete)
}
