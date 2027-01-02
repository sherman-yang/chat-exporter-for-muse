// Builds the printable page. Only text is taken from the chat, never HTML.
import { EMPTY_NOTE, LOST_NOTES, SPEAKERS, directionOf, missingPictureNote, pictureNote, subtitle, wordsIn } from './common.js';
import { TOKENS, styled } from './mathml.js';

const MATHML = 'http://www.w3.org/1998/Math/MathML';
const MATH_TAGS = new Set('math mrow mi mn mo mtext ms mspace mfrac msqrt mroot msub msup msubsup munder mover munderover mtable mtr mtd mstyle mpadded mphantom menclose merror'.split(' '));
const MATH_ATTRIBUTES = new Set('display displaystyle scriptlevel accent accentunder fence stretchy symmetric form lspace rspace minsize maxsize largeop movablelimits linethickness width height depth voffset columnalign rowspacing columnspacing'.split(' '));

function make(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value !== undefined && value !== false) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

function mathElement([tag, attributes, children]) {
  const isGroup = TOKENS.has(tag) && Array.isArray(children);
  const element = document.createElementNS(MATHML, MATH_TAGS.has(tag) && !isGroup ? tag : 'mrow');
  for (const [name, value] of Object.entries(attributes)) if (MATH_ATTRIBUTES.has(name)) element.setAttribute(name, value);
  // Chrome lays out tables of formulas with CSS only.
  if (tag === 'mtable' && attributes.columnalign && Array.isArray(children)) {
    const sides = attributes.columnalign.split(/\s+/);
    element.append(...children.map(mathElement));
    const gap = (attributes.columnspacing ?? '1em').split(/\s+/)[0];
    for (const row of element.children) {
      [...row.children].forEach((cell, i) => {
        cell.style.textAlign = sides[i] ?? sides.at(-1);
        cell.style.paddingInline = `calc(${/^[\d.]+em$/.test(gap) ? gap : '1em'} / 2)`;
      });
    }
    return element;
  }
  if (Array.isArray(children)) element.append(...children.map(mathElement));
  else {
    const { mathvariant } = attributes;
    if (tag === 'mi' && mathvariant === 'normal') element.setAttribute('mathvariant', 'normal');
    element.textContent = styled(children, mathvariant);
  }
  return element;
}

export function buildPage(chat) {
  const inline = (parts) => {
    const out = [];
    for (const part of parts) {
      if (part.t === 'br') out.push(make('br'));
      else if (part.t === 'img') out.push(picture(part));
      else if (part.t === 'math') out.push(math(part));
      else {
        let node = document.createTextNode(part.s);
        for (const [mark, tag] of [['x', 'code'], ['sub', 'sub'], ['sup', 'sup'], ['u', 'u'], ['d', 'del'], ['i', 'em'], ['b', 'strong']]) {
          if (part[mark]) node = make(tag, {}, node);
        }
        out.push(part.a ? make('a', { href: part.a }, node) : node);
      }
    }
    return out;
  };
  const math = ({ tex, tree, display }) => {
    if (!tree) return make('code', {}, tex);
    const element = mathElement(['math', { display: display ? 'block' : 'inline' }, [tree]]);
    return element;
  };
  const picture = ({ image, alt, width }) => {
    const found = image === null ? null : chat.pictures.get(image);
    if (!found) return make('span', { class: 'note' }, `[${missingPictureNote(alt)}]`);
    return make('img', { src: `data:${found.mime};base64,${found.data}`, alt: pictureNote(alt), width: width || found.width });
  };
  const dirOf = (list) => directionOf(wordsIn(list));
  const blocks = (list) => list.map(block);
  const block = (item) => {
    switch (item.t) {
      case 'p':
        return make('p', { dir: dirOf(item.c) }, ...inline(item.c));
      case 'h':
        // One level for the title and one for the speaker.
        return make(`h${Math.min(6, item.level + 2)}`, { dir: dirOf(item.c) }, ...inline(item.c));
      case 'hr':
        return make('hr');
      case 'quote':
        return make('blockquote', { dir: dirOf(item.blocks) }, ...blocks(item.blocks));
      case 'code':
        return make('pre', { dir: 'ltr' }, item.text);
      case 'list':
        return make(item.ordered ? 'ol' : 'ul', { dir: dirOf([item]), start: item.ordered && item.start !== 1 ? item.start : undefined }, ...item.items.map(({ done, blocks: content }) => {
          const entry = make('li', { class: done === null ? undefined : 'task' }, ...blocks(content));
          if (done !== null) (entry.querySelector('p') ?? entry).prepend(done ? '☑ ' : '☐ ');
          return entry;
        }));
      case 'table': {
        const row = ({ head, cells }) => make('tr', {}, ...cells.filter(({ merged }) => !merged).map((cell) => {
          const element = make(head ? 'th' : 'td', { colspan: cell.span > 1 ? cell.span : undefined, rowspan: cell.down }, ...blocks(cell.blocks));
          element.style.textAlign = cell.align === 'left' && dirOf(cell.blocks) === 'rtl' ? 'right' : cell.align;
          return element;
        }));
        // A tall cell can't reach from the head into the rest of the table.
        const count = item.rows.findIndex(({ head, cells }) => !head && !cells.some(({ merged }) => merged));
        const heads = item.rows[0]?.head ? (count < 0 ? item.rows.length : count) : 0;
        return make('table', { dir: 'ltr' }, make('thead', {}, ...item.rows.slice(0, heads).map(row)), make('tbody', {}, ...item.rows.slice(heads).map(row)));
      }
      case 'card': {
        const [first = 'Card', ...rest] = item.lines;
        const title = make('strong', {}, first);
        return make('div', { class: 'card', dir: dirOf([item]) }, make('p', {}, item.href ? make('a', { href: item.href }, title) : title), ...rest.map((line) => make('p', {}, line)), ...item.images.map(picture));
      }
      case 'empty':
        return make('p', { class: 'note' }, `[${EMPTY_NOTE}]`);
      case 'lost':
        return make('p', { class: 'note' }, `[${LOST_NOTES[item.what]}]`);
      default:
        throw new Error(`Unknown block: ${item.t}`);
    }
  };

  const page = document.createDocumentFragment();
  page.append(make('h1', { dir: directionOf(chat.title) }, chat.title), make('p', { class: 'subtitle' }, subtitle(chat)));
  for (const item of chat.items) {
    if (item.time) page.append(make('p', { class: 'time' }, item.time));
    else page.append(make('section', { class: item.role === 'user' ? 'user' : 'muse' }, make('h2', {}, SPEAKERS[item.role] ?? item.role), ...blocks(item.blocks)));
  }
  return page;
}
