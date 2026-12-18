import { useMemo, useState } from 'preact/hooks';
import { formatDay } from '../lib/dates';
import { KIND_LABELS } from '../lib/defaults';
import { formatCents } from '../lib/money';
import { describeSchedule, monthlyEquivalent, nextOccurrence } from '../lib/recurrence';
import type { Category, Kind, Plan } from '../lib/types';
import { app } from '../store';
import { Amount, CatIcon, Empty } from '../ui/components';
import { Icon } from '../ui/Icon';
import { openOverlay } from '../ui/state';

const ORDER: Kind[] = ['income', 'expense', 'saving', 'investment'];

function PlanRow({ plan, cat, today }: { plan: Plan; cat?: Category; today: string }) {
  const next = nextOccurrence(plan, today);
  return (
    <li class="row">
      <button class="row-main" onClick={() => openOverlay({ type: 'plan', planId: plan.id })}>
        <CatIcon cat={cat} />
        <span class="row-text">
          <span class="row-title">
            {plan.name}
            {plan.auto && (
              <span class="badge" title="Addebito automatico">
                <Icon name="repeat" size={12} /> auto
              </span>
            )}
          </span>
          <span class="row-sub">{describeSchedule(plan)}</span>
          {next && plan.frequency !== 'once' && <span class="row-sub">Prossima: {formatDay(next.date, Number(today.slice(0, 4)))}</span>}
        </span>
        <Amount cents={plan.amount} kind={cat?.kind ?? 'expense'} />
      </button>
    </li>
  );
}

export function Plans() {
  const s = app.use();
  const [showEnded, setShowEnded] = useState(false);
  const cats = useMemo(() => new Map(s.data.categories.map((c) => [c.id, c])), [s.data.categories]);
  const kindOf = (p: Plan): Kind => cats.get(p.categoryId)?.kind ?? 'expense';

  const { active, ended, monthly } = useMemo(() => {
    const active: Plan[] = [];
    const ended: Plan[] = [];
    const monthly: Record<Kind, number> = { income: 0, expense: 0, saving: 0, investment: 0 };
    for (const p of s.data.plans) {
      if (nextOccurrence(p, s.today)) {
        active.push(p);
        monthly[kindOf(p)] += monthlyEquivalent(p);
      } else ended.push(p);
    }
    const byName = (a: Plan, b: Plan) => a.name.localeCompare(b.name, 'it');
    return { active: active.sort(byName), ended: ended.sort(byName), monthly };
  }, [s.data.plans, cats, s.today]);

  return (
    <div class="plans">
      <header class="band band-title">
        <h1>Pianificazione</h1>
        <p>Entrate, spese fisse, risparmi e investimenti, una tantum o ricorrenti.</p>
      </header>

      {active.length > 0 && (
        <div class="card monthly-card" aria-label="Media mensile delle voci ricorrenti">
          {ORDER.map((k) => (
            <div class={`monthly-item amount-${k}`}>
              <span class="tile-label">{KIND_LABELS[k].many}</span>
              <span class="monthly-value">≈ {formatCents(monthly[k])}</span>
              <span class="tile-sub">al mese</span>
            </div>
          ))}
        </div>
      )}

      <div class="section">
        <button class="btn btn-primary btn-block" onClick={() => openOverlay({ type: 'plan' })}>
          <Icon name="plus" /> Nuova pianificazione
        </button>
      </div>

      {active.length === 0 && (
        <Empty>
          Aggiungi lo stipendio (es. il 1 del mese), l'affitto, gli abbonamenti e gli investimenti ricorrenti: così la Home ti mostra subito quanto ti
          resta a fine mese.
        </Empty>
      )}

      {ORDER.map((k) => {
        const list = active.filter((p) => kindOf(p) === k);
        if (list.length === 0) return null;
        return (
          <section class="section" key={k}>
            <h2 class="section-title">{KIND_LABELS[k].many}</h2>
            <ul class="list">
              {list.map((p) => (
                <PlanRow plan={p} cat={cats.get(p.categoryId)} today={s.today} key={p.id} />
              ))}
            </ul>
          </section>
        );
      })}

      {ended.length > 0 && (
        <section class="section">
          <button class="disclosure" aria-expanded={showEnded} onClick={() => setShowEnded(!showEnded)}>
            <span>Concluse ({ended.length})</span>
            <Icon name="down" size={18} />
          </button>
          {showEnded && (
            <ul class="list list-muted">
              {ended.map((p) => (
                <PlanRow plan={p} cat={cats.get(p.categoryId)} today={s.today} key={p.id} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
