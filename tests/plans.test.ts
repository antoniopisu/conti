import { describe, expect, it } from 'vitest';
import { computeMonth, dueAutoMovements } from '../src/lib/calc';
import { applyPlanEdit } from '../src/lib/plans';
import { data, id, mov, plan } from './helpers';

describe('modifica di una serie', () => {
  it('cambiare solo l’importo aggiorna la serie sul posto', () => {
    const p = plan({ startDate: '2027-01-05', amount: 1299 });
    const r = applyPlanEdit(p, { ...p, amount: 1399 }, [], '2027-03-10', id);
    expect(r.plans).toEqual([{ ...p, amount: 1399 }]);
    expect(r.movements).toEqual([]);
  });

  it('cambiare il giorno di una serie automatica già iniziata non crea doppioni nel passato', () => {
    const p = plan({ startDate: '2027-01-01', auto: true, amount: 50000 });
    const today = '2027-03-10';
    const paid = dueAutoMovements({ plans: [p], movements: [] }, today, id, 0);
    expect(paid).toHaveLength(3);

    const r = applyPlanEdit(p, { ...p, startDate: '2027-01-05' }, paid, today, id);
    expect(r.plans).toHaveLength(2);
    const [ended, next] = r.plans;
    expect(ended.endDate).toBe('2027-03-09');
    expect(next.activeFrom).toBe('2027-03-10');

    const after = dueAutoMovements({ plans: r.plans, movements: paid }, today, id, 0);
    expect(after).toEqual([]); // il 5 marzo è prima di oggi, ma la nuova serie vale da oggi
    const april = dueAutoMovements({ plans: r.plans, movements: paid }, '2027-04-05', id, 0);
    expect(april.map((m) => m.date)).toEqual(['2027-04-05']);

    const march = computeMonth(data({ plans: r.plans, movements: paid }), '2027-03', today);
    expect(march.spent).toBe(50000);
    expect(march.toPay).toBe(0);
  });

  it('serie divisa: il giorno di riferimento (31) resta anche nella nuova serie', () => {
    const p = plan({ startDate: '2027-01-31', amount: 1000 });
    const r = applyPlanEdit(p, { ...p, interval: 2 }, [], '2027-02-10', id);
    const next = r.plans[1];
    const pendingIn = (m: string) => computeMonth(data({ plans: r.plans }), m, '2027-02-10').pending.map((o) => [o.planId, o.date]);
    expect(pendingIn('2027-01')).toEqual([[p.id, '2027-01-31']]);
    expect(pendingIn('2027-02')).toEqual([]);
    expect(pendingIn('2027-03')).toEqual([[next.id, '2027-03-31']]);
    expect(pendingIn('2027-04')).toEqual([]);
    expect(pendingIn('2027-05')).toEqual([[next.id, '2027-05-31']]);
  });

  it('serie non ancora iniziata: il pagamento anticipato segue il nuovo giorno', () => {
    const p = plan({ startDate: '2027-04-01', amount: 70000 });
    const early = mov({ date: '2027-03-28', amount: 70000, categoryId: 'casa', planId: p.id, occurrence: '2027-04-01' });
    const r = applyPlanEdit(p, { ...p, startDate: '2027-04-03' }, [early], '2027-03-29', id);
    expect(r.plans).toHaveLength(1);
    expect(r.movements[0].occurrence).toBe('2027-04-03');
    const april = computeMonth(data({ plans: r.plans, movements: [{ ...early, ...r.movements[0] }] }), '2027-04', '2027-03-29');
    expect(april.toPay).toBe(0);
  });

  it('una tantum spostata: il pagamento resta collegato', () => {
    const p = plan({ startDate: '2027-05-10', frequency: 'once' });
    const paid = mov({ date: '2027-05-10', amount: 10000, categoryId: 'casa', planId: p.id, occurrence: '2027-05-10' });
    const r = applyPlanEdit(p, { ...p, startDate: '2027-05-20' }, [paid], '2027-05-15', id);
    expect(r.movements).toEqual([{ ...paid, occurrence: '2027-05-20' }]);
  });
});
