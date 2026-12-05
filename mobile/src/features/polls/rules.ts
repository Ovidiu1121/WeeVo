// Poll rules and Romanian wording for the app. Keep this file free of imports: tests load it in Node.
// The backend enforces anonymity (brief §8); these helpers only decide what the screens say.

export type PollKind = 'destination' | 'dates' | 'stay' | 'activity' | 'other';
export type PollStatus = 'open' | 'closed';

export const POLL_KINDS: readonly { kind: PollKind; label: string }[] = [
  { kind: 'destination', label: 'Destinație' },
  { kind: 'dates', label: 'Date' },
  { kind: 'stay', label: 'Cazare' },
  { kind: 'activity', label: 'Activitate' },
  { kind: 'other', label: 'Altceva' },
];

export function kindLabel(kind: PollKind): string {
  return POLL_KINDS.find(item => item.kind === kind)?.label ?? 'Altceva';
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const DEADLINE_PRESETS = [
  { id: 'demo', label: '2 minute (demo)', ms: 2 * MINUTE },
  { id: 'hour', label: '1 oră', ms: HOUR },
  { id: 'day', label: '1 zi', ms: DAY },
  { id: 'days3', label: '3 zile', ms: 3 * DAY },
] as const;
export type DeadlinePresetId = (typeof DEADLINE_PRESETS)[number]['id'];

/** The deadline to send for a preset: an ISO 8601 time in UTC ("…Z"). */
export function deadlineFromPreset(id: DeadlinePresetId, nowMs: number): string {
  const preset = DEADLINE_PRESETS.find(item => item.id === id) ?? DEADLINE_PRESETS[2];
  return new Date(nowMs + preset.ms).toISOString();
}

export const MAX_NEW_POLL_OPTIONS = 10;
export const MIN_ANONYMOUS_MEMBERS = 3;

/** Brief §8: with fewer than 3 people, anonymity makes no sense (the server refuses it too). */
export function canBeAnonymous(memberCount: number): boolean {
  return memberCount >= MIN_ANONYMOUS_MEMBERS;
}

/** "20 de zile", "3 zile": Romanian adds "de" after 20–99 and round hundreds. */
function withDe(count: number, noun: string): string {
  const lastTwo = count % 100;
  return count !== 0 && (lastTwo === 0 || lastTwo >= 20) ? `${count} de ${noun}` : `${count} ${noun}`;
}

/** Romanian duration for "se închide în …": "2 min", "3 h", "1 zi", "2 zile".
 * The same rules as time_left_text in the backend (backend/app/poll_rules.py). */
export function timeLeftText(ms: number): string {
  if (ms < MINUTE) return 'mai puțin de un minut';
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(ms / HOUR);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(ms / DAY);
  return days === 1 ? '1 zi' : withDe(days, 'zile');
}

/** "se închide în 2 h", or "se închide acum" once the deadline has passed. */
export function closesInText(deadlineIso: string, nowMs: number): string {
  const left = Date.parse(deadlineIso) - nowMs;
  return left > 0 ? `se închide în ${timeLeftText(left)}` : 'se închide acum';
}

/** Live countdown: "1:05" under an hour, "3 h 05 min" under a day, then "2 zile 3 h". */
export function countdownText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 3600) return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')} min`;
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  return `${days === 1 ? '1 zi' : withDe(days, 'zile')}${hours ? ` ${hours} h` : ''}`;
}

/** Body of a reminder notification; the same text as the backend's push. */
export function reminderBody(question: string, deadlineIso: string, nowMs: number): string {
  return `„${question}” ${closesInText(deadlineIso, nowMs)}.`;
}

/** Notice for a poll someone just started (live event poll_created). */
export function newPollNotice(question: unknown): string {
  const text = typeof question === 'string' ? question.trim() : '';
  return text ? `Vot nou: „${text}”` : 'A apărut un vot nou.';
}

/** What the group may see of the results (the server already sends only that):
 * - 'live': a public poll that is open: totals and names as votes come in;
 * - 'hidden': an anonymous poll that is open: only how many voted;
 * - 'final': a closed poll: totals, plus names if it was public. */
export type ResultsMode = 'live' | 'hidden' | 'final';

export function resultsMode(poll: { is_anonymous: boolean; status: PollStatus }): ResultsMode {
  if (poll.status === 'closed') return 'final';
  return poll.is_anonymous ? 'hidden' : 'live';
}

export function showsVoterNames(poll: { is_anonymous: boolean }): boolean {
  return !poll.is_anonymous;
}

/** "3/4 au votat", "1/4 a votat". */
export function votedCountText(voted: number, members: number): string {
  return `${voted}/${members} ${voted === 1 ? 'a' : 'au'} votat`;
}

