import { mockInventoryBundle } from '../data/mockInventory';
import {
  ComponentCategory,
  InventoryBundle,
  InventoryCatalogs,
  PartDto,
} from '../types/inventory';
import {
  fetchInventoryBundlePayloads,
  inventoryEndpoints,
  normalizeApiBaseUrl,
  type InventoryEndpointName,
} from './liveInventoryApi';

type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
type JsonObject = { [key: string]: JsonValue };
const catalogKeys: ComponentCategory[] = [
  'platform',
  'cpu',
  'ram',
  'ssd',
  'hdd',
  'raid',
  'nic',
  'gbic',
  'mcp',
  'riser',
  'cable',
  'psu',
  'gpu',
  'npu',
  'odd',
  'sw',
  'other',
];

function numberOrZero(value: JsonValue | undefined) {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function normalizeNumbers(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map(item => normalizeNumbers(item));
  }
  if (value && typeof value === 'object') {
    const next: JsonObject = {};
    Object.entries(value).forEach(([key, currentValue]) => {
      if (currentValue !== null && (key.endsWith('Amount') || key === 'unitPrice')) {
        next[key] = numberOrZero(currentValue);
      } else {
        next[key] = normalizeNumbers(currentValue);
      }
    });
    return next;
  }
  return value;
}

function createEmptyCatalogs(): InventoryCatalogs {
  return catalogKeys.reduce(
    (accumulator, key) => {
      accumulator[key] = [];
      return accumulator;
    },
    {} as InventoryCatalogs,
  );
}

function groupParts(parts: PartDto[]): InventoryCatalogs {
  const grouped = createEmptyCatalogs();
  parts.forEach(part => {
    const key = catalogKeys.includes(part.category) ? part.category : 'other';
    grouped[key].push(part);
  });
  return grouped;
}

function normalizeBundle(
  apiBaseUrl: string,
  payloads: Partial<Record<InventoryEndpointName, JsonValue>>,
): InventoryBundle {
  const normalizedParts = (normalizeNumbers(payloads.parts ?? []) as PartDto[]) ?? [];

  return {
    source: 'live',
    apiBaseUrl,
    fetchedAt: new Date().toISOString(),
    customers: (normalizeNumbers(payloads.customers ?? []) as InventoryBundle['customers']) ?? [],
    sites: (normalizeNumbers(payloads.sites ?? []) as InventoryBundle['sites']) ?? [],
    users: (normalizeNumbers(payloads.users ?? []) as InventoryBundle['users']) ?? [],
    products: (normalizeNumbers(payloads.products ?? []) as InventoryBundle['products']) ?? [],
    purchaseOrders: [],
    catalogs: groupParts(normalizedParts),
    partCategories:
      (normalizeNumbers(payloads['part-categories'] ?? []) as InventoryBundle['partCategories']) ?? [],
  };
}

export async function loadInventoryBundle(
  rawBaseUrl: string,
  endpoints: readonly InventoryEndpointName[] = inventoryEndpoints,
  options?: { allowMockFallback?: boolean },
): Promise<InventoryBundle> {
  try {
    const { apiBaseUrl, payloads } = await fetchInventoryBundlePayloads(rawBaseUrl, endpoints);

    return normalizeBundle(apiBaseUrl, payloads);
  } catch (error) {
    const apiBaseUrl = normalizeApiBaseUrl(rawBaseUrl);
    if (options?.allowMockFallback === false) {
      throw error;
    }
    return {
      ...mockInventoryBundle,
      apiBaseUrl,
      fetchedAt: new Date().toISOString(),
      errorMessage:
        error instanceof Error
          ? `백엔드 연결 실패: ${error.message}. 목업 데이터로 화면을 렌더링했습니다.`
          : mockInventoryBundle.errorMessage,
    };
  }
}
