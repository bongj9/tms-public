import type { ProductDto } from '../types/inventory';
import type { RegisteredServerRow } from '../types/uiTypes';

export function buildRegisteredServerRows(products: ProductDto[]) {
  return [...products]
    .sort((left, right) => {
      const shipDateCompare = (right.shipDate ?? '').localeCompare(left.shipDate ?? '');
      if (shipDateCompare !== 0) {
        return shipDateCompare;
      }
      return (right.id ?? 0) - (left.id ?? 0);
    })
    .map<RegisteredServerRow>(product => {
      const labels = [...(product.labels ?? [])].sort(
        (left, right) => left.sequenceNo - right.sequenceNo,
      );
      const firstLabel = labels[0]?.productCode ?? product.productCode ?? '-';
      const lastLabel = labels[labels.length - 1]?.productCode ?? product.productCode ?? '-';

      return {
        id: product.id,
        productName: product.productName,
        productQty: product.productQty ?? 0,
        customerName: product.customerName ?? '-',
        siteName: product.siteName ?? null,
        siteRegion: product.siteRegion ?? null,
        shipDate: product.shipDate ?? '-',
        firstLabel,
        lastLabel,
        category: product.status === 'CANCELED' ? '취소' : '판매',
      };
    });
}

export function summarizeSavedLabelRange(
  product: Pick<ProductDto, 'labels' | 'productCode'>,
) {
  const labels = [...(product.labels ?? [])].sort(
    (left, right) => left.sequenceNo - right.sequenceNo,
  );
  if (labels.length === 0) {
    return product.productCode || '라벨 없음';
  }
  if (labels.length === 1) {
    return labels[0].productCode;
  }
  return `${labels[0].productCode} ~ ${labels[labels.length - 1].productCode}`;
}
