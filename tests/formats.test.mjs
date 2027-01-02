// The converters, with made-up messages. Run: node --test tests/*.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { directionOf, directionParts, fileName, gaps, subtitle } from '../extension/formats/common.js';
import { toDocx } from '../extension/formats/docx.js';
import { markdownWithPictures, toMarkdown } from '../extension/formats/markdown.js';
import { styled, toOmml } from '../extension/formats/mathml.js';
import { zip } from '../extension/formats/zip.js';

const text = (s, marks = {}) => ({ t: 'text', s, ...marks });
const p = (...c) => ({ t: 'p', c: c.map((part) => (typeof part === 'string' ? text(part) : part)) });
const chat = (blocks, more = {}) => ({
  title: 'Test',
  count: 1,
  total: 1,
  date: new Date(2026, 11, 27, 9, 5),
  items: [{ id: 'a', role: 'assistant', blocks }],
  pictures: new Map(),
  ...more,
});
// Only the message, without title and speaker.
const markdown = (...blocks) => toMarkdown(chat(blocks)).split('## Muse\n\n')[1].trimEnd();

test('title line and file name', () => {
  assert.equal(subtitle(chat([])), 'Exported from muse.ai on 2026-12-27 at 09:05 · 1 message');
  assert.match(subtitle({ ...chat([]), total: 20 }), /1 of 20 messages$/);
  const name = (title) => fileName(chat([], { title }), 'md');
  assert.equal(name('A/B: "C"?'), 'A B C 2026-12-27.md');
  assert.equal(name('..'), 'Muse chat 2026-12-27.md');
  assert.equal(name('行业 😀'.repeat(60)).length < 200, true);
  assert.ok(Buffer.byteLength(name('😀'.repeat(80))) < 255, 'Linux counts bytes');
  assert.equal(name('x\u0000\ny'), 'x y 2026-12-27.md');
});

test('Markdown: characters that would become formatting are escaped, the others are not', () => {
  const same = ['5 * 3 = 15', 'snake_case_name', 'C:\\temp', '1 < 2 && 3 > 2', 'a [note] b', '100% #1', 'costs $5 and $6', 'see https://example.com/a_b_c'];
  for (const s of same) assert.equal(markdown(p(s)), s);
  const escaped = {
    '*not italic*': '\\*not italic\\*',
    '_x_': '\\_x\\_',
    '`x`': '\\`x\\`',
    '<b>x</b>': '\\<b>x\\</b>',
    '&amp;': '\\&amp;',
    '[a](b)': '\\[a\\](b)',
    '[x]: https://e.com': '\\[x\\]: https://e.com',
    'see ![x] y': 'see !\\[x] y',
    '# x': '\\# x',
    '- x': '\\- x',
    '+ x': '\\+ x',
    '> x': '\\> x',
    '12. x': '12\\. x',
    '---': '\\---',
    '    x': '&nbsp;&nbsp;&nbsp;&nbsp;x',
    'a\\*b': 'a\\\\\\*b',
  };
  for (const [s, result] of Object.entries(escaped)) assert.equal(markdown(p(s)), result);
});

test('Markdown: marks', () => {
  assert.equal(markdown(p('a ', text('b', { b: 1 }), text('c', { b: 1, i: 1 }), ' d')), 'a <strong>b*c*</strong> d');
  assert.equal(markdown(p('a', text(' b ', { b: 1 }), 'c')), 'a **b** c');
  assert.equal(markdown(p('这是', text('“重点”', { b: 1 }), '内容')), '这是<strong>“重点”</strong>内容');
  assert.equal(markdown(p('这是', text('重点', { b: 1 }), '内容')), '这是**重点**内容');
  assert.equal(markdown(p(text('a`b', { x: 1 }), ' ', text('`', { x: 1 }))), '``a`b`` `` ` ``');
  assert.equal(markdown(p(text('x', { a: 'https://e.com/a(b)' }), text('y', { a: 'https://e.com/a(b)', b: 1 }))), '[x**y**](https://e.com/a%28b%29)');
  assert.equal(markdown(p('H', text('2', { sub: 1 }), 'O')), 'H<sub>2</sub>O');
  assert.equal(markdown(p('a', { t: 'br' }, '- b')), 'a\\\n\\- b');
});

