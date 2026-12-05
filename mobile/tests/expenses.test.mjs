import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  balanceLabel,
  buildExpense,
  canDelete,
  expenseDate,
  formatCents,
  formatMoney,
  myTransfersFirst,
  parseAmount,
  perPersonLabel,
  positionLabel,
  remainingCents,
  remainingLabel,
  splitEqually,
  splitLabel,
  toCents,
  transferLabel,
} from '../src/features/expenses/money.ts';

test('parseAmount reads what people type, in cents', () => {
  assert.equal(parseAmount('120'), 12000);
  assert.equal(parseAmount('45,50'), 4550);
  assert.equal(parseAmount('45.5'), 4550);
  assert.equal(parseAmount(' 1 240 '), 124000);
  assert.equal(parseAmount('0.05'), 5);
  assert.equal(parseAmount('0'), 0);
  assert.equal(parseAmount('1000000'), 100_000_000);
  assert.equal(parseAmount('120,5'), 12050);
  assert.equal(parseAmount('1,200.50'), 120050);
  assert.equal(parseAmount('1,240'), 124000); // a comma before three digits groups thousands
  assert.equal(parseAmount('999,999.99'), 99_999_999);
  assert.equal(parseAmount('12.5'), 1250);
  assert.equal(parseAmount('80 lei'), 8000);
  assert.equal(parseAmount('20€'), 2000);
  assert.equal(parseAmount('1,000,000'), 100_000_000);
});

test('parseAmount refuses what it cannot read for sure', () => {
  for (const text of ['', 'abc', '-5', '10.005', '1.240', '12,', ',5', '1000000.01', '1,24,5', '12,34.5', 'lei', '1,000,000.01']) {
    assert.equal(parseAmount(text), null, text);
  }
});

test('formatCents writes English amounts', () => {
  assert.equal(formatCents(124000), '1,240 lei');
  assert.equal(formatCents(4550), '45.50 lei');
  assert.equal(formatCents(3334), '33.34 lei');
  assert.equal(formatCents(12000), '120 lei');
  assert.equal(formatCents(100), '1 leu');
  assert.equal(formatCents(5), '0.05 lei');
  assert.equal(formatCents(123456789), '1,234,567.89 lei');
  assert.equal(formatCents(-4500), '-45 lei');
  assert.equal(formatCents(2000, 'EUR'), '€20');
  assert.equal(formatCents(1250, 'EUR'), '€12.50');
});

test('amounts from the API become exact cents', () => {
  assert.equal(toCents(33.34), 3334);
  assert.equal(toCents(0.1 + 0.2), 30);
  assert.equal(toCents(-66.63), -6663);
  assert.equal(formatMoney(45.5), '45.50 lei');
  assert.equal(formatMoney(100, 'EUR'), '€100');
});

test('splitEqually matches the server: the leftover cents go to the first', () => {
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
  assert.equal(remainingCents(10000, ['60', '20.50', '']), 1950);
  assert.equal(remainingCents(10000, ['70', '30']), 0);
  assert.equal(remainingCents(10000, ['80', '30']), -1000);
  assert.equal(remainingCents(10000, ['80', 'abc']), null);
});

test('remainingLabel says what is left', () => {
  assert.equal(remainingLabel(1950, 'RON'), 'Left to split: 19.50 lei');
  assert.equal(remainingLabel(-1000, 'EUR'), '€10 over the total');
  assert.equal(remainingLabel(0, 'RON'), 'Fully split');
});

test('positionLabel uses the words from the brief', () => {
  assert.equal(positionLabel(120.5), 'You get back 120.50 lei');
  assert.equal(positionLabel(-80), 'You owe 80 lei');
  assert.equal(positionLabel(0), 'All settled');
  assert.equal(positionLabel(-0.001), 'All settled');
  assert.equal(positionLabel(-66.63), 'You owe 66.63 lei');
  assert.equal(balanceLabel(120.5), '+120.50 lei');
  assert.equal(balanceLabel(-80), '-80 lei');
  assert.equal(balanceLabel(0.004), 'settled');
});

const ana = { id: 1, name: 'Ana' };
const bogdan = { id: 2, name: 'Bogdan' };
const cristi = { id: 3, name: 'Cristi' };

