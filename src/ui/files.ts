import { isBackupError, makeBackup, movementsToCSV, parseBackup } from '../lib/backup';
import { formatDateLong, todayISO } from '../lib/dates';
import type { Data } from '../lib/types';
import { app, importData, recordBackup } from '../store';
import { confirm, toast } from './state';

/**
 * Salva un file: su iPhone apre il foglio di condivisione ("Salva in File", AirDrop, ...),
 * altrove lo scarica.
 */
async function saveFile(name: string, type: string, content: string): Promise<boolean> {
  const file = new File([content], name, { type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
      // altrimenti proviamo il download
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

export async function exportBackup() {
  const data = app.get().data;
  const ok = await saveFile(`conti-backup-${todayISO()}.json`, 'application/json', JSON.stringify(makeBackup(data), null, 1));
  if (ok) {
    await recordBackup();
    toast('Backup creato. Conservalo in un posto sicuro (es. iCloud Drive).');
  }
}

export async function exportCSV() {
  const ok = await saveFile(`conti-movimenti-${todayISO()}.csv`, 'text/csv', movementsToCSV(app.get().data));
  if (ok) toast('Movimenti esportati in CSV.');
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export async function importBackup() {
  const file = await pickFile('application/json,.json');
  if (!file) return;
  let next: Data;
  let exportedAt = '';
  try {
    const raw = JSON.parse(await file.text());
    next = parseBackup(raw);
    if (typeof raw.exportedAt === 'string') exportedAt = raw.exportedAt.slice(0, 10);
  } catch (e) {
    toast(isBackupError(e) ? e.message : 'Il file non è leggibile: non è stato importato nulla.', { tone: 'error' });
    return;
  }
  const ok = await confirm(
    'Sostituire tutti i dati?',
    `Il backup${exportedAt ? ' del ' + formatDateLong(exportedAt) : ''} contiene ${next.movements.length} movimenti, ` +
      `${next.plans.length} pianificazioni e ${next.categories.length} categorie. ` +
      'I dati attuali su questo dispositivo verranno sostituiti.',
    'Sostituisci',
    true,
  );
  if (!ok) return;
  await importData(next);
  toast('Backup importato.');
}
