import { useLayoutEffect, useState } from 'preact/hooks';

/** Piccolo contenitore di stato condiviso, senza librerie. */
export function observable<T>(initial: T) {
  let value = initial;
  const subs = new Set<() => void>();
  const subscribe = (f: () => void) => {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  };
  return {
    get: () => value,
    set(next: T | ((prev: T) => T)) {
      value = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
      subs.forEach((f) => f());
    },
    subscribe,
    use(): T {
      const [, force] = useState(0);
      const rendered = value;
      useLayoutEffect(() => {
        const unsub = subscribe(() => force((n) => n + 1));
        // Il valore può essere cambiato tra il render e l'iscrizione
        if (value !== rendered) force((n) => n + 1);
        return unsub;
      }, []);
      return value;
    },
  };
}
