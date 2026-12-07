import type { DeliveryType, ProductLabelPreviewDto, ProductStatus } from '../../types/inventory';
import type { SelectedServerPart } from '../../types/uiTypes';
import { formatDateInput } from '../../utils/dateRange';

export type SharedDeliveryForm = {
  customerId: number | null;
  customerName: string;
  siteId: number | null;
  siteName: string;
  shipDate: string; // 생산일
  // 납품일 — 비우면 백엔드가 생산일(shipDate)로 자동 설정(fallback).
  deliveryScheduledDate: string;
  // 납품 유형: 판매(SALE) / BMT(회수 대상). 납품 단위(그룹) 전체에 적용.
  deliveryType: DeliveryType;
  labelStartSequence: string;
  maintenancePeriodMonths: string;
  salesOwnerUserId: number | null;
  qcUserId: number | null;
  assembleUserId: number | null;
  contactName: string;
  contactPosition: string;
  contactPhone: string;
};

export type ServerSpecDraft = {
  id: string;
  productName: string;
  productQty: string;
  status: Exclude<ProductStatus, 'CANCELED'>;
  memo: string;
  selectedPartRows: SelectedServerPart[];
  // 완본체(라벨 그룹 단위) — true 면 부품 입력 대신 PDF 한 장으로 사양 갈음.
  // 같은 라벨 그룹의 N대 시스템이 동일 PDF 를 공유한다.
  isFinishedUnit: boolean;
  // 직접납품 — true 면 백엔드가 product_code/system_serial_no 를 NULL 처리(시리얼·라벨 없음).
  // isFinishedUnit(사양 입력 방식)과는 독립된 별개 플래그.
  isDirectDelivery: boolean;
  // 완본체가 아니어도 PDF 를 첨부하고 싶을 때(체크박스). 그룹 단위 PDF 1장을
  // 동일하게 공유하되, 완본체 플래그는 켜지 않는다.
  attachPdf: boolean;
  finishedUnitPdf: File | null;
};

export function createDefaultSharedDeliveryForm(currentUserId: number | null): SharedDeliveryForm {
  return {
    customerId: null,
    customerName: '',
    siteId: null,
    siteName: '',
    shipDate: formatDateInput(new Date()),
    deliveryScheduledDate: '',
    deliveryType: 'SALE',
    labelStartSequence: '',
    maintenancePeriodMonths: '36',
    salesOwnerUserId: currentUserId,
    qcUserId: null,
    assembleUserId: null,
    contactName: '',
    contactPosition: '',
    contactPhone: '',
  };
}

export function createEmptyServerSpecDraft(): ServerSpecDraft {
  return {
    id: `spec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    productName: '',
    productQty: '1',
    status: 'PENDING',
    memo: '',
    selectedPartRows: [],
    isFinishedUnit: false,
    isDirectDelivery: false,
    attachPdf: false,
    finishedUnitPdf: null,
  };
}

export function isBlankServerSpecDraft(spec: ServerSpecDraft): boolean {
  return (
    !spec.productName.trim() &&
    !spec.memo.trim() &&
    spec.selectedPartRows.length === 0 &&
    !spec.isFinishedUnit &&
    !spec.attachPdf &&
    !spec.finishedUnitPdf
  );
}

export function buildSpecManufacturerName(selectedPartRows: SelectedServerPart[]): string {
  const selectedPlatform = selectedPartRows.find(row => row.categoryKey === 'platform');
  return (
    selectedPlatform?.manufacturer ||
    selectedPlatform?.title.split(' ')[0] ||
    selectedPartRows[0]?.manufacturer ||
    selectedPartRows[0]?.title.split(' ')[0] ||
    'SYSTEM'
  );
}

export function buildSpecLabelPreview(
  basePreview: ProductLabelPreviewDto | null,
  specDrafts: ServerSpecDraft[],
  specIndex: number,
): ProductLabelPreviewDto | null {
  if (!basePreview || !specDrafts[specIndex]) {
    return null;
  }

  const quantity = Math.max(1, Number(specDrafts[specIndex].productQty) || 1);
  const offset = specDrafts
    .slice(0, specIndex)
    .reduce((sum, spec) => sum + Math.max(1, Number(spec.productQty) || 1), 0);
  const labels = basePreview.labels.slice(offset, offset + quantity);
  const startSequence = basePreview.startSequence + offset;
  const endSequence = startSequence + quantity - 1;

  return {
    ...basePreview,
    quantity,
    startSequence,
    endSequence,
    productCode: labels[0] ?? `${basePreview.productCode}-${startSequence}`,
    labels,
  };
}
