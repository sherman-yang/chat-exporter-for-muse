import { ask, fetchChat } from './chat.js';
import { fileName, gaps, UNSURE } from './formats/common.js';
import { toDocx } from './formats/docx.js';
import { markdownWithPictures, toMarkdown } from './formats/markdown.js';
import { zip } from './formats/zip.js';
import { linksFor } from './links.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['consent', 'options', 'progress', 'picker', 'copy-now'];
const BUTTONS = { pdf: 'Open print window', docx: 'Save Word file', md: 'Save Markdown file', copy: 'Copy as Markdown' };
const CHANGED = 'The chat has changed. Please export it again.';
const POLL_MS = 150;
const CONSENT = '1'; // a new number asks again, needed when the extension handles other data
// Countries that print on Letter paper. The others use A4.
const LETTER = /-(US|CA|MX|PH|CL|CO|VE|CR|GT|PA|DO|PR|NI|SV)\b/i;
const paper = () => (LETTER.test(navigator.language) ? 'letter' : 'a4');
const buttonLabel = (format) => {
  const label = BUTTONS[format];
  return format === 'docx' ? `${label} (${paper() === 'letter' ? 'Letter' : 'A4'})` : label;
};

let tab;
let running; // the ID of the export that is being read
let stopped = false;

const waiting = () => ($('status').textContent = 'Waiting for the Muse page…');
const askPage = (type, details) => ask(tab.id, type, details, waiting);

const plural = (count, word) => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;
const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

function show(view) {
  for (const id of VIEWS) $(id).hidden = id !== view;
  // Not where the user has to decide something.
  $('feedback').hidden = view === 'consent' || view === 'picker';
}

