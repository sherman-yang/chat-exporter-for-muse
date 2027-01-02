// Creates the images of the store listing and the README from the current popup and print page.
// Run: node store/render-images.mjs   (CHROME=/path/to/chrome-headless-shell to choose the browser)
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const root = path.resolve(import.meta.dirname, '..');
// Fonts with the SIL Open Font License. They come with macOS; install Mukta and STIX Two on
// Linux. The license of Apple's system font doesn't allow its use in these images.
const FONT = '"Mukta Mahee", Mukta';
const MATH_FONT = '"STIX Two Math"';
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'store-images-'));

function findBrowser() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Caches' : '.cache', 'ms-playwright');
  const files = fs.existsSync(cache) ? fs.readdirSync(cache, { recursive: true }) : [];
  const found = files.filter((file) => /chromium_headless_shell-\d+\/[^/]+\/(chrome-)?headless[_-]shell$/.test(file)).sort();
  if (found.length === 0) throw new Error('chrome-headless-shell not found. Set CHROME=/path/to/it.');
  return path.join(cache, found.at(-1));
}

// The real popup and print page with a made-up chat. The part after # chooses what they show.
fs.cpSync(path.join(root, 'extension'), path.join(work, 'app'), { recursive: true });
fs.writeFileSync(
  path.join(work, 'app/stub.js'),
  `const mode = location.hash.slice(1);
const text = (s, marks) => ({ t: 'text', s, ...marks });
const cell = (s, align = 'left') => ({ align, span: 1, blocks: [{ t: 'p', c: [text(s)] }] });
const mi = (s) => ['mi', {}, s], mo = (s) => ['mo', {}, s], mn = (s) => ['mn', {}, s];
const items = [
  { time: 'May 4, 9:12 AM' },
  { id: '1', role: 'user', blocks: [{ t: 'p', c: [text('What will the garden cost, and how much grows in 6 weeks?')] }] },
  { id: '2', role: 'assistant', blocks: [
    { t: 'h', level: 3, c: [text('Costs')] },
    { t: 'table', rows: [
      { head: true, cells: [cell('Item'), cell('Amount', 'right'), cell('Price', 'right')] },
      { head: false, cells: [cell('Tomato plants'), cell('6', 'right'), cell('$18', 'right')] },
      { head: false, cells: [cell('Soil'), cell('3 bags', 'right'), cell('$24', 'right')] },
      { head: false, cells: [cell('Total'), cell('', 'right'), cell('$42', 'right')] },
    ] },
    { t: 'h', level: 3, c: [text('Growth')] },
    { t: 'p', c: [{ t: 'math', tex: '', display: true, tree: ['mrow', {}, [mi('h'), mo('='), ['msub', {}, [mi('h'), mn('0')]], mo('+'), ['mfrac', {}, [['mrow', {}, [mi('k'), mo('\\u00b7'), ['msup', {}, [mi('t'), mn('2')]]]], mn('2')]]]] }] },
    { t: 'list', ordered: false, start: 1, items: [
      { done: null, blocks: [{ t: 'p', c: [text('Water', { b: 1 }), text(' in the morning')] }] },
      { done: null, blocks: [{ t: 'p', c: [text('Feed', { b: 1 }), text(' every second week')] }] },
    ] },
  ] },
];
const messages = [
  ['user', 'May 4, 9:12 AM', 'What will the garden cost, and how much grows in 6 weeks?'],
  ['assistant', null, 'Costs: six tomato plants and three bags of soil come to $42.'],
  ['user', null, 'Which plants like shade?'],
  ['assistant', null, 'Ferns, hostas and mint do well with little sun.'],
  ['user', 'May 6, 6:40 PM', 'Make a watering plan for May.'],
  ['assistant', null, 'Water every morning in the first week, then every second day.'],
].map(([role, time, preview], i) => ({ id: String(i), role, time, preview }));
let status = 'idle';
const answers = {
  state: () => ({ id: '1', status, hasChat: true, title: 'Garden plans', found: 887, read: 512 }),
  start: () => { status = 'done'; return { id: '1' }; },
  list: () => ({ messages }),
  part: () => ({ title: 'Garden plans', total: 24, count: 2, pieces: items.map((item) => ({ item })), more: false }),
};
window.print = () => {};
window.chrome = {
  tabs: { query: async () => [{ id: 1, index: 0, url: 'https://muse.ai/' }], sendMessage: async (id, { type }) => answers[type]() },
  scripting: { executeScript: async () => {} },
  runtime: { id: '', getManifest: () => ({}) },
};
localStorage.clear();
if (mode !== 'consent') localStorage.setItem('consent', '1');
const $ = (selector) => document.querySelector(selector);
if (mode === 'copy') setTimeout(() => $('[value="copy"]').click(), 300);
if (mode === 'pick') {
  setTimeout(() => ($('[value="docx"]').click(), $('[value="pick"]').click(), $('#export').click()), 300);
  setTimeout(() => {
    $('#messages').scrollTop = 0;
    for (const i of [1, 3]) document.querySelectorAll('#messages input')[i].click();
  }, 600);
}`,
);
for (const page of ['popup.html', 'print.html']) {
  const file = path.join(work, 'app', page);
  const extra = page === 'popup.html' ? '#version { display: none } #messages { max-height: 300px; scrollbar-width: none }' : '#bar { display: none !important } main { margin: 0; padding: 40px 48px }';
  const style = `<style>body { font-family: ${FONT} } math { font-family: ${MATH_FONT} } ${extra}</style>`;
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('<script type="module"', `${style}<script src="stub.js"></script><script type="module"`));
}

