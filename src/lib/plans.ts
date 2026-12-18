import { addDays, monthOf } from './dates';
import { isOriginalDate, originalDates } from './recurrence';
import type { ISODate, Movement, OccurrenceException, Plan } from './types';

export function scheduleChanged(a: Plan, b: Plan): boolean {
  return a.frequency !== b.frequency || a.interval !== b.interval || a.startDate !== b.startDate;
}

function hasOccurrencesBefore(plan: Plan, today: ISODate): boolean {
  return originalDates(plan, '0001-01-01', addDays(today, -1)).length > 0;
}

/**
 * Ricollega i movimenti che saldavano occorrenze di "fromPlanId" a "target".
 * Se la data originale non esiste più nella nuova regola, prova con la prima occorrenza libera
 * dello stesso mese; altrimenti il movimento resta un normale movimento non collegato.
 */
function relink(
  movements: Movement[],
  fromPlanId: string,
  target: Plan,
  filter: (m: Movement) => boolean,
): Movement[] {
  const linked = movements.filter((m) => m.planId === fromPlanId && m.occurrence && filter(m));
  const taken = new Set(
    movements.filter((m) => m.planId === target.id && m.occurrence && !linked.includes(m)).map((m) => m.occurrence!),
  );
  const changed: Movement[] = [];
  // Prima chi resta valido, poi gli altri
  const valid = linked.filter((m) => isOriginalDate(target, m.occurrence!));
  const invalid = linked.filter((m) => !valid.includes(m));
  for (const m of valid) {
    taken.add(m.occurrence!);
    if (m.planId !== target.id) changed.push({ ...m, planId: target.id });
  }
  for (const m of invalid) {
    const month = monthOf(m.occurrence!);
    const candidate = originalDates(target, `${month}-01`, `${month}-31`).find((d) => !taken.has(d));
    if (candidate) {
      taken.add(candidate);
      changed.push({ ...m, planId: target.id, occurrence: candidate });
    } else {
      const { planId: _p, occurrence: _o, ...rest } = m;
      changed.push(rest);
    }
  }
  return changed;
}

function filterExceptions(
  plan: Plan,
  keep: (date: ISODate) => boolean,
): Record<ISODate, OccurrenceException> {
  const out: Record<ISODate, OccurrenceException> = {};
  for (const [d, ex] of Object.entries(plan.exceptions ?? {})) if (keep(d)) out[d] = ex;
  return out;
}

export interface PlanEditResult {
  /** Pianificazioni da salvare (quella modificata ed eventualmente la nuova serie). */
  plans: Plan[];
  /** Movimenti da aggiornare perché collegati a occorrenze cambiate. */
  movements: Movement[];
}

/**
 * Applica la modifica di una serie senza toccare il passato già registrato.
 *
 * - Se cambiano solo importo, nome, categoria, fine, nota o addebito automatico, la serie si
 *   aggiorna sul posto (i movimenti già registrati restano com'erano).
 * - Se cambia la regola (frequenza, intervallo, data di inizio) di una serie già iniziata,
 *   la serie viene divisa: la vecchia termina ieri, la nuova vale da oggi. Così le occorrenze
 *   passate e già pagate non ricompaiono come "da pagare" e nulla viene contato due volte.
 */
export function applyPlanEdit(
  old: Plan,
  edited: Plan,
  movements: Movement[],
  today: ISODate,
  newId: () => string,
): PlanEditResult {
  if (!scheduleChanged(old, edited)) return { plans: [edited], movements: [] };

  const oldLinked = (m: Movement) => m.planId === old.id;

  // Una tantum spostata: il pagamento eventuale segue la nuova data.
  if (old.frequency === 'once' && edited.frequency === 'once') {
    const exceptions = { ...edited.exceptions };
    if (exceptions[old.startDate]) {
      exceptions[edited.startDate] = exceptions[old.startDate];
      delete exceptions[old.startDate];
    }
    const plan = { ...edited, exceptions };
    const moved = movements
      .filter((m) => oldLinked(m) && m.occurrence === old.startDate)
      .map((m) => ({ ...m, occurrence: edited.startDate }));
    return { plans: [plan], movements: moved };
  }

  // Serie non ancora iniziata: modifica sul posto.
  if (!hasOccurrencesBefore(old, today)) {
    const plan = { ...edited, exceptions: filterExceptions(edited, (d) => isOriginalDate(edited, d)) };
    return { plans: [plan], movements: relink(movements, old.id, plan, () => true) };
  }

  // Serie già iniziata: divisione a oggi.
  const yesterday = addDays(today, -1);
  const ended: Plan = {
    ...old,
    endDate: old.endDate && old.endDate < yesterday ? old.endDate : yesterday,
    exceptions: filterExceptions(old, (d) => d < today),
  };
  // La data di inizio resta il riferimento del giorno (es. il 31); activeFrom esclude il passato.
  const continued: Plan = { ...edited, id: newId() };
  if (edited.startDate < today) continued.activeFrom = today;
  else delete continued.activeFrom;
  continued.exceptions = filterExceptions(
    { ...continued, exceptions: old.exceptions },
    (d) => d >= today && isOriginalDate(continued, d),
  );
  const plans = [ended];
  const hasFuture = !continued.endDate || continued.endDate >= today;
  if (hasFuture) plans.push(continued);
  const moved = hasFuture
    ? relink(movements, old.id, continued, (m) => m.occurrence! >= today)
    : [];
  return { plans, movements: moved };
}

/** Stato delle eccezioni dopo aver impostato (o tolto) una modifica su una singola occorrenza. */
export function setException(plan: Plan, original: ISODate, ex: OccurrenceException | null): Plan {
  const exceptions = { ...plan.exceptions };
  if (!ex || Object.keys(ex).length === 0) delete exceptions[original];
  else exceptions[original] = ex;
  return { ...plan, exceptions };
}