test('transferLabel speaks to you when the transfer is yours', () => {
  const transfer = { from: cristi, to: ana, amount_ron: 80 };
  assert.equal(transferLabel(transfer, 3), 'You pay Ana 80 lei');
  assert.equal(transferLabel(transfer, 1), 'Cristi pays you 80 lei');
  assert.equal(transferLabel(transfer, 2), 'Cristi pays Ana 80 lei');
});

test('your transfers come first', () => {
  const others = { from: bogdan, to: ana, amount_ron: 50 };
  const yours = { from: cristi, to: ana, amount_ron: 30 };
  assert.deepEqual(myTransfersFirst([others, yours], 3), [yours, others]);
  assert.deepEqual(myTransfersFirst([others, yours], 1), [others, yours]);
  assert.deepEqual(myTransfersFirst([others, yours], undefined), [others, yours]);
});

test('splitLabel and canDelete', () => {
  assert.equal(splitLabel('equal', 3), 'split equally between 3');
  assert.equal(splitLabel('equal', 1), 'for one person');
  assert.equal(splitLabel('custom', 2), 'split by amounts');
  assert.equal(canDelete(1, 1, 'member'), true); // you paid
  assert.equal(canDelete(2, 1, 'owner'), true); // the organiser
  assert.equal(canDelete(2, 1, 'member'), false);
});

const draft = {
  description: ' Dinner ',
  amountText: '1,200.50',
  currency: 'RON',
  paidBy: 1,
  split: 'equal',
  participants: [3, 1, 3],
  shareTexts: {},
};

test('buildExpense makes the equal-split request', () => {
  assert.deepEqual(buildExpense(draft), {
    body: { description: 'Dinner', amount: 1200.5, currency: 'RON', paid_by: 1, split_type: 'equal', participants: [1, 3] },
  });
  assert.match(buildExpense({ ...draft, participants: [] }).error, /at least one person/);
  assert.match(buildExpense({ ...draft, description: '  ' }).error, /what the money was for/);
  assert.match(buildExpense({ ...draft, amountText: 'lots' }).error, /Enter the amount/);
  assert.match(buildExpense({ ...draft, amountText: '0' }).error, /greater than 0/);
});

test('buildExpense checks that a custom split adds up', () => {
  const custom = { ...draft, amountText: '100', currency: 'EUR', split: 'custom' };
  assert.deepEqual(buildExpense({ ...custom, shareTexts: { 1: '70.5', 2: '29.5', 3: '', 4: '0' } }), {
    body: {
      description: 'Dinner',
      amount: 100,
      currency: 'EUR',
      paid_by: 1,
      split_type: 'custom',
      shares: [
        { user_id: 1, amount: 70.5 },
        { user_id: 2, amount: 29.5 },
      ],
    },
  });
  assert.equal(buildExpense({ ...custom, shareTexts: { 1: '60' } }).error, 'The amounts do not add up to the total. Left to split: €40.');
  assert.equal(buildExpense({ ...custom, shareTexts: { 1: '110' } }).error, 'The amounts do not add up to the total. €10 over the total.');
  assert.match(buildExpense({ ...custom, shareTexts: { 1: 'abc' } }).error, /"abc" is not an amount/);
  assert.match(buildExpense({ ...custom, shareTexts: {} }).error, /how much each person owes/);
});

test('perPersonLabel previews the equal split', () => {
  assert.equal(perPersonLabel(9000, 3, 'RON'), '30 lei per person');
  assert.equal(perPersonLabel(10000, 3, 'RON'), '33.33–33.34 lei per person');
  assert.equal(perPersonLabel(5000, 2, 'EUR'), '€25 per person');
  assert.equal(perPersonLabel(5000, 1, 'RON'), 'The whole amount: 50 lei');
  assert.equal(perPersonLabel(5000, 0, 'RON'), '');
});

test('expenseDate is short and English', () => {
  const local = new Date(2026, 11, 19, 9, 5).toISOString();
  assert.equal(expenseDate(local), '19 Dec, 09:05');
  assert.equal(expenseDate('nope'), '');
});
