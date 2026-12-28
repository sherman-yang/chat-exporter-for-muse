// Talks to capture.js in the muse.ai tab.
export const ask = (tabId, type, details = {}) => chrome.tabs.sendMessage(tabId, { type, ...details }, { frameId: 0 });

// Fetches the messages that were chosen for the export.
export async function fetchChat(tabId) {
  const items = [];
  const pictures = new Map();
  let info;
  for (let index = 0; ; index++) {
    const { pieces, more, error, ...rest } = await ask(tabId, 'part', { index });
    if (error) throw new Error(error);
    info = rest;
    for (const { item, number, picture } of pieces) {
      if (item) items.push(item);
      else pictures.set(number, picture);
    }
    if (!more) break;
  }
  const count = items.filter(({ id }) => id).length;
  if (count !== info.count) throw new Error(`Only ${count} of ${info.count} messages arrived. Nothing was saved. Please try again.`);
  return { ...info, items, pictures, date: new Date() };
}