/** "3/4 au votat · 1 n-a votat încă". Non-voters are only ever a number (brief §8). */
export function votedSummary(voted: number, members: number, closed: boolean): string {
  const votedText = votedCountText(voted, members);
  const missing = Math.max(members - voted, 0);
  if (missing === 0) return votedText;
  const missingText = `${missing} ${missing === 1 ? 'n-a' : 'n-au'} votat${closed ? '' : ' încă'}`;
  return `${votedText} · ${missingText}`;
}

/** "Niciun vot deschis", "1 vot deschis", "3 voturi deschise", "20 de voturi deschise". */
export function openPollsText(count: number): string {
  if (count === 0) return 'Niciun vot deschis';
  if (count === 1) return '1 vot deschis';
  return withDe(count, 'voturi deschise');
}

/** "Ai un vot de dat.", "Ai 2 voturi de dat.", or '' when you've voted everywhere. */
export function votesToCastText(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? 'Ai un vot de dat.' : `Ai ${withDe(count, 'voturi')} de dat.`;
}

type PollSummary = { status: PollStatus; deadline: string };

/** The deadline of the open poll that closes first, or null. */
export function nearestOpenDeadline(polls: readonly PollSummary[]): string | null {
  let nearest: string | null = null;
  for (const poll of polls) {
    if (poll.status === 'open' && (nearest === null || Date.parse(poll.deadline) < Date.parse(nearest))) {
      nearest = poll.deadline;
    }
  }
  return nearest;
}

/** How often to refetch without a live connection: soon after a deadline passes (the server closes
 * the poll within seconds), slowly while polls are open, never when all are closed. */
export function refetchDelay(polls: readonly PollSummary[], nowMs: number): number | false {
  const open = polls.filter(poll => poll.status === 'open');
  if (open.length === 0) return false;
  return open.some(poll => Date.parse(poll.deadline) <= nowMs) ? 3_000 : 30_000;
}

type ClosedPoll = {
  winning_option_id: number | null;
  voted_count: number;
  options: readonly { id: number; label: string }[];
};

/** "A câștigat: Da", "Egalitate, niciun câștigător" or "Nimeni n-a votat, niciun câștigător". */
export function outcomeText(poll: ClosedPoll): string {
  const winner = poll.options.find(option => option.id === poll.winning_option_id);
  if (winner) return `A câștigat: ${winner.label}`;
  return poll.voted_count === 0 ? 'Nimeni n-a votat, niciun câștigător' : 'Egalitate, niciun câștigător';
}

/** Option labels are compared like on the server: ignoring case and extra spaces. */
export function labelKey(label: string): string {
  return label.trim().split(/\s+/).join(' ').toLowerCase();
}

/** What's wrong with a new poll, in Romanian, or null. Blank option rows are ignored. */
export function newPollProblem(question: string, labels: readonly string[]): string | null {
  if (!question.trim()) return 'Scrie întrebarea.';
  const filled = labels.map(label => label.trim()).filter(Boolean);
  if (filled.length < 2) return 'Adaugă cel puțin două variante.';
  if (new Set(filled.map(labelKey)).size !== filled.length) return 'Variantele trebuie să fie diferite.';
  return null;
}

/** "120 lei", "120,50 lei" (Romanian decimal comma). */
export function priceText(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace('.', ',');
  return `${text} lei`;
}

/** Bar width for an option: its share of the votes cast, 0–100. */
export function sharePercent(votes: number, voted: number): number {
  return voted > 0 ? Math.round((votes / voted) * 100) : 0;
}

/** The vote button: "Votează" for a first vote, "Schimbă votul" for a different option,
 * null when there is nothing to send (no choice yet, or the same option as your vote). */
export function voteButtonTitle(myOptionId: number | null, choice: number | null): string | null {
  if (choice === null || choice === myOptionId) return null;
  return myOptionId === null ? 'Votează' : 'Schimbă votul';
}

/** What the poll screen says about the automatic reminders (sent only to people who haven't voted). */
export function remindersText(sent: number): string {
  if (sent <= 0) return 'Cine n-a votat primește 3 remindere de la aplicație.';
  return `${sent} din 3 remindere trimise celor care n-au votat.`;
}

/** The EAS project id from app.json (`expo.extra.eas.projectId`, written by `eas init`), or null.
 * Without it there is no Expo push token: reminders then arrive only over the live connection. */
export function easProjectId(expoConfig: unknown): string | null {
  const extra = (expoConfig as { extra?: { eas?: { projectId?: unknown } } } | null | undefined)?.extra;
  const id = extra?.eas?.projectId;
  return typeof id === 'string' && id.trim() !== '' ? id.trim() : null;
}
