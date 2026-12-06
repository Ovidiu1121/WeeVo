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

/** The header pill of the "What you missed" screen: "Away for 3 days", "Away for 5 hours".
 * Null under an hour away or when the date can't be read (nothing worth saying, never a guess). */
export function awayLabel(sinceIso: string, nowMs: number = Date.now()): string | null {
  const minutes = Math.floor((nowMs - new Date(sinceIso).getTime()) / 60_000);
  if (Number.isNaN(minutes) || minutes < 60) return null;
  if (minutes < 24 * 60) return `Away for ${count(Math.floor(minutes / 60), 'hour')}`;
  return `Away for ${count(Math.floor(minutes / (24 * 60)), 'day')}`;
}

type DigestCounts = {
  decisions: readonly unknown[];
  open_polls: readonly unknown[];
  counts: { new_expenses: number };
  lines: readonly string[];
};

/** One line under "What you missed": "2 new decisions, 1 open vote and a balance update."
 * Falls back to the first line of the summary, then to a plain invitation. */
export function digestSummary(digest: DigestCounts): string {
  const parts: string[] = [];
  if (digest.decisions.length) parts.push(`${count(digest.decisions.length, 'new decision')}`);
  if (digest.open_polls.length) parts.push(`${count(digest.open_polls.length, 'open vote')}`);
  if (digest.counts.new_expenses) parts.push('a balance update');
  if (parts.length === 0) return digest.lines[0] ?? 'View trip updates';
  const last = parts.pop() as string;
  return `${parts.length ? `${parts.join(', ')} and ` : ''}${last}.`;
}
