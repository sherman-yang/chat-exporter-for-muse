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
  const { clickIcon } = browser;
  const openPopup = async (page, agree = true) => {
    const popup = await clickIcon(page);
    popup.status = () => popup.eval(`document.getElementById('status').textContent`);
    popup.error = () => popup.eval(`document.getElementById('error').hidden ? '' : document.getElementById('error').textContent`);
    popup.click = (selector) => popup.eval(`(document.querySelector(${JSON.stringify(selector)}).click(), true)`);
    popup.shown = (id) => popup.eval(`!document.getElementById('${id}').hidden`);
    popup.pick = async (format, messages = 'all', pictures = false) => {
      await popup.click(`[value="${format}"]`);
      if ((await popup.eval(`document.getElementById('pictures').checked`)) !== pictures) await popup.click('#pictures');
      await popup.click(`[value="${messages}"]`);
      await popup.go('#export');
    };
    // Forgets the message of the export before, so that ends() can't take it for the new one.
    popup.go = async (button) => {
      await popup.eval(`(document.getElementById('status').textContent = '', true)`);
      await popup.click(button);
    };
    popup.ends = async (seconds = 40) => {
      await until(async () => (await popup.error()) || /^(Saved|Copied|Print page|Cancelled)/.test(await popup.status()), 'the end of the export', seconds);
      return (await popup.error()) || popup.status();
    };
    const ready = () => until(async () => (await popup.status()) !== 'Loading…', 'the popup to be ready');
    await ready();
    if (agree && (await popup.shown('consent'))) {
      await popup.click('#agree');
      await ready();
    }
    popup.choices = () => popup.eval(`[...document.querySelectorAll('#options input:checked')].map(({ value, id }) => id || value).join(' ')`);
    // Asks the page directly, as the popup does.
    popup.ask = (type, details = {}) => popup.eval(`chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => chrome.tabs.sendMessage(tab.id, ${JSON.stringify({ type, ...details })}))`);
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
const expectFailure = ({ chat, openPopup, files }) => async (query, expectedError, during, seconds) => {
  const page = await chat(query);
  const popup = await openPopup(page);
  const before = files().length;
  await popup.pick('md');
  await during?.(page, popup);
  const text = await popup.ends(seconds);
  assert.match(text, expectedError);
  // Asking for the same export again doesn't start a new one or lose the reason.
  if (!text.startsWith('Cancelled')) {
    const { id } = await popup.ask('state');
    await popup.ask('start', { id });
    const state = await popup.ask('state');
    assert.deepEqual([state.id, state.status, state.error], [id, 'failed', text]);
  }
  await sleep(300);
  assert.equal(files().length, before, 'a file was saved');
  await popup.close();
  await page.close();
};

const DEFAULTS = 'pdf pictures all';

const groups = {
  async 'all formats, 130 messages'({ check, chat, openPopup, newFile, attach, targets, scroll, call, keep }) {
    const page = await chat('messages=130');
    const popup = await openPopup(page);
    let wordButton;
    await check('the popup shows its version and the name of the chat', async () => {
      const { version } = JSON.parse(fs.readFileSync(path.join(root, 'extension/manifest.json'), 'utf8'));
      assert.equal(await popup.eval(`document.querySelector('h1').innerText`), `Chat Exporter v${version}`);
      assert.equal(await popup.status(), 'Test chat 测试');
      assert.doesNotMatch(await popup.eval('document.body.innerText'), /Unofficial/);
    });
    await check('pictures are offered for Markdown only, and included at first', async () => {
      const offered = async (format) => (await popup.click(`[value="${format}"]`), popup.shown('with-pictures'));
      assert.deepEqual([await offered('pdf'), await offered('docx'), await offered('copy'), await offered('md')], [false, false, false, true]);
      assert.equal(await popup.eval(`document.getElementById('pictures').checked`), true);
    });
    await check('the Word button shows the paper size of the file', async () => {
      await popup.click('[value="docx"]');
      wordButton = await popup.eval(`document.getElementById('export').textContent`);
      assert.match(wordButton, /^Save Word file \((A4|Letter)\)$/);
      assert.equal(await popup.eval(`document.getElementById('export-picked').textContent`), wordButton);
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
      assert.ok(text.includes('> **msg-0109 Plant space**\\\n> Ready\\\n> Video'));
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
      const [width, height] = wordButton.endsWith('(A4)') ? [11906, 16838] : [12240, 15840];
      assert.ok(xml.includes(`<w:pgSz w:w="${width}" w:h="${height}"/>`), 'the file uses the paper size on the button');
      assert.deepEqual(unique(xml), expected(130));
      assert.ok(xml.includes('<m:oMathPara>') && xml.includes('<m:nary>') && xml.includes('<m:rad>'));
      assert.ok(xml.includes('<w:tbl>') && xml.includes('<w:tblHeader/>'));
      const pictures = Object.keys(parts).filter((name) => name.startsWith('word/media/'));
      assert.ok(pictures.length >= 8, `${pictures.length} pictures`);
      assert.equal(xml.match(/<w:drawing>/g).length, pictures.length);
      for (const [, id] of xml.matchAll(/r:(?:id|embed)="(rId\d+)"/g)) assert.ok(parts['word/_rels/document.xml.rels'].includes(`Id="${id}"`), id);
      keep(file);
    });
    await check('Markdown with pictures is a ZIP file, and every picture in it is linked', async () => {
      await popup.pick('md', 'all', true);
      const file = await newFile(() => popup.ends(), '.zip');
      assert.match(file.name, /^Test chat 测试 \d{4}-\d\d-\d\d\.zip$/);
      const parts = unzip(file.path);
      const [name, ...pictures] = Object.keys(parts);
      assert.equal(name, file.name.replace(/zip$/, 'md'));
      assert.equal(file.text, `Saved 130 messages and ${pictures.length} pictures as ZIP file.`);
      const text = parts[name].toString();
      assert.deepEqual(text.match(/msg-\d{4}/g), expected(130));
      const linked = [...text.matchAll(/!\[[^\]]*\]\((images\/\d+\.(?:png|jpg))\)/g)].map(([, address]) => address);
      assert.deepEqual([...new Set(linked)], pictures);
      assert.ok(pictures.length >= 8, `${pictures.length} pictures`);
      assert.ok(/!\[A blue and orange test picture\]\(images\//.test(text));
      assert.doesNotMatch(text, /\*\[Picture/);
      for (const picture of pictures) assert.equal(parts[picture].subarray(0, 4).toString('hex').startsWith(picture.endsWith('png') ? '89504e47' : 'ffd8ff'), true, picture);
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
      await popup.pick('md', 'assistant');
      const file = await newFile(() => popup.ends(), '.md');
      const text = fs.readFileSync(file.path, 'utf8');
      assert.deepEqual(unique(text), expected(60, 2, 1));
      assert.doesNotMatch(text, /^## You$/m);
      assert.match(text, /30 of 60 messages/);
    });
    await check('only my messages, with their time labels', async () => {
      await popup.pick('md', 'user');
      const file = await newFile(() => popup.ends(), '.md');
      const text = fs.readFileSync(file.path, 'utf8');
      assert.equal(file.text, 'Saved 30 messages as Markdown file.');
      assert.deepEqual(unique(text), expected(60, 2));
      assert.doesNotMatch(text, /^## Muse$/m);
      assert.match(text, /30 of 60 messages/);
      assert.match(text, /^\*Sep 1, 1:07 AM\*$/m);
      assert.ok((await popup.eval('document.documentElement.scrollHeight')) <= 600, 'Chrome shows at most 600 pixels');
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
      const file = await newFile(async () => (await popup.go('#export-picked'), popup.ends()), '.md');
      const text = fs.readFileSync(file.path, 'utf8');
      assert.deepEqual(unique(text), ['msg-0003', 'msg-0004', 'msg-0006', 'msg-0007', 'msg-0008']);
      assert.deepEqual(text.match(/^\*Sep .*\*$/gm), ['*Sep 1, 1:07 AM*', '*Sep 1, 1:49 AM*']);
    });
    await check('All, None, Invert and Back', async () => {
      await popup.pick('md', 'pick');
      await until(() => popup.shown('picker'), 'the list');
      await popup.click('#pick-all');
      assert.equal(await popup.eval(`document.getElementById('picked').textContent`), '60 of 60 chosen');
      await popup.click('#pick-none');
      assert.equal(await rows('.filter(({ checked }) => checked).length'), 0);
      await rows('[2].click()');
      await popup.click('#pick-invert');
      assert.equal(await popup.eval(`document.getElementById('picked').textContent`), '59 of 60 chosen');
      assert.equal(await rows('[2].checked'), false);
      await popup.click('#pick-all');
      await popup.click('#pick-invert');
      assert.equal(await popup.eval(`document.getElementById('export-picked').disabled`), true, 'nothing is chosen');
      await popup.click('#back');
      await until(() => popup.shown('options'), 'the options');
    });
    await check('without pictures in the chosen messages, Markdown stays one file', async () => {
      await popup.pick('md', 'user', true);
      const file = await newFile(() => popup.ends(), '.md');
      assert.equal(file.text, 'Saved 30 messages as Markdown file.');
      assert.equal(await popup.choices(), DEFAULTS, 'after an export');
      await popup.pick('md', 'pick', false);
      await until(() => popup.shown('picker'), 'the list');
    });
    await check('a choice without an export is forgotten', async () => {
      assert.equal(await popup.choices(), 'md pick');
      await popup.close();
      assert.equal(await (await openPopup(page)).choices(), DEFAULTS);
    });
  },

  async 'nothing is saved when messages are missing'(tools) {
    const { check } = tools;
    const failing = expectFailure(tools);
    await check('a message that is never drawn', () => failing('messages=30&stuck=msg-0010', /^1 of 30 messages couldn’t be read, so nothing was saved/));
  },

  async 'nothing is saved when Muse removes messages'(tools) {
    const { check } = tools;
    const failing = expectFailure(tools);
    const removed = /^muse\.ai removed 92 messages from the page while the chat was being read, so nothing was saved/;
    await check('while the chat is read', () => failing('messages=130&answers=text', removed, async (page, popup) => {
      await until(async () => /^Reading (?:9[3-9]|1\d\d) /.test(await popup.status()), 'the reading', 40);
      await page.eval('(dropOldest(), true)');
    }));
    await check('while older messages load', () => failing('messages=130&answers=text', removed, async (page, popup) => {
      await until(async () => /^Loading older messages… 130/.test(await popup.status()), 'the older messages', 40);
      await page.eval('(dropOldest(), true)');
    }));
  },

  async 'an earlier answer that is not finished'(tools) {
    const { check, chat, openPopup, newFile } = tools;
    await check('nothing is saved while it is being written', () => expectFailure(tools)('messages=30&answers=text&writing=msg-0009', /still writing/));
    await check('it is complete if it is finished in time', async () => {
      const popup = await openPopup(await chat('messages=30&answers=text&writing=msg-0009&written=24000'));
      await popup.pick('md');
      const file = await newFile(() => popup.ends(60), '.md');
      assert.equal(file.text, 'Saved 30 messages as Markdown file.');
      const text = fs.readFileSync(file.path, 'utf8');
      assert.match(text, /msg-0009 A short answer[^#]*Second paragraph/);
      assert.deepEqual(unique(text), expected(30));
    });
  },

  async 'parts of a message that load late'({ check, chat, openPopup, newFile }) {
    await check('they are in the file', async () => {
      const popup = await openPopup(await chat('messages=30&answers=text&part=msg-0005&arrives=24000'));
      await popup.pick('md');
      const file = await newFile(() => popup.ends(60), '.md');
      assert.equal(file.text, 'Saved 30 messages as Markdown file.');
      assert.ok(fs.readFileSync(file.path, 'utf8').includes('The late part'));
    });
    await check('if they never arrive, the place is marked', async () => {
      const popup = await openPopup(await chat('messages=30&answers=text&part=msg-0005'));
      await popup.pick('md');
      const file = await newFile(() => popup.ends(60), '.md');
      assert.equal(file.text, 'Saved 30 messages as Markdown file. Muse was still loading a part of 1 message. The export marks the places.');
      const text = fs.readFileSync(file.path, 'utf8');
      assert.match(text, /msg-0005 A short answer[^#]*\n\n\*\[Muse was still loading a part of this message\]\*/);
      assert.deepEqual(unique(text), expected(30));
    });
  },

  async 'older messages in a very tall window'({ check, chat, openPopup, newFile }) {
    await check('they are not missed, although the chat fits into it', async () => {
      const page = await chat('messages=130&answers=text&gap=12000&delay=1000');
      await page.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 9000, deviceScaleFactor: 1, mobile: false });
      await page.eval('(loadOlder(), true)'); // nothing can be scrolled
      const popup = await openPopup(page);
      await popup.pick('md');
      const file = await newFile(() => popup.ends(90), '.md');
      assert.equal(file.text, 'Saved 130 messages as Markdown file.');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(130));
    });
  },

  async 'unusual content'({ check, chat, openPopup, newFile, attach, targets }) {
    const page = await chat('messages=6&answers=unusual');
    await check('emoji pictures, plain formulas, tall cells and captions are kept, buttons are not', async () => {
      const popup = await openPopup(page);
      await popup.pick('md');
      const file = await newFile(() => popup.ends(), '.md');
      assert.equal(file.text, 'Saved 6 messages as Markdown file.');
      const text = fs.readFileSync(file.path, 'utf8');
      assert.ok(text.includes('msg-0001 Great 😀 job, $x=5$'));
      assert.ok(text.includes('Prices by garden\n\n| Garden | Plant | Price |\n| --- | --- | --- |\n| North | Fern | 4 |\n|  | Mint | 2 |'));
      assert.doesNotMatch(text, /Press me/);
      assert.match(text, /Then\s+go on\./);
      await popup.close();
    });
    await check('the print page: tall cells, and Arabic from right to left', async () => {
      const popup = await openPopup(page);
      await popup.pick('pdf');
      const info = await until(async () => (await targets()).find(({ url, type }) => type === 'page' && url.includes('/print.html')), 'the print page', 40);
      const print = await attach(info.targetId);
      await until(() => print.eval(`document.body.dataset.ready === 'true'`), 'the printable chat');
      const words = await print.eval(`(() => {
        const text = [...document.querySelectorAll('main p')].find((p) => p.textContent.startsWith('مرحبا')).firstChild;
        const left = (word) => { const range = document.createRange(); const from = text.data.indexOf(word); range.setStart(text, from); range.setEnd(text, from + word.length); return range.getBoundingClientRect().left; };
        return ['مرحبا', 'ABC', 'العالم'].map(left);
      })()`);
      assert.ok(words[0] > words[1] && words[1] > words[2], `the places of the words: ${words}`);
      const [head, first, second] = await print.eval(`[...document.querySelector('table').rows].map((row) => [...row.cells].map((cell) => Math.round(cell.getBoundingClientRect().left)))`);
      assert.deepEqual([first, second], [head, head.slice(1)]);
      await print.close();
    });
    await check('drawings and embedded pages are marked', async () => {
      const popup = await openPopup(await chat('messages=2&answers=drawings'));
      await popup.pick('md');
      const file = await newFile(() => popup.ends(), '.md');
      assert.equal(file.text, 'Saved 2 messages as Markdown file. 3 drawings or embedded pages couldn’t be exported. The export marks the places.');
      assert.match(fs.readFileSync(file.path, 'utf8'), /A chart:\s+\*\[Drawing that could not be exported\]\*\s+A canvas:\s+\*\[Drawing that could not be exported\]\*\s+A page:\s+\*\[Embedded page that could not be exported\]\*\s+The end\./);
    });
    await check('a lost picture of the site itself is not asked for again', async () => {
      const popup = await openPopup(await chat('messages=2&answers=gone'));
      await popup.pick('md');
      assert.match(await popup.ends(), /^Saved 2 messages as Markdown file\. 1 picture couldn’t be read/);
      assert.ok(server.gone.length > 0 && !server.gone.includes('cors'), `${server.gone}`);
    });
  },

  async 'nothing is saved when the chat changes'(tools) {
    const { check } = tools;
    const failing = expectFailure(tools);
    await check('an answer that is still being written', () => failing('messages=12&answers=text&streaming=1', /still writing/));
    await check('the same, while Muse pauses', () => failing('messages=12&answers=text&paused=1', /still writing/));
    await check('another chat is opened meanwhile', () => failing('messages=130', /Another chat was opened/, async (page) => {
      await sleep(1500);
      await page.eval('(openAnotherChat(), true)');
    }));
    await check('Cancel', () => failing('messages=130', /^Cancelled\. Nothing was saved\.$/, async (page, popup) => {
      await until(async () => /^Reading/.test(await popup.status()), 'the reading');
      assert.match(await popup.eval(`document.getElementById('hint').textContent`), /^Stay in this chat/);
      await popup.click('#cancel');
      await popup.ends();
      assert.equal(await popup.choices(), 'md all', 'kept for the next try');
    }));
  },

  async 'gaps that Muse itself has'({ check, chat, openPopup, newFile, attach, targets }) {
    await check('an empty card and broken pictures are marked and reported', async () => {
      const page = await chat('messages=30&blank=msg-0021&broken=1');
      const popup = await openPopup(page);
      await popup.pick('md');
      const file = await newFile(() => popup.ends(), '.md');
      assert.match(file.text, /^Saved 30 messages as Markdown file\. \d pictures? couldn’t be read\. Muse showed nothing for 1 message\. The export marks the places\.$/);
      const text = fs.readFileSync(file.path, 'utf8');
      assert.ok(text.includes('*[Muse showed nothing for this message]*'));
      assert.ok(text.includes('*[Picture that could not be read: A blue and orange test picture]*'));
      // My own messages have no pictures and no cards.
      await popup.pick('md', 'user');
      const mine = await newFile(() => popup.ends(), '.md');
      assert.equal(mine.text, 'Saved 15 messages as Markdown file.');
      await popup.pick('pdf');
      const info = await until(async () => (await targets()).find(({ url, type }) => type === 'page' && url.includes('/print.html')), 'the print page', 40);
      const print = await attach(info.targetId);
      await until(() => print.eval(`document.body.dataset.ready === 'true'`), 'the printable chat');
      assert.match(await print.eval(`document.getElementById('status').textContent`), /^\d pictures? couldn’t be read\. Muse showed nothing for 1 message\. The export marks the places\. In the print window/);
      await print.close();
    });
    await check('pages without a chat', async () => {
      const page = await chat('messages=0');
      const popup = await openPopup(page);
      assert.equal(await popup.status(), 'Open a chat first');
      assert.equal(await popup.eval(`document.getElementById('export').disabled`), true);
      await popup.close();
    });
  },

  async 'pictures that need patience'({ check, chat, openPopup, newFile }) {
    const media = (file) => Object.keys(unzip(file.path)).filter((name) => name.startsWith('word/media/')).length;
    const exportWith = async (kind) => {
      const popup = await openPopup(await chat(`messages=30&answers=picture&pictures=${kind}`));
      await popup.pick('docx');
      return newFile(() => popup.ends(), '.docx');
    };
    const copies = (kind) => [...server.copies].filter(([url]) => url.startsWith(`/${kind}.png`)).map(([, count]) => count);
    await check('a first try that fails', async () => {
      const file = await exportWith('flaky');
      assert.equal(file.text, 'Saved 30 messages as Word file.');
      assert.equal(media(file), copies('flaky').length);
      assert.deepEqual([...new Set(copies('flaky'))], [2]);
    });
    await check('a server that doesn’t allow copies', async () => {
      const file = await exportWith('refused');
      assert.match(file.text, /^Saved 30 messages as Word file\. 14 pictures couldn’t be read\. The export marks the places\.$/);
      assert.equal(media(file), 0);
      assert.deepEqual([...new Set(copies('refused'))], [2]);
    });
  },

  async 'pictures that take 17 seconds'({ check, chat, openPopup, newFile }) {
    await check('they are in the file', async () => {
      const popup = await openPopup(await chat('messages=8&answers=picture&pictures=slow'));
      await popup.pick('docx');
      await until(async () => (await popup.status()) === 'Loading pictures…', 'the pictures', 30);
      const file = await newFile(() => popup.ends(60), '.docx');
      assert.equal(file.text, 'Saved 8 messages as Word file.');
      assert.equal(Object.keys(unzip(file.path)).filter((name) => name.startsWith('word/media/')).length, 4);
    });
  },

  async 'gaps that a second try fills'({ check, chat, openPopup }) {
    await check('after gaps, the chat is read again', async () => {
      const page = await chat('messages=30&broken=1');
      const popup = await openPopup(page);
      await popup.pick('md');
      assert.match(await popup.ends(), /couldn’t be read/);
      await page.eval('(recover(), true)');
      await sleep(500);
      await popup.pick('md');
      assert.equal(await popup.ends(), 'Saved 30 messages as Markdown file.');
    });
  },

  async 'before the user agrees'({ check, chat, openPopup }) {
    await check('nothing is read, and the choice is remembered', async () => {
      const page = await chat('messages=12');
      const popup = await openPopup(page, false);
      assert.equal(await popup.status(), 'Before you start');
      assert.match(await popup.eval('document.body.innerText'), /Unofficial, not affiliated with Meta · Privacy/);
      assert.deepEqual([await popup.shown('consent'), await popup.shown('options'), await popup.shown('feedback')], [true, false, false]);
      await sleep(500);
      await assert.rejects(popup.ask('state'), /Receiving end does not exist/, 'capture.js is not in the page');
      await popup.close();
      const second = await openPopup(page, false);
      assert.equal(await second.shown('consent'), true, 'closing the window is no agreement');
      await second.click('#agree');
      await until(() => second.shown('options'), 'the options');
      assert.deepEqual([await second.shown('consent'), await second.shown('feedback')], [false, true]);
      const links = await second.eval(`[...document.querySelectorAll('#feedback a')].map((link) => [link.textContent.trim(), link.href, link.offsetTop])`);
      assert.deepEqual(links.map(([text]) => text), ['Tell me', 'Rate', 'Star on GitHub']);
      assert.ok(links.every(([, href, top]) => href.startsWith('https://') && top === links[0][2]), 'three links in one row');
      await second.close();
      const third = await openPopup(page, false);
      assert.equal(await third.shown('consent'), false);
    });
  },

  async 'lost answers'({ check, chat, openPopup, newFile }) {
    await check('every question is asked again, but the chat is read only once', async () => {
      const page = await chat('messages=30');
      const popup = await openPopup(page);
      // Each question gets lost on the way there, then its answer on the way back. "start"
      // arrives a second time only when the export is finished.
      await popup.eval(`(() => {
        const send = chrome.tabs.sendMessage.bind(chrome.tabs);
        const seen = {};
        window.starts = [];
        chrome.tabs.sendMessage = async (tab, message, options) => {
          const time = (seen[message.type] = (seen[message.type] ?? 0) + 1);
          if (message.type === 'start') starts.push(message.id);
          if (time === 1) return undefined;
          if (message.type === 'start' && time === 3) while ((await send(tab, { type: 'state' }, options)).status !== 'done') await new Promise((resolve) => setTimeout(resolve, 100));
          const answer = await send(tab, message, options);
          if (message.type === 'start' && time === 3) window.after = (await send(tab, { type: 'state' }, options)).status;
          return time === 2 ? undefined : answer;
        };
      })()`);
      await popup.pick('md');
      const file = await newFile(() => popup.ends(), '.md');
      assert.equal(file.text, 'Saved 30 messages as Markdown file.');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(30));
      const starts = await popup.eval('starts');
      assert.deepEqual([starts.length, new Set(starts).size], [3, 1]);
      assert.equal(await popup.eval('after'), 'done', 'the third start does not read again');
      await popup.ask('cancel', { id: 'another export' });
      assert.equal((await popup.ask('state')).status, 'done');
    });
    await check('without any answer, a clear message', async () => {
      const popup = await openPopup(await chat('messages=12'));
      await popup.eval(`(chrome.tabs.sendMessage = async () => undefined, true)`);
      await popup.pick('md');
      await until(async () => (await popup.status()) === 'Waiting for the Muse page…', 'the hint');
      assert.equal(await popup.ends(), 'The Muse page didn’t answer. Nothing was saved. Please try again.');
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

  async 'the popup is closed before a failure'({ check, chat, openPopup }) {
    await check('a failure is told at the next opening, but only once', async () => {
      const page = await chat('messages=12&stuck=msg-0003');
      const popup = await openPopup(page);
      await popup.pick('md');
      await sleep(500);
      await popup.close();
      await sleep(38000);
      const again = await openPopup(page);
      assert.match(await again.ends(), /^1 of 12 messages couldn’t be read, so nothing was saved/);
      await again.close();
      const third = await openPopup(page);
      assert.deepEqual([await third.error(), await third.status()], ['', 'Test chat 测试']);
    });
  },

  async 'the popup is closed before the end'({ check, chat, openPopup, newFile }) {
    await check('a finished export needs one more click', async () => {
      const page = await chat('messages=30');
      const popup = await openPopup(page);
      await popup.pick('md');
      await sleep(500);
      await popup.close();
      await sleep(30000);
      const again = await openPopup(page);
      assert.equal(await again.status(), 'The chat is ready to export.');
      const started = Date.now();
      await again.pick('md');
      const file = await newFile(() => again.ends(), '.md');
      assert.ok(Date.now() - started < 4000, 'the chat is not read again');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(30));
    });
  },

  async 'a loading sign that comes late'({ check, chat, openPopup, newFile }) {
    await check('5 seconds of silence before each batch', async () => {
      const popup = await openPopup(await chat('messages=130&gap=5000&delay=2000'));
      await popup.pick('md');
      const file = await newFile(() => popup.ends(80), '.md');
      assert.equal(file.text, 'Saved 130 messages as Markdown file.');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(130));
    });
  },

  // Chrome closes the popup as soon as the user clicks somewhere else.
  async 'the popup is closed while the file is made'({ check, chat, openPopup, files, newFile }) {
    const page = await chat('messages=30&answers=text');
    for (const format of ['docx', 'md']) {
      await check(`the export is offered again, ${format}`, async () => {
        const popup = await openPopup(page);
        // The file can't be finished before the popup is closed.
        await popup.eval(`(() => {
          const send = chrome.tabs.sendMessage.bind(chrome.tabs);
          chrome.tabs.sendMessage = (tab, message, options) => (message.type === 'part' ? new Promise(() => {}) : send(tab, message, options));
          return true;
        })()`);
        const before = files().length;
        await popup.pick(format, 'user');
        await until(async () => (await popup.status()) === 'Creating the file…', 'the file to be made', 60);
        await popup.close();
        await sleep(500);
        assert.equal(files().length, before, 'no file yet');
        const again = await openPopup(page);
        assert.equal(await again.status(), 'The chat is ready to export.');
        assert.equal(await again.choices(), `${format} user`);
        await again.go('#export');
        const file = await newFile(() => again.ends(), `.${format}`);
        assert.match(file.text, /^Saved 15 messages/);
        await again.close();
        const third = await openPopup(page);
        assert.deepEqual([await third.status(), await third.choices()], ['Test chat 测试', DEFAULTS]);
        await third.close();
      });
    }
  },

  async 'an old print page'({ check, chat, openPopup, newFile, attach, targets }) {
    await check('it never shows a later export', async () => {
      const page = await chat('messages=30&answers=text');
      const popup = await openPopup(page);
      await popup.pick('pdf');
      const info = await until(async () => (await targets()).find(({ url, type }) => type === 'page' && url.includes('/print.html')), 'the print page', 40);
      const print = await attach(info.targetId);
      const ready = () => until(() => print.eval(`document.body.dataset.ready === 'true'`), 'the printable chat');
      const count = async () => unique(await print.eval(`document.querySelector('main').textContent`)).length;
      await ready();
      assert.equal(await count(), 30);
      await print.call('Page.reload');
      await sleep(500);
      await ready();
      assert.equal(await count(), 30, 'the same export again');
      const again = await openPopup(page);
      assert.equal(await again.status(), 'Test chat 测试', 'the PDF export is finished');
      await again.pick('md', 'user');
      await newFile(() => again.ends(), '.md');
      await print.call('Page.reload');
      await until(async () => /^This export is no longer available/.test(await print.eval(`document.getElementById('status').textContent`)), 'the message');
      assert.equal(await count(), 0);
    });
  },

  async 'the extension is updated during an export'({ check, chat, openPopup, newFile, call, scroll }) {
    await check('the old reading stops, and the next export is complete', async () => {
      const page = await chat('messages=130&answers=text&delay=3000');
      const popup = await openPopup(page);
      await popup.pick('docx');
      await sleep(1500);
      await popup.close();
      await call('Extensions.loadUnpacked', { path: path.join(root, 'extension') });
      await sleep(1500);
      const places = [];
      for (let i = 0; i < 10; i++) places.push(await scroll(page)), await sleep(100);
      assert.equal(new Set(places).size, 1, `it still scrolls: ${places}`);
      const again = await openPopup(page);
      await again.pick('md');
      const file = await newFile(() => again.ends(60), '.md');
      assert.equal(file.text, 'Saved 130 messages as Markdown file.');
    });
  },

  async 'silent at first, without a sign'({ check, chat, openPopup, newFile }) {
    await check('every message, with a warning', async () => {
      const popup = await openPopup(await chat('messages=130&batch=100&answers=text&signless=1&delay=12000'));
      await popup.pick('md');
      const file = await newFile(() => popup.ends(90), '.md');
      assert.match(file.text, /^muse\.ai may not have loaded the oldest messages/);
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(130));
    });
  },

  async 'silent at first, then a sign'({ check, chat, openPopup, newFile }) {
    await check('every message', async () => {
      const popup = await openPopup(await chat('messages=130&batch=100&answers=text&gap=12000&delay=1000'));
      await popup.pick('md');
      const file = await newFile(() => popup.ends(90), '.md');
      assert.equal(file.text, 'Saved 130 messages as Markdown file.');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(130));
    });
  },

  async 'the icon with other tabs'({ check, id, chat, open, openPopup }) {
    const other = await open(`chrome-extension://${id}/print.html`);
    const badge = () => other.eval('chrome.action.getBadgeText({})');
    const shows = (pattern) => until(async () => pattern.test(await badge()), `${pattern} on the icon`, 60);
    const freeze = (tab) => tab.call('Page.setWebLifecycleState', { state: 'frozen' });
    const web = await open('https://example.com/');
    await check('a frozen Muse tab doesn’t bring back an old sign', async () => {
      const frozen = await chat('messages=12&answers=text');
      await (await openPopup(frozen)).close();
      const page = await chat('messages=12&answers=text');
      const popup = await openPopup(page);
      await popup.pick('docx');
      await popup.close();
      await freeze(frozen);
      // Pages load all the time, so that some question is open when the export is finished.
      for (let done = false; !done; done = (await badge()) === '✓') await web.call('Page.reload'), await sleep(200);
      for (let i = 0; i < 25; i++) assert.equal(await badge(), '✓'), await sleep(100);
      await page.close();
      await shows(/^$/);
      await frozen.close();
    });
    await check('a frozen export stays paused', async () => {
      const page = await chat('messages=130&answers=text&delay=1500');
      const popup = await openPopup(page);
      await popup.pick('docx');
      await popup.close();
      await web.call('Page.bringToFront');
      await shows(/^II$/);
      await freeze(page);
      await web.call('Page.reload');
      await sleep(2500);
      assert.equal(await badge(), 'II');
      await page.close();
      await shows(/^$/);
    });
    await check('new messages after the reading remove the sign, and the popup says so once', async () => {
      const page = await chat('messages=12&answers=text');
      let popup = await openPopup(page);
      await popup.pick('docx', 'user');
      await popup.close();
      await shows(/^✓$/);
      assert.match(await other.eval('chrome.action.getTitle({})'), /Go to the Muse tab/);
      await page.eval('(addMessages(2), true)');
      await shows(/^$/);
      popup = await openPopup(page);
      assert.deepEqual([await popup.status(), await popup.choices()], ['The chat has changed. Please export it again.', 'docx user']);
      await popup.close();
      popup = await openPopup(page);
      assert.deepEqual([await popup.status(), await popup.choices()], ['Test chat 测试', DEFAULTS]);
      await popup.close();
    });
  },

  async 'progress on the icon'({ check, id, chat, open, openPopup, newFile }) {
    const page = await chat('messages=130&delay=1500');
    // Any page of the extension can read the icon.
    const other = await open(`chrome-extension://${id}/print.html`);
    const badge = () => other.eval('chrome.action.getBadgeText({})');
    const title = () => other.eval('chrome.action.getTitle({})');
    const shows = (pattern) => until(async () => pattern.test(await badge()), `${pattern} on the icon`, 40);
    await check('it goes on without the popup, and shows a pause in other tabs', async () => {
      assert.equal(await badge(), '');
      const popup = await openPopup(page);
      await popup.pick('docx', 'user');
      await popup.close();
      await shows(/^…$/);
      await other.call('Page.bringToFront');
      await shows(/^II$/);
      assert.match(await title(), /Paused\. Go back to the Muse tab/);
      await page.call('Page.bringToFront');
      await shows(/^\d\d?%$/);
      await shows(/^✓$/);
    });
    await check('the popup still has the choices of this export, then the defaults', async () => {
      const popup = await openPopup(page);
      assert.equal(await popup.status(), 'The chat is ready to export.');
      assert.equal(await popup.choices(), 'docx user');
      await popup.go('#export');
      assert.equal((await newFile(() => popup.ends(), '.docx')).text, 'Saved 65 messages as Word file.');
      assert.equal(await popup.choices(), DEFAULTS);
      await shows(/^$/);
      assert.equal(await title(), 'Chat Exporter for Muse');
      await popup.close();
    });
    await check('an export that stops shows it until the popup has told why', async () => {
      const second = await chat('messages=130&delay=1500');
      let popup = await openPopup(second);
      await popup.pick('md');
      await popup.close();
      await shows(/^…$/);
      await second.eval('(openAnotherChat(), true)');
      await shows(/^!$/);
      popup = await openPopup(second);
      await until(async () => /Another chat was opened/.test(await popup.error()), 'the reason');
      await shows(/^$/);
      await popup.close();
      await second.close();
    });
    for (const [what, leave] of [['reloaded', (tab) => tab.call('Page.reload')], ['closed', (tab) => tab.close()]]) {
      await check(`nothing is left on the icon when the tab is ${what}`, async () => {
        const tab = await chat('messages=130&delay=1500');
        const popup = await openPopup(tab);
        await popup.pick('md');
        await popup.close();
        await shows(/^…$/);
        await leave(tab);
        await shows(/^$/);
        await sleep(1500);
        assert.equal(await badge(), '');
      });
    }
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

  ...Object.fromEntries(
    [5, 10, 20].map((seconds) => [
      `very slow connection, ${seconds} seconds`,
      async ({ check, chat, openPopup, newFile }) =>
        check('every message, also when the first batch is that slow', async () => {
          const page = await chat(`messages=130&gap=1500&delay=${seconds * 1000}`);
          const popup = await openPopup(page);
          await popup.pick('md');
          const file = await newFile(() => popup.ends(80), '.md');
          assert.equal(file.text, 'Saved 130 messages as Markdown file.');
          assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(130));
        }),
    ]),
  ),

  async 'older messages that never arrive'(tools) {
    await tools.check('nothing is saved', () => expectFailure(tools)('messages=130&delay=600000', /keeps loading older messages, but none arrive/, undefined, 60));
  },

  async 'doubts about the oldest messages'({ check, chat, openPopup, newFile, attach, targets }) {
    const warning = /^muse\.ai may not have loaded the oldest messages/;
    const page = await chat('messages=130&fails=1');
    const popup = await openPopup(page);
    await check('a failed batch leads to a warning', async () => {
      await popup.pick('md');
      const file = await newFile(() => popup.ends(), '.md');
      assert.match(file.text, warning);
      assert.equal(await popup.status(), 'Saved 38 messages as Markdown file.');
    });
    await check('the warning is on the print page too', async () => {
      await popup.pick('pdf');
      const info = await until(async () => (await targets()).find(({ url, type }) => type === 'page' && url.includes('/print.html')), 'the print page', 40);
      const print = await attach(info.targetId);
      await until(() => print.eval(`document.body.dataset.ready === 'true'`), 'the printable chat');
      assert.match(await print.eval(`document.getElementById('status').textContent`), warning);
      await print.close();
    });
    await check('a new try keeps the warning until the older messages arrive', async () => {
      const again = await openPopup(page); // the print page has closed the first one
      await again.pick('md');
      assert.match((await newFile(() => again.ends(), '.md')).text, warning);
      await page.eval('(recover(), true)');
      await again.pick('md');
      const file = await newFile(() => again.ends(), '.md');
      assert.equal(file.text, 'Saved 130 messages as Markdown file.');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(130));
    });
    await check('so does a slow batch without a loading sign', async () => {
      const slow = await chat('messages=130&delay=3500&signless=1');
      const other = await openPopup(slow);
      await other.pick('md');
      assert.match(await other.ends(60), warning);
      assert.equal(await other.status(), 'Saved 130 messages as Markdown file.');
    });
  },

  async 'the user goes to another tab'({ check, chat, open, openPopup, newFile }) {
    await check('the reading waits, then goes on', async () => {
      const page = await chat('messages=130&delay=2000');
      const popup = await openPopup(page);
      await popup.pick('md');
      await sleep(500);
      const other = await open('https://example.com/');
      await other.call('Page.bringToFront');
      await until(() => page.eval('document.hidden'), 'the page to be hidden');
      await sleep(6000);
      await page.call('Page.bringToFront');
      await page.eval('document.hidden');
      const again = await openPopup(page);
      const file = await newFile(() => again.ends(60), '.md');
      assert.deepEqual(unique(fs.readFileSync(file.path, 'utf8')), expected(130));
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

// Each group has its own browser. Several run at the same time, the slowest groups first.
const SLOW = ['very slow connection, 20', 'silent at first', 'icon with other tabs', 'older messages that never', 'long chats', 'progress on the icon', 'comes late', '17 seconds', 'very slow connection, 10', 'slow connection', 'popup is closed', 'doubts', 'gaps', 'missing'];
const rank = (name) => {
  const place = SLOW.findIndex((slow) => name.includes(slow));
  return place < 0 ? SLOW.length : place;
};
const queue = Object.entries(groups)
  .filter(([name]) => !only || name.includes(only))
  .sort(([a], [b]) => rank(a) - rank(b))
  .map(([name, body], i) => async () => {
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
  });
const AT_ONCE = 6;
await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (queue.length > 0) await queue.shift()(); }));
server.close();
console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
