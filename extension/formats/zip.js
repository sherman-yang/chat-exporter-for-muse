// Writes a ZIP file, for Markdown with pictures and as the container of a Word document.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function record(fields) {
  const bytes = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return bytes;
}

// files: [name, text or bytes]. Returns the bytes of the ZIP file.
export async function zip(files, date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const body = [];
  const directory = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBytes = new TextEncoder().encode(name);
    const isText = typeof content === 'string';
    const raw = isText ? new TextEncoder().encode(content) : content;
    const packed = isText ? await deflate(raw) : raw; // pictures are compressed already
    // Version, UTF-8 names, method, time, date, check, sizes, length of the name, no extras.
    const common = [[2, 20], [2, 0x800], [2, isText ? 8 : 0], [2, time], [2, day], [4, crc32(raw)], [4, packed.length], [4, raw.length], [2, nameBytes.length], [2, 0]];
    const header = record([[4, 0x04034b50], ...common]);
    body.push(header, nameBytes, packed);
    // Made on Unix, as an ordinary file (0o100644). Otherwise some programs read the name in an old character set.
    directory.push(record([[4, 0x02014b50], [2, 0x314], ...common, [2, 0], [2, 0], [2, 0], [4, 0o100644 * 0x10000], [4, offset]]), nameBytes);
    offset += header.length + nameBytes.length + packed.length;
  }
  const size = directory.reduce((sum, { length }) => sum + length, 0);
  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
  return new Uint8Array(await new Blob([...body, ...directory, end]).arrayBuffer());
}
