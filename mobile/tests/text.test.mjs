import { test } from 'node:test';
import assert from 'node:assert/strict';
import { membersLabel } from '../src/text.ts';

test('membersLabel follows English plural rules', () => {
  assert.equal(membersLabel(1), '1 member');
  assert.equal(membersLabel(0), '0 members');
  assert.equal(membersLabel(4), '4 members');
  assert.equal(membersLabel(20), '20 members');
  assert.equal(membersLabel(101), '101 members');
});