test('Markdown: blocks', () => {
  const list = (items, ordered = false, start = 1) => ({ t: 'list', ordered, start, items: items.map((blocks) => ({ done: null, blocks })) });
  assert.equal(markdown(list([[p('a'), list([[p('b')], [p('c')]])], [p('d')]], true, 9)), '9. a\n   - b\n   - c\n10. d');
  assert.equal(markdown(list([[p('a')]]), list([[p('b')]])), '- a\n\n<!-- -->\n\n- b');
  assert.equal(markdown({ t: 'code', lang: 'C++', text: 'a\n```\nb' }), '````c++\na\n```\nb\n````');
  assert.equal(markdown({ t: 'quote', blocks: [p('a'), p('b')] }), '> a\n>\n> b');
  assert.equal(markdown({ t: 'h', level: 2, c: [text('Title #')] }), '#### Title \\#');
  assert.equal(markdown({ t: 'empty' }), '*[Muse showed nothing for this message]*');
  const cell = (s, more = {}) => ({ align: 'left', span: 1, blocks: s ? [p(s)] : [], ...more });
  assert.equal(
    markdown({ t: 'table', rows: [{ head: false, cells: [cell('a|b', { span: 2 }), cell('')] }, { head: false, cells: [cell('c'), cell('d', { align: 'right' }), { ...cell(''), blocks: [p('e'), p('f')] }] }] }),
    '|  |  |  |\n| --- | --- | --- |\n| a\\|b |  |  |\n| c | d | e<br>f |',
  );
});

test('Markdown: $ is escaped only next to formulas', () => {
  const formula = { t: 'math', tex: 'x|y', tree: null, display: false };
  assert.equal(markdown(p('$5 is ', formula)), '\\$5 is $x|y$');
  assert.equal(markdown(p({ ...formula, display: true })), '$$\nx|y\n$$');
});

test('Markdown: a link after an exclamation mark stays a link', () => {
  const link = { t: 'text', s: 'x', a: 'https://e.com/p.png' };
  assert.equal(markdown(p({ t: 'text', s: 'see!' }, link)), 'see\\![x](https://e.com/p.png)');
  assert.equal(markdown(p({ t: 'text', s: 'see!' }, { ...link, b: 1 })), 'see\\![**x**](https://e.com/p.png)');
  assert.equal(markdown(p(link, { t: 'text', s: ' see!' })), '[x](https://e.com/p.png) see!');
});

test('Markdown: a formula can’t become a tag or a picture in viewers without formulas', () => {
  const of = (tex, display = false) => markdown(p({ t: 'math', tex, tree: null, display }));
  assert.equal(of('a <img src="https://e.com/p.png"> b'), '$a < img src="https://e.com/p.png"> b$');
  assert.equal(of('![x](https://e.com/p.png)'), '$! [x] (https://e.com/p.png)$');
  assert.equal(of('a<b < 3'), '$a< b < 3$');
  assert.equal(of('a\n\n<b>', true), '$$\na\n< b>\n$$');
});

// The formulas are real output of KaTeX.
const formulas = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'standin/formulas.json'), 'utf8'));
function mathTree(html) {
  const root = [];
  const open = [{ children: root }];
  const source = html.slice(html.indexOf('<math'), html.indexOf('</math>'));
  for (const [, close, tag, attributes, content] of source.matchAll(/<(\/?)([\w-]+)([^>]*)>([^<]*)/g)) {
    if (close) open.pop();
    else {
      const node = [tag, Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])), []];
      open.at(-1).children.push(node);
      open.push({ children: node[2], node });
      if (content && !['math', 'semantics', 'mrow'].includes(tag)) node[2] = content.replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&');
    }
  }
  const semantics = root[0][2][0];
  const fix = ([tag, attributes, children]) => [tag, attributes, Array.isArray(children) ? (children.length ? children.map(fix) : ['mi', 'mn', 'mo', 'mtext'].includes(tag) ? '' : []) : children];
  return fix(semantics[2][0]);
}

