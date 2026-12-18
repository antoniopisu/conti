import { monthEnd, monthOf, monthStart } from './dates';
import { occurrencesBetween, occurrencesUntil } from './recurrence';
import type { Category, Cents, Data, ISODate, Kind, MonthKey, Movement, Occurrence, Plan } from './types';

export const occurrenceKey = (planId: string, original: ISODate) => `${planId}|${original}`;

/** Movimenti che saldano una voce pianificata, indicizzati per pianificazione + data originale. */
export function paidIndex(movements: Movement[]): Map<string, Movement> {
  const map = new Map<string, Movement>();
  for (const m of movements) {
    if (m.planId && m.occurrence) map.set(occurrenceKey(m.planId, m.occurrence), m);
  }
  return map;
}

export function kindMap(categories: Category[]): Map<string, Kind> {
  return new Map(categories.map((c) => [c.id, c.kind]));
}

export interface PendingItem extends Occurrence {
  kind: Kind;
  overdue: boolean;
}

export interface CategoryTotals {
  /** Movimenti registrati nel mese. */
  done: Cents;
  /** Voci pianificate non ancora registrate. */
  planned: Cents;
}

export interface MonthSummary {
  month: MonthKey;
  income: { received: Cents; expected: Cents; total: Cents };
  /** Uscite già registrate (esclusi gli investimenti). */
  spent: Cents;
  /** Uscite pianificate non ancora registrate. */
  toPay: Cents;
  /** Soldi messi da parte (risparmi), separati dagli investimenti. */
  saved: { done: Cents; planned: Cents; total: Cents };
  invested: { done: Cents; planned: Cents; total: Cents };
  /**
   * Rimanente previsto = entrate (ricevute + previste) − uscite registrate − uscite pianificate
   * ancora da pagare − messo da parte (fatto + previsto) − investimenti (versati + previsti).
   */
  remaining: Cents;
  /** Budget ancora disponibili nelle categorie con budget (solo mese corrente e futuri), altrimenti null. */
  budgetLeft: Cents | null;
  movements: Movement[];
  pending: PendingItem[];
  byCategory: Map<string, CategoryTotals>;
}

/** Riepilogo di un mese di calendario. "today" serve per le scadenze passate e per i budget. */
export function computeMonth(data: Data, month: MonthKey, today: ISODate): MonthSummary {
  const from = monthStart(month);
  const to = monthEnd(month);
  const kinds = kindMap(data.categories);
  const kindOf = (categoryId: string): Kind => kinds.get(categoryId) ?? 'expense';
  const byCategory = new Map<string, CategoryTotals>();
  const bump = (id: string, field: keyof CategoryTotals, v: Cents) => {
    const t = byCategory.get(id) ?? { done: 0, planned: 0 };
    t[field] += v;
    byCategory.set(id, t);
  };

  let received = 0, spent = 0, investedDone = 0, savedDone = 0;
  const movements = data.movements.filter((m) => m.date >= from && m.date <= to);
  for (const m of movements) {
    const k = kindOf(m.categoryId);
    if (k === 'income') received += m.amount;
    else if (k === 'investment') investedDone += m.amount;
    else if (k === 'saving') savedDone += m.amount;
    else spent += m.amount;
    bump(m.categoryId, 'done', m.amount);
  }

  // Voci pianificate del mese non ancora saldate: un'occorrenza saldata è già un movimento
  // (anche se pagata in un altro mese) e non va contata due volte.
  const paid = paidIndex(data.movements);
  let expected = 0, toPay = 0, investedPlanned = 0, savedPlanned = 0;
  const pending: PendingItem[] = [];
  for (const plan of data.plans) {
    for (const o of occurrencesBetween(plan, from, to)) {
      if (paid.has(occurrenceKey(plan.id, o.original))) continue;
      const k = kindOf(o.categoryId);
      if (k === 'income') expected += o.amount;
      else if (k === 'investment') investedPlanned += o.amount;
      else if (k === 'saving') savedPlanned += o.amount;
      else toPay += o.amount;
      bump(o.categoryId, 'planned', o.amount);
      pending.push({ ...o, kind: k, overdue: o.date < today });
    }
  }
  pending.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name.localeCompare(b.name)));

  const incomeTotal = received + expected;
  const investedTotal = investedDone + investedPlanned;
  const savedTotal = savedDone + savedPlanned;
  const remaining = incomeTotal - spent - toPay - savedTotal - investedTotal;

  let budgetLeft: Cents | null = null;
  if (month >= monthOf(today)) {
    for (const c of data.categories) {
      if (c.kind !== 'expense' || c.archived || !c.budget || c.budget <= 0) continue;
      const t = byCategory.get(c.id);
      const used = t ? t.done + t.planned : 0;
      budgetLeft = (budgetLeft ?? 0) + Math.max(0, c.budget - used);
    }
  }

  movements.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.createdAt - a.createdAt));

  return {
    month,
    income: { received, expected, total: incomeTotal },
    spent,
    toPay,
    saved: { done: savedDone, planned: savedPlanned, total: savedTotal },
    invested: { done: investedDone, planned: investedPlanned, total: investedTotal },
    remaining,
    budgetLeft,
    movements,
    pending,
    byCategory,
  };
}

