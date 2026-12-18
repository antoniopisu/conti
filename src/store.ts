import { dueAutoMovements, movementFromOccurrence, occurrenceKey, paidIndex } from './lib/calc';
import { addDays, monthOf, todayISO } from './lib/dates';
import * as db from './lib/db';
import { defaultCategories } from './lib/defaults';
import { observable } from './lib/observable';
import { applyPlanEdit, setException } from './lib/plans';
import type { Category, Cents, Data, ISODate, MonthKey, Movement, Occurrence, OccurrenceException, Plan } from './lib/types';

export type Theme = 'auto' | 'light' | 'dark';

export interface Meta {
  theme: Theme;
  /** Data/ora ISO dell'ultimo backup esportato. */
  lastBackupAt: string | null;
  /** Numero di movimenti al momento dell'ultimo backup. */
  lastBackupCount: number;
  firstUseAt: string | null;
}

export interface AppState {
  status: 'loading' | 'ready' | 'error';
  error?: string;
  data: Data;
  meta: Meta;
  today: ISODate;
  persisted: boolean | null;
}

const EMPTY: Data = { categories: [], movements: [], plans: [] };
const DEFAULT_META: Meta = { theme: 'auto', lastBackupAt: null, lastBackupCount: 0, firstUseAt: null };

export const app = observable<AppState>({
  status: 'loading',
  data: EMPTY,
  meta: DEFAULT_META,
  today: todayISO(),
  persisted: null,
});

/** Mese mostrato in Home e Riepilogo. */
export const currentMonth = observable<MonthKey>(monthOf(todayISO()));

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

const data = () => app.get().data;

function setData(fn: (d: Data) => Data) {
  app.set((s) => ({ ...s, data: fn(s.data) }));
}

function upsert<T extends { id: string }>(list: T[], items: T[]): T[] {
  if (items.length === 0) return list;
  const byId = new Map(items.map((i) => [i.id, i]));
  const out = list.map((x) => byId.get(x.id) ?? x);
  for (const i of items) if (!list.some((x) => x.id === i.id)) out.push(i);
  return out;
}

/** Le modifiche vanno subito a schermo e poi su disco; se il disco fallisce lo segnaliamo. */
let onSaveError: (e: unknown) => void = (e) => console.error(e);
export function setSaveErrorHandler(f: (e: unknown) => void) {
  onSaveError = f;
}
async function persist(ops: db.WriteOps) {
  try {
    await db.write(ops);
  } catch (e) {
    onSaveError(e);
  }
}

export async function init() {
  try {
    const { data: loaded, meta } = await db.loadAll();
    const m: Meta = { ...DEFAULT_META, ...(meta as Partial<Meta>) };
    let d = { ...loaded, categories: [...loaded.categories].sort((a, b) => a.order - b.order) };
    if (d.categories.length === 0 && d.movements.length === 0 && d.plans.length === 0 && !m.firstUseAt) {
      d = { ...d, categories: defaultCategories() };
      m.firstUseAt = new Date().toISOString();
      await db.write({
        put: [...d.categories.map((c) => ['categories', c] as [db.StoreName, object]), ['meta', { key: 'firstUseAt', value: m.firstUseAt }]],
      });
    }
    app.set((s) => ({ ...s, status: 'ready', data: d, meta: m, today: todayISO() }));
    await runAuto();
    requestPersistence();
  } catch (e) {
    app.set((s) => ({ ...s, status: 'error', error: e instanceof Error ? e.message : String(e) }));
  }
}

/** Chiede al sistema di non cancellare i dati per liberare spazio. */
async function requestPersistence() {
  try {
    if (!navigator.storage?.persist) return;
    const already = await navigator.storage.persisted();
    const persisted = already || (await navigator.storage.persist());
    app.set((s) => ({ ...s, persisted }));
  } catch {
    /* non supportato */
  }
}

/** Da chiamare quando l'app torna in primo piano: aggiorna "oggi" e registra gli addebiti automatici. */
export async function refreshDay() {
  const today = todayISO();
  if (today !== app.get().today) {
    const wasCurrent = currentMonth.get() === monthOf(app.get().today);
    app.set((s) => ({ ...s, today }));
    if (wasCurrent) currentMonth.set(monthOf(today));
  }
  await runAuto();
}

export async function runAuto(): Promise<number> {
  const created = dueAutoMovements(data(), app.get().today, newId, Date.now());
  if (created.length === 0) return 0;
  setData((d) => ({ ...d, movements: [...d.movements, ...created] }));
  await persist({ put: created.map((m) => ['movements', m]) });
  return created.length;
}

// ---------- Movimenti ----------

export async function saveMovement(m: Movement) {
  setData((d) => ({ ...d, movements: upsert(d.movements, [m]) }));
  await persist({ put: [['movements', m]] });
}

/**
 * Elimina un movimento. Se era generato da un addebito automatico, quella scadenza viene
 * segnata come saltata (altrimenti verrebbe ricreata). Restituisce una funzione per annullare.
 */
export async function deleteMovement(id: string, opts: { skipAuto?: boolean } = {}): Promise<() => Promise<void>> {
  const m = data().movements.find((x) => x.id === id);
  if (!m) return async () => {};
  const plan = m.planId ? data().plans.find((p) => p.id === m.planId) : undefined;
  const prevPlan = plan;
  let nextPlan: Plan | undefined;
  if (plan && plan.auto && m.occurrence && opts.skipAuto !== false && m.occurrence <= app.get().today) {
    nextPlan = setException(plan, m.occurrence, { ...plan.exceptions[m.occurrence], skip: true });
  }
  setData((d) => ({
    ...d,
    movements: d.movements.filter((x) => x.id !== id),
    plans: nextPlan ? upsert(d.plans, [nextPlan]) : d.plans,
  }));
  await persist({ del: [['movements', id]], put: nextPlan ? [['plans', nextPlan]] : [] });
  return async () => {
    setData((d) => ({
      ...d,
      movements: upsert(d.movements, [m]),
      plans: prevPlan && nextPlan ? upsert(d.plans, [prevPlan]) : d.plans,
    }));
    await persist({ put: [['movements', m], ...(prevPlan && nextPlan ? [['plans', prevPlan] as [db.StoreName, object]] : [])] });
  };
}

