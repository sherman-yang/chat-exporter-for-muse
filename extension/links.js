// Where the links of the popup lead. An extension from the Chrome Web Store has an update
// address, and its ID is the one of its store page. A copy loaded from a folder has neither.
const STORE = 'https://chromewebstore.google.com';
const REPOSITORY = 'https://github.com/sherman-yang/chat-exporter-for-muse';

export function linksFor({ id, manifest }) {
  if (!manifest.update_url) return { tell: `${REPOSITORY}/issues/new/choose`, rate: `${STORE}/search/${encodeURIComponent('Chat Exporter for Muse')}`, star: REPOSITORY };
  return { tell: `${STORE}/detail/${id}/support`, rate: `${STORE}/detail/${id}/reviews`, star: REPOSITORY };
}
