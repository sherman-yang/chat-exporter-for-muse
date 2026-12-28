// Talks to capture.js in the muse.ai tab. Every question can be asked again without harm.
export async function ask(tabId, type, details = {}) {
  for (let tries = 1; tries <= 3; tries++) {
    if (tries > 1) await new Promise((resolve) => setTimeout(resolve, 150));
    const answer = await chrome.tabs.sendMessage(tabId, { type, ...details }, { frameId: 0 });
    if (answer !== undefined) return answer; // Chrome gives undefined if an answer got lost
  }
  throw new Error('The Muse page didn’t answer. Nothing was saved. Please try again.');
}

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
