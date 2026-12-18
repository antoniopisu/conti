import { useMemo, useState } from 'preact/hooks';
import { occurrenceKey, paidIndex } from '../lib/calc';
import { addDays, formatDay } from '../lib/dates';
import { formatCents, parseAmount, centsToInput } from '../lib/money';
import { scheduleChanged } from '../lib/plans';
import { describeSchedule, monthlyEquivalent, occurrencesBetween, originalDates } from '../lib/recurrence';
import type { Frequency, Kind, Plan } from '../lib/types';
import { app, deletePlan, endPlan, newId, savePlan } from '../store';
import { CatIcon, Segmented, Sheet, Toggle } from '../ui/components';
import { Icon } from '../ui/Icon';
import { ask, openOverlay, toast, type OverlaySpec } from '../ui/state';

type Spec = Extract<OverlaySpec, { type: 'plan' }>;

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: 'expense', label: 'Uscita' },
  { value: 'income', label: 'Entrata' },
  { value: 'investment', label: 'Investimento' },
];

const FREQ_OPTIONS: { value: Frequency; label: string }[] = [
  { value: 'once', label: 'Una volta' },
  { value: 'weekly', label: 'Settim.' },
  { value: 'monthly', label: 'Mensile' },
  { value: 'yearly', label: 'Annuale' },
];

const UNIT: Record<Exclude<Frequency, 'once'>, [string, string]> = {
  weekly: ['settimana', 'settimane'],
  monthly: ['mese', 'mesi'],
  yearly: ['anno', 'anni'],
};

