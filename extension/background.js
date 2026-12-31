// Shows on the icon how far an export is, because Chrome closes the popup as soon as the user
// clicks somewhere else. capture.js reports every change. Nothing from the chat arrives here.
const NAME = 'Chat Exporter for Muse';
const LOOKS = {
  loading: ['…', '#0b7285', 'Loading older messages…'],
  reading: ['', '#0b7285', 'Reading the chat…'],
  pictures: ['…', '#0b7285', 'Loading pictures…'],
  paused: ['II', '#b45309', 'Paused. Go back to the Muse tab to continue.'],
  done: ['✓', '#2b7a3d', 'The chat is ready to export. Go to the Muse tab and click this icon to get the file.'],
  failed: ['!', '#c92a2a', 'The export has stopped. Go to the Muse tab and click this icon to see why.'],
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

let latest = 0; // counts reports and questions, because an answer may be older than the next report
let source; // the tab of the last report, unknown after Chrome has stopped this script for a while

// An export ends without a report when its tab is closed or reloaded, so this asks the pages.
async function refresh() {
  const turn = ++latest;
  if (!(await chrome.action.getBadgeText({}))) return;
  const late = new Promise((resolve) => setTimeout(resolve, 1000, 'late'));
  const tabs = await chrome.tabs.query({});
  const answers = await Promise.all(
    tabs.map(({ id }) => Promise.race([chrome.tabs.sendMessage(id, { type: 'progress' }, { frameId: 0 }).catch(() => null), late])),
  );
  if (turn !== latest) return;
  const place = answers.findIndex((answer) => answer && answer !== 'late');
  // Chrome may freeze a tab in the background. Its export only waits.
  if (place < 0 && tabs.some(({ id }, i) => answers[i] === 'late' && (source ?? id) === id)) return;
  source = tabs[place]?.id;
  show(answers[place]);
}

chrome.runtime.onMessage.addListener(({ type, progress }, { tab }) => {
  if (type !== 'progress') return;
  if (progress) {
    latest += 1;
    source = tab?.id;
    show(progress);
  } else refresh(); // there may be an export in another tab
});
chrome.tabs.onRemoved.addListener(refresh);
chrome.tabs.onUpdated.addListener((id, { status }) => {
  if (status) refresh();
});
