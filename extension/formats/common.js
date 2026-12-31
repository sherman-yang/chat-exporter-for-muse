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

// Things that a complete export still can't show. They are marked in the file too.
export function gaps({ unreadable, empty }) {
  const list = [];
  if (unreadable) list.push(`${unreadable} picture${unreadable === 1 ? '' : 's'} couldn’t be read`);
  if (empty) list.push(`Muse showed nothing for ${empty} message${empty === 1 ? '' : 's'}`);
  return list.length > 0 ? `${list.join('. ')}. The export marks the places.` : '';
}

export const UNSURE = 'muse.ai may not have loaded the oldest messages. Please check that the export starts with the first message of the chat.';
