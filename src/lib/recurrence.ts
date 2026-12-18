import { addDays, clampDay, fromDayNum, isLeapYear, parts, toDayNum, WEEKDAYS, weekday, MONTHS } from './dates';
import type { ISODate, Occurrence, Plan } from './types';

type Schedule = Pick<Plan, 'frequency' | 'interval' | 'startDate' | 'endDate' | 'activeFrom'>;

const FAR_PAST = '0001-01-01';

function step(s: Schedule): number {
  return Math.max(1, Math.floor(s.interval || 1));
}

/**
 * Date originali (senza eccezioni) di una pianificazione comprese tra from e to, estremi inclusi.
 *
 * Mensile e annuale usano sempre il giorno della data di inizio come riferimento:
 * se il mese è più corto si usa l'ultimo giorno (31 gen → 28/29 feb → 31 mar),
 * senza che il giorno "scivoli" nei mesi successivi. Il 29 febbraio annuale diventa il 28
 * negli anni non bisestili.
 */
export function originalDates(s: Schedule, from: ISODate, to: ISODate): ISODate[] {
  const start = s.startDate;
  let lo = from > start ? from : start;
  if (s.activeFrom && s.activeFrom > lo) lo = s.activeFrom;
  const hi = s.endDate && s.endDate < to ? s.endDate : to;
  if (lo > hi) return [];
  const n = step(s);
  const out: ISODate[] = [];

  switch (s.frequency) {
    case 'once': {
      if (start >= lo && start <= hi) out.push(start);
      break;
    }
    case 'weekly': {
      const first = toDayNum(start);
      const a = toDayNum(lo);
      const b = toDayNum(hi);
      const period = 7 * n;
      const k = Math.max(0, Math.ceil((a - first) / period));
      for (let d = first + k * period; d <= b; d += period) out.push(fromDayNum(d));
      break;
    }
    case 'monthly': {
      const [sy, sm, sd] = parts(start);
      const [ly, lm] = parts(lo);
      const [hy, hm] = parts(hi);
      const startIdx = sy * 12 + sm - 1;
      const k = Math.max(0, Math.floor((ly * 12 + lm - 1 - startIdx) / n));
      for (let idx = startIdx + k * n; idx <= hy * 12 + hm - 1; idx += n) {
        const d = clampDay(Math.floor(idx / 12), (idx % 12) + 1, sd);
        if (d >= lo && d <= hi) out.push(d);
      }
      break;
    }
    case 'yearly': {
      const [sy, sm, sd] = parts(start);
      const [ly] = parts(lo);
      const [hy] = parts(hi);
      const k = Math.max(0, Math.floor((ly - sy) / n));
      for (let y = sy + k * n; y <= hy; y += n) {
        const d = clampDay(y, sm, sd);
        if (d >= lo && d <= hi) out.push(d);
      }
      break;
    }
  }
  return out;
}

/** true se "date" è una data originale valida per la pianificazione. */
export function isOriginalDate(s: Schedule, date: ISODate): boolean {
  return originalDates(s, date, date).length === 1;
}

export function buildOccurrence(plan: Plan, original: ISODate): Occurrence {
  const ex = plan.exceptions?.[original];
  return {
    planId: plan.id,
    original,
    date: ex?.date ?? original,
    amount: ex?.amount ?? plan.amount,
    name: plan.name,
    note: ex?.note ?? plan.note,
    categoryId: plan.categoryId,
    skipped: !!ex?.skip,
    modified: !!ex && (ex.amount !== undefined || ex.date !== undefined || ex.note !== undefined),
  };
}

/**
 * Occorrenze con data effettiva (eccezioni applicate) tra from e to, ordinate per data.
 * Un'occorrenza spostata in un altro mese compare nel mese di destinazione.
 */
export function occurrencesBetween(
  plan: Plan,
  from: ISODate,
  to: ISODate,
  opts: { includeSkipped?: boolean } = {},
): Occurrence[] {
  const out: Occurrence[] = [];
  const seen = new Set<ISODate>();
  const push = (orig: ISODate) => {
    const o = buildOccurrence(plan, orig);
    if (o.date < from || o.date > to) return;
    if (o.skipped && !opts.includeSkipped) return;
    out.push(o);
  };
  for (const orig of originalDates(plan, from, to)) {
    seen.add(orig);
    push(orig);
  }
  // Occorrenze di altri periodi spostate dentro questo intervallo
  for (const [orig, ex] of Object.entries(plan.exceptions ?? {})) {
    if (seen.has(orig) || !ex.date) continue;
    if (ex.date >= from && ex.date <= to && isOriginalDate(plan, orig)) push(orig);
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.original < b.original ? -1 : 1));
}

/** Prima occorrenza (non saltata) con data effettiva da "from" in poi, cercando fino a ~2 periodi avanti. */
export function nextOccurrence(plan: Plan, from: ISODate): Occurrence | null {
  const n = step(plan);
  const horizon =
    plan.frequency === 'weekly' ? 14 * n + 7 :
    plan.frequency === 'monthly' ? 62 * n + 31 :
    plan.frequency === 'yearly' ? 731 * n + 31 :
    0;
  const to = plan.frequency === 'once' ? '9999-12-31' : addDays(from, horizon);
  return occurrencesBetween(plan, from, to)[0] ?? null;
}

/** Tutte le occorrenze dall'inizio fino a "to" (usato per gli addebiti automatici). */
export function occurrencesUntil(plan: Plan, to: ISODate): Occurrence[] {
  return occurrencesBetween(plan, FAR_PAST, to);
}

/** Importo medio mensile di una pianificazione (per i totali "≈ al mese"). */
export function monthlyEquivalent(plan: Pick<Plan, 'frequency' | 'interval' | 'amount'>): number {
  const n = Math.max(1, Math.floor(plan.interval || 1));
  switch (plan.frequency) {
    case 'weekly': return Math.round((plan.amount * 52) / (12 * n));
    case 'monthly': return Math.round(plan.amount / n);
    case 'yearly': return Math.round(plan.amount / (12 * n));
    default: return 0;
  }
}

/** Descrizione leggibile della ricorrenza: "Ogni mese il 31", "Ogni 2 settimane di lunedì"... */
export function describeSchedule(s: Schedule): string {
  const n = step(s);
  const [y, m, d] = parts(s.startDate);
  switch (s.frequency) {
    case 'once':
      return `Una tantum, ${d} ${MONTHS[m - 1]} ${y}`;
    case 'weekly':
      return `${n === 1 ? 'Ogni settimana' : `Ogni ${n} settimane`} di ${WEEKDAYS[weekday(s.startDate)]}`;
    case 'monthly': {
      const day = d >= 29 ? `${d} (o l'ultimo giorno)` : `${d}`;
      return `${n === 1 ? 'Ogni mese' : `Ogni ${n} mesi`} il ${day}`;
    }
    case 'yearly': {
      const leap = m === 2 && d === 29 && isLeapYear(y) ? ' (28 negli anni non bisestili)' : '';
      return `${n === 1 ? 'Ogni anno' : `Ogni ${n} anni`} il ${d} ${MONTHS[m - 1]}${leap}`;
    }
  }
}
