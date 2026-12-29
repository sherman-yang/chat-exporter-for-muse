// Tests of the links in the popup. Run: node --test tests/links.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linksFor } from '../extension/links.js';

const star = 'https://github.com/sherman-yang/chat-exporter-for-muse';

test('the version from the store leads to its own store page', () => {
  assert.deepEqual(linksFor({ id: 'abcdefghijklmnopabcdefghijklmnop', manifest: { update_url: 'https://clients2.google.com/service/update2/crx' } }), {
    tell: 'https://chromewebstore.google.com/detail/abcdefghijklmnopabcdefghijklmnop/support',
    rate: 'https://chromewebstore.google.com/detail/abcdefghijklmnopabcdefghijklmnop/reviews',
    star,
  });
});

test('a copy loaded from a folder leads to GitHub and the store search', () => {
  assert.deepEqual(linksFor({ id: 'x', manifest: {} }), {
    tell: `${star}/issues/new/choose`,
    rate: 'https://chromewebstore.google.com/search/Chat%20Exporter%20for%20Muse',
    star,
  });
});
