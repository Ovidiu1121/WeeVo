// Poll rules and English wording for the app. Keep this file free of imports: tests load it in Node.
// The backend enforces anonymity (brief §8); these helpers only decide what the screens say.

export type PollKind = 'destination' | 'dates' | 'stay' | 'activity' | 'other';
export type PollStatus = 'open' | 'closed';

export const POLL_KINDS: readonly { kind: PollKind; label: string }[] = [
  { kind: 'destination', label: 'Destination' },
  { kind: 'dates', label: 'Dates' },
  { kind: 'stay', label: 'Stay' },
  { kind: 'activity', label: 'Activity' },
  { kind: 'other', label: 'Other' },
];

export function kindLabel(kind: PollKind): string {
  return POLL_KINDS.find(item => item.kind === kind)?.label ?? 'Other';
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const DEADLINE_PRESETS = [
  { id: 'demo', label: '2 minutes (demo)', ms: 2 * MINUTE },
  { id: 'hour', label: '1 hour', ms: HOUR },
  { id: 'day', label: '1 day', ms: DAY },
  { id: 'days3', label: '3 days', ms: 3 * DAY },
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

/** "1 day", "3 days". */
function plural(count: number, noun: string): string {
  return count === 1 ? `1 ${noun}` : `${count} ${noun}s`;
}

/** English duration for "closes in …": "2 min", "3 h", "1 day", "2 days".
 * The same rules as time_left_text in the backend (backend/app/poll_rules.py). */
export function timeLeftText(ms: number): string {
  if (ms < MINUTE) return 'less than a minute';
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(ms / HOUR);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(ms / DAY);
  return plural(days, 'day');
}

/** "closes in 2 h", or "closes now" once the deadline has passed. */
export function closesInText(deadlineIso: string, nowMs: number): string {
  const left = Date.parse(deadlineIso) - nowMs;
  return left > 0 ? `closes in ${timeLeftText(left)}` : 'closes now';
}

/** Live countdown: "1:05" under an hour, "3 h 05 min" under a day, then "2 days 3 h". */
export function countdownText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 3600) return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')} min`;
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  return `${plural(days, 'day')}${hours ? ` ${hours} h` : ''}`;
}

/** Body of a reminder notification; the same text as the backend's push. */
export function reminderBody(question: string, deadlineIso: string, nowMs: number): string {
  return `"${question}" ${closesInText(deadlineIso, nowMs)}.`;
}

/** Notice for a poll someone just started (live event poll_created). */
export function newPollNotice(question: unknown): string {
  const text = typeof question === 'string' ? question.trim() : '';
  return text ? `New poll: "${text}"` : 'A new poll was started.';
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

/** "3/4 voted", "1/4 voted". */
export function votedCountText(voted: number, members: number): string {
  return `${voted}/${members} voted`;
}

/** "3/4 voted · 1 not voted yet". Non-voters are only ever a number (brief §8). */
export function votedSummary(voted: number, members: number, closed: boolean): string {
  const votedText = votedCountText(voted, members);
  const missing = Math.max(members - voted, 0);
  if (missing === 0) return votedText;
  const missingText = `${missing} not voted${closed ? '' : ' yet'}`;
  return `${votedText} · ${missingText}`;
}

/** "No open polls", "1 open poll", "3 open polls". */
export function openPollsText(count: number): string {
  if (count === 0) return 'No open polls';
  if (count === 1) return '1 open poll';
  return `${count} open polls`;
}

/** "You have a vote to cast.", "You have 2 votes to cast.", or '' when you've voted everywhere. */
export function votesToCastText(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? 'You have a vote to cast.' : `You have ${count} votes to cast.`;
}

/** The open poll created last (the newest), or undefined. Ties go to the higher id. */
export function newestOpenPoll<T extends { id: number; status: PollStatus; created_at: string }>(polls: readonly T[]): T | undefined {
  let newest: T | undefined;
  for (const poll of polls) {
    if (poll.status !== 'open') continue;
    if (newest === undefined) { newest = poll; continue; }
    const diff = Date.parse(poll.created_at) - Date.parse(newest.created_at);
    if (diff > 0 || (diff === 0 && poll.id > newest.id)) newest = poll;
  }
  return newest;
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

/** "Winner: Yes", "Tie, no winner" or "Nobody voted, no winner". */
export function outcomeText(poll: ClosedPoll): string {
  const winner = poll.options.find(option => option.id === poll.winning_option_id);
  if (winner) return `Winner: ${winner.label}`;
  return poll.voted_count === 0 ? 'Nobody voted, no winner' : 'Tie, no winner';
}

/** Option labels are compared like on the server: ignoring case and extra spaces. */
export function labelKey(label: string): string {
  return label.trim().split(/\s+/).join(' ').toLowerCase();
}

/** What's wrong with a new poll, or null. Blank option rows are ignored. */
export function newPollProblem(question: string, labels: readonly string[]): string | null {
  if (!question.trim()) return 'Enter a question.';
  const filled = labels.map(label => label.trim()).filter(Boolean);
  if (filled.length < 2) return 'Add at least two options.';
  if (new Set(filled.map(labelKey)).size !== filled.length) return 'The options must be different.';
  return null;
}

/** "120 lei", "120.50 lei". */
export function priceText(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return `${text} RON`;
}

/** Bar width for an option: its share of the votes cast, 0–100. */
export function sharePercent(votes: number, voted: number): number {
  return voted > 0 ? Math.round((votes / voted) * 100) : 0;
}

/** The vote button: "Vote" for a first vote, "Change vote" for a different option,
 * null when there is nothing to send (no choice yet, or the same option as your vote). */
export function voteButtonTitle(myOptionId: number | null, choice: number | null): string | null {
  if (choice === null || choice === myOptionId) return null;
  return myOptionId === null ? 'Vote' : 'Change vote';
}

/** What the poll screen says about the automatic reminders (sent only to people who haven't voted). */
export function remindersText(sent: number): string {
  if (sent <= 0) return "Anyone who hasn't voted gets 3 reminders from the app.";
  return `${sent} of 3 reminders sent to people who haven't voted.`;
}

/** The EAS project id from app.json (`expo.extra.eas.projectId`, written by `eas init`), or null.
 * Without it there is no Expo push token: reminders then arrive only over the live connection. */
export function easProjectId(expoConfig: unknown): string | null {
  const extra = (expoConfig as { extra?: { eas?: { projectId?: unknown } } } | null | undefined)?.extra;
  const id = extra?.eas?.projectId;
  return typeof id === 'string' && id.trim() !== '' ? id.trim() : null;
}

/** The bell panel of an open poll: who is still missing, as a number only (brief §8).
 * "2 people haven't voted yet — we'll remind them for you"; after the 3rd reminder nothing more is sent. */
export function waitingText(notVoted: number, remindersSent: number): string {
  if (notVoted <= 0) return 'Everyone has voted';
  const who = notVoted === 1 ? "1 person hasn't" : `${notVoted} people haven't`;
  return remindersSent >= 3
    ? `${who} voted yet — all 3 reminders have been sent`
    : `${who} voted yet — we'll remind them for you`;
}

/** The rule for people who don't vote, as this app applies it (shown on every open poll). */
export const NON_VOTER_RULE = "If you don't vote after 3 reminders, you're left out: only the votes cast count.";

/** "~90 lei" for the poll card when its options share one price estimate; null otherwise. */
export function pollPriceText(options: readonly { price_estimate: number | null }[]): string | null {
  const prices = new Set(options.map(option => option.price_estimate).filter((price): price is number => price !== null));
  if (prices.size !== 1) return null;
  return `~${priceText([...prices][0])}`;
}
