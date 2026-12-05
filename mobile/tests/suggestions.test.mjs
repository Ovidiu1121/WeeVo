import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canMakePoll,
  groupThousands,
  notReadyText,
  pollDraft,
  priceLabel,
  toggleSelection,
} from '../src/features/suggestions/suggestionText.ts';

const suggestion = (id, category, title = id, price = 100) => ({
  id, title, category, price_estimate_ron: price, price_note: 'estimare', description: 'd', place_name: null, confidence: 0.6,
});

test('prices read like Romanian estimates per person', () => {
  assert.equal(priceLabel(450), '~450 lei/persoană');
  assert.equal(priceLabel(1250), '~1.250 lei/persoană');
  assert.equal(groupThousands(1234567), '1.234.567');
  assert.equal(groupThousands(999), '999');
});

test('not ready text counts the budgets set so far', () => {
  assert.equal(notReadyText(2, 4), 'Apar după ce cel puțin 3 oameni își setează bugetul (2/4 până acum).');
});

test('selection toggles and stops at four', () => {
  let ids = [];
  for (const id of ['a', 'b', 'c', 'd', 'e']) ids = toggleSelection(ids, id);
  assert.deepEqual(ids, ['a', 'b', 'c', 'd']);
  assert.deepEqual(toggleSelection(ids, 'b'), ['a', 'c', 'd']);
  assert.deepEqual([1, 2, 3, 4, 5].map(canMakePoll), [false, true, true, true, false]);
});

test('poll draft: question and kind follow the category, anonymous from 3 members, deadline in a day', () => {
  const now = new Date('2026-12-05T18:00:00Z');
  const stays = pollDraft([suggestion('a', 'stay', 'Hostel', 450), suggestion('b', 'stay', 'Hotel', 675)], 4, now);
  assert.deepEqual(stays, {
    question: 'Unde ne cazăm?',
    kind: 'stay',
    is_anonymous: true,
    deadline: '2026-12-06T18:00:00.000Z',
    options: [{ label: 'Hostel', price_estimate: 450 }, { label: 'Hotel', price_estimate: 675 }],
  });
  const activities = pollDraft([suggestion('a', 'activity'), suggestion('b', 'activity')], 2, now);
  assert.equal(activities.question, 'Ce facem?');
  assert.equal(activities.kind, 'activity');
  assert.equal(activities.is_anonymous, false);
  const food = pollDraft([suggestion('a', 'food'), suggestion('b', 'food')], 3, now);
  assert.deepEqual([food.question, food.kind], ['Unde mâncăm?', 'other']);
  const mixed = pollDraft([suggestion('a', 'food'), suggestion('b', 'stay')], 3, now);
  assert.deepEqual([mixed.question, mixed.kind], ['Ce alegem?', 'other']);
  assert.equal(pollDraft([suggestion('a', 'food', 'x'.repeat(200))], 3, now).options[0].label.length, 120);
});