/** Data proposta quando si segna come pagata una scadenza. */
export function defaultPaidDate(o: Occurrence, today: ISODate): ISODate {
  // Se stai guardando il mese in corso usa oggi, altrimenti la data prevista.
  return monthOf(o.date) === monthOf(today) ? today : o.date;
}

export async function markPaid(o: Occurrence, opts: { amount?: Cents; date?: ISODate; note?: string } = {}): Promise<Movement> {
  const already = paidIndex(data().movements).get(occurrenceKey(o.planId, o.original));
  if (already) return already;
  const m = movementFromOccurrence(o, {
    id: newId(),
    now: Date.now(),
    amount: opts.amount,
    date: opts.date ?? defaultPaidDate(o, app.get().today),
    note: opts.note,
  });
  await saveMovement(m);
  return m;
}

// ---------- Pianificazioni ----------

export async function savePlan(edited: Plan) {
  const old = data().plans.find((p) => p.id === edited.id);
  if (!old) {
    setData((d) => ({ ...d, plans: [...d.plans, edited] }));
    await persist({ put: [['plans', edited]] });
  } else {
    const r = applyPlanEdit(old, edited, data().movements, app.get().today, newId);
    setData((d) => ({ ...d, plans: upsert(d.plans, r.plans), movements: upsert(d.movements, r.movements) }));
    await persist({
      put: [...r.plans.map((p) => ['plans', p] as [db.StoreName, object]), ...r.movements.map((m) => ['movements', m] as [db.StoreName, object])],
    });
  }
  await runAuto();
}

/** Elimina la pianificazione. I movimenti già registrati restano, senza collegamento. */
export async function deletePlan(id: string) {
  const unlinked = data()
    .movements.filter((m) => m.planId === id)
    .map(({ planId: _p, occurrence: _o, ...rest }) => rest as Movement);
  setData((d) => ({ ...d, plans: d.plans.filter((p) => p.id !== id), movements: upsert(d.movements, unlinked) }));
  await persist({ del: [['plans', id]], put: unlinked.map((m) => ['movements', m]) });
}

/** Termina la serie: l'ultima scadenza resta quella prima di oggi. */
export async function endPlan(id: string) {
  const p = data().plans.find((x) => x.id === id);
  if (!p) return;
  const next = { ...p, endDate: addDays(app.get().today, -1) };
  setData((d) => ({ ...d, plans: upsert(d.plans, [next]) }));
  await persist({ put: [['plans', next]] });
}

export async function setOccurrenceException(planId: string, original: ISODate, ex: OccurrenceException | null) {
  const p = data().plans.find((x) => x.id === planId);
  if (!p) return;
  const next = setException(p, original, ex);
  setData((d) => ({ ...d, plans: upsert(d.plans, [next]) }));
  await persist({ put: [['plans', next]] });
  await runAuto();
}

// ---------- Categorie ----------

export async function saveCategory(c: Category) {
  setData((d) => ({ ...d, categories: upsert(d.categories, [c]) }));
  await persist({ put: [['categories', c]] });
}

export function categoryInUse(id: string): boolean {
  const d = data();
  return d.movements.some((m) => m.categoryId === id) || d.plans.some((p) => p.categoryId === id);
}

export async function deleteCategory(id: string) {
  if (categoryInUse(id)) throw new Error('Categoria in uso: puoi solo archiviarla.');
  setData((d) => ({ ...d, categories: d.categories.filter((c) => c.id !== id) }));
  await persist({ del: [['categories', id]] });
}

// ---------- Impostazioni e backup ----------

export async function setMetaValue<K extends keyof Meta>(key: K, value: Meta[K]) {
  app.set((s) => ({ ...s, meta: { ...s.meta, [key]: value } }));
  await persist({ put: [['meta', { key, value }]] });
}

export async function recordBackup() {
  await setMetaValue('lastBackupAt', new Date().toISOString());
  await setMetaValue('lastBackupCount', data().movements.length);
}

export async function importData(next: Data) {
  await db.replaceAll(next);
  app.set((s) => ({ ...s, data: next }));
  await runAuto();
}

export async function eraseEverything() {
  await db.clearEverything();
  const categories = defaultCategories();
  const firstUseAt = new Date().toISOString();
  await db.write({
    put: [...categories.map((c) => ['categories', c] as [db.StoreName, object]), ['meta', { key: 'firstUseAt', value: firstUseAt }]],
  });
  app.set((s) => ({ ...s, data: { categories, movements: [], plans: [] }, meta: { ...DEFAULT_META, theme: s.meta.theme, firstUseAt } }));
  await setMetaValue('theme', app.get().meta.theme);
}

/** Promemoria backup: mai fatto (con qualche dato) o più vecchio di 30 giorni con movimenti nuovi. */
export function backupDue(s: AppState): boolean {
  const count = s.data.movements.length + s.data.plans.length;
  if (count === 0) return false;
  if (!s.meta.lastBackupAt) {
    const since = s.meta.firstUseAt ? Date.now() - Date.parse(s.meta.firstUseAt) : 0;
    return since > 7 * 86400000 || count >= 20;
  }
  const age = Date.now() - Date.parse(s.meta.lastBackupAt);
  return age > 30 * 86400000 && s.data.movements.length !== s.meta.lastBackupCount;
}