export function PlanEditor({ spec, onClose }: { spec: Spec; onClose: () => void }) {
  const s = app.use();
  const existing = spec.planId ? s.data.plans.find((p) => p.id === spec.planId) : undefined;
  const catById = useMemo(() => new Map(s.data.categories.map((c) => [c.id, c])), [s.data.categories]);

  const [kind, setKind] = useState<Kind>((existing && catById.get(existing.categoryId)?.kind) || spec.kind || 'expense');
  const [name, setName] = useState(existing?.name ?? '');
  const [amount, setAmount] = useState(existing ? centsToInput(existing.amount) : '');
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? '');
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'monthly');
  const [interval, setInterval] = useState(existing?.interval ?? 1);
  const [startDate, setStartDate] = useState(existing?.startDate ?? s.today);
  const [hasEnd, setHasEnd] = useState(!!existing?.endDate);
  const [endDate, setEndDate] = useState(existing?.endDate ?? '');
  const [auto, setAuto] = useState(existing?.auto ?? true);
  const [note, setNote] = useState(existing?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [freshId] = useState(() => newId());

  if (spec.planId && !existing) {
    // Pianificazione eliminata nel frattempo
    queueMicrotask(onClose);
    return null;
  }

  const choices = s.data.categories.filter((c) => c.kind === kind && (!c.archived || c.id === categoryId));
  const cents = parseAmount(amount);

  const draft: Plan = {
    ...(existing ?? { id: freshId, exceptions: {}, createdAt: Date.now() }),
    name: name.trim() || catById.get(categoryId)?.name || '',
    categoryId,
    amount: cents ?? 0,
    frequency,
    interval: frequency === 'once' ? 1 : interval,
    startDate,
    endDate: frequency !== 'once' && hasEnd && endDate ? endDate : null,
    auto,
    note: note.trim(),
  };

  const started = existing ? originalDates(existing, '0001-01-01', addDays(s.today, -1)).length > 0 : false;
  const willSplit = !!existing && started && existing.frequency !== 'once' && scheduleChanged(existing, draft);
  const pastCount = auto && startDate <= s.today ? originalDates(draft, '0001-01-01', s.today).length : 0;

  const save = async () => {
    const e: Record<string, string> = {};
    if (!cents) e.amount = 'Inserisci un importo valido, es. 12,99';
    if (!categoryId) e.category = 'Scegli una categoria';
    if (!draft.name) e.name = 'Dai un nome alla voce';
    if (draft.endDate && draft.endDate < startDate) e.end = 'La fine deve essere dopo l’inizio';
    setErrors(e);
    if (Object.keys(e).length) return;
    await savePlan(draft);
    onClose();
    toast(existing ? 'Pianificazione aggiornata' : 'Pianificazione salvata');
  };

  const remove = async () => {
    if (!existing) return;
    const r = await ask({
      title: `Rimuovere «${existing.name}»?`,
      message: 'I movimenti già registrati restano in ogni caso.',
      actions: [
        ...(started ? [{ label: 'Termina da oggi (tieni lo storico)', value: 'end' as const, style: 'primary' as const }] : []),
        { label: 'Elimina del tutto', value: 'delete' as const, style: 'danger' as const },
      ],
    });
    if (r === 'end') await endPlan(existing.id);
    else if (r === 'delete') await deletePlan(existing.id);
    else return;
    onClose();
    toast(r === 'end' ? 'Pianificazione terminata' : 'Pianificazione eliminata');
  };

  return (
    <Sheet
      title={existing ? 'Modifica pianificazione' : 'Nuova pianificazione'}
      onClose={onClose}
      size="full"
      headerAction={
        existing && (
          <button class="icon-btn danger" onClick={remove} aria-label="Rimuovi pianificazione">
            <Icon name="trash" />
          </button>
        )
      }
      footer={
        <button class="btn btn-primary btn-block btn-lg" onClick={save}>
          Salva
        </button>
      }
    >
      <Segmented
        label="Tipo"
        value={kind}
        options={KIND_OPTIONS}
        onChange={(k) => {
          setKind(k);
          if (catById.get(categoryId)?.kind !== k) setCategoryId('');
        }}
      />

      <label class="field">
        <span class="field-label">Nome</span>
        <input type="text" value={name} maxLength={60} placeholder={kind === 'income' ? 'es. Stipendio' : kind === 'investment' ? 'es. PAC ETF' : 'es. Affitto'} onInput={(e) => setName(e.currentTarget.value)} />
        {errors.name && <span class="field-error">{errors.name}</span>}
      </label>

      <label class="field">
        <span class="field-label">Importo (€)</span>
        <input type="text" inputMode="decimal" value={amount} placeholder="0,00" onInput={(e) => setAmount(e.currentTarget.value)} />
        {errors.amount && <span class="field-error">{errors.amount}</span>}
      </label>

      <div class="field-label">Categoria</div>
      <div class="cat-grid cat-grid-wrap" role="radiogroup" aria-label="Categoria">
        {choices.map((c) => (
          <button type="button" role="radio" aria-checked={c.id === categoryId} class={`cat-chip ${c.id === categoryId ? 'on' : ''}`} style={{ '--c': c.color }} onClick={() => setCategoryId(c.id)}>
            <CatIcon cat={c} size={36} />
            <span>{c.name}</span>
          </button>
        ))}
        <button type="button" class="cat-chip cat-chip-new" onClick={() => openOverlay({ type: 'category', kind, onSaved: setCategoryId })}>
          <span class="cat-icon cat-icon-new" aria-hidden="true">
            <Icon name="plus" size={18} />
          </span>
          <span>Nuova</span>
        </button>
      </div>
      {errors.category && <p class="field-error">{errors.category}</p>}

      <div class="field-label">Ripetizione</div>
      <Segmented label="Ripetizione" value={frequency} options={FREQ_OPTIONS} onChange={setFrequency} />

      {frequency !== 'once' && (
        <div class="stepper-row">
          <span>Ogni</span>
          <div class="stepper">
            <button type="button" class="icon-btn" aria-label="Diminuisci" onClick={() => setInterval(Math.max(1, interval - 1))} disabled={interval <= 1}>
              −
            </button>
            <output aria-live="polite">{interval}</output>
            <button type="button" class="icon-btn" aria-label="Aumenta" onClick={() => setInterval(Math.min(24, interval + 1))}>
              +
            </button>
          </div>
          <span>{UNIT[frequency][interval === 1 ? 0 : 1]}</span>
        </div>
      )}

      <div class="field-row">
        <label class="field field-grow">
          <span class="field-label">{frequency === 'once' ? 'Data' : 'Prima scadenza'}</span>
          <input type="date" value={startDate} required onInput={(e) => e.currentTarget.value && setStartDate(e.currentTarget.value)} />
        </label>
        {frequency !== 'once' && hasEnd && (
          <label class="field field-grow">
            <span class="field-label">Fino al</span>
            <input type="date" value={endDate} min={startDate} onInput={(e) => setEndDate(e.currentTarget.value)} />
          </label>
        )}
      </div>
      {errors.end && <p class="field-error">{errors.end}</p>}

      {frequency !== 'once' && <Toggle label="Ha una data di fine" checked={hasEnd} onChange={(v) => { setHasEnd(v); if (v && !endDate) setEndDate(addDays(startDate, 364)); }} />}

      <p class="preview">
        <Icon name="calendar" size={16} /> {describeSchedule(draft)}
        {frequency !== 'once' && cents ? ` · ≈ ${formatCents(monthlyEquivalent(draft))} al mese` : ''}
      </p>

      <Toggle
        label={kind === 'income' ? 'Accredito automatico' : 'Addebito automatico'}
        hint="Alla data prevista diventa un movimento da solo. Puoi sempre modificarlo o eliminarlo."
        checked={auto}
        onChange={setAuto}
      />
      {pastCount > 0 && !existing && (
        <p class="hint">
          <Icon name="info" size={14} />{' '}
          {pastCount === 1
            ? 'La scadenza già passata verrà registrata subito come movimento.'
            : `Le ${pastCount} scadenze già passate verranno registrate subito come movimenti.`}
        </p>
      )}
      {willSplit && (
        <p class="hint">
          <Icon name="info" size={14} /> Le scadenze passate restano come sono: la nuova regola vale da oggi.
        </p>
      )}

      <label class="field">
        <span class="field-label">Nota</span>
        <input type="text" value={note} maxLength={120} placeholder="Facoltativa" onInput={(e) => setNote(e.currentTarget.value)} />
      </label>

      {existing && <Occurrences plan={existing} />}
    </Sheet>
  );
}

