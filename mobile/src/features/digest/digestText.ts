// Wording of the "What you missed" card. Keep this file free of imports: tests load it in Node.

export type TomorrowPlan = {
  day: string;
  items: { title: string; start_time: string | null; place_name: string | null }[];
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "1 day", "3 days". */
function count(n: number, one: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${one}s`;
}

/** Since when the summary counts, for the card's subtitle: "since your last visit, 3 days ago". */
export function sinceLabel(sinceIso: string, nowMs: number = Date.now()): string {
  const since = new Date(sinceIso);
  const minutes = Math.floor((nowMs - since.getTime()) / 60_000);
  if (Number.isNaN(minutes)) return 'since your last visit';
  let when: string;
  if (minutes < 2) when = 'just now';
  else if (minutes < 60) when = `${count(minutes, 'minute')} ago`;
  else if (minutes < 24 * 60) when = `${count(Math.floor(minutes / 60), 'hour')} ago`;
  else if (minutes < 30 * 24 * 60) when = `${count(Math.floor(minutes / (24 * 60)), 'day')} ago`;
  else when = `on ${since.getDate()} ${MONTHS[since.getMonth()]}`;
  return `since your last visit, ${when}`;
}

/** The waiting-vote chip: the question, shortened so the chips stay on screen. */
export function pollChipLabel(question: string, max = 40): string {
  const text = question.trim();
  return `Vote: ${text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text}`;
}

/** The tomorrow chip: "Tomorrow: Christmas market, 10:00 (+2)". */
export function tomorrowChipLabel(tomorrow: TomorrowPlan): string | null {
  const first = tomorrow.items[0];
  if (!first) return null;
  const time = first.start_time ? `, ${first.start_time}` : '';
  const more = tomorrow.items.length > 1 ? ` (+${tomorrow.items.length - 1})` : '';
  return `Tomorrow: ${first.title}${time}${more}`;
}
