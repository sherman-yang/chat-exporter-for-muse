import { fetchChat } from './chat.js';
import { fileName } from './formats/common.js';
import { buildPage } from './formats/print.js';

const $ = (id) => document.getElementById(id);

try {
  const tabId = Number(location.hash.slice(1));
  if (!tabId) throw new Error('Open this page from the popup of the extension.');
  const chat = await fetchChat(tabId).catch((error) => {
    throw /Receiving end does not exist/.test(error.message) ? new Error('The Muse tab is closed or was reloaded. Export the chat again.') : error;
  });
  document.querySelector('main').append(buildPage(chat));
  // Chrome suggests the title as the name of the PDF file.
  document.title = fileName(chat, 'pdf').replace(/\.pdf$/, '');
  await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  await document.fonts.ready;
  $('status').textContent = 'In the print window, choose “Save as PDF” as the destination.';
  $('print').hidden = false;
  $('print').addEventListener('click', () => print());
  document.body.dataset.ready = 'true';
  setTimeout(() => print(), 300);
} catch (error) {
  $('status').textContent = error.message;
}
