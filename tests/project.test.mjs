// What the extension promises, and that both languages of the documents match.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('extension/manifest.json'));
const files = fs.readdirSync(path.join(root, 'extension'), { recursive: true }).filter((file) => /\.(js|html|css)$/.test(file));

test('no permission that shows a warning', () => {
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting']);
  for (const key of ['host_permissions', 'optional_permissions', 'optional_host_permissions', 'content_scripts', 'web_accessible_resources']) assert.equal(manifest[key], undefined, key);
});

test('all code is in the package, and nothing is sent anywhere', () => {
  for (const file of files) {
    assert.doesNotMatch(read(`extension/${file}`), /\beval\(|new Function\(|importScripts|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|innerHTML|insertAdjacentHTML|(src|href)="(https?:)?\/\//, file);
  }
  for (const icon of Object.values({ ...manifest.icons, ...manifest.action.default_icon })) assert.ok(fs.existsSync(path.join(root, 'extension', icon)), icon);
});

test('store limits for name and summary', () => {
  assert.ok(manifest.name.length <= 75);
  assert.ok(manifest.description.length <= 132);
});

test('the popup and the documents say that this is unofficial', () => {
  assert.ok(read('extension/popup.html').includes('Unofficial, not affiliated with Meta'));
  for (const file of ['README.md', 'PRIVACY.md']) assert.match(read(file), /not affiliated with, endorsed by or sponsored by Meta/);
});

test('English and Chinese documents have the same structure', () => {
  const shape = (file) =>
    read(file)
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => /^\s*(#+ |\||- |\d+\. |```\w*|> |<img|\[!\[)/.exec(line)?.[1] ?? 'text');
  const code = (file) => read(file).match(/```[\s\S]*?```/g);
  for (const name of ['README', 'PRIVACY']) {
    assert.deepEqual(shape(`${name}.zh-CN.md`), shape(`${name}.md`), name);
    assert.deepEqual(code(`${name}.zh-CN.md`), code(`${name}.md`), name);
  }
});
