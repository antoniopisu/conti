import { useMemo, useState } from 'preact/hooks';
import { computeMonth, type MonthSummary } from '../lib/calc';
import { addMonths, formatMonth, formatMonthShort, monthOf } from '../lib/dates';
import { formatCents } from '../lib/money';
import type { Category, MonthKey } from '../lib/types';
import { app, currentMonth } from '../store';
import { CatIcon, Empty, MonthNav, useMonthSwipe } from '../ui/components';
import { Icon } from '../ui/Icon';

/** Euro arrotondati, per grafici e tabelle compatte: "1.234 €" */
function euro(cents: number): string {
  const r = Math.round(cents / 100) * 100;
  return formatCents(r).replace(/,\d\d(?=\u00a0€)/, '');
}

interface CatRow {
  cat: Category;
  done: number;
  planned: number;
  total: number;
}

function rowsFor(sum: MonthSummary, cats: Category[], kind: Category['kind']): CatRow[] {
  const out: CatRow[] = [];
  for (const c of cats) {
    if (c.kind !== kind) continue;
    const t = sum.byCategory.get(c.id);
    const done = t?.done ?? 0;
    const planned = t?.planned ?? 0;
    if (done + planned === 0 && !(kind === 'expense' && c.budget && !c.archived)) continue;
    out.push({ cat: c, done, planned, total: done + planned });
  }
  return out.sort((a, b) => b.total - a.total || (b.cat.budget ?? 0) - (a.cat.budget ?? 0));
}

function Legend() {
  return (
    <div class="viz-legend" aria-hidden="true">
      <span><i class="sw sw-done" /> registrato</span>
      <span><i class="sw sw-planned" /> previsto</span>
    </div>
  );
}

