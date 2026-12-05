import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pollChipLabel, sinceLabel, tomorrowChipLabel } from '../src/features/digest/digestText.ts';

const NOW = Date.UTC(2026, 11, 18, 12, 0);
const ago = minutes => new Date(NOW - minutes * 60_000).toISOString();

test('sinceLabel says how long you were away', () => {
  assert.equal(sinceLabel(ago(1), NOW), 'since your last visit, just now');
  assert.equal(sinceLabel(ago(1.5), NOW), 'since your last visit, just now');
  assert.equal(sinceLabel(ago(5), NOW), 'since your last visit, 5 minutes ago');
  assert.equal(sinceLabel(ago(25), NOW), 'since your last visit, 25 minutes ago');
  assert.equal(sinceLabel(ago(60), NOW), 'since your last visit, 1 hour ago');
  assert.equal(sinceLabel(ago(3 * 60 + 10), NOW), 'since your last visit, 3 hours ago');
  assert.equal(sinceLabel(ago(23 * 60), NOW), 'since your last visit, 23 hours ago');
  assert.equal(sinceLabel(ago(24 * 60), NOW), 'since your last visit, 1 day ago');
  assert.equal(sinceLabel(ago(3 * 24 * 60 + 5), NOW), 'since your last visit, 3 days ago');
  assert.equal(sinceLabel(ago(45 * 24 * 60), NOW), 'since your last visit, on 3 Nov');
  assert.equal(sinceLabel('not a date', NOW), 'since your last visit');
});

test('pollChipLabel keeps chips short', () => {
  assert.equal(pollChipLabel('Where shall we eat?'), 'Vote: Where shall we eat?');
  const long = pollChipLabel('Shall we go to the Museum of Art History or the Albertina on Saturday morning?');
  assert.ok(long.endsWith('…'));
  assert.ok(long.length <= 'Vote: '.length + 40);
});

test('tomorrowChipLabel names the first thing tomorrow', () => {
  const item = (title, start_time = null) => ({ title, start_time, place_name: null });
  assert.equal(tomorrowChipLabel({ day: '2026-12-19', items: [item('Christmas market', '10:00')] }), 'Tomorrow: Christmas market, 10:00');
  assert.equal(
    tomorrowChipLabel({ day: '2026-12-19', items: [item('Christmas market'), item('Dinner', '19:00'), item('Opera')] }),
    'Tomorrow: Christmas market (+2)',
  );
  assert.equal(tomorrowChipLabel({ day: '2026-12-19', items: [] }), null);
});
