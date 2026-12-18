import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { addMonths, formatMonth, monthOf } from '../lib/dates';
import { formatCents } from '../lib/money';
import type { Category, Kind } from '../lib/types';
import { app, currentMonth } from '../store';
import { Icon } from './Icon';
import { dialogs, dismissToast, toasts } from './state';

export function Sheet(props: {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
  footer?: ComponentChildren;
  size?: 'auto' | 'full';
  headerAction?: ComponentChildren;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Trascinando in basso l'intestazione il foglio si chiude (il pulsante × resta l'alternativa)
  const onTouchStart = (e: TouchEvent) => {
    drag.current = { y: e.touches[0].clientY, dy: 0 };
  };
  const onTouchMove = (e: TouchEvent) => {
    if (!drag.current || !ref.current) return;
    drag.current.dy = Math.max(0, e.touches[0].clientY - drag.current.y);
    ref.current.style.transition = 'none';
    ref.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const onTouchEnd = () => {
    const el = ref.current;
    const dy = drag.current?.dy ?? 0;
    drag.current = null;
    if (!el) return;
    el.style.transition = '';
    if (dy > 110) props.onClose();
    else el.style.transform = '';
  };

  return (
    <div class="sheet-root" role="dialog" aria-modal="true" aria-label={props.title}>
      <div class="scrim" onClick={props.onClose} />
      <div class={`sheet ${props.size === 'full' ? 'sheet-full' : ''}`} ref={ref} tabIndex={-1}>
        <header class="sheet-head" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <span class="grabber" aria-hidden="true" />
          <button class="icon-btn" onClick={props.onClose} aria-label="Chiudi">
            <Icon name="x" />
          </button>
          <h2>{props.title}</h2>
          <div class="sheet-head-action">{props.headerAction}</div>
        </header>
        <div class="sheet-body">{props.children}</div>
        {props.footer && <div class="sheet-foot">{props.footer}</div>}
      </div>
    </div>
  );
}

export function CatIcon({ cat, size = 40 }: { cat?: Category; size?: number }) {
  return (
    <span
      class="cat-icon"
      style={{ '--c': cat?.color ?? '#64748b', width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.5)}px` }}
      aria-hidden="true"
    >
      {cat?.icon ?? '•'}
    </span>
  );
}

/** Importo colorato secondo il tipo: entrate in verde con "+", uscite e investimenti con "−". */
export function Amount({ cents, kind, strong }: { cents: number; kind: Kind; strong?: boolean }) {
  const signed = kind === 'income' ? cents : -cents;
  return <span class={`amount amount-${kind} ${strong ? 'strong' : ''}`}>{formatCents(signed, { sign: true })}</span>;
}

export function Segmented<T extends string>(props: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div class="segmented" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          type="button"
          role="radio"
          aria-checked={o.value === props.value}
          class={o.value === props.value ? 'on' : ''}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label class="toggle-row">
      <span class="toggle-text">
        <span>{props.label}</span>
        {props.hint && <small>{props.hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={props.checked} onChange={(e) => props.onChange(e.currentTarget.checked)} />
      <span class="switch" aria-hidden="true" />
    </label>
  );
}

/** Navigazione tra i mesi: frecce, tocco sul nome per tornare al mese corrente, swipe orizzontale. */
export function MonthNav({ tone = 'band' }: { tone?: 'band' | 'plain' }) {
  const month = currentMonth.use();
  const { today } = app.use();
  const thisMonth = monthOf(today);
  return (
    <div class={`month-nav month-nav-${tone}`}>
      <button class="icon-btn" onClick={() => currentMonth.set(addMonths(month, -1))} aria-label="Mese precedente">
        <Icon name="left" />
      </button>
      <button
        class="month-label"
        onClick={() => currentMonth.set(thisMonth)}
        aria-label={month === thisMonth ? formatMonth(month) : `${formatMonth(month)}: torna al mese corrente`}
      >
        {formatMonth(month)}
        {month !== thisMonth && <span class="month-back">Torna a oggi</span>}
      </button>
      <button class="icon-btn" onClick={() => currentMonth.set(addMonths(month, 1))} aria-label="Mese successivo">
        <Icon name="right" />
      </button>
    </div>
  );
}

/** Gesto orizzontale per cambiare mese (le frecce restano l'alternativa accessibile). */
export function useMonthSwipe() {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      start.current = { x: t.clientX, y: t.clientY };
    },
    onTouchEnd: (e: TouchEvent) => {
      if (!start.current) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.current.x;
      const dy = t.clientY - start.current.y;
      start.current = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        currentMonth.set((m) => addMonths(m, dx < 0 ? 1 : -1));
      }
    },
  };
}

export function Toasts() {
  const list = toasts.use();
  return (
    <div class="toasts" aria-live="polite">
      {list.map((t) => (
        <div class={`toast ${t.tone === 'error' ? 'toast-error' : ''}`} key={t.id}>
          <span>{t.message}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Dialogs() {
  const list = dialogs.use();
  const d = list[list.length - 1];
  if (!d) return null;
  return (
    <div class="dialog-root" role="alertdialog" aria-modal="true" aria-labelledby={`dlg-${d.id}`}>
      <div class="scrim" onClick={() => d.resolve(null)} />
      <div class="dialog">
        <h2 id={`dlg-${d.id}`}>{d.title}</h2>
        {d.message && <p>{d.message}</p>}
        <div class="dialog-actions">
          {d.actions.map((a) => (
            <button class={`btn ${a.style === 'danger' ? 'btn-danger' : a.style === 'primary' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => d.resolve(a.value)}>
              {a.label}
            </button>
          ))}
          <button class="btn btn-ghost" onClick={() => d.resolve(null)}>
            {d.cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Importo grande con il simbolo € più piccolo: "1.073,31 €" */
export function BigAmount({ cents, class: cls }: { cents: number; class?: string }) {
  const [num, cur] = formatCents(cents).split('\u00a0');
  return (
    <span class={`big-amount ${cls ?? ''}`} aria-label={formatCents(cents)}>
      <span aria-hidden="true">{num}</span>
      <span class="big-amount-cur" aria-hidden="true">{cur}</span>
    </span>
  );
}

/** Il simbolo dell'app: un anello "a indicatore". */
export function LogoRing({ size = 64 }: { size?: number }) {
  return (
    <svg class="logo-ring" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" stroke-opacity="0.18" stroke-width="13" />
      <path d="M50 14 A36 36 0 1 1 16.2 62.3" fill="none" stroke="currentColor" stroke-width="13" stroke-linecap="round" />
    </svg>
  );
}

export function Empty({ children }: { children: ComponentChildren }) {
  return <p class="empty">{children}</p>;
}
