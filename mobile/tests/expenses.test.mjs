import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCents,
  formatMoney,
  parseAmount,
  positionLabel,
  remainingCents,
  remainingLabel,
  splitEqually,
  toCents,
  transferLabel,
} from '../src/features/expenses/money.ts';

test('parseAmount reads what people type, in bani', () => {
  assert.equal(parseAmount('120'), 12000);
  assert.equal(parseAmount('45,50'), 4550);
  assert.equal(parseAmount('45.5'), 4550);
  assert.equal(parseAmount(' 1 240 '), 124000);
  assert.equal(parseAmount('0,05'), 5);
  assert.equal(parseAmount('0'), 0);
  assert.equal(parseAmount('1000000'), 100_000_000);
});

test('parseAmount refuses what it cannot read for sure', () => {
  for (const text of ['', 'abc', '-5', '10,005', '1.240', '12,', ',5', '1000000,01', '5 lei']) {
    assert.equal(parseAmount(text), null, text);
  }
});

test('formatCents writes Romanian amounts', () => {
  assert.equal(formatCents(124000), '1.240 lei');
  assert.equal(formatCents(4550), '45,50 lei');
  assert.equal(formatCents(3334), '33,34 lei');
  assert.equal(formatCents(12000), '120 lei');
  assert.equal(formatCents(100), '1 leu');
  assert.equal(formatCents(5), '0,05 lei');
  assert.equal(formatCents(123456789), '1.234.567,89 lei');
  assert.equal(formatCents(-4500), '-45 lei');
  assert.equal(formatCents(2000, 'EUR'), '20 €');
  assert.equal(formatCents(1250, 'EUR'), '12,50 €');
});

test('amounts from the API become exact bani', () => {
  assert.equal(toCents(33.34), 3334);
  assert.equal(toCents(0.1 + 0.2), 30);
  assert.equal(toCents(-66.63), -6663);
  assert.equal(formatMoney(45.5), '45,50 lei');
  assert.equal(formatMoney(100, 'EUR'), '100 €');
});

test('splitEqually matches the server: the leftover bani go to the first', () => {
  assert.deepEqual(splitEqually(10000, 3), [3334, 3333, 3333]);
  assert.deepEqual(splitEqually(9000, 3), [3000, 3000, 3000]);
  assert.deepEqual(splitEqually(2, 3), [1, 1, 0]);
  assert.deepEqual(splitEqually(4550, 1), [4550]);
  assert.deepEqual(splitEqually(100, 0), []);
  const parts = splitEqually(12345, 7);
  assert.equal(parts.reduce((sum, part) => sum + part, 0), 12345);
});

test('remainingCents tracks the custom split live', () => {
  assert.equal(remainingCents(10000, ['', '', '']), 10000);
  assert.equal(remainingCents(10000, ['60', '20,50', '']), 1950);
  assert.equal(remainingCents(10000, ['70', '30']), 0);
  assert.equal(remainingCents(10000, ['80', '30']), -1000);
  assert.equal(remainingCents(10000, ['80', 'abc']), null);
});

test('remainingLabel says what is left', () => {
  assert.equal(remainingLabel(1950, 'RON'), 'Mai ai de împărțit 19,50 lei');
  assert.equal(remainingLabel(-1000, 'EUR'), 'Ai trecut cu 10 € peste total');
  assert.equal(remainingLabel(0, 'RON'), 'Suma e împărțită complet');
});

test('positionLabel uses the words from the brief', () => {
  assert.equal(positionLabel(120), 'Ți se datorează 120 lei');
  assert.equal(positionLabel(-45), 'Datorezi 45 lei');
  assert.equal(positionLabel(0), 'Ești chit');
  assert.equal(positionLabel(-0.001), 'Ești chit');
  assert.equal(positionLabel(-66.63), 'Datorezi 66,63 lei');
});

test('transferLabel speaks to you when the transfer is yours', () => {
  const ana = { id: 1, name: 'Ana' };
  const cristi = { id: 3, name: 'Cristi' };
  const transfer = { from: cristi, to: ana, amount_ron: 80 };
  assert.equal(transferLabel(transfer, 3), 'Trimiți 80 lei către Ana');
  assert.equal(transferLabel(transfer, 1), 'Primești 80 lei de la Cristi');
  assert.equal(transferLabel(transfer, 2), 'Cristi trimite 80 lei către Ana');
});
