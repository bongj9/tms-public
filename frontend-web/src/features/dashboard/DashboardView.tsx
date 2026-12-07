import { useMemo, useState } from 'react';

import type {
  AppUserDto,
  DashboardSummaryDto,
  InventoryBundle,
} from '../../types/inventory';
import type { AsFormState } from '../as-management/AsManagementView';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';
import { WeeklyBoardView } from './WeeklyBoardView';
import { EngineerDashboardView } from './EngineerDashboardView';
import { TickerCard } from '../../components/TickerCard';
import { StatusPill } from '../../components/StatusPill';
import { DeliveredByCombobox } from '../../components/DeliveredByCombobox';
import { formatDate } from '../../utils/format';
import { sumCurrentYear, sumPreviousYear } from '../../utils/inventorySelectors';

function formatAchievement(current: number, baseline: number) {
  if (baseline <= 0) {
    return current > 0 ? '100.0' : '0.0';
  }
  return ((current / baseline) * 100).toFixed(1);
}

export function DashboardView({
  apiBaseUrl,
  bundle,
  currentYear,
  summary,
  users,
  currentUser,
  onSelectProduct,
  onStartAsIntake,
  onNotify,
  onRefresh,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentYear: number;
  summary: DashboardSummaryDto | null;
  users: AppUserDto[];
  currentUser: AppUserDto | null;
  onSelectProduct: (productId: number) => void;
  // TimeTree 일정 → AS접수 폼 시드. 부모(App)가 AS 탭으로 전환하며 prefill 을 전달한다.
  onStartAsIntake: (prefill: Partial<AsFormState>) => void;
  onNotify?: NotifyHandler;
  onRefresh?: (options?: RefreshOptions) => Promise<InventoryBundle>;
}) {
  const recentDeliveries = summary?.recentDeliveries ?? [];
  // 납품 담당자 콤보박스가 PATCH 후 갱신한 값(낙관적 표시). summary 는 read-only 라
  // productId → {id, name} 로컬 오버라이드로 행 담당자 표시를 즉시 반영한다.
  const [deliveredByOverrides, setDeliveredByOverrides] = useState<
    Record<number, { id: number | null; name: string | null }>
  >({});
  const engineerUsers = useMemo(
    () => users.filter(u => u.status !== 'INACTIVE' && u.role === 'ENGINEER'),
    [users],
  );

  // 대시보드 3뷰 통합: [주간/월간 요약] [주간 조립/QC 일정] [납품 일정].
  // 토글은 전 직군에게 노출(열람은 모두 허용, 권한 필요한 mutation 은 각 뷰 내부 가드 유지).
  // 기본 뷰는 직군별로: 엔지니어는 납품 일정(현행 EngineerDashboardView), 그 외는 요약.
  // 생산팀의 QC/조립 처리는 [주간 조립/QC 일정] 보드에 통합했으므로 요약 화면에는 별도 QC 박스를 두지 않는다.
  const [viewMode, setViewMode] = useState<'summary' | 'weekly' | 'delivery'>(() =>
    currentUser?.role === 'ENGINEER' ? 'delivery' : 'summary',
  );

  const monthlyPoints = summary?.monthlyPoints ?? [];
  const effectiveYear = summary?.currentYear ?? currentYear;
  const previousYear = effectiveYear - 1;
  const currentTotal = sumCurrentYear(monthlyPoints);
  const previousTotal = sumPreviousYear(monthlyPoints);

  const currentMonth = summary?.currentMonth ?? new Date().getMonth() + 1;
  const currentMonthPoint = monthlyPoints.find(point => point.month === currentMonth);
  const previousMonthPoint = monthlyPoints.find(point => point.month === currentMonth - 1);
  const currentMonthValue = currentMonthPoint?.currentYear ?? 0;
  const previousMonthValue = previousMonthPoint?.currentYear ?? 0;
  const previousYearSameMonthValue = currentMonthPoint?.previousYear ?? 0;
  const monthAchievement = formatAchievement(currentMonthValue, previousMonthValue);
  const yearAchievement = formatAchievement(currentMonthValue, previousYearSameMonthValue);
  const totalAsRequestCount = summary?.totalAsRequestCount ?? 0;
  const currentMonthAsRequestCount = summary?.currentMonthAsRequestCount ?? 0;
  const bmtPendingRecoveryCount = summary?.bmtPendingRecoveryCount ?? 0;
  // 최근 3달 거래량 상위 업체 (가람정보기술/타래/나래소프트 같은 큰 거래처 한눈에 보기)
  const quarterlyTopCustomers = summary?.quarterlyTopCustomers ?? [];
  const quarterlyMaxQty = quarterlyTopCustomers.reduce(
    (max, customer) => Math.max(max, customer.qty),
    0,
  );

  return (
    <>
      <div className="dash-viewtoggle" role="tablist" aria-label="대시보드 뷰 전환">
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'summary'}
          className={`dash-viewtoggle-btn${viewMode === 'summary' ? ' is-active' : ''}`}
          onClick={() => setViewMode('summary')}>
          주간/월간 요약
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'weekly'}
          className={`dash-viewtoggle-btn${viewMode === 'weekly' ? ' is-active' : ''}`}
          onClick={() => setViewMode('weekly')}>
          주간 조립/QC 일정
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'delivery'}
          className={`dash-viewtoggle-btn${viewMode === 'delivery' ? ' is-active' : ''}`}
          onClick={() => setViewMode('delivery')}>
          납품 일정
        </button>
        {/* 캘린더만 전체화면으로(사이드바·헤더 없이). ?view=calendar 로 이동 = 라이브 배경화면용 URL과 동일. */}
        <button
          type="button"
          className="dash-viewtoggle-btn dash-viewtoggle-fullscreen"
          onClick={() => window.location.assign('?view=calendar')}>
          🖥️ 캘린더만 보기
        </button>
      </div>

      {viewMode === 'weekly' ? (
        <WeeklyBoardView
          apiBaseUrl={apiBaseUrl}
          bundle={bundle}
          currentUser={currentUser}
          onNotify={onNotify}
          onRefresh={onRefresh}
        />
      ) : viewMode === 'delivery' ? (
        <EngineerDashboardView
          apiBaseUrl={apiBaseUrl}
          bundle={bundle}
          currentUser={currentUser}
          onNotify={onNotify}
          onRefresh={onRefresh}
        />
      ) : (
        <>
      <section className="hero-panel dashboard-hero">
        <div className="hero-heading">
          <div className="section-label">Overview</div>
          <h2>올해 출고 흐름과 주요 납품 현황</h2>
          <p>
            {/*현재 월 기준 출고 달성률과 A/S 운영 지표를 먼저 확인하고,*/}
            {/*아래에서 월별 흐름과 최근 납품을 확인합니다.*/}
          </p>
        </div>

        <div className="ticker-grid">
          <TickerCard
            label="이번 달 출고 달성률"
            value={`${monthAchievement}%`}
            tone="light"
            subValue={`${effectiveYear}.${currentMonth} ${currentMonthValue}대 / 지난달 ${previousMonthValue}대`}
          />
          <TickerCard
            label="전년 동월 달성률"
            value={`${yearAchievement}%`}
            subValue={`${effectiveYear}.${currentMonth} ${currentMonthValue}대 / ${previousYear}.${currentMonth} ${previousYearSameMonthValue}대`}
          />
          <TickerCard
            label="기술지원 접수 총 건수"
            value={`${totalAsRequestCount}건`}
            subValue={`이번 달 신규 접수 ${currentMonthAsRequestCount}건`}
          />
          <TickerCard
            label="BMT 미회수"
            value={`${bmtPendingRecoveryCount}대`}
            subValue="회수해야 하는 BMT 장비"
          />
        </div>

        <div className="month-snapshot dashboard-focus-snapshot">
          <div className="month-pill">
            <strong>{currentMonth}월 현재 출고</strong>
            <span>올해 누적 {currentTotal}대 / 작년 누적 {previousTotal}대</span>
            <em className="up">누적 달성률 {formatAchievement(currentTotal, previousTotal)}%</em>
          </div>
        </div>
      </section>

      <section className="dashboard-grid">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="section-label">Monthly Trend</div>
              <h3>
                {effectiveYear} vs {previousYear} 월별 출고량
              </h3>
            </div>
            <div className="chart-legend">
              <span>
                <i className="legend-dot orange" />
                {effectiveYear}
              </span>
              <span>
                <i className="legend-dot mint" />
                {previousYear}
              </span>
            </div>
          </div>
          <p className="panel-copy">
            월별 출고량은 추세 확인용입니다. 주요 판단은 현재 월 달성률 기준으로 봅니다.
          </p>
          <div className="bar-chart">
            {monthlyPoints.map(point => {
              const maxValue = Math.max(
                1,
                ...monthlyPoints.flatMap(item => [item.currentYear, item.previousYear]),
              );

              return (
                <div className="bar-month" key={point.label}>
                  <div className="bar-values">
                    <div className="bar-track">
                      <div
                        className="bar mint"
                        style={{ height: `${(point.previousYear / maxValue) * 100}%` }}
                      />
                    </div>
                    <div className="bar-track">
                      <div
                        className="bar orange"
                        style={{ height: `${(point.currentYear / maxValue) * 100}%` }}
                      />
                    </div>
                    <div className="chart-tooltip" role="status">
                      <strong>{point.label} 출고량</strong>
                      <span>
                        {previousYear}: {point.previousYear}대
                      </span>
                      <span>
                        {effectiveYear}: {point.currentYear}대
                      </span>
                    </div>
                  </div>
                  <strong>{point.label}</strong>
                  <span>
                    {point.currentYear}/{point.previousYear}
                  </span>
                </div>
              );
            })}
          </div>
        </article>

        <aside className="side-column">
          <article className="panel panel-light">
            <div className="panel-heading">
              <div>
                <div className="section-label warm">This Month</div>
                <h3>{currentMonth}월 운영 체크</h3>
              </div>
            </div>
            <div className="rank-list">
              <div className="rank-item">
                <div>
                  <strong>전월 대비 달성률</strong>
                  <span>{currentMonthValue}대 / {previousMonthValue}대</span>
                </div>
                <em>{monthAchievement}%</em>
              </div>
              <div className="rank-item">
                <div>
                  <strong>전년 동월 달성률</strong>
                  <span>{currentMonthValue}대 / {previousYearSameMonthValue}대</span>
                </div>
                <em>{yearAchievement}%</em>
              </div>
              <div className="rank-item">
                <div>
                  <strong>기술지원 신규 접수</strong>
                  <span>이번 달 등록된 접수</span>
                </div>
                <em>{currentMonthAsRequestCount}건</em>
              </div>
            </div>
          </article>
        </aside>
      </section>

      <section className="panel quarterly-top-customers">
        <div className="panel-heading">
          <div>
            <div className="section-label">Quarterly Top Customers</div>
            <h3>최근 3달 거래량 상위 업체</h3>
            <p className="panel-copy">
              오늘 기준 최근 3달 동안 납품 대수가 많은 업체 순위입니다. (불량 상태 제외)
            </p>
          </div>
          <div className="summary-badge">TOP {quarterlyTopCustomers.length}</div>
        </div>
        {quarterlyTopCustomers.length === 0 ? (
          <p className="empty-state">최근 3달 내 출고된 납품 기록이 없습니다.</p>
        ) : (
          <ol className="quarterly-customer-rank">
            {quarterlyTopCustomers.map((customer, index) => {
              const ratio = quarterlyMaxQty > 0
                ? Math.max(2, Math.round((customer.qty / quarterlyMaxQty) * 100))
                : 0;
              return (
                <li className="quarterly-customer-row" key={`${customer.name}-${index}`}>
                  <span className="rank-number">{index + 1}</span>
                  <span className="rank-customer">{customer.name}</span>
                  <span className="rank-bar-track">
                    <span className="rank-bar-fill" style={{ width: `${ratio}%` }} />
                  </span>
                  <strong className="rank-qty">{customer.qty.toLocaleString()}대</strong>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <div className="section-label">Recent Delivery Feed</div>
            <h3>최근 납품 이력</h3>
          </div>
          <div className="summary-badge">최근 {recentDeliveries.length}건</div>
        </div>
        <div className="table">
          <div className="table-row table-head">
            <span>업체</span>
            <span>서버</span>
            <span>날짜</span>
            <span>수량</span>
            <span>상태</span>
            <span className="dl-cell-delivered-by-head">기술지원팀</span>
          </div>
          {recentDeliveries.map(delivery => {
            const override = deliveredByOverrides[delivery.productId];
            const deliveredById = override ? override.id : delivery.deliveredById ?? null;
            const deliveredByName = override ? override.name : delivery.deliveredByName ?? null;
            return (
            <div
              className="table-row table-body-row dashboard-delivery-row"
              key={delivery.productId}
              onClick={() => onSelectProduct(delivery.productId)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectProduct(delivery.productId);
                }
              }}
              role="button"
              tabIndex={0}>
              <span className="dl-cell-customer">{delivery.customerName}</span>
              <span className="dl-cell-server">{delivery.productName}</span>
              <span className="dl-cell-date">{formatDate(delivery.orderDate ?? '')}</span>
              <span className="dl-cell-qty">{delivery.orderQty}대</span>
              <span>
                <StatusPill value={delivery.status || '진행중'} />
              </span>
              <span className="dl-cell-delivered-by">
                <DeliveredByCombobox
                  apiBaseUrl={apiBaseUrl}
                  productId={delivery.productId}
                  value={deliveredById}
                  valueName={deliveredByName}
                  engineerUsers={engineerUsers}
                  currentUserId={currentUser?.id ?? null}
                  currentUser={currentUser}
                  onChange={(id, name) =>
                    setDeliveredByOverrides(prev => ({
                      ...prev,
                      [delivery.productId]: { id, name },
                    }))
                  }
                  onNotify={onNotify}
                />
              </span>
            </div>
            );
          })}
        </div>
      </section>
        </>
      )}
    </>
  );
}
