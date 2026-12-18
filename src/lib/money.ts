import type { Cents } from './types';

const NBSP = '\u00a0';

/** 123456 → "1.234,56 €" (formato italiano, calcolato senza virgola mobile). */
export function formatCents(cents: Cents, opts: { sign?: boolean; symbol?: boolean } = {}): string {
  const { sign = false, symbol = true } = opts;
  const value = Math.round(cents);
  const abs = Math.abs(value);
  const int = Math.floor(abs / 100);
  const dec = abs % 100;
  const intStr = String(int).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const body = `${intStr},${String(dec).padStart(2, '0')}${symbol ? NBSP + '€' : ''}`;
  if (value < 0) return '−' + body;
  if (sign && value > 0) return '+' + body;
  return body;
}

/** Come formatCents ma senza decimali se sono zero (per grafici e riepiloghi compatti). */
export function formatCentsShort(cents: Cents): string {
  if (Math.round(cents) % 100 === 0) {
    const s = formatCents(cents);
    return s.replace(/,00(?=\u00a0€)/, '');
  }
  return formatCents(cents);
}

/**
 * Interpreta un importo scritto da una persona: "1.234,56", "1234,5", "12.50", "12", "1.234".
 * Restituisce i centesimi, oppure null se il testo non è un importo valido (positivo, max 2 decimali).
 */
export function parseAmount(raw: string): Cents | null {
  let s = raw.replace(/[\s\u00a0€]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (!s) return null;
  if (s.includes(',')) {
    // Virgola = decimali, punti = migliaia
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    // "1.234" o "1.234.567" = migliaia
    s = s.replace(/\./g, '');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, dec = ''] = s.split('.');
  const cents = Number(int) * 100 + Number((dec + '00').slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Centesimi → testo modificabile in un campo ("1234,5" → "1234,50"). */
export function centsToInput(cents: Cents): string {
  return formatCents(cents, { symbol: false }).replace(/\./g, '');
}