test('formulas become Word formulas', () => {
  const omml = Object.fromEntries(Object.entries(formulas).map(([name, { html }]) => [name, toOmml(mathTree(html))]));
  assert.match(omml.fraction, /<m:f><m:num>.*<m:rad>.*<m:degHide m:val="1"\/>.*<\/m:num><m:den>/);
  assert.match(omml.sum, /<m:nary><m:naryPr><m:chr m:val="∑"\/><m:limLoc m:val="undOvr"\/>/);
  // The sum contains i², but not the equals sign.
  assert.match(omml.sum, /<m:e><m:sSup>.*<\/m:sSup><\/m:e><\/m:nary>/);
  assert.match(omml.integral, /<m:chr m:val="∫"\/><m:limLoc m:val="subSup"\/>/);
  assert.match(omml.matrix, /<m:begChr m:val="\("\/><m:endChr m:val="\)"\/>/);
  assert.equal(omml.matrix.match(/<m:mr>/g).length, 2);
  assert.match(omml.cases, /<m:begChr m:val="{"\/><m:endChr m:val=""\/>/);
  assert.match(omml.accents, /<m:acc>.*<m:bar>.*ℝ.*ℒ.*𝐰/u);
  assert.match(omml.limit, /<m:limLow>/);
  assert.match(omml.chinese, /总收益/);
  // KaTeX puts these inside elements that normally hold only text.
  assert.match(omml.stacked, /<m:limUpp>.*=.*<m:lim>.*def.*<\/m:limUpp>/);
  assert.match(omml.under, /<m:limLow>.*max.*<m:lim>.*n.*<\/m:limLow>.*<m:limUpp>/);
  assert.equal(omml.modulo.replace(/<[^>]+>|\s/g, ''), 'amodb≔r');
  assert.match(omml.emptyCases, /<m:begChr m:val="{"\/>/);
  assert.doesNotMatch(omml.emptyCases, /<m:m>/, 'Word refuses a table without rows');
  for (const [name, xml] of Object.entries(omml)) {
    const open = [];
    for (const [, close, tag, own] of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) {
      if (own) continue;
      if (close) assert.equal(open.pop(), tag, name);
      else open.push(tag);
    }
    assert.deepEqual(open, [], name);
  }
  assert.equal(styled('Rh1', 'double-struck'), 'ℝ𝕙𝟙');
  assert.equal(styled('h中', 'italic'), 'ℎ中');
});

function unzip(data) {
  const files = {};
  let at = data.readUInt32LE(data.length - 6);
  while (data.readUInt32LE(at) === 0x02014b50) {
    const [method, check, size, name, start] = [data.readUInt16LE(at + 10), data.readUInt32LE(at + 16), data.readUInt32LE(at + 20), data.readUInt16LE(at + 28), data.readUInt32LE(at + 42)];
    const body = start + 30 + name;
    const packed = data.subarray(body, body + size);
    const content = method === 8 ? zlib.inflateRawSync(packed) : packed;
    assert.equal(zlib.crc32(content), check);
    files[data.toString('utf8', at + 46, at + 46 + name)] = content;
    at += 46 + name;
  }
  return files;
}

