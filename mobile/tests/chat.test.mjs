import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asMessage, chatRows, localClock, localDay, mergeMessages, previewText } from '../src/features/chat/chatText.ts';

const ANA = { id: 1, name: 'Ana' };
const BOGDAN = { id: 2, name: 'Bogdan' };

function at(year, month, day, hours, minutes) {
  return new Date(year, month - 1, day, hours, minutes).toISOString();
}

function message(id, user, text, created_at = at(2026, 12, 5, 10, id)) {
  return { id, trip_id: 7, user, text, created_at };
}

test('mergeMessages keeps each message once, oldest first', () => {
  const a = [message(3, ANA, 'c'), message(1, ANA, 'a')];
  const b = [message(2, BOGDAN, 'b'), message(3, ANA, 'c')];
  assert.deepEqual(mergeMessages(a, b).map(m => m.id), [1, 2, 3]);
  assert.deepEqual(mergeMessages([], []), []);
});

test('asMessage accepts only a well-formed live message', () => {
  const good = message(1, ANA, 'Salut');
  assert.equal(asMessage(good), good);
  assert.equal(asMessage(null), null);
  assert.equal(asMessage({ ...good, user: { id: 1 } }), null);
  assert.equal(asMessage({ ...good, id: '1' }), null);
});

test('chatRows names the sender above runs of other people\'s messages and marks new days', () => {
  const messages = [
    message(1, ANA, 'Mergem?', at(2026, 12, 4, 21, 0)),
    message(2, ANA, 'Hai', at(2026, 12, 4, 21, 1)),
    message(3, BOGDAN, 'Da', at(2026, 12, 4, 21, 2)),
    message(4, BOGDAN, 'Sigur', at(2026, 12, 5, 8, 0)),
    message(5, ANA, 'Super', at(2026, 12, 5, 8, 1)),
  ];
  const rows = chatRows(messages, BOGDAN.id);
  assert.deepEqual(
    rows.map(r => [r.mine, r.showName, r.newDay]),
    [
      [false, true, '2026-12-04'],
      [false, false, null],
      [true, false, null],
      [true, false, '2026-12-05'],
      [false, true, null],
    ]
  );
});

test('a new day shows the name again', () => {
  const rows = chatRows([message(1, ANA, 'a', at(2026, 12, 4, 23, 59)), message(2, ANA, 'b', at(2026, 12, 5, 0, 1))], 2);
  assert.deepEqual(rows.map(r => r.showName), [true, true]);
});

test('localDay and localClock read the local time', () => {
  const stamp = at(2026, 12, 19, 7, 5);
  assert.equal(localDay(stamp), '2026-12-19');
  assert.equal(localClock(stamp), '07:05');
});

test('previewText says Tu for own messages and shortens long ones', () => {
  assert.equal(previewText(message(1, ANA, 'Salut!'), ANA.id), 'Tu: Salut!');
  assert.equal(previewText(message(1, ANA, 'Ne vedem\n  la 5'), BOGDAN.id), 'Ana: Ne vedem la 5');
  const long = previewText(message(1, ANA, 'x'.repeat(100)), BOGDAN.id, 10);
  assert.equal(long, `Ana: ${'x'.repeat(9)}…`);
});
