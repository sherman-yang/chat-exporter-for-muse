// Runs inside the muse.ai page after a click on the toolbar icon. It scrolls once through
// the open chat, reads every message and hands the result to the popup or the print page.
// It changes nothing on the page and sends the chat nowhere. The only requests are for
// pictures of the chat, at the addresses where the page gets them.
//
// A message becomes { id, role, blocks }. The blocks are plain data, never HTML:
//   { t: 'p', c }                       c is a list of inline parts
//   { t: 'h', level, c }
//   { t: 'list', ordered, start, items: [{ done, blocks }] }
//   { t: 'quote', blocks }
//   { t: 'code', lang, text }
//   { t: 'table', rows: [{ head, cells: [{ align, span, blocks }] }] }
//   { t: 'hr' }
//   { t: 'card', lines, href, images }
//   { t: 'empty' }                      Muse shows nothing for this message
// Inline parts:
//   { t: 'text', s, b, i, d, u, x, sup, sub, a, w }   x is code, a is the address of a link,
//                                       w means that Muse shows every space
//   { t: 'br' }
//   { t: 'math', tex, tree, display }   tree is MathML as [tag, attributes, children or text]
//   { t: 'img', image, alt, width }     image is the number of a picture, null if it can't be read
(() => {
  const isAlive = () => {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  };
  if (globalThis.museChatExporter?.isAlive()) return;
  globalThis.museChatExporter = { isAlive };

  const MESSAGE = '[data-message-id]';
  const UNDRAWN = '[data-message-search-surrogate], [data-message-accessibility-surrogate]';
  const REPLY = '.hatch-chat-reply-context-bubble';
  // Muse shows such a sign above the oldest message while it loads older ones. A sign with a
  // name of its own belongs to something else, such as the refresh of the whole chat.
  const LOADING = '[data-visualcompletion="loading-state"]';
  const LOADING_OLDER = `${LOADING}:not([data-hatch-loading-state])`;
  // Finished answers have the value "false".
  const WRITING = '[data-hatch-markdown-streaming]:not([data-hatch-markdown-streaming="false"])';

  const STEP = 0.9; // of the visible height, so that no message is skipped
  const TICK_MS = 16;
  const DRAW_MS = 4000; // how long a message in view may take to appear
  const RETRY_MS = 8000; // the same in the second try
  const QUIET_MS = 10000; // no older messages and no loading sign for this long: the start is reached
  const FIRST_QUIET_MS = 20000; // the same if no older messages have come at all, because Muse may be slow to begin
  const STUCK_MS = 40000; // a loading sign without new messages for this long: Muse is stuck
  const SIGNLESS_MS = 3000; // so slow a batch should have shown a loading sign
  const MAX_PICTURE = 2000; // pixels on the longer side
  const PICTURE_MS = 15000; // how long one try to load a picture may take
  const PICTURE_TRIES = 2;
  const PICTURES_AT_ONCE = 4;
  const WATCH_MS = 2000; // how often a chat that is ready is compared with the page
  const PART_SIZE = 8_000_000; // characters in one answer to the popup
  const ICON = 32; // pictures up to this size are decoration, such as website icons
  const CARD_ICON = 100;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  class Problem extends Error {}

  // ---- reading one message -----------------------------------------------------

  const MARKS = { STRONG: 'b', B: 'b', EM: 'i', I: 'i', DEL: 'd', S: 'd', STRIKE: 'd', U: 'u', INS: 'u', CODE: 'x', KBD: 'x', SAMP: 'x', SUP: 'sup', SUB: 'sub' };
  const IGNORED = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'TITLE']);

  // Can't be exported, so a word marks the place.
  const MEDIA = { VIDEO: 'Video', AUDIO: 'Audio' };

  const isHidden = (element) =>
    element.classList.contains('sr-only') || element.getAttribute('aria-hidden') === 'true';

  // A button with a paragraph or a heading is a card that can be clicked, not a control.
  const isControl = (element) => element.tagName === 'BUTTON' && !element.querySelector('p, h1, h2, h3, h4, h5, h6');

  // The text of an element without hidden parts. Each paragraph or separate piece of text
  // is one line. The labels of buttons are left out unless they are asked for.
  function linesOf(element, withControls = false) {
    const lines = [];
    let paragraph = null;
    const visit = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          const text = child.data.replace(/\s+/g, ' ');
          if (!text.trim()) continue;
          const parent = node.closest('p, h1, h2, h3, h4, h5, h6, li');
          if (parent && parent === paragraph) lines[lines.length - 1] += text;
          else lines.push(text);
          paragraph = parent;
        } else if (child.nodeType === Node.ELEMENT_NODE && !IGNORED.has(child.tagName) && (withControls || !isControl(child)) && !isHidden(child)) {
          if (MEDIA[child.tagName]) {
            lines.push(MEDIA[child.tagName]);
            paragraph = null;
          } else visit(child);
        }
      }
    };
    visit(element);
    return lines.map((line) => line.trim());
  }

  function webAddress(link) {
    return /^(https?|mailto|tel):$/.test(link.protocol) ? link.href : null;
  }

  // MathML as plain data.
  function mathTree(element) {
    const attributes = {};
    for (const { name, value } of element.attributes) if (name !== 'xmlns') attributes[name] = value;
    const children = element.children.length > 0 ? [...element.children].map(mathTree) : element.textContent;
    return [element.localName, attributes, children];
  }

  // Reads the messages of one export, with their pictures.
  class Reader {
    pictures = [];
    #known = new Map();
    #loads = new Map();
    #queues = [];

    // Returns the blocks, or null while Muse is still drawing the message.
    read(message) {
      if (message.querySelector(UNDRAWN)) return null;
      this.unfinished = false;
      const count = this.pictures.length;
      const blocks = this.all(message);
      if (this.unfinished) this.pictures.length = count;
      return this.unfinished || blocks.length === 0 ? null : blocks;
    }

    // Like read, but takes what is there when the waiting time is over.
    readAnyway(message) {
      if (message.querySelector(UNDRAWN)) return null;
      this.final = true;
      const blocks = this.all(message);
      this.final = false;
      return blocks.length > 0 ? blocks : [{ t: 'empty' }];
    }

    // If a message has only buttons, their labels are all there is to read.
    all(message) {
      const blocks = this.blocks(message, {});
      const lines = blocks.length > 0 ? [] : linesOf(message, true);
      return lines.length > 0 ? [{ t: 'card', lines, href: null, images: [] }] : blocks;
    }

    blocks(element, marks) {
      const blocks = [];
      let line = [];
      const endLine = () => {
        const c = tidy(line);
        if (c.length > 0) blocks.push({ t: 'p', c });
        line = [];
      };
      const add = (block) => {
        endLine();
        blocks.push(block);
      };
      const visit = (node, marks, space) => {
        for (const child of node.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) this.text(child.data, marks, space, line);
          else if (child.nodeType === Node.ELEMENT_NODE) enter(child, marks);
        }
      };
      const enter = (child, marks) => {
        const tag = child.tagName.toUpperCase();
        if (IGNORED.has(tag)) return;
        if (tag === 'BR') return void line.push({ t: 'br' });
        if (tag === 'HR') return add({ t: 'hr' });
        if (child.matches('.katex, math') || (child.matches('.ur-sm-math') && !child.querySelector('.katex, math'))) {
          return void line.push(this.math(child));
        }
        if (isHidden(child)) return;
        if (child.matches('.hatch-md-mermaid, [class*="hatch-md-mermaid-svg"]')) {
          const drawing = this.drawing(child);
          if (drawing) return void line.push(drawing);
          if (!this.final) return; // without a drawing, the text of the diagram is read below
        }
        if (child.hasAttribute('data-copy-exclude')) {
          const card = this.card(child);
          return card && add(card);
        }
        if (child.matches(REPLY)) return add({ t: 'quote', blocks: [{ t: 'p', c: [{ t: 'text', s: linesOf(child).join(' ') }] }] });
        if (tag === 'IMG') {
          const picture = this.picture(child, ICON);
          if (picture) line.push(picture);
          return;
        }
        if (MEDIA[tag]) return add({ t: 'card', lines: [MEDIA[tag]], href: null, images: [] });
        if (tag === 'SVG') return;

        const style = getComputedStyle(child);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        // A reaction sits on the edge of a message.
        if (style.position === 'absolute' && child.querySelector('[role="img"]') && !child.querySelector('img')) return;

        if (tag === 'PRE' || child.hasAttribute('data-hatch-code-block')) return add(code(child));
        if (/^H[1-6]$/.test(tag)) {
          const inner = this.blocks(child, marks);
          endLine();
          for (const block of inner) blocks.push(block.t === 'p' ? { t: 'h', level: Number(tag[1]), c: block.c } : block);
          return;
        }
        if (tag === 'TABLE') return add(this.table(child));
        if (tag === 'UL' || tag === 'OL') return add(this.list(child));
        if (tag === 'BLOCKQUOTE') return add({ t: 'quote', blocks: this.blocks(child, {}) });
        if (tag === 'BUTTON') {
          for (const image of child.querySelectorAll('img')) {
            const picture = this.picture(image, ICON);
            if (picture) line.push(picture);
          }
          const lines = linesOf(child);
          return lines.length > 0 && add({ t: 'card', lines, href: null, images: [] });
        }
        const isLink = tag === 'A';
        if ((isLink && child.querySelector('p, div')) || (!isLink && child.getAttribute('role') === 'button')) {
          const card = this.card(child);
          return card && add(card);
        }

        const inner = { ...marks };
        if (MARKS[tag]) inner[MARKS[tag]] = 1;
        if (isLink) {
          const address = webAddress(child);
          if (address) inner.a = address;
        }
        const isInline = style.display.startsWith('inline') || style.display === 'contents';
        if (!isInline) endLine();
        visit(child, inner, style.whiteSpace);
        if (!isInline) endLine();
      };
      visit(element, marks, getComputedStyle(element).whiteSpace);
      endLine();
      return blocks;
    }

    text(data, marks, space, line) {
      const keepsLines = /^(pre|break-spaces)/.test(space);
      const keepsSpaces = keepsLines && space !== 'pre-line';
      const rows = keepsLines ? data.split(/\r\n|\r|\n/) : [data];
      rows.forEach((row, index) => {
        if (index > 0) line.push({ t: 'br' });
        const s = keepsSpaces ? row : row.replace(/[ \t\n\r\f]+/g, ' ');
        if (s) line.push({ t: 'text', s, ...marks, ...(keepsSpaces && { w: 1 }) });
      });
    }

    list(element) {
      const items = [];
      for (const child of element.children) {
        const box = child.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"], :scope > label > input[type="checkbox"]');
        const blocks = this.blocks(child, {});
        // A list that stands directly in a list belongs to the item before it.
        if (child.tagName !== 'LI' && items.length > 0) items.at(-1).blocks.push(...blocks);
        else items.push({ done: box ? box.checked : null, blocks });
      }
      return { t: 'list', ordered: element.tagName === 'OL', start: element.tagName === 'OL' ? element.start : 1, items };
    }

    table(element) {
      const rows = [...element.rows].map((row) => ({
        head: row.parentElement.tagName === 'THEAD' || [...row.cells].every((cell) => cell.tagName === 'TH'),
        cells: [...row.cells].map((cell) => {
          const { textAlign } = getComputedStyle(cell);
          return {
            align: /right|end/.test(textAlign) ? 'right' : /center/.test(textAlign) && cell.tagName !== 'TH' ? 'center' : 'left',
            span: cell.colSpan,
            blocks: this.blocks(cell, {}),
          };
        }),
      }));
      return { t: 'table', rows };
    }

    card(element) {
      const images = [...element.querySelectorAll('img')].map((image) => this.picture(image, CARD_ICON)).filter(Boolean);
      const lines = linesOf(element);
      if (lines.length === 0 && images.length === 0) return null;
      const link = element.matches('a') ? element : element.querySelector('a');
      return { t: 'card', lines, href: link ? webAddress(link) : null, images };
    }

    math(element) {
      const math = element.matches('math') ? element : element.querySelector('math');
      const source = element.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
      if (!math && !source && !this.final) this.unfinished = true; // the formula isn't drawn yet
      const root = math?.querySelector(':scope > semantics > :first-child') ?? null;
      return {
        t: 'math',
        tex: (source ?? (math ? '' : element.textContent)).trim(),
        tree: root ? mathTree(root) : null,
        display: math?.getAttribute('display') === 'block' || element.closest('.ur-sm-math-display') !== null,
      };
    }

    picture(image, iconSize) {
      const box = image.getBoundingClientRect();
      const shown = Math.max(box.width, box.height);
      if (isHidden(image) || (shown > 0 && shown <= iconSize)) return null;
      const alt = image.alt.trim();
      if (!image.complete && !this.final) {
        this.unfinished = true;
        return null;
      }
      return { t: 'img', image: this.pixels(image), alt, width: Math.round(box.width) || image.naturalWidth };
    }

    // A diagram that Muse draws as SVG.
    drawing(element) {
      const image = element.querySelector('img');
      if (image) return this.picture(image, ICON);
      // The other drawings are the icons of buttons.
      const [svg] = [...element.querySelectorAll('svg')].filter((other) => !other.closest('button')).sort((a, b) => b.clientWidth - a.clientWidth);
      if (!svg) {
        if (!this.final) this.unfinished = true;
        return null;
      }
      const { width, height } = svg.getBoundingClientRect();
      const copy = svg.cloneNode(true);
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      copy.setAttribute('width', width);
      copy.setAttribute('height', height);
      const image2 = { svg: new XMLSerializer().serializeToString(copy), width: Math.round(width), height: Math.round(height) };
      this.pictures.push(image2);
      return { t: 'img', image: this.pictures.length - 1, alt: 'Diagram', width: Math.round(width) };
    }

    // Copies the pixels, because the address of a picture stops working later. Most pictures
    // come from Meta's picture servers. Chrome doesn't let a page copy such a picture from the
    // screen, so it is loaded once more in the way that allows it.
    pixels(source) {
      const key = source.currentSrc || source.src;
      if (this.#known.has(key) && this.pictures[this.#known.get(key)]?.key === key) return this.#known.get(key);
      const picture = encode(source, source.naturalWidth, source.naturalHeight);
      if (!picture && !/^https?:/.test(key)) return null;
      this.pictures.push({ key, ...(picture ?? { loading: this.#loadAgain(key) }) });
      this.#known.set(key, this.pictures.length - 1);
      return this.pictures.length - 1;
    }

    // One load for each address, however often the message is read, and only a few at a time.
    #loadAgain(address) {
      if (!this.#loads.has(address)) {
        const queue = this.#loads.size % PICTURES_AT_ONCE;
        this.#queues[queue] = Promise.resolve(this.#queues[queue]).then(() => loadPicture(address));
        this.#loads.set(address, this.#queues[queue]);
      }
      return this.#loads.get(address);
    }

    // Waits for the pictures that are still loading, and turns diagrams into pixels.
    async finish() {
      for (const picture of this.pictures) {
        if (picture.loading) {
          Object.assign(picture, await picture.loading);
          delete picture.loading;
        }
        if (!picture.svg) continue;
        const image = new Image();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(picture.svg)}`;
        const drawn = await image.decode().then(() => encode(image, picture.width * 2, picture.height * 2), () => null);
        delete picture.svg;
        if (drawn) Object.assign(picture, drawn);
      }
      for (const picture of this.pictures) delete picture.key;
    }
  }

  // Without cookies. A slow first try still counts while the second one runs.
  async function loadPicture(address) {
    const tries = [];
    while (tries.length < PICTURE_TRIES) {
      tries.push(new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = address;
      }));
      const image = await Promise.race([Promise.any(tries).catch(() => null), sleep(PICTURE_MS)]);
      if (image) return encode(image, image.naturalWidth, image.naturalHeight);
    }
    return null;
  }

  // PNG for pictures with transparent parts, JPEG for the others.
  function encode(source, width, height) {
    if (!(width > 0 && height > 0)) return null;
    const scale = Math.min(1, MAX_PICTURE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    try {
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let mime = 'image/jpeg';
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 255) {
          mime = 'image/png';
          break;
        }
      }
      const address = canvas.toDataURL(mime, 0.92);
      return { mime, data: address.slice(address.indexOf(',') + 1), width: canvas.width, height: canvas.height };
    } catch {
      return null; // for example, a picture of another website
    }
  }

  function code(element) {
    const pre = element.matches('pre') ? element : element.querySelector('pre');
    const label = element.querySelector('.hatch-md-code-header')?.innerText.trim() ?? '';
    const lang = element.querySelector('[data-lang]')?.dataset.lang ?? label;
    return { t: 'code', lang: /^(text|plain|plaintext)$/i.test(lang) ? '' : lang, text: (pre ?? element).textContent.replace(/\n+$/, '') };
  }

  // Joins equal neighbors and removes the spaces that a browser doesn't show.
  function tidy(line) {
    const parts = [];
    for (const part of line) {
      const last = parts.at(-1);
      if (part.t !== 'text') {
        parts.push(part);
        continue;
      }
      let { s } = part;
      const before = last?.t === 'text' ? last.s : null;
      if (!part.w && s.startsWith(' ') && (before === null ? !last || last.t === 'br' : before.endsWith(' '))) s = s.replace(/^ +/, '');
      if (!s) continue;
      const next = { ...part, s };
      const marks = ({ t, s: _, ...rest }) => JSON.stringify(rest);
      if (last?.t === 'text' && marks(last) === marks(next)) last.s += s;
      else parts.push(next);
    }
    while (parts.at(-1)?.t === 'br' || (parts.at(-1)?.t === 'text' && !parts.at(-1).s.trim())) parts.pop();
    while (parts[0]?.t === 'br' || (parts[0]?.t === 'text' && !parts[0].s.trim())) parts.shift();
    if (parts.at(-1)?.t === 'text') parts.at(-1).s = parts.at(-1).s.trimEnd();
    return parts;
  }

  // ---- finding the chat ----------------------------------------------------------

  function findScroller() {
    let element = document.querySelector(MESSAGE)?.parentElement;
    // Muse reverses two elements inside each other. Only the outer one scrolls.
    while (element && !/auto|scroll/.test(getComputedStyle(element).overflowY)) element = element.parentElement;
    if (!element) throw new Problem('No messages found. Open a chat on muse.ai first.');
    if (getComputedStyle(element).flexDirection !== 'column-reverse') {
      throw new Problem('muse.ai has changed its page, so this extension can’t read the chat reliably. Nothing was saved.');
    }
    return element;
  }

  const messagesIn = (scroller) => [...scroller.querySelectorAll(MESSAGE)].filter((element) => !element.parentElement.closest(MESSAGE));

  // Messages and the time labels between them, in the order of the page.
  function outline(scroller) {
    const entries = [];
    const visit = (element) => {
      for (const child of element.children) {
        if (child.matches(MESSAGE)) entries.push({ id: child.dataset.messageId, element: child });
        else if (isHidden(child) || child.tagName === 'BUTTON') continue;
        else if (child.children.length > 0) visit(child);
        else {
          const time = child.textContent.trim();
          if (time.length <= 60 && /\d{1,2}[:.]\d{2}/.test(time)) entries.push({ time });
        }
      }
    };
    visit(scroller);
    return entries;
  }

  // Muse shows the name of the chat only in its list of chats.
  function chatName() {
    const row = document.querySelector('[data-testid="hatch-thread-row"][aria-current="page"]');
    const names = row ? linesOf(row).filter((line) => /[\p{L}\p{N}]/u.test(line)) : [];
    return names[0] || (location.pathname === '/' ? 'Main chat' : 'Muse chat');
  }

  // Tells whether the chat is still the one that was read.
  function fingerprint(scroller) {
    const messages = messagesIn(scroller);
    return JSON.stringify([location.pathname, messages.map((message) => message.dataset.messageId)]);
  }

  // ---- reading the whole chat ----------------------------------------------------

  let job = { status: 'idle' };
  let doubted = null; // the first message of a chat that may have older ones
  const isRunning = () => ['loading', 'reading', 'pictures'].includes(job.status);

  async function readChat(current) {
    const page = location.pathname;
    const scroller = findScroller();
    const position = scroller.scrollTop;
    const behavior = scroller.style.scrollBehavior;
    const reader = new Reader();
    const captured = new Map();

    // Returns true if it had to wait for the user to come back to the tab.
    const pause = async (ms) => {
      let away = false;
      await sleep(ms);
      while (document.hidden && current.status !== 'cancelled' && isAlive()) {
        away = true;
        current.waiting = true; // a page in the background isn't drawn
        await sleep(250);
      }
      current.waiting = false;
      if (current.status === 'cancelled') throw new Problem('');
      // Two readings at once would disturb each other by scrolling.
      if (!isAlive()) throw new Problem('The extension was updated while the chat was being read.');
      if (location.pathname !== page) throw new Problem('Another chat was opened while this one was being read. Nothing was saved.');
      if (!scroller.isConnected) throw new Problem('muse.ai reloaded the chat while it was being read. Nothing was saved. Please try again.');
      return away;
    };
    const highest = () => scroller.clientHeight - scroller.scrollHeight;
    const capture = (message) => {
      const { messageId: id, messageRole: role } = message.dataset;
      if (captured.has(id)) return true;
      const blocks = reader.read(message);
      if (!blocks) return false;
      captured.set(id, { id, role, blocks });
      current.read = captured.size;
      return true;
    };
    const inView = () => {
      const view = scroller.getBoundingClientRect();
      return messagesIn(scroller).filter((message) => {
        const box = message.getBoundingClientRect();
        return box.bottom > view.top && box.top < view.bottom;
      });
    };

    try {
      scroller.style.scrollBehavior = 'auto';

      // 1. Older messages load only at the top. Asking for them again is harmless, so ask until
      // Muse neither sends messages nor shows that it is loading. The quiet time has to be
      // clearly longer than the longest silence between two batches.
      current.status = 'loading';
      let count = 0;
      let height = 0;
      let arrived = Date.now(); // when the last messages came
      let active = Date.now(); // when there was the last change or loading sign
      let silence = 0;
      let signs = 0; // loading signs since the last messages came
      let countAtSign = -1;
      let unsure = false;
      let hasGrown = false;
      while (Date.now() - active < Math.max(hasGrown ? QUIET_MS : FIRST_QUIET_MS, silence * 3)) {
        // A small move down and up again, because Muse reacts to scrolling.
        scroller.scrollTop = highest() + Math.min(200, -highest());
        const left = await pause(TICK_MS);
        scroller.scrollTop = highest();
        if ((await pause(60)) || left) arrived = active = Date.now();

        const outside = (selector) => [...scroller.querySelectorAll(selector)].some((sign) => !sign.closest(MESSAGE));
        const isLoading = outside(LOADING);
        if (isLoading) signs += 1;
        const before = count;
        count = scroller.querySelectorAll(MESSAGE).length;
        if (outside(LOADING_OLDER) && count === before) countAtSign = count;
        if (isLoading || count !== before || scroller.scrollHeight !== height) {
          if (before > 0) silence = Math.max(silence, Date.now() - active);
          active = Date.now();
        }
        if (count !== before) {
          // Without the sign, a slower batch could be missed.
          if (before > 0 && signs === 0 && Date.now() - arrived > SIGNLESS_MS) unsure = true;
          if (before > 0) hasGrown = true;
          signs = 0;
          arrived = Date.now();
          current.found = count;
        }
        height = scroller.scrollHeight;
        if (!navigator.onLine) throw new Problem('You are offline, so older messages can’t load. Nothing was saved.');
        if (isLoading && Date.now() - arrived > STUCK_MS) throw new Problem('muse.ai keeps loading older messages, but none arrive. Nothing was saved. Please try again later.');
        if (highest() === 0 && Date.now() - active > 1000) break; // the whole chat fits into the window
      }
      // The sign came and went, but brought nothing: the start, or a failed request.
      if (countAtSign === count) unsure = true;

      // 2. From the first message down to the last one. Muse draws only what is near the view.
      current.status = 'reading';
      for (let top = highest(); ; top += scroller.clientHeight * STEP) {
        scroller.scrollTop = Math.min(0, top);
        const limit = Date.now() + DRAW_MS;
        do await pause(TICK_MS);
        while (!inView().map(capture).every(Boolean) && Date.now() < limit);
        for (const message of messagesIn(scroller)) if (!message.querySelector(UNDRAWN)) capture(message);
        if (top >= 0) break;
      }

      // 3. What is missing now gets a second chance, one by one.
      const missing = [];
      for (const { id, element } of outline(scroller)) {
        if (!id || captured.has(id)) continue;
        element.scrollIntoView({ block: 'center' });
        const limit = Date.now() + RETRY_MS;
        do await pause(50);
        while (!capture(element) && Date.now() < limit);
        if (captured.has(id)) continue;
        const blocks = reader.readAnyway(element);
        if (blocks) captured.set(id, { id, role: element.dataset.messageRole, blocks });
        else missing.push(id);
      }

      // 4. An answer that is still being written would be cut off.
      scroller.scrollTop = 0;
      await pause(100);
      const last = messagesIn(scroller).at(-1);
      const text = last.textContent;
      await pause(700);
      if (last.querySelector(WRITING) || (last.textContent !== text && !last.querySelector(UNDRAWN))) {
        throw new Problem('Muse is still writing. Wait until the answer is finished, then export again. Nothing was saved.');
      }

      // It may have been finished only after it was read.
      const again = reader.read(last);
      if (again && captured.has(last.dataset.messageId)) captured.get(last.dataset.messageId).blocks = again;

      const entries = outline(scroller);
      const absent = entries.filter(({ id }) => id && !captured.has(id)).length;
      if (missing.length > 0 || absent > 0) {
        const count = Math.max(missing.length, absent);
        throw new Problem(`${count} of ${entries.filter(({ id }) => id).length} messages couldn’t be read, so nothing was saved. Reload the page and try again.`);
      }
      // What was read belongs to this state of the chat, even if it changes while pictures load.
      const title = chatName();
      const mark = fingerprint(scroller);
      let finished = false;
      const pictures = reader.finish().then(() => (finished = true));
      for (current.status = 'pictures'; !finished;) await pause(50);
      await pictures;
      // A second try that brings no older message doesn't remove the doubt.
      const first = entries.find(({ id }) => id).id;
      if (doubted === first) unsure = true;
      doubted = unsure ? first : null;
      const items = entries.map(({ id, time }) => (id ? captured.get(id) : { time }));
      const found = items.filter(({ id }) => id);
      for (const place of picturesIn(items)) if (!reader.pictures[place.image]?.data) place.image = null;
      if (new Set(found.map(({ id }) => id)).size !== found.length) throw new Problem('muse.ai lists a message twice, so the export may be wrong. Nothing was saved.');
      return {
        page,
        title,
        unsure,
        items,
        pictures: reader.pictures,
        ...countGaps(items),
        fingerprint: mark,
        lastText: last.querySelector(UNDRAWN) ? null : text,
      };
    } finally {
      scroller.scrollTop = position;
      scroller.style.scrollBehavior = behavior;
    }
  }

  // All places with a picture in a list of messages.
  function picturesIn(items) {
    const places = [];
    JSON.stringify(items, (key, value) => {
      if (value?.t === 'img') places.push(value);
      return value;
    });
    return places;
  }

  const countGaps = (items) => ({
    unreadable: picturesIn(items).filter(({ image }) => image === null).length,
    empty: items.filter(({ blocks }) => blocks?.some(({ t }) => t === 'empty')).length,
  });

  // Every export has an ID, and an ID is started only once. If an answer gets lost and the
  // popup asks again, it gets the running or finished export instead of a second one.
  const started = new Set();

  function start(id, choices) {
    if (started.has(id) || isRunning()) return { id: job.id };
    started.add(id);
    const current = { id, choices, status: 'loading', found: 0, read: 0 };
    job = current;
    watch(500);
    readChat(current).then(
      (result) => Object.assign(current, { status: 'done', result }),
      (error) => {
        if (current.status === 'cancelled') current.status = 'idle';
        else {
          if (!(error instanceof Problem)) console.error('[chat-exporter]', error);
          const message = error instanceof Problem ? error.message : 'The chat couldn’t be read. Nothing was saved.';
          Object.assign(current, { status: 'failed', error: message });
        }
      },
    ).then(() => {
      report();
      watch(WATCH_MS);
    });
    return { id };
  }

  // A result is used again only if the chat is exactly as it was.
  function isCurrent({ fingerprint: old, lastText }) {
    try {
      const scroller = findScroller();
      return old === fingerprint(scroller) && lastText !== null && messagesIn(scroller).at(-1).textContent === lastText;
    } catch {
      return false;
    }
  }

  // ---- progress on the icon ----------------------------------------------------------

  // Null when there is nothing to show, also after the popup has told how the export ended.
  function progress() {
    const { status, found, read, waiting, seen, result } = job;
    if (seen || ['idle', 'cancelled', 'changed'].includes(status)) return null;
    if (status === 'done' && !isCurrent(result)) return null;
    if (waiting) return { status: 'paused' };
    return status === 'reading' && found ? { status, percent: Math.min(99, Math.floor((100 * read) / found)) } : { status };
  }

  let reported = 'null';
  function report() {
    const now = progress();
    if (JSON.stringify(now) === reported) return;
    reported = JSON.stringify(now);
    try {
      chrome.runtime.sendMessage({ type: 'progress', progress: now }).catch(() => {});
    } catch {
      // The extension was updated or removed since this page was loaded.
    }
  }

  // Reports changes until there is nothing left to show.
  let watcher;
  function watch(ms) {
    clearInterval(watcher);
    watcher = setInterval(() => {
      report();
      if (reported === 'null' || !isAlive()) clearInterval(watcher);
    }, ms);
  }

  // ---- answers to the popup and the print page -------------------------------------

  function state() {
    if (job.status === 'done' && !isCurrent(job.result)) {
      const { id, choices, seen, result: { page } } = job;
      job = page === location.pathname ? { id, choices, seen, status: 'changed' } : { status: 'idle' };
    }
    const { id, choices, status, found, read, waiting, error, seen, result } = job;
    return {
      id, choices, status, found, read, waiting, error, seen,
      title: result?.title ?? chatName(),
      hasChat: document.querySelector(MESSAGE) !== null,
      unreadable: result?.unreadable,
      empty: result?.empty,
      unsure: result?.unsure,
    };
  }

  const wordsOf = (blocks) =>
    blocks.map((block) => {
      if (block.c) return block.c.map((part) => part.s ?? part.tex ?? (part.t === 'img' ? '[picture]' : ' ')).join('');
      if (block.t === 'code') return block.text;
      if (block.t === 'card') return block.lines.join(', ');
      if (block.t === 'list') return block.items.map((item) => wordsOf(item.blocks)).join(' ');
      if (block.t === 'table') return block.rows.flatMap((row) => row.cells.map((cell) => wordsOf(cell.blocks))).join(' ');
      return block.blocks ? wordsOf(block.blocks) : '';
    }).join(' ');

  function list() {
    let time = null;
    const messages = [];
    for (const item of job.result.items) {
      if (item.time) time = item.time;
      else {
        messages.push({ id: item.id, role: item.role, time, preview: [...wordsOf(item.blocks).replace(/\s+/g, ' ').trim()].slice(0, 160).join('') });
        time = null;
      }
    }
    return { messages };
  }

  // Splits the chosen messages and their pictures, because Chrome limits the size of one answer.
  // The export is open again until its file is saved, also if the chat was read for an earlier one.
  function choose(ids, choices) {
    Object.assign(job, { choices, seen: false });
    const chosen = new Set(ids);
    const { items, pictures, title, unsure } = job.result;
    const pieces = [];
    let time = null;
    for (const item of items) {
      // A time label belongs to all messages up to the next label.
      if (item.time) time = item;
      else if (chosen.has(item.id)) {
        if (time) pieces.push({ item: time });
        time = null;
        pieces.push({ item });
      }
    }
    const gaps = countGaps(pieces.map(({ item }) => item));
    for (const number of new Set(picturesIn(pieces).map(({ image }) => image))) if (number !== null) pieces.push({ number, picture: pictures[number] });
    const parts = [[]];
    let size = 0;
    for (const piece of pieces) {
      const length = JSON.stringify(piece).length;
      if (size > 0 && size + length > PART_SIZE) {
        parts.push([]);
        size = 0;
      }
      parts.at(-1).push(piece);
      size += length;
    }
    const key = crypto.randomUUID();
    job.export = { key, title, unsure, ...gaps, total: items.filter(({ id }) => id).length, count: chosen.size, parts };
    return { id: job.id, key, unsure, ...gaps };
  }

  // The key makes sure that a print page never shows a later export.
  function part(index, wanted) {
    if (job.export?.key !== wanted) return { error: 'This export is no longer available. Export the chat again.' };
    const { key, parts, ...rest } = job.export;
    return { ...rest, pieces: parts[index], more: index + 1 < parts.length };
  }

  function cancel(id) {
    if (isRunning() && job.id === id) job.status = 'cancelled';
  }

  const answers = {
    state,
    progress,
    start: ({ id, choices }) => start(id, choices),
    cancel: ({ id }) => cancel(id),
    // The file is saved, or the popup has told why there is none.
    seen: ({ id }) => void (job.id === id && (job.seen = true)),
    list: () => (job.result ? list() : null),
    choose: ({ ids, choices }) => (job.result ? choose(ids, choices) : null),
    part: ({ index, key }) => part(index, key),
  };
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !Object.hasOwn(answers, message.type)) return;
    respond(answers[message.type](message) ?? null);
    report();
  });
})();
