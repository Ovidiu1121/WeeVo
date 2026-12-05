import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findTikTokUrl, parseTikTokVideoId, tiktokAuthor } from '../src/tiktok.ts';

test('parseTikTokVideoId reads the id from the URL shapes TikTok uses', () => {
  const id = '7048247216426945839';
  assert.equal(parseTikTokVideoId(`https://www.tiktok.com/@cassandrazc/video/${id}`), id);
  assert.equal(parseTikTokVideoId(`https://www.tiktok.com/@cassandrazc/video/${id}?lang=en`), id);
  assert.equal(parseTikTokVideoId(`https://m.tiktok.com/v/${id}.html`), id);
  assert.equal(parseTikTokVideoId(`https://www.tiktok.com/player/v1/${id}?autoplay=1`), id);
  assert.equal(parseTikTokVideoId(`https://www.tiktok.com/embed/v2/${id}`), id);
});

test('parseTikTokVideoId returns null when the id is not in the URL', () => {
  assert.equal(parseTikTokVideoId('https://vm.tiktok.com/ZMabc123/'), null); // short link: resolved by the backend
  assert.equal(parseTikTokVideoId('https://example.com/@x/video/7048247216426945839'), null);
  assert.equal(parseTikTokVideoId('https://nottiktok.com/@x/video/7048247216426945839'), null);
  assert.equal(parseTikTokVideoId('not a url'), null);
});

test('findTikTokUrl picks the first TikTok link out of shared text', () => {
  assert.equal(findTikTokUrl('https://vm.tiktok.com/ZMabc123/'), 'https://vm.tiktok.com/ZMabc123/');
  assert.equal(
    findTikTokUrl('Uite ce am găsit https://www.tiktok.com/@a/video/7048247216426945839 super'),
    'https://www.tiktok.com/@a/video/7048247216426945839',
  );
  assert.equal(findTikTokUrl('https://example.com/x și https://vt.tiktok.com/ZSabc/?k=1'), 'https://vt.tiktok.com/ZSabc/?k=1');
  assert.equal(findTikTokUrl('vezi https://vm.tiktok.com/ZMabc123/.'), 'https://vm.tiktok.com/ZMabc123/');
  assert.equal(findTikTokUrl('niciun link aici'), null);
});

test('tiktokAuthor reads the @handle when the URL has one', () => {
  assert.equal(tiktokAuthor('https://www.tiktok.com/@sabrinaescapes/video/7408647659143073057'), '@sabrinaescapes');
  assert.equal(tiktokAuthor('https://vm.tiktok.com/ZMabc123/'), null);
});
