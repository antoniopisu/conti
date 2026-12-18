import { formatDateLong } from '../lib/dates';
import { app, eraseEverything, setMetaValue, type Theme } from '../store';
import { Segmented } from '../ui/components';
import { exportBackup, exportCSV, importBackup } from '../ui/files';
import { Icon } from '../ui/Icon';
import { ask, confirm, openOverlay, toast } from '../ui/state';

declare const __APP_VERSION__: string;

export function Settings() {
  const s = app.use();
  const last = s.meta.lastBackupAt;
  const daysAgo = last ? Math.floor((Date.now() - Date.parse(last)) / 86400000) : null;

  const erase = async () => {
    const first = await confirm(
      'Cancellare tutti i dati?',
      'Movimenti, pianificazioni e categorie verranno eliminati da questo dispositivo. Fai prima un backup se ti servono.',
      'Continua',
      true,
    );
    if (!first) return;
    const r = await ask({
      title: 'Sei sicuro?',
      message: 'Questa operazione non si può annullare.',
      actions: [{ label: 'Cancella tutto', value: true, style: 'danger' }],
    });
    if (r !== true) return;
    await eraseEverything();
    toast('Dati cancellati');
  };

  return (
    <div class="settings">
      <header class="band band-title">
        <h1>Impostazioni</h1>
      </header>

      <section class="section">
        <h2 class="section-title">Aspetto</h2>
        <Segmented<Theme>
          label="Tema"
          value={s.meta.theme}
          onChange={(t) => setMetaValue('theme', t)}
          options={[
            { value: 'auto', label: 'Automatico' },
            { value: 'light', label: 'Chiaro' },
            { value: 'dark', label: 'Scuro' },
          ]}
        />
      </section>

      <section class="section">
        <h2 class="section-title">Categorie e budget</h2>
        <ul class="list">
          <li class="row">
            <button class="row-main" onClick={() => openOverlay({ type: 'categories' })}>
              <span class="row-icon"><Icon name="tag" /></span>
              <span class="row-text">
                <span class="row-title">Gestisci categorie</span>
                <span class="row-sub">
                  {s.data.categories.filter((c) => !c.archived).length} attive · colori, icone, budget, archivio
                </span>
              </span>
              <Icon name="right" size={18} />
            </button>
          </li>
        </ul>
      </section>

      <section class="section">
        <h2 class="section-title">Backup</h2>
        <p class="hint">
          I dati sono salvati <b>solo su questo dispositivo</b>. Se elimini l'app dalla Home o cancelli i dati di Safari, spariscono: esporta un
          backup almeno una volta al mese e salvalo in iCloud Drive o in File.
        </p>
        <p class={`status-box ${daysAgo === null || daysAgo > 30 ? 'warn' : 'ok'}`}>
          <Icon name="shield" size={18} />
          {last ? `Ultimo backup: ${formatDateLong(last.slice(0, 10))}${daysAgo ? ` (${daysAgo} giorni fa)` : ' (oggi)'}` : 'Non hai ancora fatto un backup.'}
        </p>
        <ul class="list">
          <li class="row">
            <button class="row-main" onClick={exportBackup}>
              <span class="row-icon"><Icon name="download" /></span>
              <span class="row-text">
                <span class="row-title">Esporta backup</span>
                <span class="row-sub">File JSON con tutti i dati</span>
              </span>
            </button>
          </li>
          <li class="row">
            <button class="row-main" onClick={importBackup}>
              <span class="row-icon"><Icon name="upload" /></span>
              <span class="row-text">
                <span class="row-title">Importa backup</span>
                <span class="row-sub">Sostituisce i dati di questo dispositivo</span>
              </span>
            </button>
          </li>
          <li class="row">
            <button class="row-main" onClick={exportCSV}>
              <span class="row-icon"><Icon name="table" /></span>
              <span class="row-text">
                <span class="row-title">Esporta movimenti in CSV</span>
                <span class="row-sub">Per Numbers o Excel</span>
              </span>
            </button>
          </li>
        </ul>
      </section>

      <section class="section">
        <h2 class="section-title">Dati e privacy</h2>
        <p class="hint">
          Nessun account, nessun server, nessun tracciamento: l'app funziona anche offline.
          {s.persisted === true && ' Il dispositivo non cancellerà i dati per liberare spazio.'}
        </p>
        <button class="btn btn-ghost btn-block danger" onClick={erase}>
          <Icon name="trash" size={18} /> Cancella tutti i dati
        </button>
      </section>

      <p class="version">Conti {__APP_VERSION__}</p>
    </div>
  );
}
