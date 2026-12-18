import { describe, expect, it } from 'vitest';
import { makeBackup, movementsToCSV, parseBackup } from '../src/lib/backup';
import { formatCents, parseAmount } from '../src/lib/money';
import { data, mov, plan } from './helpers';

describe('importi in formato italiano', () => {
  it('formatta', () => {
    expect(formatCents(123456)).toBe('1.234,56\u00a0€');
    expect(formatCents(0)).toBe('0,00\u00a0€');
    expect(formatCents(5)).toBe('0,05\u00a0€');
    expect(formatCents(-99900)).toBe('−999,00\u00a0€');
    expect(formatCents(100000000)).toBe('1.000.000,00\u00a0€');
    expect(formatCents(1250, { sign: true })).toBe('+12,50\u00a0€');
  });

  it('legge', () => {
    expect(parseAmount('1.234,56')).toBe(123456);
    expect(parseAmount('1234,5')).toBe(123450);
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('12.50')).toBe(1250);
    expect(parseAmount('1.234')).toBe(123400);
    expect(parseAmount('0,07')).toBe(7);
    expect(parseAmount(' 45,00 € ')).toBe(4500);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('12,345')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1,2,3')).toBeNull();
  });

  it('nessun errore di arrotondamento (0,1 + 0,2)', () => {
    expect(parseAmount('0,1')! + parseAmount('0,2')!).toBe(30);
  });
});

describe('backup', () => {
  const sample = () =>
    data({
      movements: [mov({ id: 'm1', date: '2027-03-02', amount: 4250, categoryId: 'spesa', note: 'Esempio' })],
      plans: [plan({ id: 'p1', startDate: '2027-01-31', exceptions: { '2027-02-28': { skip: true } } })],
    });

  it('esporta e reimporta senza perdere nulla', () => {
    const d = sample();
    const json = JSON.parse(JSON.stringify(makeBackup(d)));
    expect(parseBackup(json)).toEqual(d);
  });

  it('rifiuta file che non sono backup', () => {
    expect(() => parseBackup({ foo: 1 })).toThrow('non è un backup');
    expect(() => parseBackup(null)).toThrow();
  });

  it('rifiuta backup di versioni future', () => {
    const json = { ...makeBackup(sample()), version: 99 };
    expect(() => parseBackup(json)).toThrow('versione più recente');
  });

  it('rifiuta importi non interi o categorie inesistenti', () => {
    const b = makeBackup(sample());
    expect(() => parseBackup({ ...b, movements: [{ ...b.movements[0], amount: 12.5 }] })).toThrow('importo');
    expect(() => parseBackup({ ...b, movements: [{ ...b.movements[0], categoryId: 'x' }] })).toThrow('categoria');
    expect(() => parseBackup({ ...b, movements: [{ ...b.movements[0], date: '2027-02-30' }] })).toThrow('data');
  });
});

describe('CSV', () => {
  it('separatore ;, virgola decimale, segno, date italiane e niente formule', () => {
    const d = data({
      movements: [
        mov({ date: '2027-03-02', amount: 123456, categoryId: 'stip', note: '' }),
        mov({ date: '2027-03-03', amount: 40000, categoryId: 'risp', note: '' }),
        mov({ date: '2027-03-01', amount: 4250, categoryId: 'spesa', note: '=SOMMA(A1); "test"' }),
      ],
    });
    const lines = movementsToCSV(d).replace('\uFEFF', '').trim().split('\r\n');
    expect(lines[0]).toBe('Data;Tipo;Categoria;Importo;Nota;Pianificazione');
    expect(lines[1]).toBe(`01/03/2027;Uscita;Spesa;-42,50;"'=SOMMA(A1); ""test""";`);
    expect(lines[2]).toBe('02/03/2027;Entrata;Stipendio;1234,56;;');
    expect(lines[3]).toBe('03/03/2027;Risparmio;Risparmi;-400,00;;');
  });
});
