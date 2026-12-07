import { getJson, normalizeApiBaseUrl, putJson } from '../services/liveInventoryApi';
import type {
  ProductGroupDetail,
  SystemDetail,
  ProductSearchPageResponse,
  ProductSearchParams,
  ProductSuggestionDto,
} from '../types/inventory';

export async function searchProducts(
  apiBaseUrl: string,
  params: ProductSearchParams,
): Promise<ProductSearchPageResponse> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  const query = buildQuery(params);
  return getJson<ProductSearchPageResponse>(`${base}/api/products/search?${query}`);
}

export async function suggestProducts(
  apiBaseUrl: string,
  q: string,
  limit = 5,
  signal?: AbortSignal,
): Promise<ProductSuggestionDto[]> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  const query = new URLSearchParams({ q, limit: String(limit) });
  return getJson<ProductSuggestionDto[]>(`${base}/api/products/suggest?${query}`, { signal });
}

export async function fetchGroupDetail(
  apiBaseUrl: string,
  customerId: number,
  shipDate: string,
  productName: string,
  siteId?: number | null,
  // 지정 시 해당 예정일 SN 들만 반환(캘린더 분할 이동 후 칩별 스코프). 미지정=shipDate 그룹 전체(기존 동작).
  scopeDeliveryScheduledDate?: string | null,
): Promise<ProductGroupDetail> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  const query = new URLSearchParams({
    customerId: String(customerId),
    shipDate,
    productName,
  });
  if (siteId != null) query.set('siteId', String(siteId));
  if (scopeDeliveryScheduledDate) query.set('deliveryScheduledDate', scopeDeliveryScheduledDate);
  return getJson<ProductGroupDetail>(`${base}/api/product-groups/detail?${query}`);
}

export async function fetchSystemDetail(
  apiBaseUrl: string,
  productId: number,
): Promise<SystemDetail> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  return getJson<SystemDetail>(`${base}/api/products/${productId}/system-detail`);
}

function buildQuery(params: ProductSearchParams): string {
  const p = new URLSearchParams();
  if (params.q) p.set('q', params.q);
  if (params.customerId != null) p.set('customerId', String(params.customerId));
  if (params.siteId != null) p.set('siteId', String(params.siteId));
  if (params.productId != null) p.set('productId', String(params.productId));
  if (params.startDate) p.set('startDate', params.startDate);
  if (params.endDate) p.set('endDate', params.endDate);
  if (params.deliveryStartDate) p.set('deliveryStartDate', params.deliveryStartDate);
  if (params.deliveryEndDate) p.set('deliveryEndDate', params.deliveryEndDate);
  // 등록일(createdAt) 범위 — "오늘 등록한 서버" 드릴다운 등에서 사용. 누락 시 필터가 증발해 전체가 조회됨.
  if (params.registeredStartDate) p.set('registeredStartDate', params.registeredStartDate);
  if (params.registeredEndDate) p.set('registeredEndDate', params.registeredEndDate);
  if (params.status) p.set('status', params.status);
  if (params.statuses) params.statuses.forEach(s => p.append('statuses', s));
  if (params.deliveryType) p.set('deliveryType', params.deliveryType);
  if (params.bmtStatus) p.set('bmtStatus', params.bmtStatus);
  if (params.deliveredById != null) p.set('deliveredById', String(params.deliveredById));
  if (params.page != null) p.set('page', String(params.page));
  if (params.size != null) p.set('size', String(params.size));
  if (params.sort) p.set('sort', params.sort);
  return p.toString();
}

/**
 * BMT 납품 그룹 회수 처리. 그룹 내 productId 전체를 한 번에 회수일과 함께 RECOVERED 로 전환한다.
 */
export async function recoverBmtGroup(
  apiBaseUrl: string,
  productIds: number[],
  recoveredDate: string,
): Promise<void> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  await putJson(`${base}/api/products/group/bmt-recover`, { productIds, recoveredDate });
}
