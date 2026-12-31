import { ask, fetchChat } from './chat.js';
import { fileName, gaps, UNSURE } from './formats/common.js';
import { buildPage } from './formats/print.js';

const $ = (id) => document.getElementById(id);

try {
  const [tab, id, key] = location.hash.slice(1).split('/');
  const tabId = Number(tab);
  if (!tabId) throw new Error('Open this page from the popup of the extension.');
  const chat = await fetchChat(tabId, key, () => ($('status').textContent = 'Waiting for the Muse page…')).catch((error) => {
    throw /Receiving end does not exist/.test(error.message) ? new Error('The Muse tab is closed or was reloaded. Export the chat again.') : error;
  });
  document.querySelector('main').append(buildPage(chat));
  // Chrome suggests the title as the name of the PDF file.
  document.title = fileName(chat, 'pdf').replace(/\.pdf$/, '');
  await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  await document.fonts.ready;
  $('status').textContent = [gaps(chat), chat.unsure ? UNSURE : 'In the print window, choose “Save as PDF” as the destination.'].join(' ').trim();
  $('print').hidden = false;
  $('print').addEventListener('click', () => print());
  document.body.dataset.ready = 'true';
  ask(tabId, 'seen', { id }).catch(() => {});
  if (!chat.unsure) setTimeout(() => print(), 300); // the user should read the warning first
} catch (error) {
  $('status').textContent = error.message;
}
