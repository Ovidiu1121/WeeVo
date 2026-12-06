import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteSmsText, inviteTitle, isValidPhone, normalizePhone, smsUrl } from '../src/features/invites/phone.ts';

test('normalizePhone follows the brief: separators out, 00 to +, a leading 0 to +40', () => {
  assert.equal(normalizePhone('0722 123 456'), '+40722123456');
  assert.equal(normalizePhone('+40 722-123.456'), '+40722123456');
  assert.equal(normalizePhone('0040 (722) 123 456'), '+40722123456');
  assert.equal(normalizePhone('+49 151 23456789'), '+4915123456789');
});

test('invalid numbers are rejected', () => {
  for (const bad of ['', '12345', 'abc', '+0722123456', '+4072212345678901234']) {
    assert.equal(normalizePhone(bad), null, bad);
    assert.equal(isValidPhone(bad), false, bad);
  }
  assert.equal(isValidPhone('0722123456'), true);
});

test('the SMS link carries the number and the encoded invite text', () => {
  const text = inviteSmsText('Trip to Wien', 'https://trip.example/j/ABC234');
  assert.ok(text.includes('https://trip.example/j/ABC234'));
  const url = smsUrl('+40722123456', text);
  assert.ok(url.startsWith('sms:+40722123456?body='));
  assert.equal(decodeURIComponent(url.split('body=')[1]), text);
  assert.ok(!url.includes(' '));
});

test('invitation title', () => {
  assert.equal(inviteTitle('Andrei', 'Trip to Wien Xmas Market'), 'Andrei invited you to Trip to Wien Xmas Market');
});
