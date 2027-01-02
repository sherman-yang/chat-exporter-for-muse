// What all formats have in common.
export const SPEAKERS = { user: 'You', assistant: 'Muse' };

const two = (number) => String(number).padStart(2, '0');
const day = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export function subtitle({ count, total, date }) {
  const messages = `${count === total ? '' : `${count} of `}${total} message${total === 1 ? '' : 's'}`;
  return `Exported from muse.ai on ${day(date)} at ${two(date.getHours())}:${two(date.getMinutes())} · ${messages}`;
}

// A name that is allowed on macOS, Windows and Linux, which count its length in different ways.
export function fileName({ title, date }, extension) {
  const safe = title.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
  const characters = [...safe].slice(0, 80);
  while (new TextEncoder().encode(characters.join('')).length > 200) characters.pop();
  return `${characters.join('').trim() || 'Muse chat'} ${day(date)}.${extension}`;
}

export const pictureNote = (alt) => (alt ? `Picture: ${alt}` : 'Picture');
export const missingPictureNote = (alt) => (alt ? `Picture that could not be read: ${alt}` : 'Picture that could not be read');
export const pictureBytes = ({ data }) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
export const EMPTY_NOTE = 'Muse showed nothing for this message';

export const LOST_NOTES = {
  drawing: 'Drawing that could not be exported',
  page: 'Embedded page that could not be exported',
  loading: 'Muse was still loading a part of this message',
};

// Things that a complete export still can't show. They are marked in the file too.
export function gaps({ unreadable, empty, unloaded, drawings }) {
  const list = [];
  if (unreadable) list.push(`${unreadable} picture${unreadable === 1 ? '' : 's'} couldn’t be read`);
  if (empty) list.push(`Muse showed nothing for ${empty} message${empty === 1 ? '' : 's'}`);
  if (unloaded) list.push(`Muse was still loading a part of ${unloaded} message${unloaded === 1 ? '' : 's'}`);
  if (drawings) list.push(`${drawings} drawing${drawings === 1 ? '' : 's'} or embedded page${drawings === 1 ? '' : 's'} couldn’t be exported`);
  return list.length > 0 ? `${list.join('. ')}. The export marks the places.` : '';
}

export const UNSURE = 'muse.ai may not have loaded the oldest messages. Please check that the export starts with the first message of the chat.';

// For Word files, which may not contain control characters or broken surrogate pairs.
export const xml = (text) =>
  String(text)
    .toWellFormed()
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- text direction --------------------------------------------------------------

const RTL = '[\\p{Script=Arabic}\\p{Script=Hebrew}\\p{Script=Syriac}\\p{Script=Thaana}\\p{Script=Nko}]';
const LTR = `(?!${RTL})\\p{L}`;
const FIRST = new RegExp(`(${RTL})|${LTR}`, 'u');
const LTR_PARTS = new RegExp(`((?:${LTR})(?:(?:(?!${RTL})[^])*(?:${LTR}|\\p{N}))?)`, 'u');
const RTL_PARTS = new RegExp(`(${RTL}(?:(?:(?!${LTR})[^])*${RTL})?)`, 'u');

// As browsers do it: the first letter decides. Undefined for a text without letters.
export function directionOf(text) {
  const first = FIRST.exec(text);
  return first ? (first[1] ? 'rtl' : 'ltr') : undefined;
}

// Splits a text where its direction changes, as [text, is from right to left].
export function directionParts(text, isRtl) {
  return text
    .split(isRtl ? LTR_PARTS : RTL_PARTS)
    .map((part, i) => [part, isRtl === (i % 2 === 0)])
    .filter(([part]) => part);
}

// The words of inline parts or of blocks, to find their direction.
export const wordsIn = (list) =>
  list
    .map((item) => {
      if (item.t === 'text') return item.x ? '' : item.s;
      if (item.c) return wordsIn(item.c);
      if (item.lines) return item.lines.join(' ');
      if (item.items) return item.items.map(({ blocks }) => wordsIn(blocks)).join(' ');
      if (item.rows) return item.rows.flatMap(({ cells }) => cells.map(({ blocks }) => wordsIn(blocks))).join(' ');
      return item.blocks ? wordsIn(item.blocks) : '';
    })
    .join(' ');
