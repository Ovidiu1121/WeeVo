import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReaction,
  arrangeFeed,
  budgetFit,
  categoryLabel,
  clipsLabel,
  confidenceLabel,
  formatLei,
  needsConfirmation,
  nextReaction,
  pollFromClip,
  priceLabel,
  priceTag,
  aiExtracted,
} from '../src/features/feed/feedLogic.ts';

test('prices are shown in RON, or not at all', () => {
  assert.equal(priceLabel(null), null);
  assert.equal(priceLabel(30), '~30 RON / person');
  assert.equal(priceLabel(1200), '~1,200 RON / person');
  assert.equal(priceTag(null), null);
  assert.equal(priceTag(60), '~60 RON');
  assert.equal(aiExtracted(null), false);
  assert.equal(aiExtracted(0.4), true);
  assert.equal(aiExtracted(1), false);
  assert.equal(formatLei(22.5), '22.5');
  assert.equal(formatLei(49.75), '49.75');
  assert.equal(formatLei(1234567), '1,234,567');
});

test('confidence: none yet, confirmed, sure, unsure', () => {
  assert.equal(confidenceLabel(null), null);
  assert.equal(confidenceLabel(1), 'Confirmed by the group');
  assert.equal(confidenceLabel(0.7), 'AI estimate · 70% sure');
  assert.equal(confidenceLabel(0.3), 'AI estimate · unsure (30%)');
});

test('only the group’s own unsure clips ask for confirmation', () => {
  assert.equal(needsConfirmation({ confidence: 0.3, trip_id: 5 }, 5), true);
  assert.equal(needsConfirmation({ confidence: 0.59, trip_id: 5 }, 5), true);
  assert.equal(needsConfirmation({ confidence: 0.6, trip_id: 5 }, 5), false);
  assert.equal(needsConfirmation({ confidence: null, trip_id: 5 }, 5), false); // still analysing
  assert.equal(needsConfirmation({ confidence: 0.3, trip_id: null }, 5), false); // collective feed
  assert.equal(needsConfirmation({ confidence: 0.3, trip_id: 6 }, 5), false);
});

test('the budget comparison uses only the rounded group range', () => {
  assert.equal(budgetFit(null, 800), null);
  assert.equal(budgetFit(30, null), null);
  assert.equal(budgetFit(40, 800), 'About 5% of the group budget.');
  assert.equal(budgetFit(1, 5000), 'About 1% of the group budget.');
  assert.equal(budgetFit(900, 800), 'Over the group budget.');
});

test('reactions: optimistic totals, tapping again removes yours', () => {
  const item = { likes: 2, dislikes: 1, my_reaction: 0 };
  assert.deepEqual(applyReaction(item, 1), { likes: 3, dislikes: 1, my_reaction: 1 });
  assert.deepEqual(applyReaction({ likes: 3, dislikes: 1, my_reaction: 1 }, -1), { likes: 2, dislikes: 2, my_reaction: -1 });
  assert.deepEqual(applyReaction({ likes: 3, dislikes: 1, my_reaction: 1 }, 0), { likes: 2, dislikes: 1, my_reaction: 0 });
  assert.equal(nextReaction(1, 1), 0);
  assert.equal(nextReaction(-1, 1), 1);
  assert.equal(nextReaction(0, -1), -1);
});

test('a poll from a clip: yes/no, anonymous from 3 members, deadline in a day', () => {
  const now = new Date('2026-12-06T10:00:00Z');
  const body = pollFromClip({ id: 7, place_name: 'Spittelberg', price_estimate: 25 }, 4, now);
  assert.deepEqual(body, {
    question: 'Shall we go to Spittelberg?',
    kind: 'activity',
    is_anonymous: true,
    deadline: '2026-12-07T10:00:00.000Z',
    options: [{ label: 'Yes', feed_item_id: 7, price_estimate: 25 }, { label: 'No' }],
  });
  const small = pollFromClip({ id: 7, place_name: 'Am Hof', price_estimate: null }, 2, now);
  assert.equal(small.is_anonymous, false);
  assert.deepEqual(small.options[0], { label: 'Yes', feed_item_id: 7 });
});

test('new clips never move the page under the viewer’s thumb', () => {
  assert.deepEqual(arrangeFeed([], [3, 2, 1], false), { order: [3, 2, 1], pending: 0 });
  assert.deepEqual(arrangeFeed([2, 1], [3, 2, 1], true), { order: [3, 2, 1], pending: 0 });
  assert.deepEqual(arrangeFeed([2, 1], [4, 3, 2, 1], false), { order: [2, 1], pending: 2 });
  assert.deepEqual(arrangeFeed([2, 1], [2], false), { order: [2], pending: 0 }); // a clip disappeared
});

test('English labels', () => {
  assert.equal(clipsLabel(1), '1 clip');
  assert.equal(clipsLabel(3), '3 clips');
  assert.equal(clipsLabel(20), '20 clips');
  assert.equal(clipsLabel(0), '0 clips');
  assert.equal(categoryLabel('food'), 'Food');
  assert.equal(categoryLabel('other'), null);
  assert.equal(categoryLabel(null), null);
});
