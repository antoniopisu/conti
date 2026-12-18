import { useMemo, useState } from 'preact/hooks';
import { categoryUsage, findMatchingPending, movementFromOccurrence } from '../lib/calc';
import { addDays, formatDay, monthEnd, monthOf, monthStart } from '../lib/dates';
import { KIND_LABELS } from '../lib/defaults';
import { formatCents, parseAmount } from '../lib/money';
import type { Category, Cents, Kind, Movement } from '../lib/types';
import { app, currentMonth, defaultPaidDate, deleteMovement, markPaid, newId, saveMovement } from '../store';
import { CatIcon, Segmented, Sheet } from '../ui/components';
import { Icon } from '../ui/Icon';
import { ask, confirm, openOverlay, toast, type OverlaySpec } from '../ui/state';

type Spec = Extract<OverlaySpec, { type: 'entry' }>;

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: 'expense', label: 'Uscita' },
  { value: 'income', label: 'Entrata' },
  { value: 'investment', label: 'Investimento' },
];

const SAVED: Record<Kind, string> = {
  expense: 'Spesa registrata',
  income: 'Entrata registrata',
  investment: 'Investimento registrato',
};

/** Centesimi → testo del tastierino ("12" oppure "12,50"). */
function toKeypad(c: Cents): string {
  return c % 100 === 0 ? String(c / 100) : `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`;
}

