// Starts Chrome for Testing with a throwaway profile and the extension.
// CHROME=/path/to/browser chooses the browser.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function until(check, what, seconds = 15) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    try {
      last = await check();
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await sleep(60);
  }
  throw new Error(`timed out waiting for ${what} (last: ${last})`);
}

function findBrowser() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Caches' : '.cache', 'ms-playwright');
  const builds = (fs.existsSync(cache) ? fs.readdirSync(cache) : [])
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const build of builds) {
    for (const file of [
      'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-linux64/chrome',
    ]) {
      const candidate = path.join(cache, build, file);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error('Chrome for Testing not found. Run "npx playwright install chromium" or set CHROME=/path/to/browser.');
}

// Chrome derives the ID of an unpacked extension from its path.
export const extensionId = (dir) =>
  [...createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 32)].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join('');

export async function startBrowser({ profile, extension, port, downloads }) {
  const child = spawn(
    findBrowser(),
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--remote-debugging-pipe',
      '--enable-unsafe-extension-debugging',
      '--no-first-run',
      '--no-default-browser-check',
      '--use-mock-keychain',
      '--ignore-certificate-errors',
      '--window-size=1200,900',
      `--host-resolver-rules=MAP * 127.0.0.1:${port}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  const [, , , input, output] = child.stdio;
  const waiting = new Map();
  const listeners = new Set();
  let lastId = 0;
  let buffer = Buffer.alloc(0);
  output.on('data', (data) => {
    buffer = Buffer.concat([buffer, data]);
    for (let end = buffer.indexOf(0); end >= 0; end = buffer.indexOf(0)) {
      const message = JSON.parse(buffer.subarray(0, end).toString());
      buffer = buffer.subarray(end + 1);
      if (!message.id) {
        for (const listener of listeners) listener(message);
        // A window that closes takes its answers with it.
        if (message.method === 'Target.detachedFromTarget') {
          for (const [number, { reject, method, sessionId }] of waiting) {
            if (sessionId !== message.params.sessionId) continue;
            waiting.delete(number);
            reject(new Error(`${method}: the window was closed`));
          }
        }
        continue;
      }
      if (!waiting.has(message.id)) continue;
      const { resolve, reject, method } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    }
  });
  const call = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      lastId += 1;
      waiting.set(lastId, { resolve, reject, method, sessionId });
      input.write(`${JSON.stringify({ id: lastId, method, params, sessionId })}\0`);
    });

  const attach = async (targetId) => {
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const page = {
      targetId,
      call: (method, params) => call(method, params, sessionId),
      async eval(expression) {
        const { result, exceptionDetails } = await call('Runtime.evaluate', { expression: `(async () => (${expression}))()`, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      },
      close: () => call('Target.closeTarget', { targetId }),
    };
    return page;
  };
  const targets = async () => (await call('Target.getTargets', { filter: [{}] })).targetInfos;
  const open = async (url) => {
    const page = await attach((await call('Target.createTarget', { url })).targetId);
    await until(() => page.eval(`location.href !== 'about:blank' && document.readyState === 'complete'`), url);
    return page;
  };

  const { id } = await call('Extensions.loadUnpacked', { path: extension });
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });

  // Presses the icon in the toolbar, as a user does. This also grants activeTab.
  const clickIcon = async (page) => {
    await page.call('Page.bringToFront');
    const all = await targets();
    const before = new Set(all.map(({ targetId }) => targetId));
    const address = await page.eval('location.href');
    const tab = all.find(({ type, url }) => type === 'tab' && url === address);
    await call('Extensions.triggerAction', { id, targetId: tab.targetId });
    const info = await until(async () => (await targets()).find((target) => !before.has(target.targetId) && target.url.endsWith('/popup.html')), 'the popup');
    return attach(info.targetId);
  };

  const quit = async () => {
    child.kill();
    if (child.exitCode === null && child.signalCode === null) await new Promise((resolve) => child.once('exit', resolve));
  };
  return { id, call, attach, open, targets, clickIcon, quit, listeners };
}
