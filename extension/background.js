// Shows on the icon how far an export is, because Chrome closes the popup as soon as the user
// clicks somewhere else. capture.js reports every change. Nothing from the chat arrives here.
const NAME = 'Chat Exporter for Muse';
const LOOKS = {
  loading: ['…', '#0b7285', 'Loading older messages…'],
  reading: ['', '#0b7285', 'Reading the chat…'],
  pictures: ['…', '#0b7285', 'Loading pictures…'],
  paused: ['II', '#b45309', 'Paused. Go back to the Muse tab to continue.'],
  done: ['✓', '#2b7a3d', 'The chat is ready to export. Click to get the file.'],
  failed: ['!', '#c92a2a', 'The export has stopped. Click to see why.'],
};

// The same in all tabs, so that it is visible while the user works somewhere else.
function show(progress) {
  const [text, color, title] = progress ? LOOKS[progress.status] : ['', null, ''];
  chrome.action.setBadgeText({ text: progress?.percent === undefined ? text : `${progress.percent}%` });
  chrome.action.setTitle({ title: title ? `${NAME}: ${title}` : NAME });
  if (color) {
    chrome.action.setBadgeBackgroundColor({ color });
    chrome.action.setBadgeTextColor({ color: '#fff' });
  }
}

// An export ends without a report when its tab is closed or reloaded. Chrome stops this script
// when it is idle, so it asks the pages instead of remembering the tab.
async function refresh() {
  if (!(await chrome.action.getBadgeText({}))) return;
  const late = new Promise((resolve) => setTimeout(resolve, 1000));
  const tabs = await chrome.tabs.query({});
  const answers = await Promise.all(
    tabs.map(({ id }) => Promise.race([chrome.tabs.sendMessage(id, { type: 'progress' }, { frameId: 0 }).catch(() => null), late])),
  );
  show(answers.find(Boolean));
}

chrome.runtime.onMessage.addListener(({ type, progress }) => {
  if (type !== 'progress') return;
  if (progress) show(progress);
  else refresh(); // there may be an export in another tab
});
chrome.tabs.onRemoved.addListener(refresh);
chrome.tabs.onUpdated.addListener((id, { status }) => {
  if (status) refresh();
});
