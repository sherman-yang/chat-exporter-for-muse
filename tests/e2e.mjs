// Checks the unmodified extension in Chrome for Testing: a real click on the toolbar icon,
// a throwaway profile, and a local stand-in for muse.ai with made-up chats.
// Run: node tests/e2e.mjs [part of a group name]
// The exported files stay in tests/.tmp/output, to look at them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { sleep, startBrowser, until } from './browser.mjs';
import { startServer } from './server.mjs';

const root = path.resolve(import.meta.dirname, '..');
const work = path.join(root, 'tests', '.tmp');
const output = path.join(work, 'output');
const unique = (text) => [...new Set(text.match(/msg-\d{4}/g) ?? [])];
const expected = (count, step = 1, from = 0) =>
  Array.from({ length: Math.ceil((count - from) / step) }, (_, i) => `msg-${String(from + i * step).padStart(4, '0')}`);

function unzip(file) {
  const data = fs.readFileSync(file);
  const files = {};
  let at = data.readUInt32LE(data.length - 6);
  while (data.readUInt32LE(at) === 0x02014b50) {
    const [method, size, name, extra, comment, start] = [data.readUInt16LE(at + 10), data.readUInt32LE(at + 20), data.readUInt16LE(at + 28), data.readUInt16LE(at + 30), data.readUInt16LE(at + 32), data.readUInt32LE(at + 42)];
    const body = start + 30 + data.readUInt16LE(start + 26) + data.readUInt16LE(start + 28);
    const packed = data.subarray(body, body + size);
    files[data.toString('utf8', at + 46, at + 46 + name)] = method === 8 ? zlib.inflateRawSync(packed) : packed;
    at += 46 + name + extra + comment;
  }
  return files;
}

// Everything a check needs to act like a user.
function user(browser, downloads) {
  const chat = (query = '') => browser.open(`https://muse.ai/thread/test?${query}`);
  const openPopup = async (page) => {
    const popup = await browser.clickIcon(page);
    popup.status = () => popup.eval(`document.getElementById('status').textContent`);
    popup.error = () => popup.eval(`document.getElementById('error').hidden ? '' : document.getElementById('error').textContent`);
    popup.click = (selector) => popup.eval(`(document.querySelector(${JSON.stringify(selector)}).click(), true)`);
    popup.shown = (id) => popup.eval(`!document.getElementById('${id}').hidden`);
    popup.pick = async (format, messages = 'all') => {
      await popup.click(`[value="${format}"]`);
      await popup.click(`[value="${messages}"]`);
      await popup.click('#export');
    };
    popup.ends = async (seconds = 40) => {
      await until(async () => (await popup.error()) || /^(Saved|Copied|Print page|Cancelled)/.test(await popup.status()), 'the end of the export', seconds);
      return (await popup.error()) || popup.status();
    };
    await until(async () => (await popup.status()) !== 'Loading…', 'the popup to be ready');
    return popup;
  };
  const files = () => fs.readdirSync(downloads).filter((name) => !name.endsWith('.crdownload'));
  let count = 0;
  const newFile = async (action, extension) => {
    const before = new Set(files());
    const text = await action();
    const name = await until(() => files().find((file) => !before.has(file) && file.endsWith(extension)), `a new ${extension} file (${text})`);
    await until(() => fs.statSync(path.join(downloads, name)).size > 0, 'the content of the file');
    // Chrome would overwrite the file with the next one of the same name.
    const saved = path.join(downloads, '..', `${(count += 1)}${extension}`);
    fs.renameSync(path.join(downloads, name), saved);
    return { text, name, path: saved };
  };
  const scroll = (page) => page.eval(`document.querySelector('.scroller').scrollTop`);
  return { ...browser, chat, openPopup, files, newFile, scroll };
}

