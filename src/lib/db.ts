import type { Data } from './types';

/**
 * Archivio locale in IndexedDB. Nessun dato lascia il dispositivo.
 *
 * Aggiornare lo schema: aumentare DB_VERSION e aggiungere un blocco `if (old < N)` in upgrade().
 * I blocchi già esistenti non vanno mai modificati: così chi aggiorna l'app conserva i dati.
 */
const DB_NAME = 'conti';
const DB_VERSION = 1;

export type StoreName = 'categories' | 'movements' | 'plans' | 'meta';
const DATA_STORES: StoreName[] = ['categories', 'movements', 'plans'];

function upgrade(db: IDBDatabase, old: number) {
  if (old < 1) {
    db.createObjectStore('categories', { keyPath: 'id' });
    db.createObjectStore('movements', { keyPath: 'id' });
    db.createObjectStore('plans', { keyPath: 'id' });
    db.createObjectStore('meta', { keyPath: 'key' });
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => upgrade(req.result, e.oldVersion);
      req.onsuccess = () => {
        const db = req.result;
        // Se un'altra scheda aggiorna lo schema, chiudiamo per non bloccarla.
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
      req.onblocked = () => reject(new Error("Chiudi le altre finestre dell'app e riprova."));
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Salvataggio annullato'));
  });
}

function getAll<T>(tx: IDBTransaction, store: StoreName): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function loadAll(): Promise<{ data: Data; meta: Record<string, unknown> }> {
  const db = await open();
  const tx = db.transaction(['categories', 'movements', 'plans', 'meta'], 'readonly');
  const [categories, movements, plans, metaRows] = await Promise.all([
    getAll<Data['categories'][number]>(tx, 'categories'),
    getAll<Data['movements'][number]>(tx, 'movements'),
    getAll<Data['plans'][number]>(tx, 'plans'),
    getAll<{ key: string; value: unknown }>(tx, 'meta'),
  ]);
  const meta: Record<string, unknown> = {};
  for (const row of metaRows) meta[row.key] = row.value;
  return { data: { categories, movements, plans }, meta };
}

export interface WriteOps {
  put?: [StoreName, object][];
  del?: [StoreName, string][];
}

/** Scrive tutto in un'unica transazione: o va a buon fine tutto, o niente. */
export async function write(ops: WriteOps): Promise<void> {
  const stores = new Set<StoreName>();
  ops.put?.forEach(([s]) => stores.add(s));
  ops.del?.forEach(([s]) => stores.add(s));
  if (stores.size === 0) return;
  const db = await open();
  const tx = db.transaction([...stores], 'readwrite');
  ops.put?.forEach(([s, v]) => tx.objectStore(s).put(v));
  ops.del?.forEach(([s, id]) => tx.objectStore(s).delete(id));
  await done(tx);
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await write({ put: [['meta', { key, value }]] });
}

/** Sostituisce tutti i dati (import da backup) in un'unica transazione. */
export async function replaceAll(data: Data): Promise<void> {
  const db = await open();
  const tx = db.transaction(DATA_STORES, 'readwrite');
  for (const s of DATA_STORES) tx.objectStore(s).clear();
  data.categories.forEach((c) => tx.objectStore('categories').put(c));
  data.movements.forEach((m) => tx.objectStore('movements').put(m));
  data.plans.forEach((p) => tx.objectStore('plans').put(p));
  await done(tx);
}

export async function clearEverything(): Promise<void> {
  const db = await open();
  const tx = db.transaction([...DATA_STORES, 'meta'], 'readwrite');
  for (const s of [...DATA_STORES, 'meta'] as StoreName[]) tx.objectStore(s).clear();
  await done(tx);
}
