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
} from '../src/features/feed/feedLogic.ts';

test('prices are shown in lei, or as unknown', () => {
  assert.equal(priceLabel(null), 'Preț necunoscut');
  assert.equal(priceLabel(30), '~30 lei/persoană');
  assert.equal(priceLabel(1200), '~1.200 lei/persoană');
  assert.equal(formatLei(22.5), '22,5');
  assert.equal(formatLei(49.75), '49,75');
  assert.equal(formatLei(1234567), '1.234.567');
});

test('confidence: analysing, confirmed, sure, unsure', () => {
  assert.equal(confidenceLabel(null), 'AI-ul analizează clipul…');
  assert.equal(confidenceLabel(1), 'Confirmat de grup');
  assert.equal(confidenceLabel(0.7), 'Estimare AI · sigur 70%');
  assert.equal(confidenceLabel(0.3), 'Estimare AI · nesigur (30%)');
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
  assert.equal(budgetFit(40, 800), 'Cam 5% din bugetul grupului.');
  assert.equal(budgetFit(1, 5000), 'Cam 1% din bugetul grupului.');
  assert.equal(budgetFit(900, 800), 'Depășește bugetul grupului.');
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
    question: 'Mergem la Spittelberg?',
    kind: 'activity',
    is_anonymous: true,
    deadline: '2026-12-07T10:00:00.000Z',
    options: [{ label: 'Da', feed_item_id: 7, price_estimate: 25 }, { label: 'Nu' }],
  });
  const small = pollFromClip({ id: 7, place_name: 'Am Hof', price_estimate: null }, 2, now);
  assert.equal(small.is_anonymous, false);
  assert.deepEqual(small.options[0], { label: 'Da', feed_item_id: 7 });
});

test('new clips never move the page under the viewer’s thumb', () => {
  assert.deepEqual(arrangeFeed([], [3, 2, 1], false), { order: [3, 2, 1], pending: 0 });
  assert.deepEqual(arrangeFeed([2, 1], [3, 2, 1], true), { order: [3, 2, 1], pending: 0 });
  assert.deepEqual(arrangeFeed([2, 1], [4, 3, 2, 1], false), { order: [2, 1], pending: 2 });
  assert.deepEqual(arrangeFeed([2, 1], [2], false), { order: [2], pending: 0 }); // a clip disappeared
});

test('Romanian labels', () => {
  assert.equal(clipsLabel(1), '1 clip');
  assert.equal(clipsLabel(3), '3 clipuri');
  assert.equal(clipsLabel(20), '20 de clipuri');
  assert.equal(clipsLabel(0), '0 clipuri');
  assert.equal(categoryLabel('food'), 'Mâncare');
  assert.equal(categoryLabel('other'), null);
  assert.equal(categoryLabel(null), null);
});
