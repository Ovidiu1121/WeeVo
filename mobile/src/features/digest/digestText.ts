// Wording of the „Ce ai ratat" card. Keep this file free of imports: tests load it in Node.

export type TomorrowPlan = {
  day: string;
  items: { title: string; start_time: string | null; place_name: string | null }[];
};

const MONTHS = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];

/** "1 zi", "3 zile", "20 de zile" (Romanian adds „de" from 20 on and after round hundreds). */
function count(n: number, one: string, many: string): string {
  if (n === 1) return `${one}`;
  const lastTwo = n % 100;
  return `${n}${lastTwo === 0 || lastTwo >= 20 ? ' de ' : ' '}${many}`;
}

/** Since when the summary counts, for the card's subtitle: "de la ultima ta vizită, acum 3 zile". */
export function sinceLabel(sinceIso: string, nowMs: number = Date.now()): string {
  const since = new Date(sinceIso);
  const minutes = Math.floor((nowMs - since.getTime()) / 60_000);
  if (Number.isNaN(minutes)) return 'de la ultima ta vizită';
  let when: string;
  if (minutes < 2) when = 'acum câteva clipe';
  else if (minutes < 60) when = `acum ${count(minutes, 'un minut', 'minute')}`;
  else if (minutes < 24 * 60) when = `acum ${count(Math.floor(minutes / 60), 'o oră', 'ore')}`;
  else if (minutes < 30 * 24 * 60) when = `acum ${count(Math.floor(minutes / (24 * 60)), 'o zi', 'zile')}`;
  else when = `pe ${since.getDate()} ${MONTHS[since.getMonth()]}`;
  return `de la ultima ta vizită, ${when}`;
}

/** The waiting-vote chip: the question, shortened so the chips stay on screen. */
export function pollChipLabel(question: string, max = 40): string {
  const text = question.trim();
  return `Votează: ${text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text}`;
}

/** The tomorrow chip: "Mâine: Piața de Crăciun, 10:00 (+2)". */
export function tomorrowChipLabel(tomorrow: TomorrowPlan): string | null {
  const first = tomorrow.items[0];
  if (!first) return null;
  const time = first.start_time ? `, ${first.start_time}` : '';
  const more = tomorrow.items.length > 1 ? ` (+${tomorrow.items.length - 1})` : '';
  return `Mâine: ${first.title}${time}${more}`;
}
