// Behaves like the chat page of muse.ai. Options in the address:
//   messages=130    number of messages
//   batch=80        how many older messages arrive at once
//   delay=300       how long that takes, in ms
//   answers=code    every answer is of this kind
//   stuck=msg-0010  this message is never drawn
//   blank=msg-0021  the content of this card never arrives
//   broken=1        pictures can't be loaded
//   pictures=slow   the kind of pictures, see server.mjs
//   gap=1400        pause before the loading sign appears, in ms
//   signless=1      there is no loading sign
//   fails=1         a batch of older messages never arrives, and its loading sign goes away
//   streaming=1     the last answer is still being written
//   paused=1        the same, but no new text arrives for the moment
const options = new URLSearchParams(location.search);
const number = (name, fallback) => Number(options.get(name) ?? fallback);
const all = makeMessages(number('messages', 130), options.get('answers') ?? undefined);
if (options.has('paused')) all.at(-1).html = all.at(-1).html.replace('data-hatch-markdown-streaming="false"', 'data-hatch-markdown-streaming="true"');
window.truth = all;
document.getElementById('chat-name').textContent = options.get('name') ?? 'Test chat 测试';

const main = document.querySelector('main');
main.innerHTML = '<div class="scroller" role="region" aria-label="Chat"><div class="feed"><div class="column" role="log"></div><div class="older"></div></div></div>';
const scroller = main.querySelector('.scroller');
const column = main.querySelector('.column');
// The same class names as on muse.ai: the feed is reversed too, but doesn't scroll.
const FIRST = 38;
let firstLoaded = Math.max(0, all.length - FIRST);

const plain = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent;
const surrogate = (message) =>
  `<div class="opacity-0"><span class="surrogate" data-message-search-surrogate data-message-accessibility-surrogate>${plain(message.html).replace(/[<&]/g, (c) => `&#${c.charCodeAt(0)};`)}</span></div>`;

const near = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      const message = all.find(({ id }) => id === target.dataset.messageId);
      if (isIntersecting) draw(target, message);
      else if (target.dataset.drawn) {
        // Keeps its height, so that the view doesn't jump.
        target.style.minHeight = `${target.offsetHeight}px`;
        target.innerHTML = surrogate(message);
        delete target.dataset.drawn;
      }
    }
  },
  { root: scroller, rootMargin: '400px' },
);

function draw(element, message) {
  if (element.dataset.drawn || options.get('stuck') === message.id) return;
  element.dataset.drawn = 'true';
  const kind = options.has('broken') ? 'missing' : options.get('pictures') ?? 'photo';
  const html = message.html.replaceAll('/photo.png', `/${kind}.png`);
  if (message.kind !== 'card') {
    element.innerHTML = html;
    return;
  }
  element.innerHTML = '<div class="opacity-0"><div></div></div>';
  if (options.get('blank') === message.id) return;
  setTimeout(() => {
    if (element.dataset.drawn) element.innerHTML = html;
  }, 400);
}

function elementsOf(message) {
  const element = document.createElement('div');
  element.className = 'message';
  Object.assign(element.dataset, { messageItem: 'true', messageId: message.id, messageRole: message.role, messageTurnId: message.id, messageGroupId: message.id });
  if (message.kind === 'card') element.dataset.messageHasPresentation = 'true';
  element.innerHTML = surrogate(message);
  near.observe(element);
  if (!message.time) return [element];
  const time = document.createElement('div');
  time.className = 'time';
  time.innerHTML = `<span>${message.time}</span>`;
  return [time, element];
}

column.append(...all.slice(firstLoaded).flatMap(elementsOf));
if (options.has('streaming')) {
  const last = all.at(-1);
  const grow = () => {
    last.html = last.html.replace('</p>', ' more</p>');
    const element = column.lastElementChild;
    if (element.dataset.drawn) element.innerHTML = last.html;
    element.querySelector('.ur-sm')?.setAttribute('data-hatch-markdown-streaming', 'true');
  };
  setInterval(grow, 200);
}

let loading = false;
scroller.addEventListener('scroll', () => {
  const fromTop = scroller.scrollHeight - scroller.clientHeight + scroller.scrollTop;
  if (loading || firstLoaded === 0 || fromTop > 600) return;
  loading = true;
  const older = main.querySelector('.older');
  setTimeout(() => {
    if (!options.has('signless')) older.innerHTML = '<svg role="status" aria-label="Loading" data-visualcompletion="loading-state"></svg>';
  }, number('gap', 0));
  setTimeout(() => {
    older.replaceChildren();
    if (options.has('fails')) return;
    const start = Math.max(0, firstLoaded - number('batch', 80));
    column.prepend(...all.slice(start, firstLoaded).flatMap(elementsOf));
    firstLoaded = start;
    loading = false;
  }, number('gap', 0) + number('delay', 300));
});

// The connection works again.
window.recover = () => {
  options.delete('fails');
  options.delete('broken');
  loading = false;
  for (const element of column.querySelectorAll('[data-drawn]')) {
    delete element.dataset.drawn;
    draw(element, all.find(({ id }) => id === element.dataset.messageId));
  }
};

// Muse writes on its own, for example when a task is done.
window.addMessages = (count) => {
  const more = makeMessages(all.length + count).slice(-count);
  all.push(...more);
  column.append(...more.flatMap(elementsOf));
};

// Opening another chat changes the address without a new page.
window.openAnotherChat = () => {
  history.pushState(null, '', '/thread/another');
  column.replaceChildren(...makeMessages(4).flatMap(elementsOf));
};
