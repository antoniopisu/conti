import { describe, expect, it } from 'vitest';
import { computeMonth, dueAutoMovements, findMatchingPending, movementFromOccurrence } from '../src/lib/calc';
import { occurrencesBetween } from '../src/lib/recurrence';
import { CATS, data, id, mov, plan } from './helpers';

// Tutti gli importi sono inventati.
describe('rimanente previsto', () => {
  it('entrate (ricevute + previste) − speso − da pagare − investito', () => {
    const d = data({
      movements: [
        mov({ date: '2027-03-01', amount: 180000, categoryId: 'stip' }),
        mov({ date: '2027-03-04', amount: 30000, categoryId: 'spesa' }),
        mov({ date: '2027-03-05', amount: 10000, categoryId: 'inv' }),
      ],
      plans: [
        plan({ startDate: '2027-01-20', amount: 20000, categoryId: 'extra' }),
        plan({ startDate: '2027-01-10', amount: 70000, categoryId: 'casa' }),
        plan({ startDate: '2027-01-15', amount: 20000, categoryId: 'inv' }),
      ],
    });
    const s = computeMonth(d, '2027-03', '2027-03-06');
    expect(s.income).toEqual({ received: 180000, expected: 20000, total: 200000 });
    expect(s.spent).toBe(30000);
    expect(s.toPay).toBe(70000);
    expect(s.invested).toEqual({ done: 10000, planned: 20000, total: 30000 });
    expect(s.remaining).toBe(200000 - 30000 - 70000 - 30000);
  });

  it('una voce pianificata segnata come pagata non viene contata due volte', () => {
    const rent = plan({ startDate: '2027-01-10', amount: 70000, categoryId: 'casa' });
    const income = mov({ date: '2027-03-01', amount: 200000, categoryId: 'stip' });
    const before = computeMonth(data({ plans: [rent], movements: [income] }), '2027-03', '2027-03-01');
    expect(before.remaining).toBe(130000);
    expect(before.toPay).toBe(70000);

    const occ = occurrencesBetween(rent, '2027-03-01', '2027-03-31')[0];
    const payment = movementFromOccurrence(occ, { id: id(), now: 0, amount: 72000, date: '2027-03-11' });
    const after = computeMonth(data({ plans: [rent], movements: [income, payment] }), '2027-03', '2027-03-11');
    expect(after.toPay).toBe(0);
    expect(after.spent).toBe(72000);
    expect(after.remaining).toBe(128000);
    expect(after.pending).toHaveLength(0);
  });

  it('pagata in anticipo il mese prima: conta nel mese del pagamento, non più in quello previsto', () => {
    const rent = plan({ startDate: '2027-04-01', amount: 70000, categoryId: 'casa' });
    const occ = occurrencesBetween(rent, '2027-04-01', '2027-04-30')[0];
    const early = movementFromOccurrence(occ, { id: id(), now: 0, date: '2027-03-29' });
    const d = data({ plans: [rent], movements: [early] });
    const march = computeMonth(d, '2027-03', '2027-03-29');
    const april = computeMonth(d, '2027-04', '2027-03-29');
    expect(march.spent).toBe(70000); // l'affitto di aprile pagato a marzo
    expect(march.toPay).toBe(0);
    expect(april.toPay).toBe(0);
    expect(april.spent).toBe(0);
  });

  it('un mese saltato non viene contato', () => {
    const p = plan({ startDate: '2027-01-10', amount: 5000, exceptions: { '2027-03-10': { skip: true } } });
    expect(computeMonth(data({ plans: [p] }), '2027-03', '2027-03-01').toPay).toBe(0);
    expect(computeMonth(data({ plans: [p] }), '2027-04', '2027-03-01').toPay).toBe(5000);
  });

  it('gli investimenti riducono il rimanente ma non sono spese', () => {
    const d = data({
      movements: [mov({ date: '2027-03-01', amount: 100000, categoryId: 'stip' })],
      plans: [plan({ startDate: '2027-03-15', amount: 25000, categoryId: 'inv' })],
    });
    const s = computeMonth(d, '2027-03', '2027-03-01');
    expect(s.spent).toBe(0);
    expect(s.toPay).toBe(0);
    expect(s.invested.planned).toBe(25000);
    expect(s.remaining).toBe(75000);
  });

  it('i soldi messi da parte sono separati dagli investimenti e riducono il rimanente', () => {
    const d = data({
      movements: [
        mov({ date: '2027-03-01', amount: 200000, categoryId: 'stip' }),
        mov({ date: '2027-03-01', amount: 40000, categoryId: 'risp' }),
        mov({ date: '2027-03-01', amount: 23000, categoryId: 'inv' }),
      ],
      plans: [plan({ startDate: '2027-03-20', amount: 5000, categoryId: 'risp' })],
    });
    const s = computeMonth(d, '2027-03', '2027-03-02');
    expect(s.saved).toEqual({ done: 40000, planned: 5000, total: 45000 });
    expect(s.invested).toEqual({ done: 23000, planned: 0, total: 23000 });
    expect(s.spent).toBe(0);
    expect(s.toPay).toBe(0);
    expect(s.remaining).toBe(200000 - 45000 - 23000);
  });

  it('le voci con data passata e non pagate sono segnate come scadute', () => {
    const d = data({ plans: [plan({ startDate: '2027-03-05' }), plan({ startDate: '2027-03-25' })] });
    const s = computeMonth(d, '2027-03', '2027-03-10');
    expect(s.pending.map((p) => p.overdue)).toEqual([true, false]);
  });

  it('il rimanente può essere negativo', () => {
    const d = data({ movements: [mov({ date: '2027-03-02', amount: 5000, categoryId: 'svago' })] });
    expect(computeMonth(d, '2027-03', '2027-03-02').remaining).toBe(-5000);
  });
});

