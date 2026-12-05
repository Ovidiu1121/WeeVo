import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, formatDateRange, fromIsoDate, toIsoDate } from '../src/dates.ts';

test('ISO dates round-trip without a time zone shift', () => {
  assert.equal(toIsoDate(fromIsoDate('2026-12-19')), '2026-12-19');
  assert.equal(toIsoDate(new Date(2027, 0, 2)), '2027-01-02');
});

test('formatDateRange writes English ranges', () => {
  assert.equal(formatDateRange('2026-12-19', '2026-12-22'), '19–22 Dec 2026');
  assert.equal(formatDateRange('2026-11-28', '2026-12-02'), '28 Nov – 2 Dec 2026');
  assert.equal(formatDateRange('2026-12-30', '2027-01-02'), '30 Dec 2026 – 2 Jan 2027');
  assert.equal(formatDateRange('2026-12-19', '2026-12-19'), '19 Dec 2026');
});

test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});
