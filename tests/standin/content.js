// Made-up messages in the markup that muse.ai uses. Every message holds its own marker,
// such as "msg-0042", so a test can see that none is missing. The server adds FORMULAS,
// real output of KaTeX from formulas.json.

const formula = (name) => {
  const { html, display } = FORMULAS[name];
  return `<span class="ur-sm-atom"><span class="ur-sm-math${display ? ' ur-sm-math-display' : ''}"><span class="ur-sm-katex">${html}</span></span></span>`;
};

const RULE = '<div class="ur-sm-atom"><hr></div>';
const ACTIONS =
  '<div data-copy-exclude="true" class="actions"><div class="contents"><button type="button"><svg viewBox="0 0 16 16"></svg></button></div><div class="contents"><button type="button"><svg viewBox="0 0 16 16"></svg></button></div></div>';

const codeBlock = (label, lang, lines) => `<div class="hatch-md-code" data-hatch-code-block="true"><div class="hatch-md-code-header"><span>${label}</span><div data-copy-exclude="true" class="actions"><span class="contents"><button type="button" data-testid="hatch-code-block-copy"><span><svg></svg></span></button></span></div></div><div class="ur-sm-code" data-lang="${lang}"><div><div><pre class="chl"><code><div class="chl-group">${lines.map((line) => `<span class="chl-line">${line}\n</span>`).join('')}</div></code></pre></div></div></div></div>`;

// What Muse's answers contain. {id} becomes the marker of the message.
const ANSWERS = {
  text: '<p>{id} A short answer with <strong>bold</strong>, <em>italic</em>, <del>old</del> and <code>inline_code</code>.</p><p>Second paragraph: 5 * 3 = 15, a_b, <span>C:\\temp</span>, 1 &lt; 2 &amp;&amp; 3 &gt; 2.</p>',
  lists: `<p>{id} Steps:</p><ol start="3" class="list-inside"><li>Third step</li><li><p>Fourth step</p><ul><li>nested <strong>point</strong></li><li>another<ul><li>deep point</li></ul></li></ul></li></ol><ul><li><input type="checkbox" checked disabled> done task</li><li><input type="checkbox" disabled> open task</li></ul>${RULE}<p>After the line.</p>`,
  table: '<h2>{id} 报告</h2><p>下面是<strong>“示例表格”</strong>的数据：</p><div class="ur-sm-table"><table><thead data-sticky-header><tr><th>名称</th><th class="right">价格</th><th>备注</th></tr></thead><tbody><tr><td>苹果</td><td class="right">12.50</td><td><strong>甜</strong>，脆</td></tr><tr><td>梨 | 桃</td><td class="right">8.00</td><td><code>a|b</code></td></tr><tr><td>合计</td><td class="right">20.50</td><td></td></tr></tbody></table></div><h3>小结</h3><p>两项合计 20.50。</p>',
  code: `<p>{id} Run this:</p>${codeBlock('Python', 'python', ['def total(rows):', '    # adds the prices', '    return sum(row["price"] for row in rows)', '', 'print("``` done")'])}<p>That is all.</p>`,
  formulas: () => `<p>{id} Energy is ${formula('inline')} and the label is ${formula('chinese')}.</p>${['fraction', 'sum', 'integral', 'matrix', 'cases', 'accents', 'limit', 'aligned', 'stacked', 'under', 'modulo', 'emptyCases'].map((name) => `<p>${formula(name)}</p>`).join('')}`,
  links: '<p>{id} See <span class="contents"><a href="https://example.com/a?b=1&amp;c=2" role="button"><span><span><img class="small-icon" src="/icon.png" alt=""></span></span><span>Example site</span></a></span> or <a href="mailto:hello@example.com">write</a>.</p><blockquote><p>A quote</p><blockquote><p>inside a quote</p></blockquote></blockquote>',
  picture: '<p>{id} Here is the picture:</p><p><img class="photo" src="https://pictures.example/photo.png?{id}" alt="A blue and orange test picture"></p>',
  diagram: '<p>{id} The plan:</p><div class="hatch-md-mermaid"><div class="hatch-md-mermaid-zoom-controls"><button type="button"><svg width="16" height="16"></svg></button></div><div class="hatch-md-mermaid-svg" role="img"><svg width="300" height="80" viewBox="0 0 300 80"><style>rect { fill: #ffe9b0; stroke: #8a6100; }</style><rect x="5" y="20" width="110" height="40"></rect><path d="M115 40h70" stroke="#333"></path><rect x="185" y="20" width="110" height="40"></rect><foreignObject x="5" y="28" width="110" height="30"><div xmlns="http://www.w3.org/1999/xhtml" style="text-align:center">开始</div></foreignObject><text x="222" y="45">End</text></svg></div></div>',
  languages: '<p>{id} 简体中文、繁體中文、日本語のテスト、한국어 테스트, Ελληνικά, Русский, العربية, 😀👩‍👩‍👧.</p>',
};