function fail(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

const choices = () => ({ format: chosen('format'), messages: chosen('messages'), pictures: $('pictures').checked });

// The page keeps the choices of an export until it has ended, for when this window is closed
// meanwhile. Every other export starts with the defaults.
function restore({ format, messages, pictures }) {
  document.querySelector(`[name="format"][value="${format}"]`).checked = true;
  document.querySelector(`[name="messages"][value="${messages}"]`).checked = true;
  $('pictures').checked = pictures;
  update();
}

function update() {
  const picking = chosen('messages') === 'pick';
  const format = chosen('format');
  $('export').textContent = picking ? 'Show messages' : buttonLabel(format);
  $('export-picked').textContent = buttonLabel(format);
  $('with-pictures').hidden = format !== 'md';
}

async function ready(message) {
  const { title, hasChat } = await askPage('state');
  $('status').textContent = message ?? (hasChat ? title : 'Open a chat first');
  show('options');
  $('export').disabled = !hasChat;
}

// Follows the capture in the page until it ends. Returns null if it was cancelled.
async function follow(id) {
  show('progress');
  running = id;
  stopped = false;
  for (;;) {
    const state = await askPage('state');
    if (state.status === 'done') return state;
    if (state.status === 'failed') {
      await askPage('seen', { id });
      throw new Error(state.error);
    }
    if (stopped || state.status === 'cancelled') return null;
    if (['idle', 'changed'].includes(state.status)) throw new Error(CHANGED);
    if (state.waiting) $('status').textContent = 'Paused. Go back to the Muse tab to continue.';
    else if (state.status === 'loading') $('status').textContent = `Loading older messages… ${state.found || ''}`;
    else if (state.status === 'pictures') $('status').textContent = 'Loading pictures…';
    else $('status').textContent = `Reading ${state.read} of ${plural(state.found, 'message')}…`;
    if (state.status === 'reading' && state.found) {
      $('bar').max = state.found;
      $('bar').value = Math.min(state.read, state.found);
    } else $('bar').removeAttribute('value');
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

function save(content, type, name) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Only now is the export finished. If this window is closed earlier, the next one offers it again.
async function saved(message, exported) {
  await askPage('seen', { id: exported.id });
  return told(message, exported);
}

async function told(message, exported) {
  await ready(`${message} ${gaps(exported)}`.trim());
  if (exported.unsure) fail(UNSURE);
  $('options').reset();
  update();
}

async function exportMessages(ids) {
  if (ids.length === 0) throw new Error('There are no messages to export.');
  const exported = await askPage('choose', { ids, choices: choices() });
  if (!exported) throw new Error(CHANGED);
  const format = chosen('format');
  if (format === 'pdf') {
    await chrome.tabs.create({ url: `print.html#${tab.id}/${exported.id}/${exported.key}`, index: tab.index + 1, windowId: tab.windowId });
    return told(`Print page opened with ${plural(ids.length, 'message')}.`, exported);
  }
  $('status').textContent = 'Creating the file…';
  const chat = await fetchChat(tab.id, exported.key, waiting);
  if (format === 'docx') {
    const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    save(await toDocx(chat, paper()), type, fileName(chat, 'docx'));
    return saved(`Saved ${plural(ids.length, 'message')} as Word file.`, exported);
  }
  if (format === 'md' && $('pictures').checked) {
    const { text, pictures } = markdownWithPictures(chat);
    if (pictures.length > 0) {
      save(await zip([[fileName(chat, 'md'), text], ...pictures], chat.date), 'application/zip', fileName(chat, 'zip'));
      return saved(`Saved ${plural(ids.length, 'message')} and ${plural(pictures.length, 'picture')} as ZIP file.`, exported);
    }
  }
  const text = toMarkdown(chat);
  if (format === 'md') {
    save(text, 'text/markdown', fileName(chat, 'md'));
    return saved(`Saved ${plural(ids.length, 'message')} as Markdown file.`, exported);
  }
  const done = () => saved(`Copied ${plural(ids.length, 'message')}.`, exported);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Chrome may ask for a new click after a long wait.
    $('status').textContent = 'The text is ready.';
    show('copy-now');
    $('copy-now').onclick = () => attempt(async () => {
      await navigator.clipboard.writeText(text);
      await done();
    });
    return undefined;
  }
  return done();
}

function messageRow({ id, role, time, preview }) {
  const row = document.createElement('li');
  const label = document.createElement('label');
  const input = Object.assign(document.createElement('input'), { type: 'checkbox', value: id });
  const text = document.createElement('div');
  const name = Object.assign(document.createElement('b'), { textContent: role === 'user' ? 'You' : 'Muse' });
  const when = Object.assign(document.createElement('small'), { textContent: time ?? '' });
  text.append(name, when, Object.assign(document.createElement('p'), { textContent: preview || '[no text]' }));
  label.append(input, text);
  row.append(label);
  return row;
}

const boxes = () => [...$('messages').querySelectorAll('input')];

function countPicked() {
  const count = boxes().filter(({ checked }) => checked).length;
  $('picked').textContent = `${count} of ${boxes().length} chosen`;
  $('export-picked').disabled = count === 0;
}

let lastBox = null;

async function finish(state) {
  if (!state) return ready('Cancelled. Nothing was saved.');
  const { messages } = (await askPage('list')) ?? {};
  if (!messages) throw new Error(CHANGED);
  const choice = chosen('messages');
  if (choice !== 'pick') return exportMessages(messages.filter(({ role }) => choice === 'all' || role === choice).map(({ id }) => id));
  $('status').textContent = state.title;
  $('messages').replaceChildren(...messages.map(messageRow));
  lastBox = null;
  countPicked();
  show('picker');
  // The newest messages are the likely ones.
  $('messages').lastElementChild?.scrollIntoView({ block: 'nearest' });
  return undefined;
}

async function attempt(action) {
  fail('');
  try {
    await action();
  } catch (error) {
    const lost = /Receiving end does not exist|message (port|channel) closed/.test(error.message);
    fail(lost ? 'The Muse tab was reloaded. Close this window and open it again.' : error.message);
    if (lost) show(null);
    else await ready().catch(() => show(null));
  }
}

$('options').addEventListener('change', update);
$('options').addEventListener('submit', (event) => {
  event.preventDefault();
  attempt(async () => {
    const state = await askPage('state');
    // Read already, and nothing has changed. After an export with gaps, a new try may bring more.
    const hasGaps = state.unsure || state.unreadable || state.empty || state.unloaded;
    if (state.status === 'done' && !(hasGaps && state.seen)) return finish(state);
    const { id } = await askPage('start', { id: crypto.randomUUID(), choices: choices() });
    return finish(await follow(id));
  });
});
$('cancel').addEventListener('click', () => {
  stopped = true;
  askPage('cancel', { id: running }).catch(() => {});
});
$('picker').addEventListener('submit', (event) => {
  event.preventDefault();
  attempt(() => exportMessages(boxes().filter(({ checked }) => checked).map(({ value }) => value)));
});
$('back').addEventListener('click', () => attempt(() => ready()));
$('messages').addEventListener('click', (event) => {
  const box = event.target.closest('input');
  if (!box) return;
  // Shift chooses everything between the last click and this one.
  if (event.shiftKey && lastBox) {
    const all = boxes();
    const [from, to] = [all.indexOf(lastBox), all.indexOf(box)].sort((a, b) => a - b);
    for (const other of all.slice(from, to + 1)) other.checked = box.checked;
  }
  lastBox = box;
  countPicked();
});
for (const [id, change] of [['pick-all', () => true], ['pick-none', () => false], ['pick-invert', (checked) => !checked]]) {
  $(id).addEventListener('click', () => {
    for (const box of boxes()) box.checked = change(box.checked);
    countPicked();
  });
}

// Reads nothing before the user has agreed, not even the address of the tab.
async function open() {
  update();
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = tab?.url ? new URL(tab.url).hostname : '';
  if (host !== 'muse.ai' && !host.endsWith('.muse.ai')) {
    $('status').textContent = 'Open a chat on muse.ai, then click the icon again.';
    show(null);
    return;
  }
  await attempt(async () => {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['capture.js'] });
    const { id, choices: earlier, status, seen } = await askPage('state');
    if (earlier && !seen && status !== 'cancelled') restore(earlier);
    // This window was closed while the chat was being read. Continue where it was, or tell
    // what has happened since.
    if (['loading', 'reading', 'pictures'].includes(status) || (status === 'failed' && !seen)) return finish(await follow(id));
    if (seen) return ready();
    if (status === 'changed') await askPage('seen', { id });
    return ready({ done: 'The chat is ready to export.', changed: CHANGED }[status]);
  });
}

$('agree').addEventListener('click', () => {
  localStorage.setItem('consent', CONSENT);
  $('status').textContent = 'Loading…';
  show(null);
  open();
});
$('decline').addEventListener('click', () => window.close());

$('version').textContent = `v${chrome.runtime.getManifest().version}`;
for (const [id, address] of Object.entries(linksFor({ id: chrome.runtime.id, manifest: chrome.runtime.getManifest() }))) $(id).href = address;

if (localStorage.getItem('consent') === CONSENT) open();
else {
  $('status').textContent = 'Before you start';
  show('consent');
}
