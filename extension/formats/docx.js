// Turns an export into a Word document (.docx).
import { EMPTY_NOTE, LOST_NOTES, SPEAKERS, directionOf, directionParts, missingPictureNote, pictureBytes, pictureNote, subtitle, wordsIn, xml } from './common.js';
import { toOmml } from './mathml.js';
import { zip } from './zip.js';

// Sizes in twentieths of a point: 1440 = 1 inch.
const PAPERS = { letter: [12240, 15840], a4: [11906, 16838] };
const MARGIN = 1200;
const INDENT = 400;
const EMU_PER_TWIP = 635;
const EMU_PER_PIXEL = 9525;

const NAMESPACES = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"',
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',
].join(' ');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// Chinese, Japanese and Korean share characters that each language draws differently.
function eastAsian(text) {
  if (/[\u3040-\u30ff]/.test(text)) return { font: 'Yu Gothic', lang: 'ja-JP' };
  if (/[\uac00-\ud7af]/.test(text)) return { font: 'Malgun Gothic', lang: 'ko-KR' };
  return { font: 'Microsoft YaHei', lang: 'zh-CN' };
}

// Word has separate settings for Arabic and Hebrew letters.
const forAllScripts = (run) => run.replace('<w:b/>', '<w:b/><w:bCs/>').replace(/<w:sz w:val="(\d+)"\/>/, '$&<w:szCs w:val="$1"/>');

