// Talks to capture.js in the muse.ai tab.
const WAIT_MS = 10_000;

// Chrome gives undefined if an answer got lost. Then the question is asked again after a
// growing pause. The page answers the same question twice without doing the work twice.
export async function ask(tabId, type, details = {}, onWait = () => {}) {
  const end = Date.now() + WAIT_MS;
  for (let pause = 100; ; pause = Math.min(pause * 2, 2000)) {
    const answer = await chrome.tabs.sendMessage(tabId, { type, ...details }, { frameId: 0 });
    if (answer !== undefined) return answer;
    if (Date.now() >= end) throw new Error('The Muse page didn’t answer. Nothing was saved. Please try again.');
    onWait();
    await new Promise((resolve) => setTimeout(resolve, Math.min(pause, end - Date.now())));
  }
}

// Fetches the messages that were chosen for the export with this key.
export async function fetchChat(tabId, key, onWait) {
  const items = [];
  const pictures = new Map();
  let info;
  for (let index = 0; ; index++) {
    const { pieces, more, error, ...rest } = await ask(tabId, 'part', { index, key }, onWait);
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