/** Testo del tastierino → visualizzazione con separatore delle migliaia. */
function displayKeypad(s: string): string {
  if (!s) return '0';
  const [int, dec] = s.split(',');
  const grouped = (int || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return dec !== undefined ? `${grouped},${dec}` : grouped;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'];

export function EntrySheet({ spec, onClose }: { spec: Spec; onClose: () => void }) {
  const s = app.use();
  const viewMonth = currentMonth.get();
  const catById = useMemo(() => new Map(s.data.categories.map((c) => [c.id, c])), [s.data.categories]);
  const existing = spec.movementId ? s.data.movements.find((m) => m.id === spec.movementId) : undefined;
  const occ = spec.occurrence;
  const kindOf = (id?: string): Kind | undefined => (id ? catById.get(id)?.kind : undefined);

  const initialDate = (() => {
    if (existing) return existing.date;
    if (occ) return defaultPaidDate(occ, s.today);
    const thisMonth = monthOf(s.today);
    if (viewMonth === thisMonth) return s.today;
    return viewMonth < thisMonth ? monthEnd(viewMonth) : monthStart(viewMonth);
  })();

  const [kind, setKind] = useState<Kind>(kindOf(existing?.categoryId) ?? kindOf(occ?.categoryId) ?? spec.kind ?? 'expense');
  const [amount, setAmount] = useState(existing ? toKeypad(existing.amount) : occ ? toKeypad(occ.amount) : '');
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? occ?.categoryId ?? '');
  const [date, setDate] = useState(initialDate);
  const [note, setNote] = useState(existing?.note ?? occ?.name ?? '');
  const [error, setError] = useState('');

  const linkedPlan = existing?.planId ? s.data.plans.find((p) => p.id === existing.planId) : undefined;

  const choices = useMemo(() => {
    const usage = categoryUsage(s.data.movements, addDays(s.today, -90));
    return s.data.categories
      .filter((c) => c.kind === kind && (!c.archived || c.id === categoryId))
      .sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || a.order - b.order);
  }, [s.data.categories, s.data.movements, kind]);

  const press = (k: string) => {
    setError('');
    setAmount((a) => {
      if (k === 'del') return a.slice(0, -1);
      if (k === ',') return a.includes(',') ? a : (a || '0') + ',';
      if (a.includes(',')) return a.split(',')[1].length >= 2 ? a : a + k;
      if (a === '0') return k;
      return a.length >= 8 ? a : a + k;
    });
  };

  const changeKind = (k: Kind) => {
    setKind(k);
    if (kindOf(categoryId) !== k) setCategoryId('');
  };

  const newCategory = () =>
    openOverlay({ type: 'category', kind, onSaved: (id) => setCategoryId(id) });

  const save = async () => {
    const cents = parseAmount(amount);
    if (!cents) return setError('Inserisci un importo.');
    if (!categoryId) return setError('Scegli una categoria.');
    const cleanNote = note.trim();

    if (existing) {
      await saveMovement({ ...existing, amount: cents, categoryId, date, note: cleanNote });
      onClose();
      toast('Movimento aggiornato');
      return;
    }

    let m: Movement;
    if (occ) {
      m = await markPaid({ ...occ, categoryId }, { amount: cents, date, note: cleanNote });
    } else {
      m = { id: newId(), categoryId, amount: cents, date, note: cleanNote, createdAt: Date.now() };
      // Evita di contare due volte una spesa già pianificata
      const match = findMatchingPending(s.data, categoryId, date);
      if (match && cents >= match.amount / 2 && cents <= match.amount * 2) {
        const r = await ask({
          title: `È «${match.name}»?`,
          message:
            `In ${catById.get(categoryId)?.name} c'è una voce pianificata da ${formatCents(match.amount)} prevista il ${formatDay(match.date)}. ` +
            'Se è la stessa, la segno come pagata così non viene contata due volte.',
          actions: [
            { label: 'Sì, è questa', value: 'link', style: 'primary' },
            { label: 'No, è un’altra spesa', value: 'new' },
          ],
        });
        if (r === null) return;
        if (r === 'link') {
          m = movementFromOccurrence(match, { id: m.id, now: m.createdAt, amount: cents, date, note: cleanNote || match.name });
        }
      }
      await saveMovement(m);
    }
    onClose();
    toast(`${SAVED[kind]}: ${formatCents(cents)}`, {
      action: { label: 'Annulla', run: () => deleteMovement(m.id, { skipAuto: false }) },
    });
  };

  const remove = async () => {
    if (!existing) return;
    const autoNote =
      linkedPlan?.auto && existing.occurrence && existing.occurrence <= s.today
        ? ` La scadenza di «${linkedPlan.name}» del ${formatDay(existing.occurrence)} verrà segnata come saltata.`
        : '';
    const ok = await confirm('Eliminare il movimento?', `${formatCents(existing.amount)} del ${formatDay(existing.date)}.${autoNote}`, 'Elimina', true);
    if (!ok) return;
    const undo = await deleteMovement(existing.id);
    onClose();
    toast('Movimento eliminato', { action: { label: 'Annulla', run: () => undo() } });
  };

  const title = existing ? 'Modifica movimento' : occ ? `Registra «${occ.name}»` : 'Nuovo movimento';
  const cents = parseAmount(amount) ?? 0;

  return (
    <Sheet
      title={title}
      onClose={onClose}
      size="full"
      headerAction={
        existing && (
          <button class="icon-btn danger" onClick={remove} aria-label="Elimina movimento">
            <Icon name="trash" />
          </button>
        )
      }
      footer={
        <>
          <div class="keypad" role="group" aria-label="Tastierino importo">
            {KEYS.map((k) => (
              <button type="button" class="key" onClick={() => press(k)} aria-label={k === 'del' ? 'Cancella' : k === ',' ? 'Virgola' : k}>
                {k === 'del' ? <Icon name="backspace" /> : k}
              </button>
            ))}
          </div>
          <button class="btn btn-primary btn-block btn-lg" onClick={save}>
            {existing ? 'Salva modifiche' : 'Salva'}
          </button>
        </>
      }
    >
      {!occ && !existing?.planId && (
        <Segmented label="Tipo di movimento" value={kind} options={KIND_OPTIONS} onChange={changeKind} />
      )}

      <div class={`amount-display amount-${kind}`} aria-live="polite">
        <span class="amount-digits">{displayKeypad(amount)}</span>
        <span class="amount-cur">€</span>
      </div>
      {error && <p class="field-error" role="alert">{error}</p>}

      {linkedPlan && existing?.occurrence && (
        <p class="hint">
          <Icon name="repeat" size={14} /> Da «{linkedPlan.name}», scadenza del {formatDay(existing.occurrence)}
          {existing.auto ? ' (registrato in automatico)' : ''}.
        </p>
      )}

      <div class="field-row">
        <label class="field field-date">
          <span class="field-label">Data</span>
          <input type="date" value={date} required onInput={(e) => e.currentTarget.value && setDate(e.currentTarget.value)} />
        </label>
        <label class="field field-grow">
          <span class="field-label">Nota</span>
          <input type="text" value={note} placeholder="Facoltativa" maxLength={80} enterKeyHint="done" onInput={(e) => setNote(e.currentTarget.value)} />
        </label>
      </div>

      <div class="field-label">Categoria</div>
      <div class="cat-grid" role="radiogroup" aria-label="Categoria">
        {choices.map((c: Category) => (
          <button
            type="button"
            role="radio"
            aria-checked={c.id === categoryId}
            class={`cat-chip ${c.id === categoryId ? 'on' : ''}`}
            style={{ '--c': c.color }}
            onClick={() => {
              setCategoryId(c.id);
              setError('');
            }}
          >
            <CatIcon cat={c} size={36} />
            <span>{c.name}</span>
          </button>
        ))}
        <button type="button" class="cat-chip cat-chip-new" onClick={newCategory}>
          <span class="cat-icon cat-icon-new" aria-hidden="true">
            <Icon name="plus" size={18} />
          </span>
          <span>Nuova</span>
        </button>
      </div>
      {cents > 0 && categoryId && (
        <p class="sr-only" aria-live="polite">
          {KIND_LABELS[kind].one} di {formatCents(cents)} in {catById.get(categoryId)?.name}
        </p>
      )}
    </Sheet>
  );
}