// Exports, expects an error and makes sure that there is no file.
const expectFailure = ({ chat, openPopup, files }) => async (query, expectedError, during) => {
  const page = await chat(query);
  const popup = await openPopup(page);
  const before = files().length;
  await popup.pick('md');
  await during?.(page, popup);
  const text = await popup.ends();
  assert.match(text, expectedError);
  // The reason stays available, in case the first answer got lost.
  if (!text.startsWith('Cancelled')) {
    const state = await popup.eval(`import('./chat.js').then(async ({ ask }) => ask((await chrome.tabs.query({ active: true, currentWindow: true }))[0].id, 'state'))`);
    assert.deepEqual([state.status, state.error], ['failed', text]);
  }
  await sleep(300);
  assert.equal(files().length, before, 'a file was saved');
  await popup.close();
  await page.close();
};

const groups = {
  async 'all formats, 130 messages'({ check, chat, openPopup, newFile, attach, targets, scroll, call, keep }) {
    const page = await chat('messages=130');
    const popup = await openPopup(page);
    await check('the popup shows the name of the chat', async () => {
      assert.equal(await popup.status(), 'Test chat 测试');
      assert.equal(await popup.eval(`document.body.innerText.includes('Unofficial, not affiliated with Meta')`), true);
    });
    await page.eval(`(document.querySelector('.scroller').scrollTop = -700)`);
    await check('Markdown has every message once, in order', async () => {
      await popup.pick('md');
      const file = await newFile(() => popup.ends(), '.md');
      assert.match(file.text, /^Saved 130 messages as Markdown file\.$/);
      const text = fs.readFileSync(file.path, 'utf8');
      assert.deepEqual(text.match(/msg-\d{4}/g), expected(130));
      assert.match(file.name, /^Test chat 测试 \d{4}-\d\d-\d\d\.md$/);
      assert.equal(text.match(/^\*Sep .*\*$/gm).length, 22, 'time labels');
      assert.ok(text.includes('| 梨 \\| 桃 | 8.00 | `a\\|b` |'));
      assert.ok(text.includes('<strong>“示例表格”</strong>的数据'));
      assert.ok(text.includes('$E = mc^2$'));
      assert.ok(text.includes('````python\ndef total(rows):\n    # adds the prices'));
      assert.ok(text.includes('*[Picture: A blue and orange test picture]*'));
      assert.ok(text.includes('*[Picture: Diagram]*'));
      assert.ok(text.includes('> **msg-0043 Goal created**\\\n> Water the plants'));
      assert.ok(text.includes('> **msg-0087 Task done**\\\n> The report was sent'));
      assert.doesNotMatch(text, /👍|Reacted|You:|Open goals/, 'parts of the interface');
      keep(file);
    });
    await check('the chat is back at its old position', async () => assert.ok(Math.abs((await scroll(page)) + 700) <= 2));
    await check('Word has every message, the pictures and the formulas', async () => {
      const started = Date.now();
      await popup.pick('docx');
      const file = await newFile(() => popup.ends(), '.docx');
      assert.ok(Date.now() - started < 4000, 'an unchanged chat is not read again');
      const parts = unzip(file.path);
      const xml = parts['word/document.xml'].toString();
      assert.deepEqual(unique(xml), expected(130));
      assert.ok(xml.includes('<m:oMathPara>') && xml.includes('<m:nary>') && xml.includes('<m:rad>'));
      assert.ok(xml.includes('<w:tbl>') && xml.includes('<w:tblHeader/>'));
      const pictures = Object.keys(parts).filter((name) => name.startsWith('word/media/'));
      assert.ok(pictures.length >= 8, `${pictures.length} pictures`);
      assert.equal(xml.match(/<w:drawing>/g).length, pictures.length);
      for (const [, id] of xml.matchAll(/r:(?:id|embed)="(rId\d+)"/g)) assert.ok(parts['word/_rels/document.xml.rels'].includes(`Id="${id}"`), id);
      keep(file);
    });
    await check('Copy puts the same Markdown on the clipboard', async () => {
      await popup.pick('copy');
      await until(async () => (await popup.shown('copy-now')) || /^Copied/.test(await popup.status()), 'the copy');
      if (await popup.shown('copy-now')) await popup.click('#copy-now');
      assert.equal(await popup.ends(), 'Copied 130 messages.');
      await call('Browser.grantPermissions', { permissions: ['clipboardReadWrite'] });
      assert.deepEqual(unique(await popup.eval('navigator.clipboard.readText()')), expected(130));
    });
    await check('PDF: the print page has every message and opens the print window', async () => {
      await popup.pick('pdf');
      const info = await until(async () => (await targets()).find(({ url, type }) => type === 'page' && url.includes('/print.html')), 'the print page');
      const print = await attach(info.targetId);
      await until(() => print.eval(`document.body.dataset.ready === 'true'`), 'the printable chat');
      const text = await print.eval(`document.querySelector('main').textContent`);
      assert.deepEqual(unique(text), expected(130));
      assert.match(await print.eval('document.title'), /^Test chat 测试 \d{4}-\d\d-\d\d$/);
      assert.equal(await print.eval(`[...document.images].every((image) => image.naturalWidth > 0)`), true);
      assert.ok((await print.eval(`document.querySelectorAll('math').length`)) >= 50);
      const { data } = await print.call('Page.printToPDF', { preferCSSPageSize: false, printBackground: true });
      const file = path.join(output, 'print.pdf');
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    });
  },

  async 'choosing messages'({ check, chat, openPopup, newFile }) {
    const page = await chat('messages=60');
    const popup = await openPopup(page);
    await check('only Muse’s answers', async () => {
      await popup.pick('md', 'muse');
      const file = await newFile(() => popup.ends(), '.md');
      const text = fs.readFileSync(file.path, 'utf8');
      assert.deepEqual(unique(text), expected(60, 2, 1));
      assert.doesNotMatch(text, /^## You$/m);
      assert.match(text, /30 of 60 messages/);
    });
    const rows = (code) => popup.eval(`[...document.querySelectorAll('#messages input')]${code}`);
    await check('single messages, also with Shift, and their time labels', async () => {
      await popup.pick('md', 'pick');
      await until(() => popup.shown('picker'), 'the list');
      assert.equal(await rows('.length'), 60);
      assert.equal(await popup.eval(`document.getElementById('export-picked').disabled`), true);
      assert.match(await popup.eval(`document.querySelector('#messages li').textContent`), /You.*Sep 1, 1:07 AM[\s\S]*msg-0000 Please explain/);
      await rows('[3].click()');
      await rows(`[8].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }))`);
      await rows('[5].click()');
      assert.equal(await popup.eval(`document.getElementById('picked').textContent`), '5 of 60 chosen');
      const file = await newFile(async () => (await popup.click('#export-picked'), popup.ends()), '.md');
      const text = fs.readFileSync(file.path, 'utf8');
      assert.deepEqual(unique(text), ['msg-0003', 'msg-0004', 'msg-0006', 'msg-0007', 'msg-0008']);
      assert.deepEqual(text.match(/^\*Sep .*\*$/gm), ['*Sep 1, 1:07 AM*', '*Sep 1, 1:49 AM*']);
    });
    await check('All, None and Back', async () => {
      await popup.click('#export');
      await until(() => popup.shown('picker'), 'the list');
      await popup.click('#pick-all');
      assert.equal(await popup.eval(`document.getElementById('picked').textContent`), '60 of 60 chosen');
      await popup.click('#pick-none');
      assert.equal(await rows('.filter(({ checked }) => checked).length'), 0);
      await popup.click('#back');
      await until(() => popup.shown('options'), 'the options');
    });
    await check('the choices are remembered', async () => {
      await popup.close();
      const again = await openPopup(page);
      assert.equal(await again.eval(`document.querySelector('[name="messages"]:checked').value + document.querySelector('[name="format"]:checked').value`), 'pickmd');
    });
  },

  async 'nothing is saved when messages are missing'(tools) {
    const { check } = tools;
    const failing = expectFailure(tools);
    await check('a message that is never drawn', () => failing('messages=30&stuck=msg-0010', /^1 of 30 messages couldn’t be read, so nothing was saved/));
  },

  async 'nothing is saved when the chat changes'(tools) {
    const { check } = tools;
    const failing = expectFailure(tools);
    await check('an answer that is still being written', () => failing('messages=12&answers=text&streaming=1', /still writing/));
    await check('another chat is opened meanwhile', () => failing('messages=130', /Another chat was opened/, async (page) => {
      await sleep(1500);
      await page.eval('(openAnotherChat(), true)');
    }));
    await check('Cancel', () => failing('messages=130', /^Cancelled\. Nothing was saved\.$/, async (page, popup) => {
      await until(async () => /^Reading/.test(await popup.status()), 'the reading');
      await popup.click('#cancel');
    }));
  },

  async 'gaps that Muse itself has'({ check, chat, openPopup, newFile }) {
    await check('an empty card and broken pictures are marked and reported', async () => {
      const page = await chat('messages=30&blank=msg-0021&broken=1');
      const popup = await openPopup(page);
      await popup.pick('md');
      const file = await newFile(() => popup.ends(), '.md');
      assert.match(file.text, /^Saved 30 messages as Markdown file\. \d pictures? couldn’t be read\. Muse showed nothing for 1 message\. The export marks the places\.$/);
      const text = fs.readFileSync(file.path, 'utf8');
      assert.ok(text.includes('*[Muse showed nothing for this message]*'));
      assert.ok(text.includes('*[Picture that could not be read: A blue and orange test picture]*'));
    });
    await check('pages without a chat', async () => {
      const page = await chat('messages=0');
      const popup = await openPopup(page);
      assert.equal(await popup.status(), 'Open a chat first');
      assert.equal(await popup.eval(`document.getElementById('export').disabled`), true);
      await popup.close();
    });
  },

  async 'another website'({ check, open, openPopup }) {
    await check('the popup asks for muse.ai and does nothing', async () => {
      const page = await open('https://example.com/');
      const popup = await openPopup(page);
      assert.match(await popup.status(), /^Open a chat on muse\.ai/);
      assert.equal(await popup.shown('options'), false);
      assert.equal(await popup.error(), '');
    });
  },

  async 'long chats'({ check, chat, openPopup, newFile }) {
    await check('600 messages; the popup is closed and opened again', async () => {
      const page = await chat('messages=600&answers=table&delay=900');
      const popup = await openPopup(page);
      await popup.pick('md');
      await until(async () => /^Loading older messages… (1|2)\d\d/.test(await popup.status()), 'older messages');
      await popup.close();
      await sleep(1500);
      const again = await openPopup(page);
      assert.match(await again.status(), /^(Loading|Reading)/);
      const file = await newFile(() => again.ends(90), '.md');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(600));
    });
  },

  async 'slow connection'({ check, chat, openPopup, newFile }) {
    await check('older messages that need 3 seconds per batch', async () => {
      const page = await chat('messages=130&batch=50&delay=3000');
      const popup = await openPopup(page);
      await popup.pick('md');
      const file = await newFile(() => popup.ends(60), '.md');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(130));
    });
  },
};

fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
const server = await startServer(work);
const only = process.argv[2];
let failed = 0;

// Each group has its own browser, so the groups run at the same time.
await Promise.all(
  Object.entries(groups)
    .filter(([name]) => !only || name.includes(only))
    .map(async ([name, body], i) => {
      const dir = path.join(work, String(i));
      const downloads = path.join(dir, 'downloads');
      fs.mkdirSync(downloads, { recursive: true });
      const lines = [name];
      const check = async (title, run) => {
        const started = Date.now();
        try {
          await run();
          lines.push(`  ok    ${title} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
        } catch (error) {
          failed += 1;
          lines.push(`  FAIL  ${title}\n        ${error.message.split('\n').slice(0, 8).join('\n        ')}`);
        }
      };
      const keep = ({ name: file, path: from }) => fs.copyFileSync(from, path.join(output, file));
      const browser = await startBrowser({ profile: path.join(dir, 'profile'), extension: path.join(root, 'extension'), port: server.address().port, downloads });
      try {
        await body({ ...user(browser, downloads), check, keep });
      } catch (error) {
        failed += 1;
        lines.push(`  FAIL  ${error.message}`);
      } finally {
        await browser.quit();
      }
      console.log(lines.join('\n'));
    }),
);
server.close();
console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
