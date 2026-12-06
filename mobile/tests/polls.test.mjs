import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canBeAnonymous,
  closesInText,
  countdownText,
  DEADLINE_PRESETS,
  easProjectId,
  deadlineFromPreset,
  kindLabel,
  labelKey,
  nearestOpenDeadline,
  newestOpenPoll,
  newPollNotice,
  newPollProblem,
  openPollsText,
  outcomeText,
  priceText,
  refetchDelay,
  reminderBody,
  remindersText,
  resultsMode,
  sharePercent,
  showsVoterNames,
  timeLeftText,
  voteButtonTitle,
  votedCountText,
  votedSummary,
  votesToCastText,
} from '../src/features/polls/rules.ts';

const MIN = 60_000;
const NOW = Date.parse('2026-12-05T18:00:00Z');

test('deadline presets match the new-poll screen and produce UTC ISO times', () => {
  assert.deepEqual(
    DEADLINE_PRESETS.map(preset => preset.label),
    ['2 minutes (demo)', '1 hour', '1 day', '3 days'],
  );
  assert.equal(deadlineFromPreset('demo', NOW), '2026-12-05T18:02:00.000Z');
  assert.equal(deadlineFromPreset('hour', NOW), '2026-12-05T19:00:00.000Z');
  assert.equal(deadlineFromPreset('day', NOW), '2026-12-06T18:00:00.000Z');
  assert.equal(deadlineFromPreset('days3', NOW), '2026-12-08T18:00:00.000Z');
});

test('anonymous polls need at least 3 members (brief §8)', () => {
  assert.equal(canBeAnonymous(2), false);
  assert.equal(canBeAnonymous(3), true);
  assert.equal(canBeAnonymous(10), true);
});

test('kinds have English labels', () => {
  assert.equal(kindLabel('destination'), 'Destination');
  assert.equal(kindLabel('stay'), 'Stay');
  assert.equal(kindLabel('activity'), 'Activity');
});

test('time left reads like the backend reminder text', () => {
  assert.equal(timeLeftText(30_000), 'less than a minute');
  assert.equal(timeLeftText(5 * MIN), '5 min');
  assert.equal(timeLeftText(3 * 60 * MIN), '3 h');
  assert.equal(timeLeftText(24 * 60 * MIN), '1 day');
  assert.equal(timeLeftText(2 * 24 * 60 * MIN), '2 days');
  assert.equal(timeLeftText(20 * 24 * 60 * MIN), '20 days');
  assert.equal(closesInText('2026-12-05T18:05:00Z', NOW), 'closes in 5 min');
  assert.equal(closesInText('2026-12-05T17:59:00Z', NOW), 'closes now');
  // Same body as the server's push (backend/app/poll_rules.py reminder_text).
  assert.equal(reminderBody('Shall we go to the Prater?', '2026-12-05T18:05:00Z', NOW), '"Shall we go to the Prater?" closes in 5 min.');
});

test('a new poll is announced with its question when the event carries it', () => {
  assert.equal(newPollNotice('Albertina Museum, yes or no?'), 'New poll: "Albertina Museum, yes or no?"');
  assert.equal(newPollNotice('  '), 'A new poll was started.');
  assert.equal(newPollNotice(undefined), 'A new poll was started.');
});

test('the countdown ticks in seconds under an hour', () => {
  assert.equal(countdownText(65_000), '1:05');
  assert.equal(countdownText(0), '0:00');
  assert.equal(countdownText(-5_000), '0:00');
  assert.equal(countdownText((3 * 60 + 5) * MIN), '3 h 05 min');
  assert.equal(countdownText((24 + 3) * 60 * MIN), '1 day 3 h');
  assert.equal(countdownText(2 * 24 * 60 * MIN), '2 days');
});

test('what the group may see follows the anonymity rules', () => {
  assert.equal(resultsMode({ is_anonymous: true, status: 'open' }), 'hidden');
  assert.equal(resultsMode({ is_anonymous: true, status: 'closed' }), 'final');
  assert.equal(resultsMode({ is_anonymous: false, status: 'open' }), 'live');
  assert.equal(resultsMode({ is_anonymous: false, status: 'closed' }), 'final');
  assert.equal(showsVoterNames({ is_anonymous: true }), false);
  assert.equal(showsVoterNames({ is_anonymous: false }), true);
});

test('non-voters are only ever a number', () => {
  assert.equal(votedCountText(1, 4), '1/4 voted');
  assert.equal(votedSummary(3, 4, false), '3/4 voted · 1 not voted yet');
  assert.equal(votedSummary(2, 4, false), '2/4 voted · 2 not voted yet');
  assert.equal(votedSummary(3, 4, true), '3/4 voted · 1 not voted');
  assert.equal(votedSummary(4, 4, false), '4/4 voted');
});

test('the trip card counts open polls and votes still to cast', () => {
  assert.equal(openPollsText(0), 'No open polls');
  assert.equal(openPollsText(1), '1 open poll');
  assert.equal(openPollsText(3), '3 open polls');
  assert.equal(openPollsText(20), '20 open polls');
  assert.equal(votesToCastText(0), '');
  assert.equal(votesToCastText(1), 'You have a vote to cast.');
  assert.equal(votesToCastText(2), 'You have 2 votes to cast.');
});

