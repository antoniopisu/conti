# Conti

Web app (PWA) per le finanze personali, in italiano, pensata per iPhone dalla schermata Home.
Aprendola vedi subito **quanto ti resta a fine mese** rispetto alle entrate.

- Nessun server, account, tracciamento o collegamento bancario.
- I dati restano **solo sul dispositivo** (IndexedDB). In questo repository ci sono solo esempi inventati.
- Funziona offline e si aggiorna senza perdere i dati.

## Come si calcola il rimanente

```
Rimanente previsto = entrate del mese (ricevute + previste)
                   − uscite già registrate
                   − uscite pianificate ancora da pagare
                   − investimenti (versati + previsti)
```

Una voce pianificata segnata come pagata diventa un movimento collegata alla sua scadenza, quindi non viene mai contata due volte.
Gli investimenti riducono il rimanente ma sono mostrati separati dalle spese.

Le ricorrenze mensili del 29, 30 e 31 cadono nell'ultimo giorno dei mesi più corti e tornano al giorno giusto nei mesi successivi
(31 gen → 28/29 feb → 31 mar). Il 29 febbraio annuale cade il 28 negli anni non bisestili.

## Sviluppo

Serve Node.js 22 o più recente.

```bash
npm install
npm run dev      # app in locale su http://localhost:5173
npm test         # test del calcolo del rimanente e delle ricorrenze
npm run build    # versione di produzione in dist/
npm run icons    # rigenera le icone in public/icons
```

Struttura:

| Percorso | Contenuto |
|---|---|
| `src/lib/` | logica pura: importi in centesimi, date, ricorrenze, calcoli, backup, IndexedDB |
| `src/screens/` | Home, inserimento, pianificazione, riepilogo, categorie, impostazioni |
| `src/ui/` | componenti, icone SVG, avvisi, file di backup |
| `src/sw-template.js` | service worker (offline e aggiornamenti) |
| `tests/` | test automatici con Vitest |

Unica dipendenza a runtime: [Preact](https://preactjs.com). Strumenti: Vite, TypeScript, Vitest.

## Aggiornare lo schema dei dati

I dati sono in IndexedDB (`src/lib/db.ts`). Per cambiare lo schema aumenta `DB_VERSION` e aggiungi un nuovo blocco
`if (old < N)` in `upgrade()`, senza modificare quelli esistenti. Se cambia il formato del backup, aumenta
`BACKUP_VERSION` in `src/lib/backup.ts` e gestisci le versioni precedenti in `parseBackup()`.

## Pubblicazione

Ogni push su `main` esegue i test e pubblica `dist/` su GitHub Pages con GitHub Actions (`.github/workflows/pages.yml`).

## Backup

Esporta un backup da **Impostazioni → Esporta backup** almeno una volta al mese e salvalo in iCloud Drive o in File.
L'app ti ricorda di farlo. **Non aggiungere mai i file di backup a questo repository** (sono già esclusi da `.gitignore`).
