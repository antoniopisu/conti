import type { Category, Kind } from './types';

/** Colori pensati per funzionare sia su sfondo chiaro sia scuro. */
export const COLORS = [
  '#e5484d', '#f76b15', '#e2a336', '#30a46c', '#12a594', '#0090ff',
  '#3e63dd', '#6e56cf', '#ab4aba', '#d6409f', '#8d6e63', '#64748b',
];

export const ICONS = [
  '🏠', '💡', '🔥', '💧', '📶', '📱', '🛒', '🍝', '🍕', '☕', '🍷', '🥐',
  '🚗', '⛽', '🚆', '🚌', '🅿️', '🛵', '✈️', '🏖️', '🏨', '🎬', '🎮', '🎵',
  '📚', '🎓', '💊', '🩺', '🦷', '🏋️', '💇', '👕', '👟', '🛍️', '🎁', '🐶',
  '👶', '🧸', '🧾', '🏦', '💳', '📺', '☁️', '🔧', '🪴', '🧹', '🛡️', '⚖️',
  '💼', '💶', '💰', '🪙', '📈', '📊', '🧓', '🎯', '❤️', '⭐', '📦', '❓',
];

export const KIND_LABELS: Record<Kind, { one: string; many: string }> = {
  expense: { one: 'Uscita', many: 'Uscite' },
  income: { one: 'Entrata', many: 'Entrate' },
  saving: { one: 'Risparmio', many: 'Messo da parte' },
  investment: { one: 'Investimento', many: 'Investimenti' },
};

/** Scelte del tipo nei moduli, nell'ordine in cui compaiono. */
export const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: 'expense', label: 'Uscita' },
  { value: 'income', label: 'Entrata' },
  { value: 'saving', label: 'Risparmio' },
  { value: 'investment', label: 'Investimento' },
];

/** Come si dice che una voce è stata registrata: "pagata", "ricevuta"... */
export const DONE_WORD: Record<Kind, string> = {
  expense: 'pagata',
  income: 'ricevuta',
  saving: 'messo da parte',
  investment: 'versato',
};

type Seed = [id: string, name: string, kind: Kind, icon: string, color: string];

const SEED: Seed[] = [
  ['c-casa', 'Casa', 'expense', '🏠', '#8d6e63'],
  ['c-bollette', 'Bollette', 'expense', '💡', '#e2a336'],
  ['c-spesa', 'Spesa', 'expense', '🛒', '#30a46c'],
  ['c-ristoranti', 'Bar e ristoranti', 'expense', '🍕', '#f76b15'],
  ['c-trasporti', 'Trasporti', 'expense', '🚗', '#0090ff'],
  ['c-abbonamenti', 'Abbonamenti', 'expense', '📺', '#6e56cf'],
  ['c-salute', 'Salute', 'expense', '💊', '#e5484d'],
  ['c-svago', 'Svago', 'expense', '🎬', '#d6409f'],
  ['c-shopping', 'Shopping', 'expense', '🛍️', '#ab4aba'],
  ['c-viaggi', 'Viaggi', 'expense', '✈️', '#12a594'],
  ['c-regali', 'Regali', 'expense', '🎁', '#3e63dd'],
  ['c-altro', 'Altro', 'expense', '📦', '#64748b'],
  ['c-stipendio', 'Stipendio', 'income', '💼', '#30a46c'],
  ['c-altre-entrate', 'Altre entrate', 'income', '💶', '#12a594'],
  ['c-risparmi', 'Risparmi', 'saving', '💰', '#0090ff'],
  ['c-investimenti', 'Investimenti', 'investment', '📈', '#3e63dd'],
  ['c-pensione', 'Fondo pensione', 'investment', '🧓', '#6e56cf'],
];

export function defaultCategories(): Category[] {
  return SEED.map(([id, name, kind, icon, color], order) => ({
    id, name, kind, icon, color, budget: null, archived: false, order,
  }));
}