test('the nearest deadline is among open polls only', () => {
  const polls = [
    { status: 'closed', deadline: '2026-12-05T18:01:00Z' },
    { status: 'open', deadline: '2026-12-06T10:00:00Z' },
    { status: 'open', deadline: '2026-12-05T20:00:00Z' },
  ];
  assert.equal(nearestOpenDeadline(polls), '2026-12-05T20:00:00Z');
  assert.equal(nearestOpenDeadline([polls[0]]), null);
});

test('without a live connection, polls refetch soon after a deadline and never when all are closed', () => {
  assert.equal(refetchDelay([], NOW), false);
  assert.equal(refetchDelay([{ status: 'closed', deadline: '2026-12-05T17:00:00Z' }], NOW), false);
  assert.equal(refetchDelay([{ status: 'open', deadline: '2026-12-05T19:00:00Z' }], NOW), 30_000);
  assert.equal(refetchDelay([{ status: 'open', deadline: '2026-12-05T17:59:59Z' }], NOW), 3_000);
});

test('a closed poll shows the winner, a tie, or nobody voted', () => {
  const options = [
    { id: 1, label: 'Yes' },
    { id: 2, label: 'No' },
  ];
  assert.equal(outcomeText({ winning_option_id: 1, voted_count: 3, options }), 'Winner: Yes');
  assert.equal(outcomeText({ winning_option_id: null, voted_count: 2, options }), 'Tie, no winner');
  assert.equal(outcomeText({ winning_option_id: null, voted_count: 0, options }), 'Nobody voted, no winner');
});

test('the vote button says what will happen', () => {
  assert.equal(voteButtonTitle(null, null), null);
  assert.equal(voteButtonTitle(null, 5), 'Vote');
  assert.equal(voteButtonTitle(5, 5), null);
  assert.equal(voteButtonTitle(5, 6), 'Change vote');
});

test('reminder status', () => {
  assert.equal(remindersText(0), "Anyone who hasn't voted gets 3 reminders from the app.");
  assert.equal(remindersText(2), "2 of 3 reminders sent to people who haven't voted.");
});

test('a new poll needs a question and two different options', () => {
  assert.equal(newPollProblem(' ', ['Da', 'Nu']), 'Enter a question.');
  assert.equal(newPollProblem('Shall we go?', ['Yes', ' ']), 'Add at least two options.');
  assert.equal(newPollProblem('Shall we go?', ['Yes', ' yes ']), 'The options must be different.');
  assert.equal(newPollProblem('Shall we go?', ['Yes', 'No', '']), null);
  assert.equal(labelKey('  Albertina   MUSEUM '), 'albertina museum');
});

test('prices and result bars', () => {
  assert.equal(priceText(120), '120 RON');
  assert.equal(priceText(120.5), '120.50 RON');
  assert.equal(sharePercent(2, 3), 67);
  assert.equal(sharePercent(0, 0), 0);
});

test('the EAS project id comes from app.json extra.eas.projectId, when eas init wrote one', () => {
  assert.equal(easProjectId({ extra: { eas: { projectId: ' 1234-abcd ' } } }), '1234-abcd');
  assert.equal(easProjectId({ extra: { eas: {} } }), null);
  assert.equal(easProjectId({ extra: { eas: { projectId: '' } } }), null);
  assert.equal(easProjectId({}), null);
  assert.equal(easProjectId(null), null);
});

test('waitingText counts non-voters and the reminders', async () => {
  const { waitingText } = await import('../src/features/polls/rules.ts');
  assert.equal(waitingText(2, 0), "2 people haven't voted yet — we'll remind them for you");
  assert.equal(waitingText(1, 2), "1 person hasn't voted yet — we'll remind them for you");
  assert.equal(waitingText(1, 3), "1 person hasn't voted yet — all 3 reminders have been sent");
  assert.equal(waitingText(0, 1), 'Everyone has voted');
});

test('pollPriceText shows one shared price only', async () => {
  const { pollPriceText } = await import('../src/features/polls/rules.ts');
  assert.equal(pollPriceText([{ price_estimate: 90 }, { price_estimate: null }]), '~90 RON');
  assert.equal(pollPriceText([{ price_estimate: 90 }, { price_estimate: 90 }]), '~90 RON');
  assert.equal(pollPriceText([{ price_estimate: 90 }, { price_estimate: 120 }]), null);
  assert.equal(pollPriceText([{ price_estimate: null }]), null);
});

test('the home card shows the newest open poll', () => {
  const polls = [
    { id: 1, status: 'open', created_at: '2026-12-05T10:00:00Z' },
    { id: 2, status: 'closed', created_at: '2026-12-06T10:00:00Z' },
    { id: 3, status: 'open', created_at: '2026-12-05T12:00:00Z' },
    { id: 4, status: 'open', created_at: '2026-12-05T12:00:00Z' },
  ];
  assert.equal(newestOpenPoll(polls).id, 4);
  assert.equal(newestOpenPoll(polls.slice(0, 2)).id, 1);
  assert.equal(newestOpenPoll([polls[1]]), undefined);
});
