import type { ISODate, MonthKey } from './types';

export const MONTHS = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];
export const MONTHS_SHORT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
/** Lunedì = 0 */
export const WEEKDAYS = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
export const WEEKDAYS_SHORT = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

const pad = (n: number) => String(n).padStart(2, '0');

export function ymd(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
}

/** "2026-12-18" → [2026, 12, 18] */
export function parts(date: ISODate): [number, number, number] {
  return [Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10))];
}

export function isValidDate(s: unknown): s is ISODate {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = parts(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** m = 1..12 */
export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

/** Giorno "day" nel mese, oppure l'ultimo giorno se il mese è più corto (31 → 30, 28 o 29). */
export function clampDay(y: number, m: number, day: number): ISODate {
  return ymd(y, m, Math.min(day, daysInMonth(y, m)));
}

/** Data di oggi nell'ora locale del dispositivo. */
export function todayISO(now: Date = new Date()): ISODate {
  return ymd(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Giorni dal 1970-01-01 (in UTC, quindi senza problemi di ora legale). */
export function toDayNum(date: ISODate): number {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d) / 86400000;
}

export function fromDayNum(n: number): ISODate {
  const dt = new Date(n * 86400000);
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(date: ISODate, n: number): ISODate {
  return fromDayNum(toDayNum(date) + n);
}

/** Lunedì = 0 ... domenica = 6 */
export function weekday(date: ISODate): number {
  return (((toDayNum(date) + 3) % 7) + 7) % 7; // 1970-01-01 era giovedì
}

export function monthOf(date: ISODate): MonthKey {
  return date.slice(0, 7);
}

export function monthStart(month: MonthKey): ISODate {
  return `${month}-01`;
}

export function monthEnd(month: MonthKey): ISODate {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return ymd(y, m, daysInMonth(y, m));
}

export function addMonths(month: MonthKey, n: number): MonthKey {
  const idx = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${String(Math.floor(idx / 12)).padStart(4, '0')}-${pad((idx % 12) + 1)}`;
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "2026-12" → "Dicembre 2026" */
export function formatMonth(month: MonthKey): string {
  return `${capitalize(MONTHS[Number(month.slice(5, 7)) - 1])} ${month.slice(0, 4)}`;
}

/** "2026-12" → "dic" */
export function formatMonthShort(month: MonthKey): string {
  return MONTHS_SHORT[Number(month.slice(5, 7)) - 1];
}

/** "2026-12-18" → "18 dic" (+ anno se diverso da quello di riferimento) */
export function formatDay(date: ISODate, refYear?: number): string {
  const [y, m, d] = parts(date);
  return `${d} ${MONTHS_SHORT[m - 1]}${refYear !== undefined && y !== refYear ? ' ' + y : ''}`;
}

/** "2026-12-18" → "ven 18 dic" */
export function formatDayWithWeekday(date: ISODate): string {
  return `${WEEKDAYS_SHORT[weekday(date)]} ${formatDay(date)}`;
}

/** "2026-12-18" → "18 dicembre 2026" */
export function formatDateLong(date: ISODate): string {
  const [y, m, d] = parts(date);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-12-18" → "18/12/2026" */
export function formatDateNumeric(date: ISODate): string {
  const [y, m, d] = parts(date);
  return `${pad(d)}/${pad(m)}/${y}`;
}
