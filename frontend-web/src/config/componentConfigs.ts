import type { ComponentConfig } from '../types/uiTypes';
import { buildPartMeta } from '../utils/serverParts';

export const componentConfigs: ComponentConfig[] = [
  {
    key: 'platform',
    label: '플랫폼',
    endpointLabel: '플랫폼 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'PowerEdge R740' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '8' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('플랫폼', item),
  },
  {
    key: 'cpu',
    label: 'CPU',
    endpointLabel: 'CPU 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'Xeon Gold 6530' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '24' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('CPU', item),
  },
  {
    key: 'ram',
    label: 'RAM',
    endpointLabel: 'RAM 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'DDR5 64G 44800 RDIMM' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '128' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('RAM', item),
  },
  {
    key: 'ssd',
    label: 'SSD',
    endpointLabel: 'SSD 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'PM9A3 1.92TB' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '36' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('SSD', item),
  },
  {
    key: 'hdd',
    label: 'HDD',
    endpointLabel: 'HDD 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'Exos X18 18TB' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '60' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('HDD', item),
  },
  {
    key: 'raid',
    label: 'RAID',
    endpointLabel: 'RAID 카드 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'MegaRAID 9560-8i' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '14' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('RAID', item),
  },
  {
    key: 'nic',
    label: 'NIC',
    endpointLabel: 'NIC 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'E810-XXVDA4' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '16' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('NIC', item),
  },
  {
    key: 'gbic',
    label: 'GBIC',
    endpointLabel: 'GBIC 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: '10G SFP+ SR' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '0' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('GBIC', item),
  },
  {
    key: 'mcp',
    label: 'MCP',
    endpointLabel: 'MCP 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'MCP / 관리 모듈' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '0' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('MCP', item),
  },
  {
    key: 'riser',
    label: '라이저',
    endpointLabel: '라이저 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: '2-Slot PCIe Riser' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '10' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('라이저', item),
  },
  {
    key: 'gpu',
    label: 'GPU',
    endpointLabel: 'GPU 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'L4 24GB' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '6' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('GPU', item),
  },
  {
    key: 'npu',
    label: 'NPU',
    endpointLabel: 'NPU 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'Hailo-8L M.2' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '0' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('NPU', item),
  },
  {
    key: 'psu',
    label: 'PSU',
    endpointLabel: 'PSU 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'AXX1300TCRPS' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '0' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('PSU', item),
  },
  {
    key: 'odd',
    label: 'ODD',
    endpointLabel: 'ODD 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'Slim DVD-RW SATA' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '0' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('ODD', item),
  },
  {
    key: 'sw',
    label: 'S/W',
    endpointLabel: 'S/W 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'Windows Server 2022 Std' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '0' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('S/W', item),
  },
  {
    key: 'cable',
    label: '케이블',
    endpointLabel: '케이블 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: 'MINISASHD to SLIMSASX4 Cable' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '0' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('케이블', item),
  },
  {
    key: 'other',
    label: '기타',
    endpointLabel: '기타 부품 등록',
    fields: [
      { key: 'partName', label: '부품명', placeholder: '기타 부품명' },
      { key: 'stockQty', label: '재고수량', type: 'number', placeholder: '0' },
    ],
    renderTitle: item => item.partName,
    renderMeta: item => buildPartMeta('기타', item),
  },
];
