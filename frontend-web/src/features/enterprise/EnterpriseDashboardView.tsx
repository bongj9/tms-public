import { useCallback, useEffect, useState } from 'react';

import { fetchEnterpriseDashboard } from '../../api';
import type { EnterpriseDashboardMetricDto, EnterpriseDashboardSummaryDto, EnterpriseLocationCountDto } from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import type { EnterpriseSearchFilter } from './EnterpriseAssetsView';

export function EnterpriseDashboardView({
  apiBaseUrl,
  onNotify,
  onOpenLocation,
}: {
  apiBaseUrl: string;
  onNotify: NotifyHandler;
  // 설치 위치를 누르면 서버 조회 화면으로 이동한다.
  onOpenLocation?: (filter: EnterpriseSearchFilter) => void;
}) {
  const [summary, setSummary] = useState<EnterpriseDashboardSummaryDto | null>(null);
  const [selectedCompany, setSelectedCompany] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchEnterpriseDashboard(apiBaseUrl);
      setSummary(data);
      setSelectedCompany(current => current || data.companies[0]?.companyName || '');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '엔터프라이즈 대시보드 조회 실패', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, onNotify]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const selected = summary?.companies.find(company => company.companyName === selectedCompany) ?? summary?.companies[0];

  return (
    <div className="delivery-history-shell">
      <section className="panel delivery-search-panel">
        <div className="delivery-search-header">
          <div>
            <span className="delivery-kicker">엔터프라이즈</span>
            <h2>업체별 서버 현황</h2>
          </div>
          <div className="delivery-active-filter">
            <span>기준일</span>
            <strong>{summary?.baseDate ?? '-'}</strong>
          </div>
          <button className="ghost-button is-small" type="button" onClick={() => void loadDashboard()} disabled={isLoading}>
            {isLoading ? '불러오는 중...' : '새로고침'}
          </button>
        </div>

        <div className="delivery-summary-strip">
          <SummaryTile label="전체 시스템" value={`${(summary?.totalAssets ?? 0).toLocaleString()}대`} />
          <SummaryTile label="관리 업체" value={`${(summary?.companyCount ?? 0).toLocaleString()}곳`} />
          <SummaryTile label="이번 달 유지보수 만료" value={`${(summary?.maintenanceExpiringThisMonth ?? 0).toLocaleString()}건`} />
          <SummaryTile label="유지보수 만료 지남" value={`${(summary?.maintenanceExpired ?? 0).toLocaleString()}건`} />
        </div>

        {summary?.companies.length ? (
          <div className="delivery-preset-row">
            {summary.companies.map(company => (
              <button
                key={company.companyName}
                className={`date-preset-button ${selected?.companyName === company.companyName ? 'is-active' : ''}`}
                type="button"
                onClick={() => setSelectedCompany(company.companyName)}
              >
                {company.companyName} {company.totalAssets.toLocaleString()}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {selected ? (
        <section className="panel delivery-result-panel">
          <div className="panel-heading delivery-result-heading">
            <div>
              <span className="delivery-kicker">업체 현황</span>
              <h3>{selected.companyName}</h3>
              <span className="search-condition-text">
                총 {selected.totalAssets.toLocaleString()}대 · 이번 달 만료 {selected.maintenanceExpiringThisMonth.toLocaleString()}건
              </span>
            </div>
          </div>

          <div className="delivery-summary-strip">
            <SummaryTile label="운영중" value={`${selected.activeAssets.toLocaleString()}대`} />
            <SummaryTile label="폐기" value={`${selected.disposedAssets.toLocaleString()}대`} />
            <SummaryTile label="유지보수 관리" value={`${selected.maintenanceManagedAssets.toLocaleString()}대`} />
            <SummaryTile label="설치 위치" value={`${selected.locationCount.toLocaleString()}곳`} />
          </div>

          <div className="enterprise-breakdown-grid">
            <div>
              <div className="group-detail-section-title">설치 위치</div>
              {selected.locations ? (
                <LocationTable
                  items={selected.locations}
                  onPick={loc => onOpenLocation?.({ owner: selected.companyName, loc: loc.key, label: loc.label })}
                />
              ) : (
                <MetricTable items={selected.locationBreakdown} />
              )}
            </div>
            <div>
              <div className="group-detail-section-title">H/W 타입</div>
              <MetricTable items={selected.hardwareTypeBreakdown} />
            </div>
          </div>
        </section>
      ) : (
        <div className="empty-state">{isLoading ? '불러오는 중...' : '등록된 엔터프라이즈 서버가 없습니다.'}</div>
      )}
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="delivery-summary-tile">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

// 국사로 묶어 보여준다. 행을 누르면 그 위치의 서버 조회로 이동한다.
function LocationTable({ items, onPick }: { items: EnterpriseLocationCountDto[]; onPick: (loc: EnterpriseLocationCountDto) => void }) {
  if (!items.length) return <div className="empty-state">표시할 데이터가 없습니다.</div>;
  const groups = groupBySite(items);
  return (
    <div className="table enterprise-table is-scroll">
      {groups.map(group => (
        <div key={group.site}>
          <div className="table-row table-head enterprise-table-group">
            <span>{group.site}</span>
            <span>{group.count.toLocaleString()}대</span>
          </div>
          {group.items.map(item => (
            <div
              key={item.key}
              className="table-row table-body-row dashboard-delivery-row"
              role="button"
              tabIndex={0}
              title="누르면 이 위치의 서버를 조회합니다"
              onClick={() => onPick(item)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPick(item);
                }
              }}
            >
              <span>{zoneRackLabel(item)}</span>
              <span>{item.count.toLocaleString()}대</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function MetricTable({ items }: { items: EnterpriseDashboardMetricDto[] }) {
  if (!items.length) return <div className="empty-state">표시할 데이터가 없습니다.</div>;
  return (
    <div className="table enterprise-table">
      {items.map(item => (
        <div className="table-row table-body-row" key={item.label}>
          <span>{item.label}</span>
          <span>{item.count.toLocaleString()}대</span>
        </div>
      ))}
    </div>
  );
}

export const NO_SITE_LABEL = '국사 미지정';

export function zoneRackLabel(loc: EnterpriseLocationCountDto) {
  return [loc.zone, loc.rack].filter(Boolean).join(' / ') || '존·랙 미지정';
}

/** 위치 목록을 국사별로 묶는다. 입력 순서를 유지한다. */
export function groupBySite(items: EnterpriseLocationCountDto[]) {
  const map = new Map<string, { site: string; count: number; items: EnterpriseLocationCountDto[] }>();
  for (const item of items) {
    const site = item.site || NO_SITE_LABEL;
    const group = map.get(site) ?? { site, count: 0, items: [] };
    group.count += item.count;
    group.items.push(item);
    map.set(site, group);
  }
  return [...map.values()];
}
