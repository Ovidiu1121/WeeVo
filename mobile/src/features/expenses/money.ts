// Money in the expenses feature. Amounts are worked out in bani (hundredths of a leu or a euro) as whole
// numbers, so splitting and adding up never meet a floating-point error. Keep this file free of imports:
// tests load it in Node.

export type Currency = 'RON' | 'EUR';
export type Person = { id: number; name: string };
export type Transfer = { from: Person; to: Person; amount_ron: number };

/** The server's limit for one expense: 1.000.000. */
const MAX_CENTS = 100_000_000;

/** A typed amount in bani: "120", "45,50", "45.5" and "1 240" are fine. Null when it isn't a number with at
 * most two decimals (a dot for thousands, "1.240", is refused rather than misread) or is over the limit. */
export function parseAmount(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.replace(/\s/g, ''));
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents <= MAX_CENTS ? cents : null;
}

/** An amount from the API (lei or euro, two decimals) in bani. */
export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/** Romanian style: 124000 → "1.240 lei", 4550 → "45,50 lei", 100 → "1 leu", 2000 in euro → "20 €". */
export function formatCents(cents: number, currency: Currency = 'RON'): string {
  const abs = Math.abs(cents);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const rest = abs % 100;
  const number = (cents < 0 ? '-' : '') + whole + (rest ? ',' + String(rest).padStart(2, '0') : '');
  if (currency === 'EUR') return `${number} €`;
  return `${number} ${abs === 100 ? 'leu' : 'lei'}`;
}

/** An amount from the API, formatted: 45.5 → "45,50 lei". */
export function formatMoney(amount: number, currency: Currency = 'RON'): string {
  return formatCents(toCents(amount), currency);
}

/** Equal split preview, the way the server splits: 10000 bani among 3 → [3334, 3333, 3333].
 * The leftover bani go to the first people, in user id order. */
export function splitEqually(cents: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(cents / count);
  const extra = cents - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < extra ? 1 : 0));
}

/** Custom split: the bani still to assign (negative = too much). Empty fields count as 0;
 * null while one of them isn't a valid amount. */
export function remainingCents(totalCents: number, shareTexts: string[]): number | null {
  let assigned = 0;
  for (const text of shareTexts) {
    if (text.trim() === '') continue;
    const cents = parseAmount(text);
    if (cents === null) return null;
    assigned += cents;
  }
  return totalCents - assigned;
}

/** What the custom split still needs, said plainly. */
export function remainingLabel(remaining: number, currency: Currency): string {
  if (remaining > 0) return `Mai ai de împărțit ${formatCents(remaining, currency)}`;
  if (remaining < 0) return `Ai trecut cu ${formatCents(-remaining, currency)} peste total`;
  return 'Suma e împărțită complet';
}

/** Your position in the group, from your net balance in lei (positive = you are owed). */
export function positionLabel(netRon: number): string {
  const cents = toCents(netRon);
  if (cents > 0) return `Ți se datorează ${formatCents(cents)}`;
  if (cents < 0) return `Datorezi ${formatCents(-cents)}`;
  return 'Ești chit';
}

/** One transfer as a sentence, from your point of view when it involves you. */
export function transferLabel(transfer: Transfer, myId: number | undefined): string {
  const amount = formatMoney(transfer.amount_ron);
  if (transfer.from.id === myId) return `Trimiți ${amount} către ${transfer.to.name}`;
  if (transfer.to.id === myId) return `Primești ${amount} de la ${transfer.from.name}`;
  return `${transfer.from.name} trimite ${amount} către ${transfer.to.name}`;
}