function styles({ font, lang }) {
  const fonts = (name) => `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:eastAsia="${font}" w:cs="${name === 'Calibri' ? 'Arial' : name}"/>`;
  const style = (id, name, paragraph, run, { type = 'paragraph', base = 'Normal', next } = {}) =>
    `<w:style w:type="${type}" w:styleId="${id}"${id === 'Normal' ? ' w:default="1"' : ''}><w:name w:val="${name}"/>${id === 'Normal' || type !== 'paragraph' ? '' : `<w:basedOn w:val="${base}"/>`}${next ? `<w:next w:val="${next}"/>` : ''}<w:qFormat/>${paragraph ? `<w:pPr>${paragraph}</w:pPr>` : ''}${run ? `<w:rPr>${forAllScripts(run)}</w:rPr>` : ''}</w:style>`;
  const heading = (level, size) =>
    style(`Heading${level}`, `heading ${level}`, `<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="${level - 1}"/>`, `<w:b/><w:color w:val="1F2A33"/><w:sz w:val="${size}"/>`, { next: 'Normal' });
  const side = (name, color, size = 6, space = 6) => `<w:${name} w:val="single" w:sz="${size}" w:space="${space}" w:color="${color}"/>`;
  return `${HEAD}<w:styles ${NAMESPACES}><w:docDefaults><w:rPrDefault><w:rPr>${fonts('Calibri')}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="${lang}" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${[
    style('Normal', 'Normal'),
    style('Title', 'Title', '<w:spacing w:after="60"/>', '<w:b/><w:color w:val="0B5A6B"/><w:sz w:val="40"/>', { next: 'Normal' }),
    style('Subtitle', 'Subtitle', '<w:spacing w:after="240"/>', '<w:color w:val="66727C"/><w:sz w:val="19"/>', { next: 'Normal' }),
    // The speaker is level 2, so every message shows up in Word's navigation pane.
    heading(1, 32),
    style('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="320" w:after="80"/><w:outlineLvl w:val="1"/>', '<w:b/><w:color w:val="0B7285"/><w:sz w:val="22"/>', { next: 'Normal' }),
    heading(3, 32),
    heading(4, 28),
    heading(5, 25),
    heading(6, 23),
    style('MuseTime', 'Muse Time', '<w:keepNext/><w:spacing w:before="280" w:after="0"/><w:jc w:val="center"/>', '<w:color w:val="66727C"/><w:sz w:val="18"/>'),
    style('MuseCode', 'Muse Code', `<w:pBdr>${side('top', 'D5DCE1')}${side('left', 'D5DCE1')}${side('bottom', 'D5DCE1')}${side('right', 'D5DCE1')}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F4F6F8"/><w:spacing w:line="250" w:lineRule="auto"/><w:ind w:left="120" w:right="120"/>`, `${fonts('Consolas')}<w:noProof/><w:sz w:val="18"/>`),
    style('MuseCard', 'Muse Card', `<w:pBdr>${side('top', 'B9C8CF')}${side('left', 'B9C8CF')}${side('bottom', 'B9C8CF')}${side('right', 'B9C8CF')}</w:pBdr><w:ind w:left="120" w:right="120"/>`),
    style('Quote', 'Quote', `<w:pBdr>${side('left', '9DB4BD', 18, 10)}</w:pBdr>`, '<w:color w:val="4A555D"/>'),
    style('MuseRule', 'Muse Rule', `<w:pBdr>${side('bottom', 'C3CCD2', 6, 1)}</w:pBdr><w:spacing w:before="60" w:after="180" w:line="120" w:lineRule="exact"/>`),
    style('Hyperlink', 'Hyperlink', '', '<w:color w:val="0B63B0"/><w:u w:val="single"/>', { type: 'character' }),
    style('MuseInlineCode', 'Muse Inline Code', '', `${fonts('Consolas')}<w:noProof/><w:sz w:val="20"/><w:shd w:val="clear" w:color="auto" w:fill="EEF1F4"/>`, { type: 'character' }),
  ].join('')}</w:styles>`;
}

function numbering(lists) {
  const level = (i, format, text) =>
    `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${INDENT * (i + 1)}" w:hanging="${INDENT - 60}"/></w:pPr></w:lvl>`;
  const levels = Array.from({ length: 9 }, (_, i) => i);
  const abstract = (id, make) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${levels.map(make).join('')}</w:abstractNum>`;
  return `${HEAD}<w:numbering ${NAMESPACES}>${abstract(0, (i) => level(i, 'bullet', ['•', '◦', '▪'][i % 3]))}${abstract(1, (i) => level(i, 'decimal', `%${i + 1}.`))}${lists
    .map(({ ordered, start, depth }, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${ordered ? 1 : 0}"/>${ordered ? `<w:lvlOverride w:ilvl="${depth}"><w:startOverride w:val="${start}"/></w:lvlOverride>` : ''}</w:num>`)
    .join('')}</w:numbering>`;
}

class Writer {
  relations = [];
  media = new Map();
  lists = [];

  constructor(chat, [width, height]) {
    this.pictures = chat.pictures;
    this.width = width - 2 * MARGIN;
    this.height = height - 2 * MARGIN;
  }

  relate(type, target, external = false) {
    const id = `rId${this.relations.length + 10}`;
    this.relations.push(`<Relationship Id="${id}" Type="${RELATIONS}/${type}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`);
    return id;
  }

  // place: { style, depth, item, width, align, compact, rtl }. item is the list item that the
  // paragraph belongs to.
  paragraph(content, place) {
    const { style, item, depth = 0, align, rtl } = place;
    // The order of these elements is fixed.
    const properties = [
      style && `<w:pStyle w:val="${style}"/>`,
      item?.numId && `<w:numPr><w:ilvl w:val="${item.depth}"/><w:numId w:val="${item.numId}"/></w:numPr>`,
      rtl && '<w:bidi/>',
      (item || place.compact) && `<w:spacing w:after="${place.compact ? 0 : 60}"/>`,
      item && !item.numId ? `<w:ind w:left="${INDENT * (item.depth + 1)}"/>` : !item && depth > 0 && `<w:ind w:left="${INDENT * depth}"/>`,
      // In a paragraph from right to left, Word starts on the right by itself.
      align && align !== 'left' && !(rtl && align === 'right') && `<w:jc w:val="${align}"/>`,
    ].filter(Boolean).join('');
    // Only the first paragraph of an item gets the bullet.
    if (item) item.numId = null;
    return `<w:p>${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${content}</w:p>`;
  }

  run(text, part = {}, { link = false, rtl = false } = {}) {
    if (part.x) return this.piece(text, part, link);
    return directionParts(text, rtl).map(([piece, isRtl]) => this.piece(piece, part, link, isRtl)).join('');
  }

  piece(text, part, link, isRtl = false) {
    const properties = [
      part.x ? '<w:rStyle w:val="MuseInlineCode"/>' : link && '<w:rStyle w:val="Hyperlink"/>',
      part.b && '<w:b/><w:bCs/>',
      part.i && '<w:i/><w:iCs/>',
      part.d && '<w:strike/>',
      part.u && '<w:u w:val="single"/>',
      (part.sup || part.sub) && `<w:vertAlign w:val="${part.sup ? 'superscript' : 'subscript'}"/>`,
      isRtl && '<w:rtl/>',
    ].filter(Boolean).join('');
    const content = text
      .split(/(\t|\n)/)
      .map((piece) => (piece === '\t' ? '<w:tab/>' : piece === '\n' ? '<w:br/>' : piece && `<w:t xml:space="preserve">${xml(piece)}</w:t>`))
      .join('');
    return `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ''}${content}</w:r>`;
  }

  inline(parts, place) {
    let out = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.t === 'br') out += '<w:r><w:br/></w:r>';
      else if (part.t === 'img') out += this.picture(part, place);
      else if (part.t === 'math') out += part.tree ? toOmml(part.tree) : this.run(part.tex, { x: 1 });
      else if (part.a) {
        const group = [];
        while (parts[i]?.a === part.a) group.push(parts[i++]);
        i -= 1;
        out += `<w:hyperlink r:id="${this.relate('hyperlink', part.a, true)}">${group.map((piece) => this.run(piece.s, piece, { link: true, rtl: place.rtl })).join('')}</w:hyperlink>`;
      } else out += this.run(part.s, part, place);
    }
    return out;
  }

  picture({ image, alt, width: shown }, { width: available = this.width }) {
    const picture = image === null ? null : this.pictures.get(image);
    if (!picture) return this.run(`[${missingPictureNote(alt)}]`, { i: 1 });
    if (!this.media.has(image)) {
      const name = `picture${this.media.size + 1}.${picture.mime === 'image/png' ? 'png' : 'jpeg'}`;
      this.media.set(image, { name, bytes: pictureBytes(picture), relation: this.relate('image', `media/${name}`) });
    }
    this.drawings = (this.drawings ?? 0) + 1;
    const wanted = Math.min((shown || picture.width) * EMU_PER_PIXEL, available * EMU_PER_TWIP);
    const scale = Math.min(1, (this.height * 0.9 * EMU_PER_TWIP) / ((wanted * picture.height) / picture.width));
    const width = Math.max(1, Math.round(wanted * scale));
    const height = Math.max(1, Math.round((width * picture.height) / picture.width));
    const { name, relation } = this.media.get(image);
    const label = `id="${this.drawings}" name="${name}" descr="${xml(pictureNote(alt))}"`;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${width}" cy="${height}"/><wp:docPr ${label}/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr ${label}/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relation}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  blocks(blocks, place) {
    return blocks.map((block) => this.block(block, place)).join('');
  }

  block(block, place) {
    switch (block.t) {
      case 'p': {
        place = withDirection(place, block.c);
        const only = block.c.length === 1 && block.c[0].t === 'math' && block.c[0].display && block.c[0].tree;
        return this.paragraph(only ? `<m:oMathPara>${toOmml(block.c[0].tree)}</m:oMathPara>` : this.inline(block.c, place), place);
      }
      case 'h':
        place = withDirection(place, block.c);
        return this.paragraph(this.inline(block.c, place), { ...place, style: `Heading${Math.min(6, block.level + 2)}` });
      case 'hr':
        return this.paragraph('', { ...place, style: 'MuseRule', compact: false });
      case 'quote':
        return this.blocks(block.blocks, { ...place, style: 'Quote', depth: (place.depth ?? 0) + 1 });
      case 'code':
        return this.paragraph(this.run(block.text), { ...place, style: 'MuseCode' });
      case 'list':
        return this.list(block, place);
      case 'table':
        return this.table(block, place);
      case 'card': {
        const lines = block.lines.map((s, i) => [{ t: 'text', s, ...(i === 0 && { b: 1, ...(block.href && { a: block.href }) }) }]);
        const parts = [...lines, ...block.images.map((image) => [image])].flatMap((line, i) => (i > 0 ? [{ t: 'br' }, ...line] : line));
        place = withDirection(place, [block]);
        return this.paragraph(this.inline(parts, place), { ...place, style: 'MuseCard' });
      }
      case 'empty':
        return this.paragraph(this.run(`[${EMPTY_NOTE}]`, { i: 1 }), place);
      case 'lost':
        return this.paragraph(this.run(`[${LOST_NOTES[block.what]}]`, { i: 1 }), place);
      default:
        throw new Error(`Unknown block: ${block.t}`);
    }
  }

  list({ ordered, start, items }, place) {
    const depth = Math.min(8, place.item ? place.item.depth + 1 : place.depth ?? 0);
    const numId = this.lists.push({ ordered, start, depth });
    return items
      .map(({ done, blocks }) => {
        const box = done === null ? [] : [{ t: 'text', s: done ? '☑ ' : '☐ ' }];
        // An item that starts with something else still needs a line for its bullet.
        const [first] = blocks;
        const content = first?.t === 'p' ? [{ ...first, c: [...box, ...first.c] }, ...blocks.slice(1)] : [{ t: 'p', c: box }, ...blocks];
        return this.blocks(content, { ...place, item: { depth, numId } });
      })
      .join('');
  }

  table({ rows }, place) {
    const total = (place.width ?? this.width) - 40;
    const spans = rows.map((row) => row.cells.reduce((sum, cell) => sum + cell.span, 0));
    const columns = Math.max(1, ...spans);
    // Wide columns for long texts, but no column gets too narrow or takes everything.
    const weights = Array(columns).fill(4);
    for (const row of rows) {
      let column = 0;
      for (const cell of row.cells) {
        if (cell.span === 1) weights[column] = Math.max(weights[column], Math.min(40, lengthOf(cell.blocks)));
        column += cell.span;
      }
    }
    const sum = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((weight) => Math.floor((total * weight) / sum));
    const line = (name) => `<w:${name} w:val="single" w:sz="4" w:space="0" w:color="C3CCD2"/>`;
    const lines = rows.map((row, i) => {
      let column = 0;
      const cells = row.cells.map((cell) => {
        const width = widths.slice(column, column + cell.span).reduce((a, b) => a + b, 0);
        column += cell.span;
        const blocks = row.head ? cell.blocks.map(bold) : cell.blocks;
        const content = this.blocks(blocks, { align: cell.align, compact: true, width: width - 200 });
        // A cell has to end with a paragraph.
        const safe = !content || blocks.at(-1)?.t === 'table' ? `${content}<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>` : content;
        return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${cell.span > 1 ? `<w:gridSpan w:val="${cell.span}"/>` : ''}${cell.merged ? '<w:vMerge/>' : cell.down ? '<w:vMerge w:val="restart"/>' : ''}${row.head ? '<w:shd w:val="clear" w:color="auto" w:fill="E6F0F2"/>' : ''}</w:tcPr>${safe}</w:tc>`;
      });
      const rest = columns - spans[i];
      if (rest > 0) cells.push(`<w:tc><w:tcPr><w:tcW w:w="${widths.slice(columns - rest).reduce((a, b) => a + b, 0)}" w:type="dxa"/>${rest > 1 ? `<w:gridSpan w:val="${rest}"/>` : ''}</w:tcPr><w:p/></w:tc>`);
      return `<w:tr><w:trPr><w:cantSplit/>${row.head ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;
    });
    const space = '<w:p><w:pPr><w:spacing w:after="60" w:line="120" w:lineRule="exact"/></w:pPr></w:p>';
    return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${lines.join('')}</w:tbl>${space}`;
  }
}

const withDirection = (place, list) => ({ ...place, rtl: directionOf(wordsIn(list)) === 'rtl' });
const bold = (block) => (block.c ? { ...block, c: block.c.map((part) => (part.t === 'text' ? { ...part, b: 1 } : part)) } : block);

// The width of the longest paragraph, where a Chinese character counts twice.
function lengthOf(blocks) {
  const lengths = blocks.map((block) => {
    if (!block.c) return 20;
    return block.c.reduce((sum, part) => sum + (part.t === 'text' ? [...part.s].reduce((n, c) => n + (c > '\u2e7f' ? 2 : 1), 0) : 12), 0);
  });
  return Math.max(0, ...lengths);
}

export async function toDocx(chat, paper = 'letter') {
  const size = PAPERS[paper];
  const writer = new Writer(chat, size);
  const title = { rtl: directionOf(chat.title) === 'rtl' };
  const body = [
    writer.paragraph(writer.run(chat.title, {}, title), { ...title, style: 'Title' }),
    writer.paragraph(writer.run(subtitle(chat)), { style: 'Subtitle' }),
    ...chat.items.map((item) =>
      item.time
        ? writer.paragraph(writer.run(item.time), { style: 'MuseTime' })
        : writer.paragraph(writer.run(SPEAKERS[item.role] ?? item.role), { style: 'Heading2' }) + writer.blocks(item.blocks, {}),
    ),
  ].join('');
  const footer = `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
  const footerId = writer.relate('footer', 'footer1.xml');
  const section = `<w:sectPr><w:footerReference w:type="default" r:id="${footerId}"/><w:pgSz w:w="${size[0]}" w:h="${size[1]}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr>`;
  writer.relate('styles', 'styles.xml');
  writer.relate('numbering', 'numbering.xml');

  const part = (name, type) => `<Override PartName="${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`;
  const relationships = (list) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`;
  const created = chat.date.toISOString().replace(/\.\d+Z$/, 'Z');
  return zip(
    [
      ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${part('/word/document.xml', 'document.main')}${part('/word/styles.xml', 'styles')}${part('/word/numbering.xml', 'numbering')}${part('/word/footer1.xml', 'footer')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
      ['_rels/.rels', relationships(`<Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>`)],
      ['docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(chat.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created></cp:coreProperties>`],
      ['word/document.xml', `${HEAD}<w:document ${NAMESPACES}><w:body>${body}${section}</w:body></w:document>`],
      ['word/_rels/document.xml.rels', relationships(writer.relations.join(''))],
      ['word/styles.xml', styles(eastAsian(body))],
      ['word/numbering.xml', numbering(writer.lists)],
      ['word/footer1.xml', `${HEAD}<w:ftr ${NAMESPACES}>${footer}</w:ftr>`],
      ...[...writer.media.values()].map(({ name, bytes }) => [`word/media/${name}`, bytes]),
    ],
    chat.date,
  );
}