function Occurrences({ plan }: { plan: Plan }) {
  const s = app.use();
  const kind = s.data.categories.find((c) => c.id === plan.categoryId)?.kind ?? 'expense';
  const paid = useMemo(() => paidIndex(s.data.movements), [s.data.movements]);
  const all = occurrencesBetween(plan, addDays(s.today, -100), addDays(s.today, 800), { includeSkipped: true });
  const past = all.filter((o) => o.date < s.today).slice(-3);
  const future = all.filter((o) => o.date >= s.today).slice(0, 8);
  const list = [...past, ...future];
  if (list.length === 0) return null;
  const year = Number(s.today.slice(0, 4));
  const doneWord = kind === 'income' ? 'Ricevuta' : kind === 'investment' ? 'Versato' : 'Pagata';

  return (
    <section class="section section-flush">
      <h2 class="section-title">Scadenze</h2>
      <p class="hint">Tocca una scadenza per modificarla o saltarla solo per quel mese.</p>
      <ul class="list">
        {list.map((o) => {
          const m = paid.get(occurrenceKey(plan.id, o.original));
          const status = m
            ? { label: `${doneWord} ${formatCents(m.amount)}`, cls: 'ok' }
            : o.skipped
              ? { label: 'Saltata', cls: 'muted' }
              : o.date < s.today
                ? { label: 'Scaduta', cls: 'danger' }
                : { label: o.modified ? 'Modificata' : 'Prevista', cls: o.modified ? 'warn' : '' };
          return (
            <li class="row" key={o.original}>
              <button class="row-main" onClick={() => openOverlay({ type: 'occurrence', planId: plan.id, original: o.original })}>
                <span class="row-text">
                  <span class={`row-title ${o.skipped ? 'strike' : ''}`}>{formatDay(o.date, year)}</span>
                  <span class={`row-sub status-${status.cls}`}>{status.label}</span>
                </span>
                <span class={`amount ${o.skipped ? 'strike' : ''}`}>{formatCents(o.amount)}</span>
                <Icon name="right" size={18} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
