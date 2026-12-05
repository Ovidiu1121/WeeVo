import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pollChipLabel, sinceLabel, tomorrowChipLabel } from '../src/features/digest/digestText.ts';

const NOW = Date.UTC(2026, 11, 18, 12, 0);
const ago = minutes => new Date(NOW - minutes * 60_000).toISOString();

test('sinceLabel says how long you were away', () => {
  assert.equal(sinceLabel(ago(1), NOW), 'de la ultima ta vizită, acum câteva clipe');
  assert.equal(sinceLabel(ago(1.5), NOW), 'de la ultima ta vizită, acum câteva clipe');
  assert.equal(sinceLabel(ago(5), NOW), 'de la ultima ta vizită, acum 5 minute');
  assert.equal(sinceLabel(ago(25), NOW), 'de la ultima ta vizită, acum 25 de minute');
  assert.equal(sinceLabel(ago(60), NOW), 'de la ultima ta vizită, acum o oră');
  assert.equal(sinceLabel(ago(3 * 60 + 10), NOW), 'de la ultima ta vizită, acum 3 ore');
  assert.equal(sinceLabel(ago(23 * 60), NOW), 'de la ultima ta vizită, acum 23 de ore');
  assert.equal(sinceLabel(ago(24 * 60), NOW), 'de la ultima ta vizită, acum o zi');
  assert.equal(sinceLabel(ago(3 * 24 * 60 + 5), NOW), 'de la ultima ta vizită, acum 3 zile');
  assert.equal(sinceLabel(ago(45 * 24 * 60), NOW), 'de la ultima ta vizită, pe 3 nov.');
  assert.equal(sinceLabel('nu e o dată', NOW), 'de la ultima ta vizită');
});

test('pollChipLabel keeps chips short', () => {
  assert.equal(pollChipLabel('Unde mâncăm?'), 'Votează: Unde mâncăm?');
  const long = pollChipLabel('Mergem la Muzeul de Istorie a Artei sau la Albertina sâmbătă dimineață?');
  assert.ok(long.endsWith('…'));
  assert.ok(long.length <= 'Votează: '.length + 40);
});

test('tomorrowChipLabel names the first thing tomorrow', () => {
  const item = (title, start_time = null) => ({ title, start_time, place_name: null });
  assert.equal(tomorrowChipLabel({ day: '2026-12-19', items: [item('Piața de Crăciun', '10:00')] }), 'Mâine: Piața de Crăciun, 10:00');
  assert.equal(
    tomorrowChipLabel({ day: '2026-12-19', items: [item('Piața de Crăciun'), item('Cină', '19:00'), item('Operă')] }),
    'Mâine: Piața de Crăciun (+2)',
  );
  assert.equal(tomorrowChipLabel({ day: '2026-12-19', items: [] }), null);
});
