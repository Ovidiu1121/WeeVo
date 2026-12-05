// Money in the expenses feature. Amounts are worked out in bani (hundredths of a leu or a euro) as whole
// numbers, so splitting and adding up never meet a floating-point error. Keep this file free of imports:
// tests load it in Node.

export type Currency = 'RON' | 'EUR';
export type Person = { id: number; name: string };
export type Transfer = { from: Person; to: Person; amount_ron: number };

/** The server's limit for one expense: 1.000.000. */
const MAX_CENTS = 100_000_000;

const PLAIN = /^(\d+)(?:[.,](\d{1,2}))?$/; // 120 · 120,5 · 45.50
const GROUPED = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/; // 1.200 · 1.200,50 · 1.234.567,89

/** A typed amount in bani. Accepts "120", "120,5", "45.50", "1.200,50", "1 240", "1.240" (Romanian thousands)
 * and a trailing "lei", "ron", "€" or "eur". Null when it isn't an amount with at most two decimals that can be
 * read for sure ("1,240" or "10,005"), or when it's over the limit. */
export function parseAmount(text: string): number | null {
  const compact = text.replace(/\s/g, '').replace(/(lei|ron|eur|€)$/i, '');
  const match = PLAIN.exec(compact) ?? GROUPED.exec(compact);
  if (!match) return null;
  const whole = Number(match[1].replace(/\./g, ''));
  const cents = whole * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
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
  if (remaining > 0) return `Rest de împărțit: ${formatCents(remaining, currency)}`;
  if (remaining < 0) return `Ai trecut cu ${formatCents(-remaining, currency)} peste total`;
  return 'Suma e împărțită complet';
}

/** Your position in the group, from your net balance in lei (positive = you get money back). */
export function positionLabel(netRon: number): string {
  const cents = toCents(netRon);
  if (cents > 0) return `Primești ${formatCents(cents)}`;
  if (cents < 0) return `Ai de dat ${formatCents(-cents)}`;
  return 'Ești la zi';
}

/** One member's balance in the list: "+120,50 lei", "-80 lei", "la zi". */
export function balanceLabel(netRon: number): string {
  const cents = toCents(netRon);
  if (cents === 0) return 'la zi';
  return (cents > 0 ? '+' : '') + formatCents(cents);
}

/** One transfer as a sentence, from your point of view when it involves you. */
export function transferLabel(transfer: Transfer, myId: number | undefined): string {
  const amount = formatMoney(transfer.amount_ron);
  if (transfer.from.id === myId) return `Trimiți ${amount} către ${transfer.to.name}`;
  if (transfer.to.id === myId) return `Primești ${amount} de la ${transfer.from.name}`;
  return `${transfer.from.name} trimite ${amount} către ${transfer.to.name}`;
}

/** „Cine cui dă": your transfers first, the others in the server's order. */
export function myTransfersFirst<T extends Transfer>(transfers: T[], myId: number | undefined): T[] {
  const mine = (transfer: T) => transfer.from.id === myId || transfer.to.id === myId;
  return [...transfers.filter(mine), ...transfers.filter(transfer => !mine(transfer))];
}

/** How an expense was split, under its description. */
export function splitLabel(splitType: string, people: number): string {
  if (splitType === 'custom') return 'împărțit pe sume';
  if (people === 1) return 'pentru o singură persoană';
  return `împărțit egal între ${people}`;
}

/** Who may delete an expense: whoever paid it, or the organiser (the server checks the same). */
export function canDelete(paidById: number, myId: number | undefined, myRole: string | undefined): boolean {
  return paidById === myId || myRole === 'owner';
}

export type ExpenseDraft = {
  description: string;
  amountText: string;
  currency: Currency;
  paidBy: number;
  split: 'equal' | 'custom';
  /** Equal split: who shares the cost. */
  participants: number[];
  /** Custom split: what each person typed, by user id. */
  shareTexts: Record<number, string>;
};

export type ExpenseBody = {
  description: string;
  amount: number;
  currency: Currency;
  paid_by: number;
  split_type: 'equal' | 'custom';
  participants?: number[];
  shares?: { user_id: number; amount: number }[];
};

/** The request for POST /trips/{id}/expenses, or what to fix first, in Romanian. */
export function buildExpense(draft: ExpenseDraft): { body: ExpenseBody } | { error: string } {
  const description = draft.description.trim();
  if (!description) return { error: 'Scrie pe ce s-au dat banii, de exemplu „Cină la Figlmüller”.' };
  if (description.length > 200) return { error: 'Descrierea poate avea cel mult 200 de caractere.' };
  const cents = parseAmount(draft.amountText);
  if (cents === null) return { error: 'Scrie suma, de exemplu 120 sau 1.200,50.' };
  if (cents === 0) return { error: 'Suma trebuie să fie mai mare decât 0.' };
  const base = { description, amount: cents / 100, currency: draft.currency, paid_by: draft.paidBy };

  if (draft.split === 'equal') {
    if (draft.participants.length === 0) return { error: 'Alege cel puțin o persoană care împarte costul.' };
    const participants = [...new Set(draft.participants)].sort((a, b) => a - b);
    return { body: { ...base, split_type: 'equal', participants } };
  }

  const shares: { user_id: number; amount: number }[] = [];
  let assigned = 0;
  for (const [id, text] of Object.entries(draft.shareTexts)) {
    if (text.trim() === '') continue;
    const share = parseAmount(text);
    if (share === null) return { error: `„${text.trim()}” nu e o sumă. Scrie, de exemplu, 45,50.` };
    if (share === 0) continue;
    assigned += share;
    shares.push({ user_id: Number(id), amount: share / 100 });
  }
  if (shares.length === 0) return { error: 'Scrie cât îi revine fiecăruia.' };
  if (assigned !== cents) return { error: `Sumele nu dau totalul. ${remainingLabel(cents - assigned, draft.currency)}.` };
  return { body: { ...base, split_type: 'custom', shares } };
}

const MONTHS = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];

/** When an expense was added, in the phone's time: "12 dec., 14:05". */
export function expenseDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}, ${clock}`;
}

/** Equal split preview: "33,34 lei de persoană", or a range when the bani don't divide evenly. */
export function perPersonLabel(cents: number, people: number, currency: Currency): string {
  const parts = splitEqually(cents, people);
  if (parts.length === 0) return '';
  const low = Math.min(...parts);
  const high = Math.max(...parts);
  if (people === 1) return `Toată suma: ${formatCents(high, currency)}`;
  if (low === high) return `${formatCents(high, currency)} de persoană`;
  return `${formatCents(low, currency).replace(/ (lei|leu|€)$/, '')}–${formatCents(high, currency)} de persoană`;
}