describe('budget', () => {
  const cats = CATS.map((c) =>
    c.id === 'spesa' ? { ...c, budget: 40000 } : c.id === 'svago' ? { ...c, budget: 10000 } : c,
  );

  it('budget ancora disponibile nel mese corrente', () => {
    const d = data({
      categories: cats,
      movements: [
        mov({ date: '2027-03-02', amount: 15000, categoryId: 'spesa' }),
        mov({ date: '2027-03-03', amount: 12000, categoryId: 'svago' }), // oltre il budget
      ],
    });
    expect(computeMonth(d, '2027-03', '2027-03-10').budgetLeft).toBe(25000);
  });

  it('nei mesi passati non serve', () => {
    expect(computeMonth(data({ categories: cats }), '2027-02', '2027-03-10').budgetLeft).toBeNull();
  });

  it('senza budget è null e le categorie archiviate non contano', () => {
    expect(computeMonth(data(), '2027-03', '2027-03-10').budgetLeft).toBeNull();
    const archived = cats.map((c) => ({ ...c, archived: true }));
    expect(computeMonth(data({ categories: archived }), '2027-03', '2027-03-10').budgetLeft).toBeNull();
  });
});

describe('addebiti automatici', () => {
  it('crea i movimenti fino a oggi, non quelli futuri, e non li duplica', () => {
    const p = plan({ startDate: '2027-01-31', auto: true, amount: 1299, categoryId: 'svago', name: 'Streaming' });
    const first = dueAutoMovements({ plans: [p], movements: [] }, '2027-03-15', id, 1);
    expect(first.map((m) => m.date)).toEqual(['2027-01-31', '2027-02-28']);
    expect(first[0]).toMatchObject({ planId: p.id, occurrence: '2027-01-31', amount: 1299, note: 'Streaming', auto: true });
    expect(dueAutoMovements({ plans: [p], movements: first }, '2027-03-15', id, 2)).toEqual([]);
    expect(dueAutoMovements({ plans: [p], movements: first }, '2027-03-31', id, 3).map((m) => m.date)).toEqual(['2027-03-31']);
  });

  it('rispetta i mesi saltati e gli importi modificati', () => {
    const p = plan({
      startDate: '2027-01-01',
      auto: true,
      exceptions: { '2027-02-01': { skip: true }, '2027-03-01': { amount: 999 } },
    });
    const created = dueAutoMovements({ plans: [p], movements: [] }, '2027-03-01', id, 0);
    expect(created.map((m) => [m.date, m.amount])).toEqual([['2027-01-01', 10000], ['2027-03-01', 999]]);
  });

  it('un movimento automatico modificato resta collegato e non viene ricreato', () => {
    const p = plan({ startDate: '2027-01-01', auto: true });
    const [m] = dueAutoMovements({ plans: [p], movements: [] }, '2027-01-01', id, 0);
    const edited = { ...m, amount: 12345, date: '2027-01-03' };
    expect(dueAutoMovements({ plans: [p], movements: [edited] }, '2027-01-31', id, 0)).toEqual([]);
    const s = computeMonth(data({ plans: [p], movements: [edited] }), '2027-01', '2027-01-31');
    expect(s.spent).toBe(12345);
    expect(s.toPay).toBe(0);
  });

  it('le pianificazioni non automatiche restano da pagare', () => {
    const p = plan({ startDate: '2027-01-01' });
    expect(dueAutoMovements({ plans: [p], movements: [] }, '2027-03-01', id, 0)).toEqual([]);
  });
});

describe('possibili doppioni', () => {
  it('trova la voce pianificata non pagata della stessa categoria e mese', () => {
    const p = plan({ startDate: '2027-01-15', categoryId: 'casa', name: 'Affitto' });
    const d = data({ plans: [p] });
    expect(findMatchingPending(d, 'casa', '2027-03-02')?.date).toBe('2027-03-15');
    expect(findMatchingPending(d, 'spesa', '2027-03-02')).toBeNull();
  });
});