test('Markdown with pictures: one file for each picture, notes for the others', () => {
  const img = (image, alt, more) => ({ t: 'img', image, alt, width: 10, ...more });
  const pictures = new Map([[7, { mime: 'image/png', data: btoa('png') }], [9, { mime: 'image/jpeg', data: btoa('jpeg') }]]);
  const blocks = [
    p(img(7, 'A [1]\n\nB')),
    p(img(null, 'Lost')),
    p(img(9, '', { a: 'https://e.com/' })),
    { t: 'card', lines: ['Card'], href: null, images: [img(7, 'Again')] },
    p('![x](https://e.com/spy.png)'),
  ];
  const result = markdownWithPictures(chat(blocks, { pictures }));
  assert.deepEqual(result.pictures.map(([name, bytes]) => [name, Buffer.from(bytes).toString()]), [['images/1.png', 'png'], ['images/2.jpg', 'jpeg']]);
  const lines = result.text.split('## Muse\n\n')[1].trimEnd().split('\n\n');
  assert.deepEqual(lines, [
    '![A \\[1\\] B](images/1.png)',
    '*[Picture that could not be read: Lost]*',
    '[![](images/2.jpg)](https://e.com/)',
    '> **Card**\\\n> ![Again](images/1.png)',
    '!\\[x\\](https://e.com/spy.png)',
  ]);
  assert.equal(toMarkdown(chat(blocks, { pictures })).includes('images/'), false);
});

test('ZIP files can be read, with Chinese names and binary content', async () => {
  const bytes = Uint8Array.from({ length: 5000 }, (_, i) => i % 256);
  const files = unzip(Buffer.from(await zip([['中文.txt', '内容'.repeat(1000)], ['b.bin', bytes]], new Date(2026, 0, 2))));
  assert.equal(files['中文.txt'].toString(), '内容'.repeat(1000));
  assert.deepEqual([...files['b.bin']], [...bytes]);
});