/**
 * Movimenti da creare per le pianificazioni con addebito automatico:
 * ogni occorrenza non saltata con data fino a oggi che non è ancora stata registrata.
 */
export function dueAutoMovements(
  data: Pick<Data, 'plans' | 'movements'>,
  today: ISODate,
  newId: () => string,
  now: number,
): Movement[] {
  const paid = paidIndex(data.movements);
  const out: Movement[] = [];
  for (const plan of data.plans) {
    if (!plan.auto) continue;
    for (const o of occurrencesUntil(plan, today)) {
      const key = occurrenceKey(plan.id, o.original);
      if (paid.has(key)) continue;
      const m = movementFromOccurrence(o, { id: newId(), now, auto: true });
      paid.set(key, m);
      out.push(m);
    }
  }
  return out;
}

export function movementFromOccurrence(
  o: Occurrence,
  opts: { id: string; now: number; auto?: boolean; amount?: Cents; date?: ISODate; note?: string },
): Movement {
  const m: Movement = {
    id: opts.id,
    categoryId: o.categoryId,
    amount: opts.amount ?? o.amount,
    date: opts.date ?? o.date,
    note: opts.note ?? o.name,
    planId: o.planId,
    occurrence: o.original,
    createdAt: opts.now,
  };
  if (opts.auto) m.auto = true;
  return m;
}

/** Ultime registrazioni di uso per categoria, per mettere in alto le più usate. */
export function categoryUsage(movements: Movement[], since: ISODate): Map<string, number> {
  const map = new Map<string, number>();
  for (const m of movements) {
    if (m.date >= since && !m.planId) map.set(m.categoryId, (map.get(m.categoryId) ?? 0) + 1);
  }
  return map;
}

/** Voce pianificata non ancora saldata, nello stesso mese e categoria: probabile doppione. */
export function findMatchingPending(
  data: Data,
  categoryId: string,
  date: ISODate,
): Occurrence | null {
  const month = monthOf(date);
  const paid = paidIndex(data.movements);
  let best: Occurrence | null = null;
  for (const plan of data.plans) {
    if (plan.categoryId !== categoryId) continue;
    for (const o of occurrencesBetween(plan, monthStart(month), monthEnd(month))) {
      if (paid.has(occurrenceKey(plan.id, o.original))) continue;
      if (!best || o.date < best.date) best = o;
    }
  }
  return best;
}

export function plansById(plans: Plan[]): Map<string, Plan> {
  return new Map(plans.map((p) => [p.id, p]));
}
