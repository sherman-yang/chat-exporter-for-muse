// Formulas as trees: [tag, attributes, children or text].

// Styled letters have their own Unicode characters. Chrome and Word need those, because
// they ignore the mathvariant attribute.
const STARTS = {
  bold: [0x1d400, 0x1d41a, 0x1d7ce],
  italic: [0x1d434, 0x1d44e],
  'bold-italic': [0x1d468, 0x1d482],
  script: [0x1d49c, 0x1d4b6],
  fraktur: [0x1d504, 0x1d51e],
  'double-struck': [0x1d538, 0x1d552, 0x1d7d8],
  'bold-fraktur': [0x1d56c, 0x1d586],
  'sans-serif': [0x1d5a0, 0x1d5ba, 0x1d7e2],
  'bold-sans-serif': [0x1d5d4, 0x1d5ee, 0x1d7ec],
  'sans-serif-italic': [0x1d608, 0x1d622],
  monospace: [0x1d670, 0x1d68a, 0x1d7f6],
};
// Letters that Unicode had already placed elsewhere.
const EXCEPTIONS = {
  italic: { h: 'ℎ' },
  script: { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' },
  fraktur: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' },
  'double-struck': { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' },
};

export function styled(text, variant) {
  const starts = STARTS[variant];
  if (!starts) return text;
  return [...text]
    .map((letter) => {
      if (EXCEPTIONS[variant]?.[letter]) return EXCEPTIONS[variant][letter];
      const code = letter.codePointAt(0);
      if (code >= 65 && code <= 90) return String.fromCodePoint(starts[0] + code - 65);
      if (code >= 97 && code <= 122) return String.fromCodePoint(starts[1] + code - 97);
      if (code >= 48 && code <= 57 && starts[2]) return String.fromCodePoint(starts[2] + code - 48);
      return letter;
    })
    .join('');
}

// ---- Word formulas (OMML) ------------------------------------------------------

const xml = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const LARGE = new Set('∑∏∐∫∬∭∮∯∰⋃⋂⋁⋀⨁⨂⨀⨄⨆');
// Ends what belongs to a sum or an integral.
const ENDS = new Set('=<>≤≥≠≈≡∼≃≅→⇒⇔∈+−-±,;');
const INVISIBLE = /[\u2061-\u2064\u200b]/g;
// Elements that normally hold only text.
export const TOKENS = new Set(['mi', 'mn', 'mo', 'mtext', 'ms']);
const SCRIPTS = new Set(['msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover']);
// Accents that MathML writes as separate characters, and the ones that Word expects.
const ACCENTS = { '^': '\u0302', ˆ: '\u0302', '~': '\u0303', '˜': '\u0303', '¯': '\u0304', ˉ: '\u0304', '˙': '\u0307', '¨': '\u0308', '´': '\u0301', ˊ: '\u0301', '`': '\u0300', ˋ: '\u0300', '˘': '\u0306', ˇ: '\u030c', '˚': '\u030a', '⃗': '\u20d7', '→': '\u20d7' };

const kids = ([, , children]) => (Array.isArray(children) ? children : []);
const textOf = ([, , children]) => (Array.isArray(children) ? children.map(textOf).join('') : children);
const isWrapper = ([tag, , children]) => (tag === 'mrow' || tag === 'mstyle') && Array.isArray(children) && children.length === 1;
const unwrap = (node) => (isWrapper(node) ? unwrap(node[2][0]) : node);

function run(text, style) {
  const clean = text.replace(INVISIBLE, '');
  if (!clean) return '';
  return `<m:r>${style ? `<m:rPr>${style}</m:rPr>` : ''}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${xml(clean)}</m:t></m:r>`;
}

const PLAIN = '<m:sty m:val="p"/>';
// Word draws a dotted box for an empty place, so put an invisible character there.
const box = (name, content) => `<m:${name}>${content || run('\u2009', PLAIN)}</m:${name}>`;
const limits = (name, place) => `<m:${name}><m:${name}Pr/>${place}</m:${name}>`;

function parts(node) {
  const [base, first, second] = kids(node);
  const [tag] = node;
  const low = ['msub', 'munder'].includes(tag) || ['msubsup', 'munderover'].includes(tag) ? first : null;
  const high = ['msup', 'mover'].includes(tag) ? first : ['msubsup', 'munderover'].includes(tag) ? second : null;
  return { base, low, high };
}

function largeOperator(node, body) {
  const { base, low, high } = parts(node);
  const around = /under|over/.test(node[0]);
  return `<m:nary><m:naryPr><m:chr m:val="${xml(textOf(base).replace(INVISIBLE, ''))}"/><m:limLoc m:val="${around ? 'undOvr' : 'subSup'}"/>${low ? '' : '<m:subHide m:val="1"/>'}${high ? '' : '<m:supHide m:val="1"/>'}</m:naryPr>${low ? box('sub', convert(low)) : '<m:sub/>'}${high ? box('sup', convert(high)) : '<m:sup/>'}${box('e', body)}</m:nary>`;
}

function sequence(nodes) {
  // Brackets that grow with their content.
  const isFence = (node) => node?.[0] === 'mo' && node[1].fence === 'true';
  if (nodes.length > 1 && isFence(nodes[0])) {
    const closed = isFence(nodes.at(-1));
    const inner = nodes.slice(1, closed ? -1 : undefined);
    if (!inner.some(isFence)) {
      return `<m:d><m:dPr><m:begChr m:val="${xml(textOf(nodes[0]))}"/><m:endChr m:val="${closed ? xml(textOf(nodes.at(-1))) : ''}"/></m:dPr>${box('e', sequence(inner))}</m:d>`;
    }
  }
  let out = '';
  for (let i = 0; i < nodes.length; i++) {
    const node = unwrap(nodes[i]);
    if (SCRIPTS.has(node[0]) && LARGE.has(textOf(kids(node)[0]).replace(INVISIBLE, ''))) {
      let end = i + 1;
      while (end < nodes.length && !(nodes[end][0] === 'mo' && ENDS.has(textOf(nodes[end])))) end++;
      out += largeOperator(node, sequence(nodes.slice(i + 1, end)));
      i = end - 1;
    } else out += convert(node);
  }
  return out;
}

function script(node) {
  const { base, low, high } = parts(node);
  const [tag] = node;
  if (tag === 'mover') {
    const mark = textOf(high);
    if (ACCENTS[mark]) return `<m:acc><m:accPr><m:chr m:val="${ACCENTS[mark]}"/></m:accPr>${box('e', convert(base))}</m:acc>`;
    if (/^[‾¯_―]$/.test(mark)) return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr>${box('e', convert(base))}</m:bar>`;
    if (mark === '⏞') return `<m:groupChr><m:groupChrPr><m:chr m:val="⏞"/><m:pos m:val="top"/><m:vertJc m:val="bot"/></m:groupChrPr>${box('e', convert(base))}</m:groupChr>`;
  }
  if (tag === 'munder') {
    const mark = textOf(low);
    if (/^[_‾―]$/.test(mark)) return `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr>${box('e', convert(base))}</m:bar>`;
    if (mark === '⏟') return `<m:groupChr><m:groupChrPr><m:chr m:val="⏟"/></m:groupChrPr>${box('e', convert(base))}</m:groupChr>`;
  }
  const inner = box('e', convert(base));
  if (tag === 'msub') return `<m:sSub>${inner}${box('sub', convert(low))}</m:sSub>`;
  if (tag === 'msup') return `<m:sSup>${inner}${box('sup', convert(high))}</m:sSup>`;
  if (tag === 'msubsup') return `<m:sSubSup>${inner}${box('sub', convert(low))}${box('sup', convert(high))}</m:sSubSup>`;
  const lower = low ? limits('limLow', `${inner}${box('lim', convert(low))}`) : null;
  if (!high) return lower;
  return limits('limUpp', `${lower ? box('e', lower) : inner}${box('lim', convert(high))}`);
}

function matrix([, attributes, rows]) {
  if (rows.length === 0) return ''; // an empty table, which Word would refuse
  const cells = rows.map((row) => kids(row));
  const columns = Math.max(1, ...cells.map((row) => row.length));
  const align = (attributes.columnalign ?? '').split(/\s+/);
  const settings = Array.from({ length: columns }, (_, i) => {
    const side = ['left', 'right'].includes(align[i]) ? align[i] : 'center';
    return `<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="${side}"/></m:mcPr></m:mc>`;
  });
  const lines = cells.map((row) => `<m:mr>${Array.from({ length: columns }, (_, i) => box('e', row[i] ? sequence(kids(row[i])) : '')).join('')}</m:mr>`);
  return `<m:m><m:mPr><m:mcs>${settings.join('')}</m:mcs></m:mPr>${lines.join('')}</m:m>`;
}

function convert(node) {
  const [tag, attributes, children] = node;
  // KaTeX puts whole formulas into these, for example for \overset and \stackrel.
  if (TOKENS.has(tag) && Array.isArray(children)) return sequence(children);
  switch (tag) {
    case 'annotation':
    case 'annotation-xml':
      return '';
    case 'mi': {
      const letters = [...children.trim()];
      const variant = attributes.mathvariant;
      if (variant && variant !== 'normal') return run(styled(children.trim(), variant), PLAIN);
      return run(children.trim(), letters.length > 1 || variant === 'normal' ? PLAIN : '');
    }
    case 'mn':
    case 'mo':
      return run(styled(children.trim(), attributes.mathvariant), PLAIN);
    case 'mtext':
    case 'ms':
      return run(styled(children, attributes.mathvariant), '<m:nor/>');
    case 'mspace':
      return parseFloat(attributes.width) > 0 ? run(parseFloat(attributes.width) >= 0.8 ? '\u2003' : '\u2009', PLAIN) : '';
    case 'mfrac': {
      const bare = /^0/.test(attributes.linethickness ?? '');
      return `<m:f>${bare ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ''}${box('num', convert(children[0]))}${box('den', convert(children[1]))}</m:f>`;
    }
    case 'msqrt':
      return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>${box('e', sequence(kids(node)))}</m:rad>`;
    case 'mroot':
      return `<m:rad>${box('deg', convert(children[1]))}${box('e', convert(children[0]))}</m:rad>`;
    case 'mphantom':
      return `<m:phant><m:phantPr><m:show m:val="0"/></m:phantPr>${box('e', sequence(kids(node)))}</m:phant>`;
    case 'mtable':
      return matrix(node);
    default:
      if (SCRIPTS.has(tag)) return sequenceOfOne(node);
      return Array.isArray(children) ? sequence(children) : run(children);
  }
}

// A sum or an integral without anything after it.
function sequenceOfOne(node) {
  return LARGE.has(textOf(kids(node)[0]).replace(INVISIBLE, '')) ? largeOperator(node, '') : script(node);
}

export const toOmml = (tree) => `<m:oMath>${convert(tree) || run(' ')}</m:oMath>`;
