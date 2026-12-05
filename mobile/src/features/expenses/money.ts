// Money in the expenses feature. Amounts are worked out in cents (hundredths of a leu or a euro) as whole
// numbers, so splitting and adding up never meet a floating-point error. Keep this file free of imports:
// tests load it in Node.

export type Currency = 'RON' | 'EUR';
export type Person = { id: number; name: string };
export type Transfer = { from: Person; to: Person; amount_ron: number };

/** The server's limit for one expense: 1,000,000. */
const MAX_CENTS = 100_000_000;

const PLAIN = /^(\d+)(?:[.,](\d{1,2}))?$/; // 120 · 120.5 · 45.50 · 45,50
const GROUPED = /^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/; // 1,200 · 1,200.50 · 1,234,567.89

/** A typed amount in cents. Accepts "120", "120.5", "45.50", "45,50", "1,200.50", "1 240", "1,240" (thousands)
 * and a trailing "lei", "ron", "€" or "eur". Null when it isn't an amount with at most two decimals that can be
 * read for sure ("1.240" or "10.005"), or when it's over the limit. */
export function parseAmount(text: string): number | null {
  const compact = text.replace(/\s/g, '').replace(/(lei|ron|eur|€)$/i, '');
  const match = PLAIN.exec(compact) ?? GROUPED.exec(compact);
  if (!match) return null;
  const whole = Number(match[1].replace(/,/g, ''));
  const cents = whole * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

/** An amount from the API (lei or euro, two decimals) in cents. */
export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/** English style: 124000 → "1,240 lei", 4550 → "45.50 lei", 100 → "1 leu", 2000 in euro → "€20". */
export function formatCents(cents: number, currency: Currency = 'RON'): string {
  const abs = Math.abs(cents);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rest = abs % 100;
  const number = (cents < 0 ? '-' : '') + whole + (rest ? '.' + String(rest).padStart(2, '0') : '');
  if (currency === 'EUR') return `€${number}`;
  return `${number} ${abs === 100 ? 'leu' : 'lei'}`;
}

/** An amount from the API, formatted: 45.5 → "45.50 lei". */
export function formatMoney(amount: number, currency: Currency = 'RON'): string {
  return formatCents(toCents(amount), currency);
}

/** Equal split preview, the way the server splits: 10000 cents among 3 → [3334, 3333, 3333].
 * The leftover cents go to the first people, in user id order. */
export function splitEqually(cents: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(cents / count);
  const extra = cents - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < extra ? 1 : 0));
}

/** Custom split: the cents still to assign (negative = too much). Empty fields count as 0;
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
  if (remaining > 0) return `Left to split: ${formatCents(remaining, currency)}`;
  if (remaining < 0) return `${formatCents(-remaining, currency)} over the total`;
  return 'Fully split';
}

/** Your position in the group, from your net balance in lei (positive = you get money back). */
export function positionLabel(netRon: number): string {
  const cents = toCents(netRon);
  if (cents > 0) return `You get back ${formatCents(cents)}`;
  if (cents < 0) return `You owe ${formatCents(-cents)}`;
  return 'All settled';
}

/** One member's balance in the list: "+120.50 lei", "-80 lei", "settled". */
export function balanceLabel(netRon: number): string {
  const cents = toCents(netRon);
  if (cents === 0) return 'settled';
  return (cents > 0 ? '+' : '') + formatCents(cents);
}

/** One transfer as a sentence, from your point of view when it involves you. */
export function transferLabel(transfer: Transfer, myId: number | undefined): string {
  const amount = formatMoney(transfer.amount_ron);
  if (transfer.from.id === myId) return `You pay ${transfer.to.name} ${amount}`;
  if (transfer.to.id === myId) return `${transfer.from.name} pays you ${amount}`;
  return `${transfer.from.name} pays ${transfer.to.name} ${amount}`;
}

/** "Who owes whom": your transfers first, the others in the server's order. */
export function myTransfersFirst<T extends Transfer>(transfers: T[], myId: number | undefined): T[] {
  const mine = (transfer: T) => transfer.from.id === myId || transfer.to.id === myId;
  return [...transfers.filter(mine), ...transfers.filter(transfer => !mine(transfer))];
}

/** How an expense was split, under its description. */
export function splitLabel(splitType: string, people: number): string {
  if (splitType === 'custom') return 'split by amounts';
  if (people === 1) return 'for one person';
  return `split equally between ${people}`;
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

/** The request for POST /trips/{id}/expenses, or what to fix first. */
export function buildExpense(draft: ExpenseDraft): { body: ExpenseBody } | { error: string } {
  const description = draft.description.trim();
  if (!description) return { error: 'Write what the money was for, for example "Dinner at Figlmuller".' };
  if (description.length > 200) return { error: 'The description can have at most 200 characters.' };
  const cents = parseAmount(draft.amountText);
  if (cents === null) return { error: 'Enter the amount, for example 120 or 1,200.50.' };
  if (cents === 0) return { error: 'The amount must be greater than 0.' };
  const base = { description, amount: cents / 100, currency: draft.currency, paid_by: draft.paidBy };

  if (draft.split === 'equal') {
    if (draft.participants.length === 0) return { error: 'Pick at least one person to share the cost.' };
    const participants = [...new Set(draft.participants)].sort((a, b) => a - b);
    return { body: { ...base, split_type: 'equal', participants } };
  }

  const shares: { user_id: number; amount: number }[] = [];
  let assigned = 0;
  for (const [id, text] of Object.entries(draft.shareTexts)) {
    if (text.trim() === '') continue;
    const share = parseAmount(text);
    if (share === null) return { error: `"${text.trim()}" is not an amount. Enter something like 45.50.` };
    if (share === 0) continue;
    assigned += share;
    shares.push({ user_id: Number(id), amount: share / 100 });
  }
  if (shares.length === 0) return { error: 'Enter how much each person owes.' };
  if (assigned !== cents) return { error: `The amounts do not add up to the total. ${remainingLabel(cents - assigned, draft.currency)}.` };
  return { body: { ...base, split_type: 'custom', shares } };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** When an expense was added, in the phone's time: "12 Dec, 14:05". */
export function expenseDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}, ${clock}`;
}

/** Equal split preview: "33.34 lei per person", or a range when the cents don't divide evenly. */
export function perPersonLabel(cents: number, people: number, currency: Currency): string {
  const parts = splitEqually(cents, people);
  if (parts.length === 0) return '';
  const low = Math.min(...parts);
  const high = Math.max(...parts);
  if (people === 1) return `The whole amount: ${formatCents(high, currency)}`;
  if (low === high) return `${formatCents(high, currency)} per person`;
  return `${formatCents(low, currency).replace(/ (lei|leu)$/, '').replace(/^€/, '')}–${formatCents(high, currency)} per person`;
}
