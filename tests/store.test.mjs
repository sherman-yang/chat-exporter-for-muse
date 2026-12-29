// Rules of the Chrome Web Store that can be checked by a program. Run: node --test tests/store.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const list = (dir) => fs.readdirSync(path.join(root, dir)).filter((name) => !name.startsWith('.'));
const manifest = JSON.parse(read('extension/manifest.json'));
const listing = read('store/listing.md');
const locales = list('extension/_locales');
const repository = 'https://github.com/sherman-yang/chat-exporter-for-muse';

function png(file) {
  const data = fs.readFileSync(path.join(root, file));
  assert.equal(data.toString('latin1', 1, 4), 'PNG', file);
  return { size: `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`, alpha: [4, 6].includes(data[25]) };
}

test('name and summary fit, in every language', () => {
  assert.equal(manifest.name, '__MSG_name__');
  assert.equal(manifest.short_name, 'Chat Exporter');
  assert.equal(manifest.description, '__MSG_description__');
  assert.ok(locales.includes(manifest.default_locale));
  for (const locale of locales) {
    const { name, description } = JSON.parse(read(`extension/_locales/${locale}/messages.json`));
    assert.ok(name.message.startsWith('Chat Exporter for Muse') && name.message.length <= 75, `${locale}: name`);
    assert.ok(description.message.length <= 132, `${locale}: ${description.message.length} characters`);
  }
});

const KEYWORDS =
  /muse|meta|pdf|word|markdown|docx|chrome|chats?|export\w*|对话|消息|导出|保存|插件|對話|訊息|匯出|儲存|チャット|会話|メッセージ|保存|대화|메시지|저장|nachricht\w*|gespräche?|speicher\w*|messages?|conversations?|enregistr\w*|discussions?|mensajes?|conversaci\w+|guarda\w*|mensage\w+|conversas?|salv\w+/gi;

test('there is a description for every language, without keyword spam', () => {
  assert.deepEqual(list('store').filter((name) => name.endsWith('.txt')).sort(), locales.map((locale) => `description.${locale}.txt`).sort());
  const stopWords = new Set('a an and are as at be by for if in is it its no not of on one only or out so that the this to with you your'.split(' '));
  for (const locale of locales) {
    const full = read(`store/description.${locale}.txt`);
    assert.match(full, /Meta/);
    assert.ok(full.includes(repository), `${locale}: no link to the repository`);
    const text = full.replace(repository, '');
    // Every word of the English text, and in the other languages the ones people search for.
    const words = locale === 'en' ? text.toLowerCase().match(/[a-z]+/g) : text.toLowerCase().match(KEYWORDS);
    const counts = new Map();
    for (const word of words) {
      const stem = word.replace(/(?<=[a-z]{4})(es|s|er|ing)$/, '');
      if (!stopWords.has(word)) counts.set(stem, (counts.get(stem) ?? 0) + 1);
    }
    assert.deepEqual([...counts].filter(([, count]) => count > 5), [], locale);
  }
});

test('the instructions for the reviewer fit', () => {
  const text = listing.split('## Test instructions')[1].trim().replace(/^> ?/gm, '');
  assert.ok(text.length <= 500, `${text.length} characters`);
});

test('images have the required sizes', () => {
  assert.deepEqual(png('extension/icons/128.png'), { size: '128x128', alpha: true });
  const shots = list('store/images').filter((file) => /^\d/.test(file));
  assert.equal(shots.length, 5);
  for (const file of shots) assert.deepEqual(png(`store/images/${file}`), { size: '1280x800', alpha: false }, file);
  assert.deepEqual(png('store/images/promo-small.png'), { size: '440x280', alpha: false });
  assert.deepEqual(png('store/images/promo-marquee.png'), { size: '1400x560', alpha: false });
  for (const file of list('store/images')) assert.ok(listing.includes(`images/${file}`), file);
});

test('every permission is justified, and none that is not requested', () => {
  const section = listing.split('**Permission justifications:**')[1].split('**Remote code:**')[0];
  const rows = [...section.matchAll(/^\| `([^`]+)` \| (.+) \|$/gm)];
  assert.deepEqual(rows.map((match) => match[1]).sort(), [...manifest.permissions].sort());
  for (const [, name, reason] of rows) assert.ok(reason.length <= 1000, name);
});

test('the listing leads to the repository and the privacy policy', () => {
  assert.equal(manifest.homepage_url, repository);
  assert.ok(listing.includes(`| Homepage URL | \`${repository}\` |`));
  assert.ok(listing.includes('| Support URL | Empty'));
  const url = /Privacy policy URL:\*\* `([^`]+)`/.exec(listing)[1];
  assert.equal(url, `${repository}/blob/main/PRIVACY.md`);
  assert.ok(read('extension/popup.html').includes(url));
  assert.match(read('PRIVACY.md'), /will adhere to the \[Chrome Web Store User Data Policy\]\([^)]+\), including the Limited Use requirements/);
});
