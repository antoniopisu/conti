import { useMemo } from 'preact/hooks';
import { computeMonth, type PendingItem } from '../lib/calc';
import { addDays, formatDay, formatDayWithWeekday, monthOf } from '../lib/dates';
import { formatCents, formatCentsShort } from '../lib/money';
import type { Category, Movement } from '../lib/types';
import { app, backupDue, currentMonth, deleteMovement, markPaid } from '../store';
import { Amount, CatIcon, Empty, MonthNav, useMonthSwipe } from '../ui/components';
import { exportBackup } from '../ui/files';
import { Icon } from '../ui/Icon';
import { openOverlay, toast } from '../ui/state';

function Tile(props: { label: string; value: number; sub?: string; tone?: 'income' | 'invest' | 'danger' }) {
  return (
    <div class={`tile ${props.tone ? 'tile-' + props.tone : ''}`}>
      <span class="tile-label">{props.label}</span>
      <span class="tile-value">{formatCents(props.value)}</span>
      {props.sub && <span class="tile-sub">{props.sub}</span>}
    </div>
  );
}

const paidWord = (p: PendingItem) => (p.kind === 'income' ? 'ricevuta' : p.kind === 'investment' ? 'versato' : 'pagata');

function PendingRow({ p, cat, auto }: { p: PendingItem; cat?: Category; auto: boolean }) {
  const quickPay = async () => {
    const m = await markPaid(p);
    toast(`«${p.name}» ${paidWord(p)}`, {
      action: { label: 'Annulla', run: () => deleteMovement(m.id, { skipAuto: false }) },
    });
  };
  return (
    <li class="row">
      <button class="row-main" onClick={() => openOverlay({ type: 'occurrence', planId: p.planId, original: p.original })}>
        <CatIcon cat={cat} />
        <span class="row-text">
          <span class="row-title">{p.name}</span>
          <span class={`row-sub ${p.overdue ? 'danger' : ''}`}>
            {p.overdue ? <><Icon name="alert" size={14} /> Scaduta il {formatDay(p.date)}</> : formatDayWithWeekday(p.date)}
            {auto && !p.overdue && ' · automatica'}
            {p.modified && ' · modificata'}
          </span>
        </span>
        <Amount cents={p.amount} kind={p.kind} />
      </button>
      <button class="check-btn" onClick={quickPay} aria-label={`Segna «${p.name}» come ${paidWord(p)}`}>
        <Icon name="check" />
      </button>
    </li>
  );
}

function MovementRow({ m, cat, planName }: { m: Movement; cat?: Category; planName?: string }) {
  const title = m.note || cat?.name || 'Movimento';
  const sub = [m.note ? cat?.name : null, m.planId ? (m.auto ? 'automatico' : 'pianificato') : null].filter(Boolean).join(' · ');
  return (
    <li class="row">
      <button class="row-main" onClick={() => openOverlay({ type: 'entry', movementId: m.id })} aria-label={`${title}, ${formatCents(m.amount)}${planName && planName !== title ? ', da ' + planName : ''}`}>
        <CatIcon cat={cat} />
        <span class="row-text">
          <span class="row-title">{title}</span>
          {sub && <span class="row-sub">{sub}</span>}
        </span>
        <Amount cents={m.amount} kind={cat?.kind ?? 'expense'} />
      </button>
    </li>
  );
}

