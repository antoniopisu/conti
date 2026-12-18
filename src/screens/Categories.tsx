import { useState } from 'preact/hooks';
import { COLORS, ICONS, KIND_LABELS, KIND_OPTIONS } from '../lib/defaults';
import { centsToInput, formatCents, parseAmount } from '../lib/money';
import type { Category, Kind } from '../lib/types';
import { app, categoryInUse, deleteCategory, newId, saveCategory } from '../store';
import { CatIcon, Segmented, Sheet, Toggle } from '../ui/components';
import { Icon } from '../ui/Icon';
import { confirm, openOverlay, toast, type OverlaySpec } from '../ui/state';

const ORDER: Kind[] = ['expense', 'income', 'saving', 'investment'];

export function CategoriesSheet({ onClose }: { onClose: () => void }) {
  const s = app.use();
  const [showArchived, setShowArchived] = useState(false);
  const sorted = [...s.data.categories].sort((a, b) => a.order - b.order);
  const archived = sorted.filter((c) => c.archived);

  return (
    <Sheet title="Categorie" onClose={onClose} size="full">
      <button class="btn btn-primary btn-block" onClick={() => openOverlay({ type: 'category' })}>
        <Icon name="plus" /> Nuova categoria
      </button>
      {ORDER.map((k) => {
        const list = sorted.filter((c) => c.kind === k && !c.archived);
        if (!list.length) return null;
        return (
          <section class="section section-flush" key={k}>
            <h2 class="section-title">{KIND_LABELS[k].many}</h2>
            <ul class="list">
              {list.map((c) => (
                <CategoryRow c={c} key={c.id} />
              ))}
            </ul>
          </section>
        );
      })}
      {archived.length > 0 && (
        <section class="section section-flush">
          <button class="disclosure" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>
            <span>Archiviate ({archived.length})</span>
            <Icon name="down" size={18} />
          </button>
          {showArchived && (
            <ul class="list list-muted">
              {archived.map((c) => (
                <CategoryRow c={c} key={c.id} />
              ))}
            </ul>
          )}
        </section>
      )}
    </Sheet>
  );
}

function CategoryRow({ c }: { c: Category }) {
  return (
    <li class="row">
      <button class="row-main" onClick={() => openOverlay({ type: 'category', categoryId: c.id })}>
        <CatIcon cat={c} />
        <span class="row-text">
          <span class="row-title">{c.name}</span>
          {c.budget ? <span class="row-sub">Budget {formatCents(c.budget)} al mese</span> : null}
        </span>
        <Icon name="right" size={18} />
      </button>
    </li>
  );
}

type Spec = Extract<OverlaySpec, { type: 'category' }>;

export function CategoryEditor({ spec, onClose }: { spec: Spec; onClose: () => void }) {
  const s = app.use();
  const existing = spec.categoryId ? s.data.categories.find((c) => c.id === spec.categoryId) : undefined;
  const [kind, setKind] = useState<Kind>(existing?.kind ?? spec.kind ?? 'expense');
  const [name, setName] = useState(existing?.name ?? '');
  const [icon, setIcon] = useState(existing?.icon ?? '📦');
  const [color, setColor] = useState(existing?.color ?? COLORS[5]);
  const [budget, setBudget] = useState(existing?.budget ? centsToInput(existing.budget) : '');
  const [archived, setArchived] = useState(existing?.archived ?? false);
  const [error, setError] = useState('');

  const save = async () => {
    const n = name.trim();
    if (!n) return setError('Dai un nome alla categoria.');
    let b: number | null = null;
    if (kind === 'expense' && budget.trim()) {
      b = parseAmount(budget);
      if (b === null) return setError('Budget non valido, es. 300 o 250,50.');
      if (b === 0) b = null;
    }
    const maxOrder = Math.max(-1, ...s.data.categories.map((c) => c.order));
    const c: Category = {
      id: existing?.id ?? newId(),
      name: n,
      kind,
      icon,
      color,
      budget: b,
      archived,
      order: existing?.order ?? maxOrder + 1,
    };
    await saveCategory(c);
    spec.onSaved?.(c.id);
    onClose();
    toast(existing ? 'Categoria aggiornata' : 'Categoria creata');
  };

  const remove = async () => {
    if (!existing) return;
    if (categoryInUse(existing.id)) {
      toast('È usata da movimenti o pianificazioni: puoi archiviarla.', { tone: 'error' });
      return;
    }
    if (!(await confirm(`Eliminare «${existing.name}»?`, 'Non è usata da nessun movimento.', 'Elimina', true))) return;
    await deleteCategory(existing.id);
    onClose();
    toast('Categoria eliminata');
  };

  const preview: Category = { id: '', name, kind, icon, color, budget: null, archived, order: 0 };

  return (
    <Sheet
      title={existing ? 'Modifica categoria' : 'Nuova categoria'}
      onClose={onClose}
      size="full"
      headerAction={
        existing &&
        !categoryInUse(existing.id) && (
          <button class="icon-btn danger" onClick={remove} aria-label="Elimina categoria">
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
      <div class="cat-preview">
        <CatIcon cat={preview} size={64} />
      </div>

      <Segmented label="Tipo" value={kind} onChange={setKind} options={KIND_OPTIONS} />
      {existing && kind !== existing.kind && (
        <p class="hint">
          <Icon name="info" size={14} /> Tutti i movimenti e le pianificazioni di «{existing.name}» diventeranno «{KIND_LABELS[kind].one}».
        </p>
      )}

      <label class="field">
        <span class="field-label">Nome</span>
        <input type="text" value={name} maxLength={40} placeholder="es. Palestra" onInput={(e) => { setName(e.currentTarget.value); setError(''); }} />
      </label>

      <div class="field-label">Icona</div>
      <div class="icon-grid" role="radiogroup" aria-label="Icona">
        {ICONS.map((i) => (
          <button type="button" role="radio" aria-checked={i === icon} aria-label={i} class={i === icon ? 'on' : ''} onClick={() => setIcon(i)}>
            {i}
          </button>
        ))}
      </div>
      <label class="field">
        <span class="field-label">Oppure scrivi un'emoji</span>
        <input type="text" value={ICONS.includes(icon) ? '' : icon} maxLength={8} placeholder="😀" onInput={(e) => { const v = [...e.currentTarget.value.trim()].slice(0, 2).join(''); if (v) setIcon(v); }} />
      </label>

      <div class="field-label">Colore</div>
      <div class="color-grid" role="radiogroup" aria-label="Colore">
        {COLORS.map((c) => (
          <button type="button" role="radio" aria-checked={c === color} aria-label={`Colore ${c}`} class={c === color ? 'on' : ''} style={{ '--c': c }} onClick={() => setColor(c)} />
        ))}
      </div>

      {kind === 'expense' && (
        <label class="field">
          <span class="field-label">Budget mensile (facoltativo)</span>
          <input type="text" inputMode="decimal" value={budget} placeholder="es. 300" onInput={(e) => { setBudget(e.currentTarget.value); setError(''); }} />
          <span class="field-hint">Nel Riepilogo vedi quanto ne hai usato; in Home quanto ti resta se lo rispetti.</span>
        </label>
      )}

      {existing && (
        <Toggle
          label="Archiviata"
          hint="Non compare più tra le scelte, ma resta nei movimenti passati."
          checked={archived}
          onChange={setArchived}
        />
      )}
      {error && <p class="field-error" role="alert">{error}</p>}
    </Sheet>
  );
}
