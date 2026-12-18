import { observable } from './lib/observable';

/** true quando una nuova versione è scaricata e pronta. */
export const updateReady = observable(false);

let waiting: ServiceWorker | null = null;

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const track = (sw: ServiceWorker | null) => {
        if (!sw) return;
        const check = () => {
          // Se c'è già una versione attiva, questa è un aggiornamento
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            waiting = sw;
            updateReady.set(true);
          }
        };
        check();
        sw.addEventListener('statechange', check);
      };
      track(reg.waiting);
      reg.addEventListener('updatefound', () => track(reg.installing));
      // Controlla aggiornamenti quando l'app torna in primo piano
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    } catch {
      /* offline o non supportato: l'app funziona comunque */
    }
  });

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
}

export function applyUpdate() {
  if (waiting) waiting.postMessage('SKIP_WAITING');
  else window.location.reload();
}
