import { formatDateNumeric, isValidDate } from './dates';
import { formatCents } from './money';
import type { Category, Data, Frequency, Kind, Movement, OccurrenceException, Plan } from './types';

export const BACKUP_FORMAT = 'conti-backup';
export const BACKUP_VERSION = 1;

export interface Backup extends Data {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
}

export function makeBackup(data: Data, now: Date = new Date()): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    categories: data.categories,
    movements: data.movements,
    plans: data.plans,
  };
}

class BackupError extends Error {}

const KINDS: Kind[] = ['expense', 'income', 'saving', 'investment'];
const FREQUENCIES: Frequency[] = ['once', 'weekly', 'monthly', 'yearly'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isCents = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

function fail(msg: string): never {
  throw new BackupError(msg);
}

function arr(v: unknown, name: string): unknown[] {
  if (!Array.isArray(v)) fail(`Nel file manca l'elenco "${name}".`);
  return v;
}

/**
 * Controlla un backup letto da file e lo trasforma in dati sicuri da salvare.
 * Lancia un errore con un messaggio in italiano se qualcosa non torna: in quel caso non si importa nulla.
 */
export function parseBackup(raw: unknown): Data {
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT) fail('Questo file non è un backup di Conti.');
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) {
    fail("Il backup è stato creato da una versione più recente dell'app: aggiorna l'app e riprova.");
  }

  const categories: Category[] = arr(raw.categories, 'categorie').map((c, i) => {
    if (!isObj(c) || !isStr(c.id) || !isStr(c.name) || !KINDS.includes(c.kind as Kind)) {
      fail(`Categoria n. ${i + 1} non valida.`);
    }
    return {
      id: c.id,
      name: c.name.slice(0, 60),
      kind: c.kind as Kind,
      color: isStr(c.color) ? c.color : '#64748b',
      icon: isStr(c.icon) ? c.icon : '•',
      budget: isCents(c.budget) && c.budget > 0 ? c.budget : null,
      archived: c.archived === true,
      order: typeof c.order === 'number' ? c.order : i,
    };
  });
  const catIds = new Set(categories.map((c) => c.id));
  if (catIds.size !== categories.length) fail('Ci sono categorie duplicate.');

  const plans: Plan[] = arr(raw.plans, 'pianificazioni').map((p, i) => {
    const where = `Pianificazione n. ${i + 1}`;
    if (!isObj(p) || !isStr(p.id) || !isStr(p.name)) fail(`${where} non valida.`);
    if (!isStr(p.categoryId) || !catIds.has(p.categoryId)) fail(`${where}: categoria mancante.`);
    if (!isCents(p.amount)) fail(`${where}: importo non valido.`);
    if (!FREQUENCIES.includes(p.frequency as Frequency)) fail(`${where}: frequenza non valida.`);
    if (!isValidDate(p.startDate)) fail(`${where}: data di inizio non valida.`);
    if (p.endDate != null && !isValidDate(p.endDate)) fail(`${where}: data di fine non valida.`);
    if (p.activeFrom != null && !isValidDate(p.activeFrom)) fail(`${where}: data non valida.`);
    const exceptions: Record<string, OccurrenceException> = {};
    if (isObj(p.exceptions)) {
      for (const [d, ex] of Object.entries(p.exceptions)) {
        if (!isValidDate(d) || !isObj(ex)) fail(`${where}: eccezione non valida.`);
        const clean: OccurrenceException = {};
        if (ex.skip === true) clean.skip = true;
        if (ex.amount !== undefined) {
          if (!isCents(ex.amount)) fail(`${where}: importo di un'eccezione non valido.`);
          clean.amount = ex.amount;
        }
        if (ex.date !== undefined) {
          if (!isValidDate(ex.date)) fail(`${where}: data di un'eccezione non valida.`);
          clean.date = ex.date;
        }
        if (isStr(ex.note)) clean.note = ex.note;
        exceptions[d] = clean;
      }
    }
    const plan: Plan = {
      id: p.id,
      name: p.name.slice(0, 80),
      categoryId: p.categoryId,
      amount: p.amount,
      frequency: p.frequency as Frequency,
      interval: Number.isSafeInteger(p.interval) && (p.interval as number) > 0 ? (p.interval as number) : 1,
      startDate: p.startDate,
      endDate: (p.endDate as string | null | undefined) ?? null,
      auto: p.auto === true,
      note: isStr(p.note) ? p.note : '',
      exceptions,
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : 0,
    };
    if (isStr(p.activeFrom)) plan.activeFrom = p.activeFrom;
    return plan;
  });
  const planIds = new Set(plans.map((p) => p.id));
  if (planIds.size !== plans.length) fail('Ci sono pianificazioni duplicate.');

  const movements: Movement[] = arr(raw.movements, 'movimenti').map((m, i) => {
    const where = `Movimento n. ${i + 1}`;
    if (!isObj(m) || !isStr(m.id)) fail(`${where} non valido.`);
    if (!isStr(m.categoryId) || !catIds.has(m.categoryId)) fail(`${where}: categoria mancante.`);
    if (!isCents(m.amount)) fail(`${where}: importo non valido.`);
    if (!isValidDate(m.date)) fail(`${where}: data non valida.`);
    const mov: Movement = {
      id: m.id,
      categoryId: m.categoryId,
      amount: m.amount,
      date: m.date,
      note: isStr(m.note) ? m.note : '',
      createdAt: typeof m.createdAt === 'number' ? m.createdAt : 0,
    };
    // Il collegamento a una pianificazione eliminata non serve più
    if (isStr(m.planId) && planIds.has(m.planId) && isValidDate(m.occurrence)) {
      mov.planId = m.planId;
      mov.occurrence = m.occurrence;
    }
    if (m.auto === true) mov.auto = true;
    return mov;
  });
  if (new Set(movements.map((m) => m.id)).size !== movements.length) fail('Ci sono movimenti duplicati.');

  return { categories, movements, plans };
}

export function isBackupError(e: unknown): e is Error {
  return e instanceof BackupError;
}

const KIND_LABEL: Record<Kind, string> = { expense: 'Uscita', income: 'Entrata', saving: 'Risparmio', investment: 'Investimento' };

/** Campo CSV sicuro: tra virgolette se serve, e neutralizza le formule nei fogli di calcolo. */
function csvText(s: string): string {
  let v = s.replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t]/.test(v)) v = "'" + v;
  return /[;"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/**
 * Movimenti in CSV per Excel/Numbers in italiano: separatore ";", virgola decimale,
 * date gg/mm/aaaa, importo con segno (entrate +, uscite e investimenti −).
 */
export function movementsToCSV(data: Data): string {
  const cats = new Map(data.categories.map((c) => [c.id, c]));
  const plans = new Map(data.plans.map((p) => [p.id, p]));
  const rows = [['Data', 'Tipo', 'Categoria', 'Importo', 'Nota', 'Pianificazione'].join(';')];
  const sorted = [...data.movements].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
  for (const m of sorted) {
    const c = cats.get(m.categoryId);
    const kind = c?.kind ?? 'expense';
    const signed = kind === 'income' ? m.amount : -m.amount;
    rows.push(
      [
        formatDateNumeric(m.date),
        KIND_LABEL[kind],
        csvText(c?.name ?? ''),
        formatCents(signed, { symbol: false }).replace('−', '-').replace(/\./g, ''),
        csvText(m.note),
        csvText(m.planId ? plans.get(m.planId)?.name ?? '' : ''),
      ].join(';'),
    );
  }
  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}
