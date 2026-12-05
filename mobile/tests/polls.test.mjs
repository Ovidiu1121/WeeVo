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
    ['2 minute (demo)', '1 oră', '1 zi', '3 zile'],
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

test('kinds have Romanian labels', () => {
  assert.equal(kindLabel('destination'), 'Destinație');
  assert.equal(kindLabel('stay'), 'Cazare');
  assert.equal(kindLabel('activity'), 'Activitate');
});

test('time left reads like the backend reminder text', () => {
  assert.equal(timeLeftText(30_000), 'mai puțin de un minut');
  assert.equal(timeLeftText(5 * MIN), '5 min');
  assert.equal(timeLeftText(3 * 60 * MIN), '3 h');
  assert.equal(timeLeftText(24 * 60 * MIN), '1 zi');
  assert.equal(timeLeftText(2 * 24 * 60 * MIN), '2 zile');
  assert.equal(timeLeftText(20 * 24 * 60 * MIN), '20 de zile');
  assert.equal(closesInText('2026-12-05T18:05:00Z', NOW), 'se închide în 5 min');
  assert.equal(closesInText('2026-12-05T17:59:00Z', NOW), 'se închide acum');
  // Same body as the server's push (backend/app/poll_rules.py reminder_text).
  assert.equal(reminderBody('Mergem la Prater?', '2026-12-05T18:05:00Z', NOW), '„Mergem la Prater?” se închide în 5 min.');
});

test('a new poll is announced with its question when the event carries it', () => {
  assert.equal(newPollNotice('Muzeul Albertina, da sau nu?'), 'Vot nou: „Muzeul Albertina, da sau nu?”');
  assert.equal(newPollNotice('  '), 'A apărut un vot nou.');
  assert.equal(newPollNotice(undefined), 'A apărut un vot nou.');
});

test('the countdown ticks in seconds under an hour', () => {
  assert.equal(countdownText(65_000), '1:05');
  assert.equal(countdownText(0), '0:00');
  assert.equal(countdownText(-5_000), '0:00');
  assert.equal(countdownText((3 * 60 + 5) * MIN), '3 h 05 min');
  assert.equal(countdownText((24 + 3) * 60 * MIN), '1 zi 3 h');
  assert.equal(countdownText(2 * 24 * 60 * MIN), '2 zile');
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
  assert.equal(votedCountText(1, 4), '1/4 a votat');
  assert.equal(votedSummary(3, 4, false), '3/4 au votat · 1 n-a votat încă');
  assert.equal(votedSummary(2, 4, false), '2/4 au votat · 2 n-au votat încă');
  assert.equal(votedSummary(3, 4, true), '3/4 au votat · 1 n-a votat');
  assert.equal(votedSummary(4, 4, false), '4/4 au votat');
});

test('the trip card counts open polls and votes still to cast', () => {
  assert.equal(openPollsText(0), 'Niciun vot deschis');
  assert.equal(openPollsText(1), '1 vot deschis');
  assert.equal(openPollsText(3), '3 voturi deschise');
  assert.equal(openPollsText(20), '20 de voturi deschise');
  assert.equal(votesToCastText(0), '');
  assert.equal(votesToCastText(1), 'Ai un vot de dat.');
  assert.equal(votesToCastText(2), 'Ai 2 voturi de dat.');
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
    { id: 1, label: 'Da' },
    { id: 2, label: 'Nu' },
  ];
  assert.equal(outcomeText({ winning_option_id: 1, voted_count: 3, options }), 'A câștigat: Da');
  assert.equal(outcomeText({ winning_option_id: null, voted_count: 2, options }), 'Egalitate, niciun câștigător');
  assert.equal(outcomeText({ winning_option_id: null, voted_count: 0, options }), 'Nimeni n-a votat, niciun câștigător');
});

test('the vote button says what will happen', () => {
  assert.equal(voteButtonTitle(null, null), null);
  assert.equal(voteButtonTitle(null, 5), 'Votează');
  assert.equal(voteButtonTitle(5, 5), null);
  assert.equal(voteButtonTitle(5, 6), 'Schimbă votul');
});

test('reminder status', () => {
  assert.equal(remindersText(0), 'Cine n-a votat primește 3 remindere de la aplicație.');
  assert.equal(remindersText(2), '2 din 3 remindere trimise celor care n-au votat.');
});

test('a new poll needs a question and two different options', () => {
  assert.equal(newPollProblem(' ', ['Da', 'Nu']), 'Scrie întrebarea.');
  assert.equal(newPollProblem('Mergem?', ['Da', ' ']), 'Adaugă cel puțin două variante.');
  assert.equal(newPollProblem('Mergem?', ['Da', ' da ']), 'Variantele trebuie să fie diferite.');
  assert.equal(newPollProblem('Mergem?', ['Da', 'Nu', '']), null);
  assert.equal(labelKey('  Muzeul   ALBERTINA '), 'muzeul albertina');
});

test('prices and result bars', () => {
  assert.equal(priceText(120), '120 lei');
  assert.equal(priceText(120.5), '120,50 lei');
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
