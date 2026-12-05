import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chatHref,
  draftFromParam,
  isShareIntentUrl,
  MAX_DRAFT_LENGTH,
  redirectSharePath,
  sharedText,
  shareTarget,
  withDraft,
} from '../src/features/chat/shareText.ts';
import { findTikTokUrl } from '../src/tiktok.ts';

const CLIP = 'https://vm.tiktok.com/ZMabc123/';
// What the TikTok app puts in the Android SEND intent.
const TIKTOK_SHARE = `Look what I found on TikTok! ${CLIP} #vienna`;

test('sharedText keeps the text and URL payloads, one per line', () => {
  assert.equal(sharedText([{ value: TIKTOK_SHARE, shareType: 'text', mimeType: 'text/plain' }]), TIKTOK_SHARE);
  assert.equal(
    sharedText([
      { value: '  hello ', shareType: 'text' },
      { value: CLIP, shareType: 'url' },
      { value: 'content://media/1', shareType: 'image' },
      { value: '', shareType: 'text' },
      { value: 42, shareType: 'text' },
    ]),
    `hello\n${CLIP}`,
  );
  assert.equal(sharedText([{ value: CLIP }]), CLIP);
  assert.equal(sharedText([]), '');
});

test('a TikTok share yields its link; other text has none', () => {
  assert.equal(findTikTokUrl(sharedText([{ value: TIKTOK_SHARE, shareType: 'text' }])), CLIP);
  assert.equal(findTikTokUrl(sharedText([{ value: 'https://www.youtube.com/watch?v=1', shareType: 'url' }])), null);
  assert.equal(findTikTokUrl(sharedText([{ value: 'doar text', shareType: 'text' }])), null);
});

test('shareTarget opens the only trip, asks when there are several, says when there are none', () => {
  const vienna = { id: 7, name: 'Vienna' };
  const prague = { id: 9, name: 'Prague' };
  assert.deepEqual(shareTarget([vienna]), { kind: 'chat', tripId: 7 });
  assert.deepEqual(shareTarget([vienna, prague]), { kind: 'choose', trips: [vienna, prague] });
  assert.deepEqual(shareTarget([]), { kind: 'no_trips' });
});

test('chatHref encodes the draft so it survives as one route param', () => {
  const url = 'https://www.tiktok.com/@ana/video/7048247216426945839?lang=ro&is_from_webapp=1#x';
  const href = chatHref(7, url);
  assert.equal(href, `/trip/7/chat?draft=${encodeURIComponent(url)}`);
  const query = href.slice(href.indexOf('?') + 1);
  assert.equal(new URLSearchParams(query).get('draft'), url);
  assert.equal(query.split('&').length, 1);
});

test('draftFromParam reads the param the router gives back', () => {
  assert.equal(draftFromParam(undefined), '');
  assert.equal(draftFromParam(` ${CLIP} `), CLIP);
  assert.equal(draftFromParam([CLIP, 'other']), CLIP);
  assert.equal(draftFromParam('x'.repeat(MAX_DRAFT_LENGTH + 10)).length, MAX_DRAFT_LENGTH);
});

test('withDraft fills an empty input, appends to typed text and never duplicates the link', () => {
  assert.equal(withDraft('', CLIP), CLIP);
  assert.equal(withDraft('What do you think of this one? ', CLIP), `What do you think of this one? ${CLIP}`);
  assert.equal(withDraft(`Look ${CLIP}`, CLIP), `Look ${CLIP}`);
  assert.equal(withDraft('ceva', ''), 'ceva');
  assert.equal(withDraft('a'.repeat(MAX_DRAFT_LENGTH), CLIP).length, MAX_DRAFT_LENGTH);
});

test('the expo-sharing URL is recognised, other links are not', () => {
  assert.equal(isShareIntentUrl('grouptrip://expo-sharing'), true);
  assert.equal(isShareIntentUrl('grouptrip://expo-sharing/'), true);
  assert.equal(isShareIntentUrl('grouptrip://expo-sharing?x=1'), true);
  assert.equal(isShareIntentUrl('/expo-sharing'), true);
  assert.equal(isShareIntentUrl('grouptrip://join/ABC123'), false);
  assert.equal(isShareIntentUrl('grouptrip://expo-sharing-other'), false);
  assert.equal(isShareIntentUrl('https://example.com/expo-sharing'), false);
});

test('redirectSharePath sends a cold-start share home and leaves a warm one where it is', () => {
  assert.equal(redirectSharePath('grouptrip://expo-sharing', true), '/');
  assert.equal(redirectSharePath('grouptrip://expo-sharing', false), null);
  assert.equal(redirectSharePath('grouptrip://join/ABC123', true), 'grouptrip://join/ABC123');
  assert.equal(redirectSharePath('grouptrip://join/ABC123', false), 'grouptrip://join/ABC123');
});
