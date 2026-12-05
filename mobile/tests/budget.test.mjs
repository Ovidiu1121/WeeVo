import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetNotice, checkBudget, formatAmount, formatLei, parseLei } from '../src/features/budget/budgetText.ts';

test('parseLei reads amounts the way people type them', () => {
  assert.equal(parseLei('900'), 900);
  assert.equal(parseLei('900 lei'), 900);
  assert.equal(parseLei(' 900 RON '), 900);
  assert.equal(parseLei('1.250'), 1250); // European thousands dot
  assert.equal(parseLei('1 250'), 1250);
  assert.equal(parseLei('1.000.000'), 1_000_000);
  assert.equal(parseLei('1250,50'), 1250.5); // European decimal comma
  assert.equal(parseLei('1.250,50'), 1250.5);
  assert.equal(parseLei('1,250.50'), 1250.5);
  assert.equal(parseLei('1250.5'), 1250.5); // a lone dot with 1–2 digits after it is a decimal point
  assert.equal(parseLei('1,250'), 1250);
  assert.equal(parseLei('12,345'), 12345);
  assert.equal(parseLei('0,50'), 0.5);
});

test('parseLei rejects what is not an amount', () => {
  for (const text of ['', 'lei', 'abc', '-5', '1e3', '1.2345', '1.250.50', '1.250,000', '5.', '.5', '1.2.3']) {
    assert.equal(parseLei(text), null, text);
  }
});

test('formatAmount and formatLei write English numbers that parse back', () => {
  assert.equal(formatLei(900), '900 lei');
  assert.equal(formatLei(1250), '1,250 lei');
  assert.equal(formatLei(1250.5), '1,250.50 lei');
  assert.equal(formatLei(1234.56), '1,234.56 lei');
  assert.equal(formatLei(1_000_000), '1,000,000 lei');
  for (const amount of [0.5, 12.34, 900, 1250.5, 1_000_000]) {
    assert.equal(parseLei(formatAmount(amount)), amount);
  }
});

test('checkBudget explains why an amount cannot be saved', () => {
  assert.deepEqual(checkBudget('1.250'), { amount: 1250 });
  assert.deepEqual(checkBudget('abc'), { error: 'Enter the amount in lei, for example 1,500.' });
  assert.deepEqual(checkBudget('0'), { error: 'The budget must be more than 0.' });
  assert.deepEqual(checkBudget('1.000.001'), { error: 'The budget can be at most 1,000,000 lei.' });
});

test('budgetNotice announces only a newly set budget, never a changed one', () => {
  assert.equal(budgetNotice(2, 3, 4), 'Someone has set their budget: 3/4.');
  assert.equal(budgetNotice(3, 4, 4), 'Everyone has set their budget: 4/4.');
  assert.equal(budgetNotice(3, 3, 4), null); // someone changed theirs
  assert.equal(budgetNotice(undefined, 3, 4), null); // nothing to compare with
});
