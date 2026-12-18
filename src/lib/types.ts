/** Tutti gli importi sono in centesimi interi (es. 1234,56 € = 123456). */
export type Cents = number;

/** Data di calendario in formato ISO "YYYY-MM-DD" (ora locale, senza fuso). */
export type ISODate = string;

/** Mese in formato "YYYY-MM". */
export type MonthKey = string;

/** Uscita, entrata, soldi messi da parte (risparmio) o investiti. */
export type Kind = 'expense' | 'income' | 'saving' | 'investment';
export type Frequency = 'once' | 'weekly' | 'monthly' | 'yearly';

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  color: string;
  icon: string;
  /** Budget mensile facoltativo (solo per le uscite). */
  budget: Cents | null;
  archived: boolean;
  order: number;
}

export interface Movement {
  id: string;
  categoryId: string;
  /** Sempre positivo: il segno dipende dal tipo della categoria. */
  amount: Cents;
  date: ISODate;
  note: string;
  /** Se il movimento salda una voce pianificata: id della pianificazione... */
  planId?: string;
  /** ...e data originale dell'occorrenza saldata. */
  occurrence?: ISODate;
  /** Creato automaticamente da una pianificazione con addebito automatico. */
  auto?: boolean;
  createdAt: number;
}

/** Modifica di una singola occorrenza, senza toccare le altre. */
export interface OccurrenceException {
  skip?: boolean;
  amount?: Cents;
  date?: ISODate;
  note?: string;
}

export interface Plan {
  id: string;
  name: string;
  categoryId: string;
  amount: Cents;
  frequency: Frequency;
  /** Ogni quante settimane/mesi/anni (1 = ogni volta). */
  interval: number;
  /** Prima occorrenza: fissa anche il giorno di riferimento (es. il 31). */
  startDate: ISODate;
  /** Ultima data valida (inclusa), facoltativa. */
  endDate: ISODate | null;
  /** Occorrenze precedenti a questa data sono escluse (usato quando una serie viene divisa). */
  activeFrom?: ISODate;
  /** Alla data prevista diventa un movimento da solo. */
  auto: boolean;
  note: string;
  /** Eccezioni per singola occorrenza, indicizzate per data originale. */
  exceptions: Record<ISODate, OccurrenceException>;
  createdAt: number;
}

export interface Data {
  categories: Category[];
  movements: Movement[];
  plans: Plan[];
}

/** Una singola scadenza calcolata da una pianificazione. */
export interface Occurrence {
  planId: string;
  /** Data originale secondo la regola di ricorrenza (chiave stabile). */
  original: ISODate;
  /** Data effettiva (può essere spostata da un'eccezione). */
  date: ISODate;
  amount: Cents;
  name: string;
  note: string;
  categoryId: string;
  skipped: boolean;
  modified: boolean;
}
