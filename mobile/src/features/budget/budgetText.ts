/** Accept Romanian grouping and decimals, or an English-formatted amount pasted into the field. */
export function parseLei(input: string): number | null {
  const text = input.trim().replace(/\s*(lei|ron)$/i, '').trim();
  let number: string;
  if (/^\d+(?:[.,]\d{1,2})?$/.test(text)) {
    number = text.replace(',', '.');
  } else if (/^[1-9]\d{0,2}([. ])\d{3}(?:\1\d{3})*(?:,\d{1,2})?$/.test(text)) {
    number = text.replace(/[. ]/g, '').replace(',', '.');
  } else if (/^[1-9]\d{0,2}(?:,\d{3})+\.\d{1,2}$/.test(text) || /^[1-9],\d{3}$/.test(text)) {
    // A lone comma normally introduces bani. Keep ambiguous inputs such as "12,345" invalid.
    number = text.replace(/,/g, '');
  } else {
    return null;
  }
  const amount = Number(number);
  return Number.isSafeInteger(Math.round(amount * 100)) ? amount : null;
}

export function formatAmount(amount: number): string {
  return amount.toLocaleString('ro-RO', {
    useGrouping: true,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function formatLei(amount: number): string {
  return `${formatAmount(amount)} lei`;
}

export function checkBudget(input: string): { amount: number } | { error: string } {
  const amount = parseLei(input);
  if (amount === null) return { error: 'Scrie suma în lei, de exemplu 1.500.' };
  if (amount === 0) return { error: 'Bugetul trebuie să fie mai mare decât 0.' };
  if (amount > 1_000_000) return { error: 'Bugetul poate fi de cel mult 1.000.000 lei.' };
  return { amount };
}

export function budgetNotice(previous: number | undefined, count: number, members: number): string | null {
  if (previous === undefined || count <= previous) return null;
  const message = count === members ? 'Toată lumea și-a setat bugetul' : 'Cineva și-a setat bugetul';
  return `${message}: ${count}/${members}.`;
}
