// A local stand-in for muse.ai with made-up chats. It shares only the markup and the
// behavior of the real page. Also usable by hand: node tests/server.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import zlib from 'node:zlib';

const dir = path.join(import.meta.dirname, 'standin');
const read = (file) => fs.readFileSync(path.join(dir, file));

const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (data) => {
  let crc = -1;
  for (const byte of data) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
};

// A picture with a blue and an orange half.
export function png(width, height, left = [38, 98, 217], right = [240, 138, 36]) {
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(x < width / 2 ? left : right, 1 + x * 3);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const size = Buffer.alloc(4);
    const check = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(height).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function startServer(work, port = 0) {
  const key = path.join(work, 'key.pem');
  const cert = path.join(work, 'cert.pem');
  execFileSync(
    'openssl',
    ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=muse.ai', '-keyout', key, '-out', cert],
    { stdio: 'ignore' },
  );
  const files = {
    '/page.css': ['text/css', () => read('page.css')],
    '/page.js': ['text/javascript', () => read('page.js')],
    '/content.js': ['text/javascript', () => `const FORMULAS = ${read('formulas.json')};\n${read('content.js')}`],
    '/icon.png': ['image/png', () => png(64, 64)],
  };
  // Pictures come from another address, as on muse.ai. A page may copy such a picture only if
  // it asks for permission, and then the request has an "origin". The server can treat these
  // requests differently from the ones that only show the picture.
  const copies = new Map(); // how often each address was asked for with an origin
  const pictures = {
    '/photo.png': {},
    '/slow.png': { delay: 17000 },
    '/flaky.png': { failures: 1 },
    '/refused.png': { refused: true },
  };
  const sendPicture = (request, response) => {
    const { origin } = request.headers;
    const { delay = 0, failures = 0, refused = false } = pictures[request.url.split('?')[0]] ?? { failures: Infinity };
    const count = (copies.get(request.url) ?? 0) + (origin ? 1 : 0);
    copies.set(request.url, count);
    if (failures === Infinity || (origin && count <= failures)) return response.writeHead(404).end();
    const headers = { 'content-type': 'image/png', 'cache-control': 'no-store', ...(origin && !refused && { 'access-control-allow-origin': '*' }) };
    return setTimeout(() => response.writeHead(200, headers).end(png(640, 400)), origin ? delay : 0);
  };
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (request, response) => {
    if (request.headers.host?.startsWith('pictures.example')) return sendPicture(request, response);
    const { pathname } = new URL(request.url, 'https://muse.ai');
    if (pathname === '/gone.png') {
      server.gone.push(request.headers['sec-fetch-mode']);
      return response.writeHead(404).end();
    }
    const [type, body] = files[pathname] ?? ['text/html; charset=utf-8', () => read('page.html')];
    response.writeHead(200, {
      'content-type': type,
      // Strict, to prove that the extension doesn't depend on what the site allows.
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://pictures.example blob: data:",
    });
    return response.end(body());
  });
  server.copies = copies;
  server.gone = []; // how the page's own lost picture was asked for
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === import.meta.filename) {
  const work = path.join(import.meta.dirname, '.tmp');
  fs.mkdirSync(work, { recursive: true });
  const server = await startServer(work, Number(process.argv[2] ?? 8443));
  console.log(`https://127.0.0.1:${server.address().port}/thread/test?messages=130`);
}
