import type { DeliveryDatePreset } from '../types/uiTypes';

export function formatDateInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function subtractDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() - days);
  return next;
}

export function clampDateToMonth(year: number, monthIndex: number, day: number) {
  const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(day, lastDayOfMonth));
}

export function subtractMonths(date: Date, months: number) {
  const targetMonth = new Date(date.getFullYear(), date.getMonth() - months, 1);
  return clampDateToMonth(
    targetMonth.getFullYear(),
    targetMonth.getMonth(),
    date.getDate(),
  );
}

export function subtractYears(date: Date, years: number) {
  return clampDateToMonth(
    date.getFullYear() - years,
    date.getMonth(),
    date.getDate(),
  );
}

export function buildDeliveryDateRange(
  preset: Exclude<DeliveryDatePreset, 'custom'>,
): { startDate: string; endDate: string } {
  if (preset === 'all') return { startDate: '', endDate: '' };

  const end = new Date();
  let start = new Date(end);

  if (preset === 'today') {
    start = new Date(end);
  } else if (preset === 'week') {
    start = subtractDays(end, 6);
  } else if (preset === 'month') {
    start = subtractMonths(end, 1);
  } else if (preset === 'quarter') {
    start = subtractMonths(end, 3);
  } else if (preset === 'year') {
    start = subtractYears(end, 1);
  }

  return {
    startDate: formatDateInput(start),
    endDate: formatDateInput(end),
  };
}
