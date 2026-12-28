import { ask, fetchChat } from './chat.js';
import { fileName } from './formats/common.js';
import { toDocx } from './formats/docx.js';
import { toMarkdown } from './formats/markdown.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['options', 'progress', 'picker', 'copy-now'];
const BUTTONS = { pdf: 'Open print window', docx: 'Save Word file', md: 'Save Markdown file', copy: 'Copy as Markdown' };
const POLL_MS = 150;
// Countries that print on Letter paper. The others use A4.
const LETTER = /-(US|CA|MX|PH|CL|CO|VE|CR|GT|PA|DO|PR|NI|SV)\b/i;

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
let stopped = false;

const plural = (count, word) => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;
const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

function show(view) {
  for (const id of VIEWS) $(id).hidden = id !== view;
}

function fail(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

// The last choices, kept in the storage of this extension.
function restore() {
  const saved = JSON.parse(localStorage.getItem('choices') ?? '{}');
  for (const name of ['format', 'messages']) {
    const input = [...document.getElementsByName(name)].find(({ value }) => value === saved[name]);
    if (input) input.checked = true;
  }
}

function update() {
  const picking = chosen('messages') === 'pick';
  $('export').textContent = picking ? 'Show messages' : BUTTONS[chosen('format')];
  $('export-picked').textContent = BUTTONS[chosen('format')];
  localStorage.setItem('choices', JSON.stringify({ format: chosen('format'), messages: chosen('messages') }));
}

async function ready(message) {
  const { title, hasChat } = await ask(tab.id, 'state');
  $('status').textContent = message ?? (hasChat ? title : 'Open a chat first');
  show('options');
  $('export').disabled = !hasChat;
}

// Follows the capture in the page until it ends. Returns null if it was cancelled.
async function follow() {
  show('progress');
  stopped = false;
  for (;;) {
    const state = await ask(tab.id, 'state');
    if (state.status === 'done') return state;
    if (state.status === 'failed') throw new Error(state.error);
    if (stopped || state.status === 'idle' || state.status === 'cancelled') return null;
    if (state.waiting) $('status').textContent = 'Paused. Go back to the Muse tab to continue.';
    else if (state.status === 'loading') $('status').textContent = `Loading older messages… ${state.found || ''}`;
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

// Things that a complete export still can't show. They are marked in the file too.
function notes({ unreadable, empty }) {
  const list = [];
  if (unreadable) list.push(`${plural(unreadable, 'picture')} couldn’t be read`);
  if (empty) list.push(`Muse showed nothing for ${plural(empty, 'message')}`);
  return list.length > 0 ? ` ${list.join('. ')}. The export marks the places.` : '';
}

async function exportMessages(ids, state) {
  if (ids.length === 0) throw new Error('There are no messages to export.');
  if (!(await ask(tab.id, 'choose', { ids }))?.ok) throw new Error('The chat has changed. Please export it again.');
  const format = chosen('format');
  if (format === 'pdf') {
    await chrome.tabs.create({ url: `print.html#${tab.id}`, index: tab.index + 1, windowId: tab.windowId });
    return ready(`Print page opened with ${plural(ids.length, 'message')}.${notes(state)}`);
  }
  $('status').textContent = 'Creating the file…';
  const chat = await fetchChat(tab.id);
  if (format === 'docx') {
    const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    save(await toDocx(chat, LETTER.test(navigator.language) ? 'letter' : 'a4'), type, fileName(chat, 'docx'));
    return ready(`Saved ${plural(ids.length, 'message')} as Word file.${notes(state)}`);
  }
  const text = toMarkdown(chat);
  if (format === 'md') {
    save(text, 'text/markdown', fileName(chat, 'md'));
    return ready(`Saved ${plural(ids.length, 'message')} as Markdown file.${notes(state)}`);
  }
  const done = () => ready(`Copied ${plural(ids.length, 'message')}.${notes(state)}`);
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
let readState = null;

async function finish(state) {
  if (!state) return ready('Cancelled. Nothing was saved.');
  readState = state;
  const { messages } = await ask(tab.id, 'list');
  const choice = chosen('messages');
  if (choice !== 'pick') return exportMessages(messages.filter(({ role }) => choice === 'all' || role === 'assistant').map(({ id }) => id), state);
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
    const state = await ask(tab.id, 'state');
    if (state.status === 'done') return finish(state); // read already, and nothing has changed
    await ask(tab.id, 'start');
    return finish(await follow());
  });
});
$('cancel').addEventListener('click', () => {
  stopped = true;
  ask(tab.id, 'cancel');
});
$('picker').addEventListener('submit', (event) => {
  event.preventDefault();
  attempt(() => exportMessages(boxes().filter(({ checked }) => checked).map(({ value }) => value), readState));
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
for (const [id, checked] of [['pick-all', true], ['pick-none', false]]) {
  $(id).addEventListener('click', () => {
    for (const box of boxes()) box.checked = checked;
    countPicked();
  });
}

restore();
update();
const host = tab?.url ? new URL(tab.url).hostname : '';
if (host !== 'muse.ai' && !host.endsWith('.muse.ai')) {
  $('status').textContent = 'Open a chat on muse.ai, then click the icon again.';
} else {
  attempt(async () => {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['capture.js'] });
    const { status } = await ask(tab.id, 'state');
    // This window was closed while the chat was being read. Continue where it was.
    if (status === 'loading' || status === 'reading') return finish(await follow());
    return ready();
  });
}
