import { describe, expect, it } from 'vitest';
import { describeSchedule, monthlyEquivalent, nextOccurrence, occurrencesBetween, originalDates } from '../src/lib/recurrence';
import { plan } from './helpers';

const dates = (p: ReturnType<typeof plan>, from: string, to: string) => occurrencesBetween(p, from, to).map((o) => o.date);

describe('ricorrenze mensili a fine mese', () => {
  it('il 31 diventa l’ultimo giorno nei mesi più corti e torna al 31 dopo', () => {
    const p = plan({ startDate: '2027-01-31' });
    expect(originalDates(p, '2027-01-01', '2027-07-31')).toEqual([
      '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31',
    ]);
  });

  it('il 31 in un anno bisestile cade il 29 febbraio', () => {
    const p = plan({ startDate: '2027-12-31' });
    expect(originalDates(p, '2028-02-01', '2028-03-31')).toEqual(['2028-02-29', '2028-03-31']);
  });

  it('il 30 diventa il 28 a febbraio e torna al 30 a marzo', () => {
    const p = plan({ startDate: '2027-01-30' });
    expect(originalDates(p, '2027-02-01', '2027-03-31')).toEqual(['2027-02-28', '2027-03-30']);
  });

  it('il 29 resta 29 a febbraio solo negli anni bisestili', () => {
    const p = plan({ startDate: '2027-01-29' });
    expect(originalDates(p, '2027-02-01', '2027-02-28')).toEqual(['2027-02-28']);
    expect(originalDates(p, '2028-02-01', '2028-02-29')).toEqual(['2028-02-29']);
  });

  it('ogni 2 mesi salta i mesi intermedi', () => {
    const p = plan({ startDate: '2026-11-15', interval: 2 });
    expect(originalDates(p, '2027-01-01', '2027-04-30')).toEqual(['2027-01-15', '2027-03-15']);
    expect(originalDates(p, '2027-02-01', '2027-02-28')).toEqual([]);
  });

  it('funziona anche molti anni dopo l’inizio', () => {
    const p = plan({ startDate: '2026-01-31' });
    expect(originalDates(p, '2035-02-01', '2035-02-28')).toEqual(['2035-02-28']);
  });
});

describe('ricorrenze annuali e settimanali', () => {
  it('il 29 febbraio annuale cade il 28 negli anni non bisestili', () => {
    const p = plan({ startDate: '2028-02-29', frequency: 'yearly' });
    expect(originalDates(p, '2028-01-01', '2032-12-31')).toEqual([
      '2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29',
    ]);
  });

  it('annuale ogni 2 anni', () => {
    const p = plan({ startDate: '2026-06-10', frequency: 'yearly', interval: 2 });
    expect(originalDates(p, '2026-01-01', '2031-12-31')).toEqual(['2026-06-10', '2028-06-10', '2030-06-10']);
  });

  it('settimanale attraversa i mesi mantenendo il giorno della settimana', () => {
    const p = plan({ startDate: '2026-12-28', frequency: 'weekly' }); // lunedì
    expect(originalDates(p, '2027-01-01', '2027-01-31')).toEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
  });

  it('un mese con 5 lunedì ha 5 occorrenze settimanali', () => {
    const p = plan({ startDate: '2026-12-28', frequency: 'weekly' });
    expect(originalDates(p, '2027-03-01', '2027-03-31')).toHaveLength(5);
  });

  it('ogni 2 settimane', () => {
    const p = plan({ startDate: '2027-01-04', frequency: 'weekly', interval: 2 });
    expect(originalDates(p, '2027-01-01', '2027-02-28')).toEqual(['2027-01-04', '2027-01-18', '2027-02-01', '2027-02-15']);
  });
});

describe('inizio, fine e una tantum', () => {
  it('nessuna occorrenza prima dell’inizio', () => {
    const p = plan({ startDate: '2027-03-20' });
    expect(originalDates(p, '2027-03-01', '2027-03-19')).toEqual([]);
    expect(originalDates(p, '2027-03-01', '2027-03-31')).toEqual(['2027-03-20']);
  });

  it('la data di fine è inclusa', () => {
    const p = plan({ startDate: '2027-01-10', endDate: '2027-03-10' });
    expect(originalDates(p, '2027-01-01', '2027-12-31')).toEqual(['2027-01-10', '2027-02-10', '2027-03-10']);
  });

  it('una tantum compare solo nel suo giorno', () => {
    const p = plan({ startDate: '2027-05-03', frequency: 'once' });
    expect(originalDates(p, '2027-05-01', '2027-05-31')).toEqual(['2027-05-03']);
    expect(originalDates(p, '2027-06-01', '2027-06-30')).toEqual([]);
  });

  it('activeFrom esclude le occorrenze precedenti senza cambiare il giorno di riferimento', () => {
    const p = plan({ startDate: '2027-01-31', activeFrom: '2027-04-01' });
    expect(originalDates(p, '2027-01-01', '2027-06-30')).toEqual(['2027-04-30', '2027-05-31', '2027-06-30']);
  });
});

describe('modifiche a una singola occorrenza', () => {
  it('saltare un mese non cambia gli altri', () => {
    const p = plan({ startDate: '2027-01-05', exceptions: { '2027-02-05': { skip: true } } });
    expect(dates(p, '2027-01-01', '2027-03-31')).toEqual(['2027-01-05', '2027-03-05']);
    const withSkipped = occurrencesBetween(p, '2027-02-01', '2027-02-28', { includeSkipped: true });
    expect(withSkipped).toHaveLength(1);
    expect(withSkipped[0].skipped).toBe(true);
  });

  it('cambiare l’importo di un solo mese', () => {
    const p = plan({ startDate: '2027-01-05', amount: 1299, exceptions: { '2027-02-05': { amount: 1599 } } });
    const occ = occurrencesBetween(p, '2027-01-01', '2027-03-31');
    expect(occ.map((o) => o.amount)).toEqual([1299, 1599, 1299]);
    expect(occ[1].modified).toBe(true);
  });

  it('una data spostata nel mese dopo compare nel mese di destinazione', () => {
    const p = plan({ startDate: '2027-01-28', exceptions: { '2027-02-28': { date: '2027-03-02' } } });
    expect(dates(p, '2027-02-01', '2027-02-28')).toEqual([]);
    const march = occurrencesBetween(p, '2027-03-01', '2027-03-31');
    expect(march.map((o) => [o.original, o.date])).toEqual([
      ['2027-02-28', '2027-03-02'],
      ['2027-03-28', '2027-03-28'],
    ]);
  });
});

describe('utilità', () => {
  it('prossima occorrenza', () => {
    const p = plan({ startDate: '2027-01-31' });
    expect(nextOccurrence(p, '2027-02-10')?.date).toBe('2027-02-28');
  });

  it('equivalente mensile', () => {
    expect(monthlyEquivalent({ frequency: 'yearly', interval: 1, amount: 12000 })).toBe(1000);
    expect(monthlyEquivalent({ frequency: 'weekly', interval: 1, amount: 1200 })).toBe(5200);
    expect(monthlyEquivalent({ frequency: 'monthly', interval: 2, amount: 9000 })).toBe(4500);
    expect(monthlyEquivalent({ frequency: 'once', interval: 1, amount: 9000 })).toBe(0);
  });

  it('descrizione in italiano', () => {
    expect(describeSchedule(plan({ startDate: '2027-01-31' }))).toBe("Ogni mese il 31 (o l'ultimo giorno)");
    expect(describeSchedule(plan({ startDate: '2027-01-04', frequency: 'weekly', interval: 2 }))).toBe('Ogni 2 settimane di lunedì');
  });
});
