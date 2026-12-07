import type {
  ComponentCategory,
  CustomerDto,
  PartDto,
  ProductPartDto,
} from '../types/inventory';
import type {
  SelectedServerPart,
  ServerPartCandidate,
} from '../types/uiTypes';

export const serverPartCategoryOrder: Record<ComponentCategory, number> = {
  platform: 0,
  cpu: 1,
  ram: 2,
  gpu: 3,
  npu: 4,
  ssd: 5,
  hdd: 6,
  odd: 7,
  raid: 8,
  nic: 9,
  gbic: 10,
  mcp: 11,
  riser: 12,
  cable: 13,
  psu: 14,
  sw: 15,
  other: 16,
};

export function compareServerPartOrder(
  left: Pick<ServerPartCandidate, 'categoryKey' | 'title' | 'partId'>,
  right: Pick<ServerPartCandidate, 'categoryKey' | 'title' | 'partId'>,
) {
  const categoryDiff =
    serverPartCategoryOrder[left.categoryKey] - serverPartCategoryOrder[right.categoryKey];

  if (categoryDiff !== 0) {
    return categoryDiff;
  }

  const titleDiff = left.title.localeCompare(right.title, 'ko');

  if (titleDiff !== 0) {
    return titleDiff;
  }

  return left.partId - right.partId;
}

export const componentCategoryLabels: Record<ComponentCategory, string> = {
  platform: '플랫폼',
  cpu: 'CPU',
  ram: 'RAM',
  ssd: 'SSD',
  hdd: 'HDD',
  raid: 'RAID',
  nic: 'NIC',
  gbic: 'GBIC',
  mcp: 'MCP',
  riser: '라이저',
  cable: '케이블',
  psu: 'PSU',
  gpu: 'GPU',
  npu: 'NPU',
  odd: 'ODD',
  sw: 'S/W',
  other: '기타',
};

export function formatCategoryLabel(raw: string | null | undefined): string {
  if (!raw) return '-';
  const key = raw.toLowerCase() as ComponentCategory;
  return componentCategoryLabels[key] ?? raw;
}

export const categoryDisplayOrder: Record<string, number> = {
  platform: 0,
  cpu: 1,
  ram: 2,
  gpu: 3,
  npu: 4,
  ssd: 5,
  hdd: 6,
  odd: 7,
  raid: 8,
  nic: 9,
  gbic: 10,
  mcp: 11,
  riser: 12,
  cable: 13,
  psu: 14,
  sw: 15,
  other: 16,
};

export function sortBom<T extends { category: string | null | undefined }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ao = categoryDisplayOrder[a.category?.toLowerCase() ?? ''] ?? 99;
    const bo = categoryDisplayOrder[b.category?.toLowerCase() ?? ''] ?? 99;
    return ao - bo;
  });
}

export function buildPartMeta(label: string, item: PartDto) {
  return item.partCode ? `${label} / ${item.partCode}` : `분류 ${label}`;
}

// RAM 부품명에 박혀있는 PC-rating(대역폭 MB/s) 옆에 실제 클럭(MT/s)을 괄호로 병기.
// 예: "DDR5 64G 44800 RDIMM" → "DDR5 64G 44800(5600) RDIMM"
//
// DDR3/4/5 모두 MT/s = PC-rating / 8 (사양상의 공식). 표준 값은 매핑 테이블에서
// 정확히 가져오고, 매핑에 없는 값은 동일 공식으로 반올림 폴백.
const RAM_PC_TO_MT_S: Record<string, number> = {
  '6400': 800,
  '8500': 1066,
  '10600': 1333,
  '12800': 1600,
  '14900': 1866,
  '17000': 2133,
  '19200': 2400,
  '21300': 2666,
  '23400': 2933,
  '25600': 3200,
  '28800': 3600,
  '32000': 4000,
  '34100': 4266,
  '38400': 4800,
  '41600': 5200,
  '44800': 5600,
  '48000': 6000,
  '51200': 6400,
};

export function formatRamPartName(
  category: string | null | undefined,
  partName: string | null | undefined,
): string {
  if (!partName) return '';
  if ((category ?? '').toLowerCase() !== 'ram') return partName;
  // 토큰 단위로 4~5자리 숫자를 찾아 매핑(없으면 /8 반올림)으로 클럭 병기.
  return partName.replace(/\b(\d{4,5})\b/, (_match, raw: string) => {
    const clock = RAM_PC_TO_MT_S[raw] ?? Math.round(Number(raw) / 8);
    return `${raw}(${clock})`;
  });
}

