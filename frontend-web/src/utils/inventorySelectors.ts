import { MonthlyOutboundPoint } from '../types/inventory';

export function sumCurrentYear(data: MonthlyOutboundPoint[]) {
  return data.reduce((sum, point) => sum + point.currentYear, 0);
}

export function sumPreviousYear(data: MonthlyOutboundPoint[]) {
  return data.reduce((sum, point) => sum + point.previousYear, 0);
}
