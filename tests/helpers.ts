// Dati di esempio inventati, usati solo nei test.
import type { Category, Data, Movement, Plan } from '../src/lib/types';

export const CATS: Category[] = [
  { id: 'casa', name: 'Casa', kind: 'expense', color: '#000', icon: '🏠', budget: null, archived: false, order: 0 },
  { id: 'spesa', name: 'Spesa', kind: 'expense', color: '#000', icon: '🛒', budget: null, archived: false, order: 1 },
  { id: 'svago', name: 'Svago', kind: 'expense', color: '#000', icon: '🎬', budget: null, archived: false, order: 2 },
  { id: 'stip', name: 'Stipendio', kind: 'income', color: '#000', icon: '💼', budget: null, archived: false, order: 3 },
  { id: 'extra', name: 'Altre entrate', kind: 'income', color: '#000', icon: '💶', budget: null, archived: false, order: 4 },
  { id: 'inv', name: 'Investimenti', kind: 'investment', color: '#000', icon: '📈', budget: null, archived: false, order: 5 },
  { id: 'risp', name: 'Risparmi', kind: 'saving', color: '#000', icon: '💰', budget: null, archived: false, order: 6 },
];

let seq = 0;
export const id = () => `id-${++seq}`;

export function plan(p: Partial<Plan> & Pick<Plan, 'startDate'>): Plan {
  return {
    id: p.id ?? id(),
    name: 'Voce',
    categoryId: 'casa',
    amount: 10000,
    frequency: 'monthly',
    interval: 1,
    endDate: null,
    auto: false,
    note: '',
    exceptions: {},
    createdAt: 0,
    ...p,
  };
}

export function mov(m: Partial<Movement> & Pick<Movement, 'date' | 'amount' | 'categoryId'>): Movement {
  return { id: m.id ?? id(), note: '', createdAt: 0, ...m };
}

export function data(partial: Partial<Data> = {}): Data {
  return { categories: CATS, movements: [], plans: [], ...partial };
}
