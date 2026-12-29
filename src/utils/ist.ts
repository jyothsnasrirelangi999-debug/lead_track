import type { Timestamp } from 'firebase/firestore';
import type { Lead } from '../types/index.ts';

export const IST_TIMEZONE = 'Asia/Kolkata';
export const STALE_THRESHOLD_DAYS = 14;
const MS_PER_DAY = 86_400_000;

export function toDate(value: Timestamp | Date | string | number | undefined | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return value.toDate();
  }
  return null;
}

/** Returns YYYY-MM in Asia/Kolkata (IST) timezone */
export function getISTMonthKey(dateInput: Timestamp | Date | string | number = new Date()): string {
  const date = toDate(dateInput) ?? new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

/** Returns YYYY-MM-DD in Asia/Kolkata (IST) timezone */
export function getISTDateString(dateInput: Timestamp | Date | string | number = new Date()): string {
  const date = toDate(dateInput) ?? new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function formatISTDate(value: Timestamp | Date | string | number | undefined | null): string {
  if (!value) return '—';
  // If already YYYY-MM-DD string, parse safely at noon IST to avoid timezone drift
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 6, 30, 0));
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: IST_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  }
  const date = toDate(value);
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatISTDateTime(value: Timestamp | Date | string | number | undefined | null): string {
  const date = toDate(value);
  if (!date) return '—';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: IST_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date) + ' IST'
  );
}

export function formatMonthLabel(monthKey: string): string {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return 'All Months';
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 15, 6, 30, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function getRecentISTMonths(count = 6): { key: string; label: string }[] {
  const current = getISTMonthKey(new Date());
  const [yearStr, monthStr] = current.split('-');
  let y = Number(yearStr);
  let m = Number(monthStr);
  const items: { key: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    items.push({ key, label: formatMonthLabel(key) });
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return items;
}

export function getInactiveDays(lead: Pick<Lead, 'lastActivityAt'>, now: Date = new Date()): number {
  const last = toDate(lead.lastActivityAt);
  if (!last) return 0;
  const diffMs = now.getTime() - last.getTime();
  return Math.max(0, Math.floor(diffMs / MS_PER_DAY));
}

/** Policy Issued (won) and Lost leads are NEVER considered stale. */
export function isStaleLead(
  lead: Pick<Lead, 'stageCategory' | 'lastActivityAt'>,
  now: Date = new Date()
): boolean {
  if (lead.stageCategory === 'won' || lead.stageCategory === 'lost') return false;
  return getInactiveDays(lead, now) >= STALE_THRESHOLD_DAYS;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function safePercent(actual: number, target: number): number {
  if (!Number.isFinite(target) || target <= 0 || !Number.isFinite(actual) || actual <= 0) {
    return 0;
  }
  return Math.round((actual / target) * 100);
}

export function csvEscape(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCSV(filename: string, headers: string[], rows: unknown[][]): void {
  const content = [
    headers.map(csvEscape).join(','),
    ...rows.map((row) => row.map(csvEscape).join(',')),
  ].join('\r\n');
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function isValidIndianMobile(mobile: string): boolean {
  return /^[6-9]\d{9}$/.test(mobile.trim());
}

export function isValidTenDigitMobile(mobile: string): boolean {
  return /^\d{10}$/.test(mobile.trim());
}