function CategoryBars({ rows, showBudget }: { rows: CatRow[]; showBudget: boolean }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.total, showBudget ? r.cat.budget ?? 0 : 0)));
  return (
    <ul class="cat-bars">
      {rows.map((r) => {
        const budget = showBudget ? r.cat.budget : null;
        const over = budget ? r.total - budget : 0;
        const pct = (v: number) => `${(v / max) * 100}%`;
        const label =
          `${r.cat.name}: ${formatCents(r.total)}` +
          (r.planned ? `, di cui ${formatCents(r.planned)} previsti` : '') +
          (budget ? `, budget ${formatCents(budget)}${over > 0 ? `, superato di ${formatCents(over)}` : ''}` : '');
        return (
          <li key={r.cat.id} aria-label={label}>
            <div class="cat-bar-head" aria-hidden="true">
              <CatIcon cat={r.cat} size={28} />
              <span class="cat-bar-name">{r.cat.name}</span>
              <span class="cat-bar-value">{formatCents(r.total)}</span>
            </div>
            <div class="cat-bar-track" aria-hidden="true" style={{ '--c': r.cat.color }}>
              {r.done > 0 && <span class="seg seg-done" style={{ width: pct(r.done) }} />}
              {r.planned > 0 && <span class="seg seg-planned" style={{ width: pct(r.planned) }} />}
              {budget ? <span class="budget-tick" style={{ left: pct(budget) }} /> : null}
            </div>
            {budget ? (
              <div class={`cat-bar-budget ${over > 0 ? 'over' : ''}`} aria-hidden="true">
                {over > 0 ? (
                  <>
                    <Icon name="alert" size={14} /> Oltre il budget di {formatCents(over)} (budget {euro(budget)})
                  </>
                ) : (
                  <>Budget {euro(budget)} · restano {formatCents(budget - r.total)}</>
                )}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function MonthsChart({ months, selected, onSelect }: { months: MonthSummary[]; selected: MonthKey; onSelect: (m: MonthKey) => void }) {
  const max = Math.max(1, ...months.map((m) => m.spent + m.toPay));
  const sel = months.find((m) => m.month === selected) ?? months[months.length - 1];
  return (
    <div class="months-chart">
      <div class="readout" aria-live="polite">
        <span class="readout-title">{formatMonth(sel.month)}</span>
        <span class="readout-value">Spese {formatCents(sel.spent + sel.toPay)}</span>
        <span class="readout-sub">
          {sel.toPay > 0 && `di cui ${formatCents(sel.toPay)} previste · `}entrate {euro(sel.income.total)} · rimasto {euro(sel.remaining)}
        </span>
      </div>
      <div class="cols" role="group" aria-label="Spese degli ultimi 6 mesi">
        {months.map((m) => {
          const total = m.spent + m.toPay;
          const h = (v: number) => `${(v / max) * 100}%`;
          const on = m.month === sel.month;
          return (
            <button
              class={`col ${on ? 'on' : ''}`}
              onClick={() => onSelect(m.month)}
              aria-pressed={on}
              aria-label={`${formatMonth(m.month)}: spese ${formatCents(total)}`}
            >
              <span class="col-value">{on ? euro(total) : ''}</span>
              <span class="col-plot">
                <span class="col-stack" style={{ height: h(total) }}>
                  {m.toPay > 0 && <span class="seg seg-planned" style={{ flexGrow: m.toPay }} />}
                  {m.spent > 0 && <span class="seg seg-done" style={{ flexGrow: m.spent }} />}
                </span>
              </span>
              <span class="col-label">{formatMonthShort(m.month)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MonthsTable({ months }: { months: MonthSummary[] }) {
  return (
    <details class="table-view">
      <summary>Mostra la tabella</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Mese</th>
            <th scope="col">Entrate</th>
            <th scope="col">Spese</th>
            <th scope="col">Da parte</th>
            <th scope="col">Investiti</th>
            <th scope="col">Rimasto</th>
          </tr>
        </thead>
        <tbody>
          {[...months].reverse().map((m) => (
            <tr key={m.month}>
              <th scope="row">{formatMonthShort(m.month)} {m.month.slice(2, 4)}</th>
              <td>{euro(m.income.total)}</td>
              <td>{euro(m.spent + m.toPay)}</td>
              <td>{euro(m.saved.total)}</td>
              <td>{euro(m.invested.total)}</td>
              <td class={m.remaining < 0 ? 'neg' : ''}>{euro(m.remaining)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function Trends({ current, previous, cats }: { current: MonthSummary; previous: MonthSummary[]; cats: Category[] }) {
  const rows = cats
    .filter((c) => c.kind === 'expense')
    .map((c) => {
      const now = (current.byCategory.get(c.id)?.done ?? 0) + (current.byCategory.get(c.id)?.planned ?? 0);
      const avg =
        previous.reduce((a, m) => a + (m.byCategory.get(c.id)?.done ?? 0) + (m.byCategory.get(c.id)?.planned ?? 0), 0) / previous.length;
      return { c, now, avg, diff: now - avg };
    })
    .filter((r) => r.now > 0 || r.avg > 0)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 8);
  if (rows.length === 0) return null;
  return (
    <section class="section">
      <h2 class="section-title">Rispetto alla media dei 3 mesi prima</h2>
      <ul class="list">
        {rows.map((r) => {
          const pct = r.avg > 0 ? Math.round((r.diff / r.avg) * 100) : null;
          const up = r.diff > 0.5;
          const down = r.diff < -0.5;
          return (
            <li class="row" key={r.c.id}>
              <div class="row-main">
                <CatIcon cat={r.c} size={34} />
                <span class="row-text">
                  <span class="row-title">{r.c.name}</span>
                  <span class="row-sub">media {formatCents(Math.round(r.avg))}</span>
                </span>
                <span class="trend">
                  <span class="amount">{formatCents(r.now)}</span>
                  <span class={`trend-delta ${up ? 'up' : down ? 'down' : ''}`}>
                    {up ? '▲' : down ? '▼' : '='}{' '}
                    {pct === null ? 'nuova' : `${pct > 0 ? '+' : ''}${pct}%`}
                  </span>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Summary() {
  const s = app.use();
  const month = currentMonth.use();
  const swipe = useMonthSwipe();
  const [selected, setSelected] = useState<MonthKey | null>(null);

  const months = useMemo(
    () => Array.from({ length: 6 }, (_, i) => computeMonth(s.data, addMonths(month, i - 5), s.today)),
    [s.data, month, s.today],
  );
  const previous3 = useMemo(
    () => [1, 2, 3].map((i) => computeMonth(s.data, addMonths(month, -i), s.today)),
    [s.data, month, s.today],
  );
  const sum = months[5];
  const cats = useMemo(() => [...s.data.categories].sort((a, b) => a.order - b.order), [s.data.categories]);
  const expenseRows = rowsFor(sum, cats, 'expense');
  const investRows = rowsFor(sum, cats, 'investment');
  const savingRows = rowsFor(sum, cats, 'saving');
  const totalSpese = sum.spent + sum.toPay;
  const showBudget = month >= monthOf(s.today);
  const sel = selected && months.some((m) => m.month === selected) ? selected : month;

  return (
    <div class="summary">
      <header class="band band-compact" {...swipe}>
        <MonthNav />
        <div class="summary-head">
          <div>
            <span class="hero-label">Spese</span>
            <strong>{formatCents(totalSpese)}</strong>
          </div>
          <div>
            <span class="hero-label">Messo da parte</span>
            <strong>{formatCents(sum.saved.total)}</strong>
          </div>
          <div>
            <span class="hero-label">Investito</span>
            <strong>{formatCents(sum.invested.total)}</strong>
          </div>
          <div>
            <span class="hero-label">Rimanente</span>
            <strong>{formatCents(sum.remaining)}</strong>
          </div>
        </div>
      </header>

      <section class="section">
        <h2 class="section-title">Spese per categoria</h2>
        {expenseRows.length === 0 ? (
          <Empty>Nessuna spesa in questo mese.</Empty>
        ) : (
          <div class="card viz-card">
            <Legend />
            <CategoryBars rows={expenseRows} showBudget={showBudget} />
          </div>
        )}
      </section>

      {savingRows.length > 0 && (
        <section class="section">
          <h2 class="section-title">Messo da parte</h2>
          <div class="card viz-card">
            <CategoryBars rows={savingRows} showBudget={false} />
          </div>
        </section>
      )}

      {investRows.length > 0 && (
        <section class="section">
          <h2 class="section-title">Investimenti</h2>
          <div class="card viz-card">
            <CategoryBars rows={investRows} showBudget={false} />
          </div>
        </section>
      )}

      <section class="section">
        <h2 class="section-title">Ultimi 6 mesi</h2>
        <div class="card viz-card">
          <Legend />
          <MonthsChart months={months} selected={sel} onSelect={setSelected} />
          <MonthsTable months={months} />
        </div>
      </section>

      <Trends current={sum} previous={previous3} cats={cats} />
    </div>
  );
}
