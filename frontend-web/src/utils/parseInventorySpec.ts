// 실제 하드웨어 스펙 txt(raw dmidecode/lspci/lsblk 등 명령 덤프)를 파싱한다.
//
// txt 양식(4개 샘플 모두 동일 구조): 비들여쓰기 섹션 헤더 + 탭/공백 들여쓰기 값.
// 섹션 순서(대표):
//   CPU Name / System Name / MainBoard Serial No / Total MEM / RAM factor:.. /
//   MEM intalled / Disk installed / PCI installed / rmm4 install(if 02 popup) / Extra Back Data
//
// 이 파서는 그 txt 한 장을 읽어
//   (1) 서버 매칭/식별 키(internalSerialNo, systemSerialNo, mainboardSerialNo, systemUuid)
//   (2) 수집 사양(CollectedSpec: cpu/memory/disks/nics/gpus/raids + manufacturer/productName)
// 을 만든다. 백엔드는 collectedSpec(JSON 문자열)을 verbatim 저장한다.
//
// 견고성: CRLF/CR, 탭·다중 공백, 없는 섹션/빈 섹션 허용. 식별 섹션이 전무하면 명확한 에러를 throw.

import type { CollectedSpec } from '../types/inventory';

/** parseInventorySpec 반환 구조. */
export interface ParsedInventorySpec {
  /** 파일명에서 추출한 내부 시리얼(=서버 productCode 매칭용). 내용에는 없음. */
  internalSerialNo: string | null;
  systemSerialNo: string | null;
  mainboardSerialNo: string | null;
  systemUuid: string | null;
  spec: CollectedSpec;
}

/** 트림 후 빈 문자열이면 null. */
function nz(value: string | undefined | null): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * raw txt 를 "섹션명 → 그 섹션에 속한 줄들(원본, 트림 전)" 로 분해한다.
 * 섹션 헤더 = 들여쓰기가 전혀 없는(맨 앞이 공백/탭이 아닌) 비어있지 않은 줄.
 * 단, dmidecode 본문에 "System Information" 같은 비들여쓰기 줄도 있으나, 우리는
 * 알려진 섹션 헤더 집합에 대해서만 섹션을 새로 연다(그 외 비들여쓰기 줄은 현재 섹션에 포함).
 */
const KNOWN_SECTION_HEADERS = [
  'CPU Name',
  'System Name',
  'MainBoard Serial No',
  'Total MEM',
  'MEM intalled', // 원문 오타 그대로(intalled). 방어적으로 'MEM installed' 도 인식.
  'MEM installed',
  'Disk installed',
  'PCI installed',
  'rmm4 install',
  'Extra Back Data',
];

function splitSections(text: string): Record<string, string[]> {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const sections: Record<string, string[]> = {};
  let current: string | null = null;

  for (const rawLine of lines) {
    // 들여쓰기 여부: 맨 앞 문자가 공백/탭이면 값 줄.
    const isIndented = /^[ \t]/.test(rawLine);
    const trimmed = rawLine.trim();

    if (!isIndented && trimmed.length > 0) {
      // 알려진 섹션 헤더로 시작하면 새 섹션을 연다.
      const matched = KNOWN_SECTION_HEADERS.find(
        h => trimmed === h || trimmed.startsWith(h),
      );
      if (matched) {
        // 'MEM installed' 는 'MEM intalled' 와 같은 버킷으로 통합.
        const key = matched === 'MEM installed' ? 'MEM intalled' : matched;
        // 같은 섹션 헤더가 다시 등장 = 수집 스크립트(TMS_speck_send)가 같은 파일에
        // append(>>)하여 덤프 블록이 2회 이상 누적된 경우. 둘째 블록부터는 무시(첫 블록만)
        // → CPU/RAM/디스크가 블록 수만큼 배로 부풀려지는 것을 막는다.
        if (sections[key]) break;
        current = key;
        sections[key] = [];
        continue;
      }
    }
    if (current) sections[current].push(rawLine);
  }
  return sections;
}

/** 한 섹션 안에서 `라벨: 값` 형태 첫 매칭 값. */
function firstFieldValue(sectionLines: string[] | undefined, label: string): string | null {
  if (!sectionLines) return null;
  const re = new RegExp(`^\\s*${label}\\s*:\\s*(.+?)\\s*$`, 'i');
  for (const line of sectionLines) {
    const m = re.exec(line);
    if (m) return nz(m[1]);
  }
  return null;
}

/** 파일명에서 내부 시리얼 추출: `_` split index 1. 날짜 정규식 의존 금지. */
function extractInternalSerial(fileName: string): string | null {
  const base = fileName.replace(/\.[^.]+$/, ''); // 확장자 제거
  const tokens = base.split('_');
  return tokens.length >= 2 ? nz(tokens[1]) : null;
}