test('unzip keeps files with names that are not English', { skip: spawnSync('unzip', ['-v']).error && 'unzip is not installed' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-exporter-'));
  try {
    const file = path.join(dir, 'test.zip');
    fs.writeFileSync(file, await zip([['测试 Gärten.md', 'text'], ['images/1.png', new Uint8Array(3)]], new Date(2026, 0, 2)));
    execFileSync('unzip', ['-q', file, '-d', path.join(dir, 'out')], { stdio: 'pipe' });
    const names = fs.readdirSync(path.join(dir, 'out')).map((name) => name.normalize('NFC'));
    assert.deepEqual(names.sort(), ['images', '测试 Gärten.md']);
    assert.equal(fs.readFileSync(path.join(dir, 'out', '测试 Gärten.md'), 'utf8'), 'text');
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('Word: unusual content stays valid', async () => {
  const cell = (blocks) => ({ align: 'left', span: 1, blocks });
  const file = await toDocx(
    chat([
      p('a\u0000b & <c> "d" \ud800 e'),
      p(text('link', { a: 'https://e.com/?a=1&b=2' }), { t: 'img', image: null, alt: 'Chart', width: 100 }),
      { t: 'list', ordered: true, start: 4, items: [{ done: null, blocks: [{ t: 'code', lang: '', text: 'x\n\ty' }] }, { done: null, blocks: [] }] },
      { t: 'table', rows: [{ head: true, cells: [cell([p('h')]), cell([])] }, { head: false, cells: [cell([{ t: 'list', ordered: false, start: 1, items: [{ done: true, blocks: [p('x')] }] }])] }] },
      { t: 'card', lines: ['One', 'Two'], href: null, images: [] },
    ]),
  );
  const parts = unzip(Buffer.from(file));
  const xml = parts['word/document.xml'].toString();
  assert.ok(xml.includes('ab &amp; &lt;c&gt; &quot;d&quot; \ufffd e'));
  assert.ok(xml.includes('[Picture that could not be read: Chart]'));
  assert.ok(parts['word/_rels/document.xml.rels'].toString().includes('Target="https://e.com/?a=1&amp;b=2" TargetMode="External"'));
  assert.ok(parts['word/numbering.xml'].toString().includes('<w:startOverride w:val="4"/>'));
  assert.ok(xml.includes('☑ '));
  assert.doesNotMatch(xml, /<\/w:tcPr><\/w:tc>/, 'a cell without a paragraph');
  assert.ok(xml.includes('w:t xml:space="preserve">x</w:t><w:br/><w:tab/>'));
});

const cellOf = (...c) => ({ align: 'left', span: 1, blocks: [p(...c)] });
const formula = (tex, tree = null) => ({ t: 'math', tex, tree, display: false });

test('Markdown: bars of formulas in a table', () => {
  const inTable = (tex) => markdown({ t: 'table', rows: [{ head: true, cells: [cellOf(formula(tex))] }] }).split('\n')[0].slice(2, -2);
  assert.equal(inTable('|x|'), '$\\vert x\\vert $');
  assert.equal(inTable('\\|x\\| \\le 1'), '$\\Vert x\\Vert  \\le 1$');
  assert.equal(inTable('\\left\\|x\\right\\|'), '$\\left\\Vert x\\right\\Vert $');
  assert.equal(inTable('a\\\\|b'), '$a\\\\\\vert b$', 'a new line, then a bar');
  assert.equal(inTable('\\begin{array}{c|c}a&|b|\\end{array}'), '$\\begin{array}{c\\|c}a&\\vert b\\vert \\end{array}$');
  assert.equal(markdown(p(formula('\\|x\\|'))), '$\\|x\\|$');
});

test('text direction: the first letter decides', () => {
  assert.deepEqual([directionOf('12. שלום abc'), directionOf('abc שלום'), directionOf('12!')], ['rtl', 'ltr', undefined]);
  assert.deepEqual(directionParts('مرحبا (ABC 12) العالم!', true), [['مرحبا (', true], ['ABC 12', false], [') العالم!', true]]);
  assert.deepEqual(directionParts('say مرحبا العالم now!', false), [['say ', false], ['مرحبا العالم', true], [' now!', false]]);
});

const documentOf = async (...blocks) => unzip(Buffer.from(await toDocx(chat(blocks))))['word/document.xml'].toString();

test('Word: Arabic and Hebrew run from right to left', async () => {
  const xml = await documentOf(p('مرحبا ', text('ABC', { b: 1 })), { t: 'table', rows: [{ head: false, cells: [{ ...cellOf('שלום'), align: 'right' }] }] });
  assert.ok(xml.includes('<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:rtl/></w:rPr><w:t xml:space="preserve">مرحبا </w:t></w:r><w:r><w:rPr><w:b/><w:bCs/></w:rPr>'));
  assert.ok(xml.includes('<w:pPr><w:bidi/><w:spacing w:after="0"/></w:pPr>'), 'right is where the line starts');
  assert.doesNotMatch(await documentOf(p('only English')), /w:bidi|w:rtl/);
});

test('Word: tall cells', async () => {
  const rows = [
    { head: false, cells: [{ ...cellOf('North'), down: 2 }, cellOf('Fern')] },
    { head: false, cells: [{ align: 'left', span: 1, blocks: [], merged: true }, cellOf('Mint')] },
  ];
  const xml = await documentOf({ t: 'table', rows });
  assert.equal(xml.match(/<w:vMerge w:val="restart"\/>/g).length, 1);
  assert.match(xml, /<w:vMerge\/><\/w:tcPr><w:p>/);
});

test('Word: control characters in a formula', () => {
  assert.doesNotMatch(toOmml(['mrow', {}, [['mtext', {}, 'a\fb'], ['mi', {}, 'c\ufffe']]]), /[\f\ufffe]/);
});

test('parts that can’t be exported are marked and counted', () => {
  assert.equal(markdown({ t: 'lost', what: 'drawing' }), '*[Drawing that could not be exported]*');
  assert.equal(gaps({ unloaded: 1, drawings: 1 }), 'Muse was still loading a part of 1 message. 1 drawing or embedded page couldn’t be exported. The export marks the places.');
  assert.equal(gaps({}), '');
});
