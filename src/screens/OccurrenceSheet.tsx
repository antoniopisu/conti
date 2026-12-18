import { useState } from 'preact/hooks';
import { occurrenceKey, paidIndex } from '../lib/calc';
import { formatDateLong } from '../lib/dates';
import { centsToInput, formatCents, parseAmount } from '../lib/money';
import { buildOccurrence } from '../lib/recurrence';
import type { OccurrenceException } from '../lib/types';
import { app, setOccurrenceException } from '../store';
import { Amount, CatIcon, Sheet } from '../ui/components';
import { Icon } from '../ui/Icon';
import { openOverlay, toast, type OverlaySpec } from '../ui/state';

type Spec = Extract<OverlaySpec, { type: 'occurrence' }>;

export function OccurrenceSheet({ spec, onClose }: { spec: Spec; onClose: () => void }) {
  const s = app.use();
  const plan = s.data.plans.find((p) => p.id === spec.planId);
  const occ = plan ? buildOccurrence(plan, spec.original) : null;
  const [amount, setAmount] = useState(occ ? centsToInput(occ.amount) : '');
  const [date, setDate] = useState(occ?.date ?? '');
  const [error, setError] = useState('');

  if (!plan || !occ) {
    queueMicrotask(onClose);
    return null;
  }
  const cat = s.data.categories.find((c) => c.id === plan.categoryId);
  const kind = cat?.kind ?? 'expense';
  const paid = paidIndex(s.data.movements).get(occurrenceKey(plan.id, occ.original));
  const ex: OccurrenceException = plan.exceptions[occ.original] ?? {};
  const verb = kind === 'income' ? 'ricevuta' : kind === 'investment' ? 'versato' : 'pagata';

  const saveChange = async () => {
    const cents = parseAmount(amount);
    if (!cents) return setError('Inserisci un importo valido.');
    const next: OccurrenceException = { ...ex };
    if (cents !== plan.amount) next.amount = cents;
    else delete next.amount;
    if (date && date !== occ.original) next.date = date;
    else delete next.date;
    await setOccurrenceException(plan.id, occ.original, next);
    toast('Modificata solo questa scadenza');
    onClose();
  };

  const skip = async (value: boolean) => {
    const next = { ...ex };
    if (value) next.skip = true;
    else delete next.skip;
    await setOccurrenceException(plan.id, occ.original, next);
    toast(value ? 'Scadenza saltata' : 'Scadenza ripristinata');
    if (value) onClose();
  };

  const resetChanges = async () => {
    const { amount: _a, date: _d, note: _n, ...rest } = ex;
    await setOccurrenceException(plan.id, occ.original, rest);
    setAmount(centsToInput(plan.amount));
    setDate(occ.original);
    toast('Valori della serie ripristinati');
  };

  return (
    <Sheet title={plan.name} onClose={onClose}>
      <div class="occ-head">
        <CatIcon cat={cat} size={48} />
        <div>
          <div class="occ-date">{formatDateLong(occ.date)}</div>
          <div class="row-sub">
            {cat?.name}
            {occ.modified && ' · modificata'}
            {occ.date !== occ.original && ` · prevista il ${formatDateLong(occ.original)}`}
          </div>
        </div>
        <Amount cents={occ.amount} kind={kind} strong />
      </div>

      {paid ? (
        <>
          <p class="status-box ok">
            <Icon name="check" size={18} /> {verb.charAt(0).toUpperCase() + verb.slice(1)} il {formatDateLong(paid.date)}: {formatCents(paid.amount)}
            {paid.auto ? ' (in automatico)' : ''}
          </p>
          <button class="btn btn-secondary btn-block" onClick={() => openOverlay({ type: 'entry', movementId: paid.id })}>
            <Icon name="edit" /> Apri il movimento
          </button>
        </>
      ) : occ.skipped ? (
        <>
          <p class="status-box muted">Questa scadenza è saltata: non conta nel mese.</p>
          <button class="btn btn-primary btn-block" onClick={() => skip(false)}>
            <Icon name="undo" /> Ripristina
          </button>
        </>
      ) : (
        <>
          <button class="btn btn-primary btn-block btn-lg" onClick={() => openOverlay({ type: 'entry', occurrence: occ })}>
            <Icon name="check" /> Segna come {verb}
          </button>

          <h3 class="subhead">Solo questa scadenza</h3>
          <div class="field-row">
            <label class="field field-grow">
              <span class="field-label">Importo (€)</span>
              <input type="text" inputMode="decimal" value={amount} onInput={(e) => { setAmount(e.currentTarget.value); setError(''); }} />
            </label>
            <label class="field field-grow">
              <span class="field-label">Data</span>
              <input type="date" value={date} onInput={(e) => e.currentTarget.value && setDate(e.currentTarget.value)} />
            </label>
          </div>
          {error && <p class="field-error">{error}</p>}
          <div class="btn-row">
            <button class="btn btn-secondary" onClick={saveChange}>
              Salva modifica
            </button>
            <button class="btn btn-secondary" onClick={() => skip(true)}>
              <Icon name="skip" size={18} /> Salta
            </button>
          </div>
          {occ.modified && (
            <button class="btn btn-ghost btn-block" onClick={resetChanges}>
              Ripristina i valori della serie
            </button>
          )}
        </>
      )}

      <button class="btn btn-ghost btn-block" onClick={() => openOverlay({ type: 'plan', planId: plan.id })}>
        <Icon name="repeat" size={18} /> Modifica tutta la serie
      </button>
    </Sheet>
  );
}