/** CPU 모델명 정리: 다중 공백 정리. */
function cleanCpuModel(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/** CPU Name 섹션: Version: 줄 = 소켓별 CPU. 모델(첫 줄 트림) + count(줄 수). */
function parseCpu(sectionLines: string[] | undefined): CollectedSpec['cpu'] {
  if (!sectionLines) return null;
  const versions: string[] = [];
  for (const line of sectionLines) {
    const m = /^\s*Version\s*:\s*(.+?)\s*$/i.exec(line);
    if (m && nz(m[1])) versions.push(cleanCpuModel(m[1]));
  }
  if (versions.length === 0) return null;
  return { model: versions[0], count: versions.length };
}

/** MEM intalled 섹션: `Size: NN GB` 줄만(‘Volatile Size’/‘No Module Installed’ 제외). 크기별 그룹핑. */
function parseMemory(sectionLines: string[] | undefined): CollectedSpec['memory'] {
  if (!sectionLines) return null;
  const counts = new Map<number, number>();
  let totalGb = 0;
  for (const line of sectionLines) {
    // 'Volatile Size:' / 'Non-Volatile Size:' / 'Logical Size:' / 'Cache Size:' 제외 → 'Size:' 로 시작하는 줄만.
    const m = /^\s*Size\s*:\s*(\d+)\s*GB\s*$/i.exec(line);
    if (!m) continue;
    const sizeGb = parseInt(m[1], 10);
    if (!Number.isFinite(sizeGb) || sizeGb <= 0) continue;
    counts.set(sizeGb, (counts.get(sizeGb) ?? 0) + 1);
    totalGb += sizeGb;
  }
  if (counts.size === 0) return null;
  const modules = Array.from(counts.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([sizeGb, count]) => ({ sizeGb, count }));
  return { totalGb, modules };
}

/** USB 부팅매체로 보이는 디스크 모델 제외 판정. */
function isUsbBootMedia(model: string): boolean {
  const lower = model.toLowerCase();
  return lower.includes('sandisk') || lower.includes('cruzer');
}

/** Disk installed 섹션: `Disk model:` 줄 → 모델. 직전 `Disk /dev/..: <크기>` 와 페어링해 size. */
function parseDisks(sectionLines: string[] | undefined): CollectedSpec['disks'] {
  if (!sectionLines) return [];
  const disks: { model: string; size?: string }[] = [];
  let pendingSize: string | null = null;
  for (const line of sectionLines) {
    // 'Disk /dev/nvme0n1: 1.82 TiB, 2000398934016 bytes, ...' → 크기 캡처.
    const dev = /^\s*Disk\s+\/dev\/\S+:\s*([\d.]+\s*[KMGT]i?B)\b/i.exec(line);
    if (dev) {
      pendingSize = nz(dev[1]);
      continue;
    }
    const model = /^\s*Disk model\s*:\s*(.+?)\s*$/i.exec(line);
    if (model) {
      const m = cleanCpuModel(model[1]); // 다중 공백 정리 재사용
      if (m && !isUsbBootMedia(m)) {
        disks.push(pendingSize ? { model: m, size: pendingSize } : { model: m });
      }
      pendingSize = null;
    }
  }
  return disks;
}

/** Ethernet controller 모델명 정리: 'Intel Corporation ... X710 for 10GBASE-T (rev 02)' → 'Intel X710 for 10GBASE-T'. */
function cleanNicModel(raw: string): string {
  let s = raw.trim();
  s = s.replace(/\s*\(rev [0-9a-f]+\)\s*$/i, ''); // rev 제거
  s = s.replace(/Corporation\s+/i, ''); // 'Intel Corporation' → 'Intel'
  s = s.replace(/Ethernet Controller\s+/i, ''); // 중복 'Ethernet Controller' 제거(모델 앞)
  return s.replace(/\s+/g, ' ').trim();
}

/** PCI installed 섹션: `Ethernet controller:` 줄. 완전중복 dedup 후 모델별 count. */
function parseNics(pciLines: string[] | undefined): CollectedSpec['nics'] {
  if (!pciLines) return [];
  // 'BUS Ethernet controller: <model>' — 완전 동일 줄 dedup(블록 2회 출력됨).
  const seen = new Set<string>();
  const byModel = new Map<string, number>();
  for (const rawLine of pciLines) {
    const line = rawLine.trim();
    const m = /^([0-9a-f]{2}:[0-9a-f]{2}\.[0-9a-f])\s+Ethernet controller:\s*(.+?)\s*$/i.exec(line);
    if (!m) continue;
    if (seen.has(line)) continue; // 완전 동일 줄(버스주소 포함) 중복 제거
    seen.add(line);
    const model = cleanNicModel(m[2]);
    if (!model) continue;
    byModel.set(model, (byModel.get(model) ?? 0) + 1);
  }
  return Array.from(byModel.entries()).map(([model, count]) => ({ model, count }));
}

/** PCI VGA/3D 컨트롤러 모델명 정리: 'NVIDIA Corporation GF108 [GeForce GT 730] (rev a1)' → 'NVIDIA GeForce GT 730'. */
function cleanGpuModel(raw: string): string {
  let s = raw.trim();
  s = s.replace(/\s*\(rev [0-9a-f]+\)\s*$/i, '');
  // 대괄호 안 모델명이 있으면 그걸 선호: 'NVIDIA Corporation GF108 [GeForce GT 730]' → 'GeForce GT 730'
  const bracket = /\[([^\]]+)\]/.exec(s);
  const vendor = /nvidia/i.test(s)
    ? 'NVIDIA'
    : /amd|radeon|ati/i.test(s)
      ? 'AMD'
      : /intel/i.test(s)
        ? 'Intel'
        : '';
  if (bracket) {
    const inner = bracket[1].trim();
    return (vendor && !new RegExp(vendor, 'i').test(inner) ? `${vendor} ${inner}` : inner).trim();
  }
  s = s.replace(/Corporation\s+/i, '');
  return s.replace(/\s+/g, ' ').trim();
}