export function Home() {
  const s = app.use();
  const month = currentMonth.use();
  const sum = useMemo(() => computeMonth(s.data, month, s.today), [s.data, month, s.today]);
  const cats = useMemo(() => new Map(s.data.categories.map((c) => [c.id, c])), [s.data.categories]);
  const plans = useMemo(() => new Map(s.data.plans.map((p) => [p.id, p])), [s.data.plans]);
  const swipe = useMonthSwipe();
  const thisMonth = monthOf(s.today);
  const isPast = month < thisMonth;

  const committed = sum.spent + sum.toPay + sum.invested.total;
  const share = sum.income.total > 0 ? Math.min(1, committed / sum.income.total) : committed > 0 ? 1 : 0;

  const groups = useMemo(() => {
    const out: [string, Movement[]][] = [];
    for (const m of sum.movements) {
      const last = out[out.length - 1];
      if (last && last[0] === m.date) last[1].push(m);
      else out.push([m.date, [m]]);
    }
    return out;
  }, [sum.movements]);

  const dayLabel = (d: string) => (d === s.today ? 'Oggi' : d === addDays(s.today, -1) ? 'Ieri' : formatDayWithWeekday(d));
  const overdue = sum.pending.filter((p) => p.overdue).length;
  const pendingExpenses = sum.pending.filter((p) => p.kind === 'expense').length;
  const expenseCount = sum.movements.filter((m) => (cats.get(m.categoryId)?.kind ?? 'expense') === 'expense').length;

  const parts = (a: [number, string][]) => a.filter(([v]) => v > 0).map(([v, l]) => `${formatCentsShort(v)} ${l}`).join(' · ');

  return (
    <div class="home">
      <section class="band hero" {...swipe}>
        <MonthNav />
        <div class="hero-main">
          <span class="hero-label">{isPast ? 'Rimasto' : 'Rimanente previsto'}</span>
          <span class={`hero-amount ${sum.remaining < 0 ? 'neg' : ''}`}>{formatCents(sum.remaining)}</span>
          {sum.budgetLeft !== null && sum.budgetLeft > 0 && (
            <span class="hero-sub">Se rispetti i budget: {formatCents(sum.remaining - sum.budgetLeft)}</span>
          )}
        </div>
        {(sum.income.total > 0 || committed > 0) && (
          <div class="hero-meter">
            <div class="meter" role="img" aria-label={`Impegnato il ${Math.round(share * 100)}% delle entrate`}>
              <span style={{ width: `${share * 100}%` }} />
            </div>
            <span class="hero-meter-text">
              {sum.income.total > 0 ? `Impegnato il ${Math.round((committed / sum.income.total) * 100)}% delle entrate` : 'Nessuna entrata in questo mese'}
            </span>
          </div>
        )}
      </section>

      <div class="tiles">
        <Tile label="Entrate" value={sum.income.total} tone="income" sub={parts([[sum.income.received, 'ricevute'], [sum.income.expected, 'previste']])} />
        <Tile label="Già speso" value={sum.spent} sub={expenseCount ? `${expenseCount} ${expenseCount === 1 ? 'spesa' : 'spese'}` : undefined} />
        <Tile
          label="Da pagare"
          value={sum.toPay}
          tone={overdue ? 'danger' : undefined}
          sub={overdue ? `${overdue} ${overdue === 1 ? 'scaduta' : 'scadute'}` : pendingExpenses ? `${pendingExpenses} ${pendingExpenses === 1 ? 'voce' : 'voci'}` : undefined}
        />
        <Tile label="Investito" value={sum.invested.total} tone="invest" sub={parts([[sum.invested.done, 'versati'], [sum.invested.planned, 'previsti']])} />
      </div>

      {backupDue(s) && (
        <div class="banner">
          <Icon name="shield" />
          <span>
            <b>È ora di fare un backup.</b> I dati sono solo su questo iPhone.
          </span>
          <button class="btn btn-small btn-primary" onClick={() => exportBackup()}>
            Backup
          </button>
        </div>
      )}

      {sum.pending.length > 0 && (
        <section class="section">
          <h2 class="section-title">
            {isPast ? 'Non registrate' : 'Da registrare'}
            <span class="section-count">{sum.pending.length}</span>
          </h2>
          <ul class="list">
            {sum.pending.map((p) => (
              <PendingRow key={p.planId + p.original} p={p} cat={cats.get(p.categoryId)} auto={!!plans.get(p.planId)?.auto} />
            ))}
          </ul>
        </section>
      )}

      <section class="section">
        <h2 class="section-title">Movimenti</h2>
        {groups.length === 0 ? (
          <Empty>
            {s.data.plans.length === 0 && s.data.movements.length === 0 ? (
              <>
                Inizia da <b>Pianifica</b> per stipendio, affitto e abbonamenti, poi usa <b>+</b> per registrare le spese.
              </>
            ) : (
              <>Nessun movimento in questo mese. Tocca <b>+</b> per registrarne uno.</>
            )}
          </Empty>
        ) : (
          groups.map(([date, list]) => (
            <div key={date}>
              <h3 class="day-head">{dayLabel(date)}</h3>
              <ul class="list">
                {list.map((m) => (
                  <MovementRow key={m.id} m={m} cat={cats.get(m.categoryId)} planName={m.planId ? plans.get(m.planId)?.name : undefined} />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
