// Turns an export into GitHub-flavored Markdown.
import { EMPTY_NOTE, LOST_NOTES, SPEAKERS, missingPictureNote, pictureBytes, pictureNote, subtitle } from './common.js';

const isBlank = (char) => !char || /\s/.test(char);
const isPunctuation = (char) => Boolean(char) && /[\p{P}\p{S}]/u.test(char);
const isWord = (char) => Boolean(char) && /[\p{L}\p{N}]/u.test(char);

// Puts a backslash only where a character would otherwise become formatting.
function escapeText(text, options) {
  const chars = [...text];
  let out = '';
  chars.forEach((char, i) => {
    const before = chars[i - 1];
    const after = chars[i + 1];
    const special =
      char === '`' || char === '~' ||
      (char === '\\' && (i === chars.length - 1 || /[!-/:-@[-`{-~]/.test(after))) ||
      (char === '*' && !(isBlank(before) && isBlank(after) && i > 0 && i < chars.length - 1)) ||
      (char === '_' && !(isWord(before) && isWord(after))) ||
      (char === '<' && (!after || /[a-z/!?]/i.test(after))) ||
      (char === '&' && /^&(#\w+|\w+);/.test(chars.slice(i, i + 34).join(''))) ||
      // Without a backslash, "[x]: address" would vanish and "![x]" could load a picture.
      (char === '[' && (i === 0 || before === '!' || after === '^' || options.inLink)) ||
      (char === ']' && (!after || /[:([]/.test(after) || options.inLink)) ||
      (char === '|' && options.inTable) ||
      (char === '$' && options.hasMath);
    out += special ? `\\${char}` : char;
  });
  return out;
}

// Characters that mean something at the start of a line.
const escapeLine = (line) =>
  line
    .replace(/^[ \t]+/, (spaces) => '&nbsp;'.repeat(spaces.length))
    .replace(/^(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|=+\s*$|-{2,}\s*$)/, '\\$1')
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');

function codeSpan(text) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((ticks) => ticks.length));
  const fence = '`'.repeat(longest + 1);
  const pad = /^`|`$|^ .* $/.test(text) ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

const STYLES = [
  ['b', '**', 'strong'],
  ['i', '*', 'em'],
  ['d', '~~', 'del'],
];
const TAGS = [
  ['u', 'u'],
  ['sup', 'sup'],
  ['sub', 'sub'],
];

// Groups neighbors that share a mark, so that one pair of ** goes around all of them.
function groups(parts, mark) {
  const result = [];
  for (const part of parts) {
    const value = part[mark] ?? null;
    if (result.length > 0 && result.at(-1).value === value) result.at(-1).parts.push(part);
    else result.push({ value, parts: [part] });
  }
  return result;
}

// Markdown ignores ** when a punctuation mark stands inside and a letter outside, which is
// common in Chinese: 这是**“重点”**内容. HTML tags work there.
function emphasize(inner, sign, tag, before, after) {
  const [, start, text, end] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
  if (!text) return inner;
  const outsideLeft = start ? ' ' : before;
  const outsideRight = end ? ' ' : after;
  const opens = !isPunctuation([...text][0]) || isBlank(outsideLeft) || isPunctuation(outsideLeft);
  const closes = !isPunctuation([...text].at(-1)) || isBlank(outsideRight) || isPunctuation(outsideRight);
  // A sign next to the same sign would be read as one longer sign.
  const collides = outsideLeft === sign[0] || outsideRight === sign[0] || text.startsWith(sign[0]) || text.endsWith(sign[0]);
  return opens && closes && !collides ? `${start}${sign}${text}${sign}${end}` : `${start}<${tag}>${text}</${tag}>${end}`;
}

const plainOf = (part) => (part?.t === 'text' ? part.s : part ? ' ' : '');

function inline(parts, options, before = '', after = '') {
  const edges = (list, i) => [
    i > 0 ? [...plainOf(list[i - 1].parts.at(-1))].at(-1) ?? '' : before,
    i < list.length - 1 ? [...plainOf(list[i + 1].parts[0])][0] ?? '' : after,
  ];
  const wrap = (mark, make) => {
    const list = groups(parts, mark);
    if (list.every(({ value }) => !value)) return null;
    return list
      .map(({ value, parts: group }, i) => {
        const [left, right] = edges(list, i);
        if (!value) {
          const text = inline(group, options, left, right);
          // "!" directly before a link would turn the link into a picture.
          return mark === 'a' && i < list.length - 1 ? text.replace(/!$/, '\\!') : text;
        }
        return make(group.map(({ [mark]: _, ...rest }) => rest), value, left, right);
      })
      .join('');
  };

  const link = wrap('a', (group, address) => {
    const text = inline(group, { ...options, inLink: true });
    const target = address.replace(/[()<>\s\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
    return `[${text}](${options.inTable ? target.replaceAll('|', '%7C') : target})`;
  });
  if (link !== null) return link;
  for (const [mark, sign, tag] of STYLES) {
    const text = wrap(mark, (group, _, left, right) => emphasize(inline(group, options, left, right), sign, tag, left, right));
    if (text !== null) return text;
  }
  for (const [mark, tag] of TAGS) {
    const text = wrap(mark, (group) => `<${tag}>${inline(group, options)}</${tag}>`);
    if (text !== null) return text;
  }

  return parts
    .map((part) => {
      if (part.t === 'br') return options.inTable || options.oneLine ? '<br>' : '\\\n';
      if (part.t === 'img') {
        const describe = (text) => escapeText(text.replace(/\s+/g, ' '), { ...options, inLink: true });
        const file = part.image === null ? null : options.pictureFile(part.image);
        if (file) return `![${describe(part.alt ?? '')}](${file})`;
        return `*[${describe((part.image === null ? missingPictureNote : pictureNote)(part.alt))}]*`;
      }
      if (part.t === 'math') return math(part, options);
      if (part.x) return codeSpan(options.inTable ? part.s.replaceAll('|', '\\|') : part.s);
      return escapeText(part.s, options);
    })
    .join('');
}

// In a table, a bar would end the cell. The column settings of a matrix can't use a command
// instead, so they get a backslash, which Markdown takes away again.
const BARS = /\\begin\{(?:d?array|tabular)\}(?:\[[^\]]*\])?\{(?:[^{}]|\{[^{}]*\})*\}|\\[^]|\|/g;
const withoutBar = (found) => (found === '|' ? '\\vert ' : found === '\\|' ? '\\Vert ' : found.startsWith('\\begin') ? found.replaceAll('|', '\\|') : found);

function math({ tex, tree, display }, { inTable }) {
  const source = tex || (tree ? flatten(tree) : '');
  // Viewers without formulas read this as normal text. A space, which means nothing in a
  // formula, keeps it from becoming an HTML tag or a picture there.
  const safe = source.replace(/<(?=[a-z/!?])/gi, '< ').replaceAll('![', '! [').replaceAll('](', '] (').replace(/\n\s*\n/g, '\n');
  const text = inTable ? safe.replace(BARS, withoutBar) : safe;
  return display && !inTable ? `$$${text}$$` : `$${text.replace(/\s*\n\s*/g, ' ')}$`;
}
const flatten = ([, , children]) => (Array.isArray(children) ? children.map(flatten).join('') : children);

const lineStarts = (text) => text.split('\n').map(escapeLine).join('\n');
const indent = (text, by) => text.split('\n').map((line, i) => (i === 0 || !line ? line : by + line)).join('\n');
const quote = (text) => text.split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n');

function table({ rows }, options) {
  const cellOptions = { ...options, inTable: true };
  const cell = ({ blocks }) =>
    blocks
      .map((block) => {
        if (block.t === 'p' || block.t === 'h') return inline(block.c, cellOptions);
        if (block.t === 'code') return block.text.split('\n').map((line) => (line ? codeSpan(line.replaceAll('|', '\\|')) : '')).join('<br>');
        if (block.t === 'list') return block.items.map((item, i) => `${block.ordered ? `${block.start + i}.` : '•'} ${cell(item)}`).join('<br>');
        if (block.t === 'quote') return cell(block);
        return convertBlock(block, cellOptions).replace(/\n+/g, '<br>').replace(/(?<!\\)\|/g, '\\|');
      })
      .join('<br>');
  const lines = rows.map((row) => row.cells.flatMap((entry) => [cell(entry), ...Array(Math.max(0, entry.span - 1)).fill('')]));
  const width = Math.max(1, ...lines.map((line) => line.length));
  const aligns = (rows.find((row) => !row.head) ?? rows[0])?.cells.flatMap((entry) => [entry.align, ...Array(Math.max(0, entry.span - 1)).fill('left')]) ?? [];
  const rule = Array.from({ length: width }, (_, i) => ({ right: '---:', center: ':---:' })[aligns[i]] ?? '---');
  if (!rows[0]?.head) lines.unshift([]); // Markdown requires a header
  const row = (cells) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
  return [row(lines[0]), row(rule), ...lines.slice(1).map(row)].join('\n');
}

function convertBlock(block, options) {
  switch (block.t) {
    case 'p': {
      // A formula on its own line needs its own paragraph.
      const only = block.c.length === 1 && block.c[0].t === 'math' && block.c[0].display && !options.inTable;
      if (only) return `$$\n${math(block.c[0], options).slice(2, -2)}\n$$`;
      return lineStarts(inline(block.c, options));
    }
    case 'h':
      // One level for the title and one for the speaker.
      return `${'#'.repeat(Math.min(6, block.level + 2))} ${inline(block.c, { ...options, oneLine: true }).replace(/(#+)$/, '\\$1')}`;
    case 'hr':
      return '---';
    case 'quote':
      return quote(convertBlocks(block.blocks, options));
    case 'code': {
      const longest = Math.max(2, ...(block.text.match(/`+/g) ?? []).map((ticks) => ticks.length));
      const fence = '`'.repeat(longest + 1);
      return `${fence}${block.lang.toLowerCase().replace(/[\s`]+/g, '-')}\n${block.text}\n${fence}`;
    }
    case 'list': {
      const items = block.items.map((item, i) => {
        const marker = block.ordered ? `${block.start + i}. ` : '- ';
        const box = item.done === null ? '' : item.done ? '[x] ' : '[ ] ';
        return `${marker}${box}${indent(convertBlocks(item.blocks, options, true), ' '.repeat(marker.length))}`;
      });
      return items.join('\n');
    }
    case 'table':
      return table(block, options);
    case 'card': {
      const [first, ...rest] = block.lines;
      const title = [{ t: 'text', s: first ?? 'Card', b: 1, ...(block.href && { a: block.href }) }];
      const lines = [title, ...rest.map((s) => [{ t: 'text', s }]), ...block.images.map((image) => [image])];
      return quote(lines.map((line) => lineStarts(inline(line, options))).join('\\\n'));
    }
    case 'empty':
      return `*[${EMPTY_NOTE}]*`;
    case 'lost':
      return `*[${LOST_NOTES[block.what]}]*`;
    default:
      throw new Error(`Unknown block: ${block.t}`);
  }
}

function convertBlocks(blocks, options, tight = false) {
  let out = '';
  blocks.forEach((block, i) => {
    if (i > 0) {
      const previous = blocks[i - 1];
      out += tight && block.t === 'list' && previous.t === 'p' ? '\n' : '\n\n';
      // Two lists in a row would become one.
      if (block.t === 'list' && previous.t === 'list' && block.ordered === previous.ordered) out += '<!-- -->\n\n';
    }
    out += convertBlock(block, options);
  });
  return out;
}

// pictureFile gives the address of a picture, or null for its description.
export function toMarkdown(chat, pictureFile = () => null) {
  const options = { hasMath: JSON.stringify(chat.items).includes('"t":"math"'), pictureFile };
  const escapeAll = (text) => escapeText(text, options);
  const parts = [`# ${escapeAll(chat.title)}`, `*${escapeAll(subtitle(chat))}*`];
  for (const item of chat.items) {
    if (item.time) parts.push(`*${escapeAll(item.time)}*`);
    else parts.push(`## ${SPEAKERS[item.role] ?? item.role}`, convertBlocks(item.blocks, options));
  }
  return `${parts.join('\n\n')}\n`;
}

// Markdown that shows its pictures from files in the folder "images" next to it.
export function markdownWithPictures(chat) {
  const names = new Map();
  const text = toMarkdown(chat, (image) => {
    const picture = chat.pictures.get(image);
    if (picture && !names.has(image)) names.set(image, `images/${names.size + 1}.${picture.mime === 'image/png' ? 'png' : 'jpg'}`);
    return names.get(image) ?? null;
  });
  return { text, pictures: [...names].map(([image, name]) => [name, pictureBytes(chat.pictures.get(image))]) };
}