/** PCI installed 섹션: VGA/3D 컨트롤러 → GPU. nvidia-smi 성공 시 그 이름을 선호(여기선 PCI 기준, 실패문구는 무시). */
function parseGpus(
  pciLines: string[] | undefined,
  extraBackLines: string[] | undefined,
): CollectedSpec['gpus'] {
  const gpus: { model: string }[] = [];
  const seen = new Set<string>();
  if (pciLines) {
    for (const rawLine of pciLines) {
      const line = rawLine.trim();
      const m = /\b(?:VGA compatible controller|3D controller):\s*(.+?)\s*$/i.exec(line);
      if (!m) continue;
      const model = cleanGpuModel(m[1]);
      if (!model || seen.has(model)) continue;
      seen.add(model);
      gpus.push({ model });
    }
  }
  // Extra Back Data 의 nvidia-smi 가 실패문구면 추가 정보 없음. 성공 표라면 PCI 결과로 충분.
  void extraBackLines;
  return gpus;
}

/** PCI installed 섹션: RAID/SAS/MegaRAID 컨트롤러 줄. 완전중복 dedup. 없으면 []. */
function parseRaids(pciLines: string[] | undefined): CollectedSpec['raids'] {
  if (!pciLines) return [];
  const raids: { model: string }[] = [];
  const seen = new Set<string>();
  for (const rawLine of pciLines) {
    const line = rawLine.trim();
    const m =
      /\b(?:RAID bus controller|Serial Attached SCSI controller):\s*(.+?)\s*$/i.exec(line) ||
      (/MegaRAID/i.test(line) ? /:\s*(.+?)\s*$/.exec(line) : null);
    if (!m) continue;
    const model = m[1].replace(/\s*\(rev [0-9a-f]+\)\s*$/i, '').replace(/Corporation\s+/i, '').replace(/\s+/g, ' ').trim();
    if (!model || seen.has(model)) continue;
    seen.add(model);
    raids.push({ model });
  }
  return raids;
}

/**
 * 하드웨어 스펙 txt 본문을 파싱한다.
 *
 * @param text txt 파일 전체 텍스트
 * @param fileName 원본 파일명(내부 시리얼 추출용)
 * @returns { internalSerialNo, systemSerialNo, mainboardSerialNo, systemUuid, spec }
 * @throws 식별 섹션이 전무하면(=올바른 스펙 txt 가 아니면) Error
 */
export function parseInventorySpec(text: string, fileName: string): ParsedInventorySpec {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('빈 파일입니다. 하드웨어 스펙 txt를 확인하세요.');
  }

  const sections = splitSections(text);

  const systemLines = sections['System Name'];
  const mainboardLines = sections['MainBoard Serial No'];

  // 식별 섹션이 하나도 없으면 올바른 양식이 아님.
  if (!systemLines && !mainboardLines && !sections['CPU Name']) {
    throw new Error(
      '인식할 수 있는 섹션(System Name / MainBoard Serial No / CPU Name)이 없습니다. ' +
        '올바른 하드웨어 스펙 txt가 맞는지 확인하세요.',
    );
  }

  const systemSerialNo = firstFieldValue(systemLines, 'Serial Number');
  const systemUuid = firstFieldValue(systemLines, 'UUID');
  const manufacturer = firstFieldValue(systemLines, 'Manufacturer');
  const productName = firstFieldValue(systemLines, 'Product Name');
  const mainboardSerialNo = firstFieldValue(mainboardLines, 'Serial Number');

  const spec: CollectedSpec = {
    manufacturer,
    productName,
    cpu: parseCpu(sections['CPU Name']),
    memory: parseMemory(sections['MEM intalled']),
    disks: parseDisks(sections['Disk installed']),
    nics: parseNics(sections['PCI installed']),
    gpus: parseGpus(sections['PCI installed'], sections['Extra Back Data']),
    raids: parseRaids(sections['PCI installed']),
  };

  return {
    internalSerialNo: extractInternalSerial(fileName),
    systemSerialNo,
    mainboardSerialNo,
    systemUuid,
    spec,
  };
}