// Only on request, with "answers=" in the address.
const SPECIAL = {
  unusual: `<p>{id} Great <img alt="😀" style="width:20px;height:20px" src="/icon.png"> job, <math><mi>x</mi><mo>=</mo><mn>5</mn></math></p><p>مرحبا (ABC) العالم!</p><table><caption>Prices by garden</caption><thead><tr><th>Garden</th><th>Plant</th><th>Price</th></tr></thead><tbody><tr><td rowspan="2">North</td><td>Fern</td><td>4</td></tr><tr><td>Mint</td><td>2</td></tr></tbody></table><p>Then <button type="button">Press me</button> go on.</p>`,
  drawings: '<p>{id} A chart:</p><svg width="400" height="200" viewBox="0 0 400 200"><text x="5" y="50">Chart</text></svg><p>A canvas:</p><canvas width="400" height="200"></canvas><p>A page:</p><iframe width="400" height="120" srcdoc="<p>Inside</p>"></iframe><p>The end.</p>',
  gone: '<p>{id} A picture that the site itself has lost:</p><p><img alt="Lost" width="200" height="100" src="/gone.png"></p>',
};

const user = (inner) => `<div class="opacity-100"><div class="user">${inner}</div><div class="actions"><button type="button"><svg></svg></button></div></div>`;
const youSay = '<span class="sr-only" data-copy-exclude="true">You:</span>';
const answer = (inner) => `<div class="opacity-100"><div data-hatch-assistant-message-body="true"><div class="assistant"><div class="prose"><div class="ur-sm" data-hatch-markdown-streaming="false">${inner}</div></div></div>${ACTIONS}</div></div>`;

const QUESTIONS = [
  (id) => user(`${youSay}<p class="prewrap">${id} Please explain\nthis on two lines.</p>`),
  (id) => user(`${youSay}<p class="prewrap">${id} 请给我一张表格</p><div class="reaction"><span role="img" aria-label="Reacted with 👍"><span>👍</span></span></div>`),
  (id) => `<div class="opacity-100"><div><span aria-hidden="true"><svg></svg></span><span>You replied to robin</span></div><button type="button" class="hatch-chat-reply-context-bubble"><span>Second paragraph: 5 * 3 = 15</span></button>${user(`${youSay}<p class="prewrap">${id} What does this mean?</p>`)}</div>`,
];

// Cards arrive a moment after their message is drawn.
const CARDS = [
  (id) => `<div class="opacity-100"><a class="card" href="https://example.com/report"><div aria-hidden="true">EX</div><div><p>${id} Quarterly report</p><p>example.com</p></div></a>${ACTIONS}</div>`,
  (id) => `<div class="opacity-100"><div data-hatch-assistant-message-body="true"><div data-copy-exclude=""><section class="card"><img class="badge" aria-hidden="true" alt="" src="/icon.png"><h3>${id} Goal created</h3><p>Water the plants</p><button type="button"><span>Open goals</span></button></section></div></div></div>`,
  (id) => `<div class="opacity-100"><div><span role="button" class="hatch-chat-letter-widget card"><span><span>${id} A letter for you</span></span><span>From robin</span></span></div></div>`,
  (id) => `<div class="opacity-100"><div data-copy-exclude=""><div><button type="button" class="card"><div><p>${id} Task done</p><p>The report was sent</p></div></button></div></div>${ACTIONS}</div>`,
  (id) => `<div class="opacity-100"><div data-copy-exclude=""><div role="button" class="card"><img class="preview" src="https://pictures.example/photo.png?${id}" alt="Preview"><div><p>${id} Plant space</p><p>Ready</p></div><video src="/film.mp4"></video></div></div></div>`,
];

function makeMessages(count, only) {
  const kinds = Object.keys(ANSWERS);
  const messages = [];
  let minutes = 0;
  for (let i = 0; i < count; i++) {
    const id = `msg-${String(i).padStart(4, '0')}`;
    const isUser = i % 2 === 0;
    const isCard = !isUser && i % 22 === 21;
    const kind = isUser ? 'question' : isCard ? 'card' : only ?? kinds[((i - 1) / 2) % kinds.length];
    const source = ANSWERS[kind] ?? SPECIAL[kind];
    const html = isUser
      ? QUESTIONS[(i / 2) % QUESTIONS.length](id)
      : isCard
        ? CARDS[((i - 21) / 22) % CARDS.length](id)
        : answer((typeof source === 'function' ? source() : source).replaceAll('{id}', id));
    minutes += 7;
    const day = 1 + Math.floor(minutes / 600);
    const time = i % 6 === 0 ? `Sep ${day}, ${1 + (Math.floor(minutes / 60) % 12)}:${String(minutes % 60).padStart(2, '0')} ${minutes % 1440 < 720 ? 'AM' : 'PM'}` : null;
    messages.push({ id, role: isUser ? 'user' : 'assistant', kind, html, time });
  }
  return messages;
}
