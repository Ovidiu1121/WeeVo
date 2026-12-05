import { test } from 'node:test';
import assert from 'node:assert/strict';
import { membersLabel } from '../src/text.ts';

test('membersLabel follows Romanian plural rules', () => {
  assert.equal(membersLabel(1), '1 membru');
  assert.equal(membersLabel(4), '4 membri');
  assert.equal(membersLabel(19), '19 membri');
  assert.equal(membersLabel(20), '20 de membri');
  assert.equal(membersLabel(101), '101 membri');
  assert.equal(membersLabel(120), '120 de membri');
});