const icon = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8');
const light = { page: '#d9ecee', text: '#17333a', muted: '#47626a', scheme: 'light' };
const dark = { page: '#10282d', text: '#e9f5f6', muted: '#a9c3c8', scheme: 'dark' };
const base = (width, height, css, body) => `<!doctype html><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0 }
body { width: ${width}px; height: ${height}px; overflow: hidden; font-family: ${FONT} }
svg { display: block }
${css}</style>${body}`;

// A page of the extension, enlarged. Its frame gets the height of its content.
const frame = (page, width, scale) =>
  `<div class="frame"><iframe src="app/${page}" style="width:${width}px" data-width="${width}" data-scale="${scale}"></iframe></div>
<script>setTimeout(() => {
  for (const frame of document.querySelectorAll('iframe')) {
    const { width, scale } = frame.dataset;
    const height = Math.ceil(frame.contentDocument.body.getBoundingClientRect().height);
    Object.assign(frame.style, { height: height + 'px', transform: 'scale(' + scale + ')' });
    Object.assign(frame.parentElement.style, { width: width * scale + 'px', height: height * scale + 'px' });
  }
}, 1200)</script>`;

const screenshot = (title, subtitle, right, colors = light) =>
  base(1280, 800, `
body { display: flex; align-items: center; justify-content: space-between; padding: 0 84px; background: ${colors.page}; color: ${colors.text} }
.text { width: 480px }
.text svg { width: 88px; height: 88px; margin-bottom: 26px }
h1 { font-size: 56px; line-height: 1.12; letter-spacing: -1px; text-wrap: balance }
p { margin-top: 22px; font-size: 28px; line-height: 1.4; color: ${colors.muted}; text-wrap: balance }
.frame { overflow: hidden; border-radius: 24px; box-shadow: 0 24px 70px #0004; flex: none }
iframe { border: 0; transform-origin: 0 0; color-scheme: ${colors.scheme} }`,
  `<div class="text">${icon}<h1>${title}</h1><p>${subtitle}</p></div>${right}`);

// The icon and the three files that it makes.
const artwork = (size) => `<div class="art">${icon}<div class="files"><b>PDF</b><b>DOCX</b><b>MD</b></div></div><style>
.art { display: flex; align-items: center; gap: ${size * 0.3}px }
.art svg { width: ${size}px; height: ${size}px }
.files { display: grid; gap: ${size * 0.11}px }
.files b { display: grid; place-items: center; width: ${size * 0.86}px; height: ${size * 0.34}px; border-radius: ${size * 0.08}px; background: #fff; color: #0b5a6b; font-size: ${size * 0.2}px; box-shadow: 0 ${size * 0.03}px ${size * 0.1}px #0003 }
.files b:nth-child(2) { background: #ffd166; color: #4d3800 }</style>`;
const banner = 'body { display: flex; align-items: center; justify-content: center; background: linear-gradient(120deg, #b9e0e4, #e8f4ec) }';

const images = {
  'store/images/1-formats.png': [1280, 800, 1, screenshot('Keep your whole Muse chat, or take it to another AI', 'PDF, Word or Markdown. Free, without ads or limits.', frame('popup.html#list', 340, 1.55))],
  'store/images/4-continue.png': [1280, 800, 1, screenshot('Continue in another AI', 'Copy the whole chat as Markdown and paste it there.', frame('popup.html#copy', 340, 1.55))],
  'store/images/3-choose.png': [1280, 800, 1, screenshot('Pick the messages you need', 'All, only yours, only the answers, or the ones you tick.', frame('popup.html#pick', 340, 1.45))],
  'store/images/2-result.png': [1280, 800, 1, screenshot('Tables and formulas stay intact', 'In Word, you can go on editing them.', frame('print.html#1', 540, 1.16)).replace('.text { width: 480px }', '.text { width: 440px }')],
  'store/images/5-private.png': [1280, 800, 1, screenshot('Only on your computer', 'It asks first. No server, no account, no tracking, no ads.', frame('popup.html#consent', 340, 1.45), dark)],
  'store/images/promo-small.png': [440, 280, 1, base(440, 280, banner, artwork(150))],
  'store/images/promo-marquee.png': [1400, 560, 1, base(1400, 560, `${banner} body { gap: 80px; color: #17333a } h1 { font-size: 72px; line-height: 1.08; letter-spacing: -2px } p { margin-top: 14px; font-size: 36px; line-height: 1.25; color: #47626a }`, `${artwork(230)}<div><h1>Chat Exporter<br>for Muse</h1><p>Keep your chat, or<br>take it to another AI</p></div>`)],
  'assets/screenshot.png': [340, 373, 2, null],
};

try {
  const browser = findBrowser();
  await Promise.all(
    Object.entries(images).map(async ([file, [width, height, scale, html]], i) => {
      const page = path.join(work, `${i}.html`);
      if (html) fs.writeFileSync(page, html);
      await promisify(execFile)(browser, [
        `--user-data-dir=${path.join(work, `profile-${i}`)}`,
        '--allow-file-access-from-files',
        '--hide-scrollbars',
        `--force-device-scale-factor=${scale}`,
        `--window-size=${width},${height}`,
        '--virtual-time-budget=4000',
        `--screenshot=${path.join(root, file)}`,
        `file://${html ? page : path.join(work, 'app/popup.html#list')}`,
      ]);
      console.log(file);
    }),
  );
} finally {
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
