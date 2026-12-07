import { InventoryBundle } from '../types/inventory';

// ──────────────────────────────────────────────────────────────────
//  빈 목업 번들 — 백엔드 미연결 시 빈 화면 표시
// ──────────────────────────────────────────────────────────────────

export const mockInventoryBundle: InventoryBundle = {
  source: 'mock',
  apiBaseUrl: 'http://localhost:8080',
  fetchedAt: new Date().toISOString(),
  errorMessage: '백엔드에 연결할 수 없습니다. 백엔드 서버를 실행해주세요.',

  customers: [],
  sites: [],
  users: [],
  catalogs: {
    platform: [],
    cpu: [],
    ram: [],
    ssd: [],
    hdd: [],
    raid: [],
    nic: [],
    gbic: [],
    mcp: [],
    riser: [],
    cable: [],
    psu: [],
    gpu: [],
    npu: [],
    odd: [],
    sw: [],
    other: [],
  },
  products: [],
  purchaseOrders: [],
  partCategories: [],
};
