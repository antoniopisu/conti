import { observable } from '../lib/observable';
import type { ISODate, Kind, Occurrence } from '../lib/types';

export type OverlaySpec =
  | { type: 'entry'; movementId?: string; occurrence?: Occurrence; kind?: Kind }
  | { type: 'occurrence'; planId: string; original: ISODate }
  | { type: 'plan'; planId?: string; kind?: Kind }
  | { type: 'categories' }
  | { type: 'category'; categoryId?: string; kind?: Kind; onSaved?: (id: string) => void };

export type Overlay = OverlaySpec & { key: number };

let seq = 0;
export const overlays = observable<Overlay[]>([]);

export function openOverlay(o: OverlaySpec) {
  overlays.set((l) => [...l, { ...o, key: ++seq } as Overlay]);
}

export function closeOverlay(key?: number) {
  overlays.set((l) => (key === undefined ? l.slice(0, -1) : l.filter((o) => o.key !== key)));
}

// ---------- Avvisi brevi ----------

export interface Toast {
  id: number;
  message: string;
  tone?: 'default' | 'error';
  action?: { label: string; run: () => void };
}

export const toasts = observable<Toast[]>([]);

export function toast(message: string, opts: Omit<Toast, 'id' | 'message'> = {}) {
  const id = ++seq;
  toasts.set([{ id, message, ...opts }]);
  setTimeout(() => toasts.set((l) => l.filter((t) => t.id !== id)), opts.action ? 5000 : 3000);
}

export function dismissToast(id: number) {
  toasts.set((l) => l.filter((t) => t.id !== id));
}

// ---------- Finestre di conferma ----------

export interface DialogAction<T> {
  label: string;
  value: T;
  style?: 'primary' | 'danger' | 'default';
}

export interface Dialog {
  id: number;
  title: string;
  message?: string;
  actions: DialogAction<unknown>[];
  cancelLabel: string;
  resolve: (v: unknown) => void;
}

export const dialogs = observable<Dialog[]>([]);

/** Mostra una scelta; risolve con il valore scelto, oppure null se si annulla. */
export function ask<T>(opts: { title: string; message?: string; actions: DialogAction<T>[]; cancelLabel?: string }): Promise<T | null> {
  return new Promise((resolve) => {
    const id = ++seq;
    dialogs.set((l) => [
      ...l,
      {
        id,
        title: opts.title,
        message: opts.message,
        actions: opts.actions as DialogAction<unknown>[],
        cancelLabel: opts.cancelLabel ?? 'Annulla',
        resolve: (v) => {
          dialogs.set((x) => x.filter((d) => d.id !== id));
          resolve(v as T | null);
        },
      },
    ]);
  });
}

export async function confirm(title: string, message: string, label: string, danger = false): Promise<boolean> {
  const r = await ask({ title, message, actions: [{ label, value: true, style: danger ? 'danger' : 'primary' }] });
  return r === true;
}
