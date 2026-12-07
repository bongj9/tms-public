import { useEffect, useMemo, useState } from 'react';

import { fetchSites } from '../api';
import type { SiteDto } from '../types/inventory';

/**
 * 납품지역(Site) 자동완성 콤보박스.
 *
 * 설계: 사이트는 고객사에 종속된 마스터지만 "새 사이트" 토글 없이, 검색하며 입력하는
 * 콤보박스 한 칸으로 입력 부담을 없앤다. (납품지역 자동완성 개선 설계 §3-①)
 *
 *  - customerId 가 정해지면 그 고객사의 활성 사이트를 모두 불러와(고객사당 수가 적어
 *    클라이언트 필터로 충분) 입력값으로 좁혀 후보로 띄운다.
 *  - 후보 클릭 → onChange(site.id, site.siteName) 로 기존 사이트 재사용(siteId 설정).
 *  - 후보에 없는 값을 직접 입력 → onChange(null, 입력문자열). 실제 createSite 호출은
 *    각 화면의 저장 핸들러가 (value == null && valueName 있으면) 수행한다.
 *    백엔드에 findByCustomerIdAndSiteNameIgnoreCase 중복 체크가 있어 대소문자/공백
 *    중복은 기존 사이트로 재사용되므로 프론트는 그대로 호출만 하면 된다.
 */
export function SiteCombobox({
  apiBaseUrl,
  customerId,
  value,
  valueName,
  onChange,
  disabled,
  placeholder,
  className,
}: {
  apiBaseUrl: string;
  customerId: number | null;
  /** 선택된 siteId. 신규 입력(미선택) 상태면 null. */
  value: number | null;
  /** 현재 입력/선택된 사이트명. */
  valueName: string;
  onChange: (siteId: number | null, siteName: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const [availableSites, setAvailableSites] = useState<SiteDto[]>([]);

  // 고객사가 바뀌면 그 고객사의 활성 사이트 목록을 다시 로드. cleanup 으로 race 방지.
  useEffect(() => {
    if (!customerId) {
      setAvailableSites([]);
      return;
    }
    let cancelled = false;
    fetchSites(apiBaseUrl, customerId)
      .then(list => {
        if (!cancelled) setAvailableSites(list);
      })
      .catch(() => {
        if (!cancelled) setAvailableSites([]);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, customerId]);

  // 입력값으로 후보 필터(siteName/region/address 포함 매칭). 비어 있으면 상위 8개 노출.
  const siteSuggestions = useMemo(() => {
    const keyword = valueName.trim().toLowerCase();
    if (!keyword) return availableSites.slice(0, 8);
    return availableSites
      .filter(site =>
        `${site.siteName} ${site.region ?? ''} ${site.address ?? ''}`.toLowerCase().includes(keyword),
      )
      .slice(0, 8);
  }, [availableSites, valueName]);

  const isDisabled = disabled || !customerId;

  return (
    <div className={`reg-autocomplete-wrap${className ? ` ${className}` : ''}`}>
      <input
        disabled={isDisabled}
        placeholder={
          placeholder ?? (customerId ? '납품지역 한 글자 이상 입력' : '고객사를 먼저 선택')
        }
        value={valueName}
        onChange={event => {
          const nextName = event.target.value;
          if (!nextName.trim()) {
            onChange(null, '');
            return;
          }
          // 입력값이 기존 사이트명과 정확히 일치하면 그 siteId 를 즉시 물린다(재사용).
          const matched = availableSites.find(site => site.siteName === nextName);
          onChange(matched?.id ?? null, nextName);
        }}
      />
      {customerId && valueName.trim() && !value && siteSuggestions.length > 0 && (
        <div className="reg-autocomplete-list">
          {siteSuggestions.map(site => (
            <button
              key={site.id}
              type="button"
              onClick={() => onChange(site.id ?? null, site.siteName)}
            >
              {site.siteName}
              {site.region ? ` · ${site.region}` : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