export function formatServerPartDisplayName(
  part: Pick<ServerPartCandidate, 'manufacturer' | 'title' | 'categoryKey'>,
) {
  const title = formatRamPartName(part.categoryKey, part.title);
  const manufacturer = part.manufacturer?.trim();
  if (!manufacturer) {
    return title;
  }

  return title.toLowerCase().includes(manufacturer.toLowerCase())
    ? title
    : `${manufacturer} ${title}`;
}

// ponytail: 키워드 표라 틀릴 수 있다. 틀린 분류는 부품 관리 화면에서 고친다.
// 정확도가 문제 되면 이미 등록된 부품 이름과의 유사도(가장 닮은 부품의 분류)로 바꾼다.
// 위에서부터 먼저 맞는 것. \b 는 영문 단어 경계라 "WOCPU" 안의 cpu 는 안 잡힌다(플랫폼은 추측 대상 아님).
const PART_CATEGORY_KEYWORDS: Array<[string, RegExp]> = [
  // 부속품은 본체 분류로 보내지 않는다("CPU 쿨러", "M.2 to PCIe 어댑터", "NVMe 백플레인").
  ['other', /쿨러|cooler|방열|heat\s?sink|히트싱크|어댑터|adapter|백플레인|backplane|브라켓|bracket|배터리/i],
  // 케이블은 맨 앞. "10G LAN 케이블", "QSFP28 DAC 케이블", "GPU 전원 케이블" 이 다른 분류로 가지 않게 한다.
  ['cable', /\bcable\b|케이블|\bdac\b/i],
  ['ram', /\b(ddr\d?|dimm|rdimm|udimm|lrdimm)\b|메모리/i],
  ['cpu', /\b(xeon|epyc|ryzen|threadripper|cpu)\b|\bcore\s?i[3579]\b/i],
  ['gpu', /\b(gpu|rtx|geforce|quadro|radeon)\b/i],
  ['npu', /\b(npu|hailo)/i],
  ['ssd', /\b(ssd|nvme)\b|\b[mu]\.2\b/i],
  // SATA/SAS 는 용량(TB)과 함께 있을 때만 HDD. rpm 은 HDD 에만 붙는다.
  ['hdd', /\b(hdd|exos)\b|하드|rpm\b|^(?=.*\b(sata|sas)\b).*\d\s?tb\b/i],
  ['raid', /\b(raid|megaraid|hba)\b/i],
  // SR/LR 은 홀로 선 단어일 때만(SR4·LR4 포함). "SR-IOV", "SR650" 은 아니다.
  ['gbic', /\bgbic\b|트랜시버|transceiver|(?<![-\w])(sr|lr)\d?(?![-\w])|sfp\S*\s*(모듈|module)/i],
  ['nic', /\b(nic|lan|ethernet)\b|랜카드|\b(10|25|40|100)g|\bq?sfp/i],
  ['psu', /\bpsu\b|power\s?supply|파워\s?서플라이|\d+\s?w\s*파워|^파워$/i],
  ['riser', /\briser\b|라이저/i],
  ['odd', /\b(odd|dvd)\b/i],
];

export function guessPartCategory(name: string, availableCodes: string[]): string {
  const available = new Set(availableCodes);
  const hit = PART_CATEGORY_KEYWORDS.find(([code, pattern]) => available.has(code) && pattern.test(name));
  if (hit) return hit[0];
  return available.has('other') ? 'other' : (availableCodes[0] ?? 'other');
}

export function findCustomerByName(customers: CustomerDto[], rawValue: string) {
  const normalized = rawValue.trim();
  if (!normalized) {
    return null;
  }

  return customers.find(customer => customer.customerName === normalized) ?? null;
}

export function mapProductPartToSelectedRow(part: ProductPartDto): SelectedServerPart | null {
  if (!part.partId || !part.partName) {
    return null;
  }

  const categoryKey = part.category ?? 'other';

  return {
    partId: part.partId,
    categoryKey,
    categoryLabel: componentCategoryLabels[categoryKey],
    partCode: null,
    manufacturer: null,
    title: part.partName,
    quantity: String(Math.max(1, Number(part.requiredQty) || 1)),
  };
}
