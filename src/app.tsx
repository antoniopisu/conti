import { useEffect, useState } from 'preact/hooks';
import { app, refreshDay, setSaveErrorHandler, type Theme } from './store';
import { Home } from './screens/Home';
import { Plans } from './screens/Plans';
import { Summary } from './screens/Summary';
import { Settings } from './screens/Settings';
import { EntrySheet } from './screens/EntrySheet';
import { PlanEditor } from './screens/PlanEditor';
import { OccurrenceSheet } from './screens/OccurrenceSheet';
import { CategoriesSheet, CategoryEditor } from './screens/Categories';
import { Dialogs, Toasts } from './ui/components';
import { Icon, type IconName } from './ui/Icon';
import { closeOverlay, openOverlay, overlays, toast, type Overlay } from './ui/state';
import { applyUpdate, updateReady } from './sw-client';

type Tab = 'home' | 'plans' | 'summary' | 'settings';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'plans', label: 'Pianifica', icon: 'calendar' },
  { id: 'summary', label: 'Riepilogo', icon: 'chart' },
  { id: 'settings', label: 'Impostazioni', icon: 'sliders' },
];

const THEME_COLORS = { light: '#0b5446', dark: '#0a2f28' };

function useTheme(theme: Theme) {
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = theme;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && media.matches);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? THEME_COLORS.dark : THEME_COLORS.light);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

function OverlayView({ o }: { o: Overlay }) {
  const close = () => closeOverlay(o.key);
  switch (o.type) {
    case 'entry':
      return <EntrySheet spec={o} onClose={close} />;
    case 'plan':
      return <PlanEditor spec={o} onClose={close} />;
    case 'occurrence':
      return <OccurrenceSheet spec={o} onClose={close} />;
    case 'categories':
      return <CategoriesSheet onClose={close} />;
    case 'category':
      return <CategoryEditor spec={o} onClose={close} />;
  }
}

function UpdateBanner() {
  const ready = updateReady.use();
  if (!ready) return null;
  return (
    <div class="update-banner" role="status">
      <span>È disponibile una nuova versione. I tuoi dati restano dove sono.</span>
      <button class="btn btn-small btn-primary" onClick={applyUpdate}>
        Aggiorna
      </button>
    </div>
  );
}

export function App() {
  const s = app.use();
  const list = overlays.use();
  const [tab, setTab] = useState<Tab>('home');
  useTheme(s.meta.theme);

  useEffect(() => {
    setSaveErrorHandler(() =>
      toast('Non sono riuscito a salvare sul dispositivo. Controlla lo spazio libero e fai un backup.', { tone: 'error' }),
    );
    const onVisible = () => document.visibilityState === 'visible' && refreshDay();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('has-overlay', list.length > 0);
  }, [list.length]);

  if (s.status === 'loading') return <div class="splash" aria-busy="true" />;
  if (s.status === 'error') {
    return (
      <div class="fatal">
        <h1>Non riesco ad aprire i dati</h1>
        <p>{s.error}</p>
        <p>Chiudi e riapri l'app. Se il problema resta, non eliminare l'app dalla Home: i dati sono ancora sul dispositivo.</p>
      </div>
    );
  }

  const go = (t: Tab) => {
    if (t === tab) window.scrollTo({ top: 0, behavior: 'smooth' });
    else {
      setTab(t);
      window.scrollTo(0, 0);
    }
  };

  return (
    <>
      <UpdateBanner />
      <main class="screen" aria-hidden={list.length > 0 ? 'true' : undefined}>
        {tab === 'home' && <Home />}
        {tab === 'plans' && <Plans />}
        {tab === 'summary' && <Summary />}
        {tab === 'settings' && <Settings />}
      </main>
      <nav class="tabbar" aria-label="Sezioni">
        {TABS.slice(0, 2).map((t) => (
          <TabButton t={t} active={tab === t.id} onClick={() => go(t.id)} />
        ))}
        <button class="fab" onClick={() => openOverlay({ type: 'entry' })} aria-label="Registra un movimento">
          <Icon name="plus" size={28} />
        </button>
        {TABS.slice(2).map((t) => (
          <TabButton t={t} active={tab === t.id} onClick={() => go(t.id)} />
        ))}
      </nav>
      {list.map((o) => (
        <OverlayView o={o} key={o.key} />
      ))}
      <Dialogs />
      <Toasts />
    </>
  );
}

function TabButton({ t, active, onClick }: { t: (typeof TABS)[number]; active: boolean; onClick: () => void }) {
  return (
    <button class={`tab ${active ? 'on' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}>
      <Icon name={t.icon} />
      <span>{t.label}</span>
    </button>
  );
}
