// Scans of same-origin frames with the built loader: the frame runs its own copy, so its elements
// have classes of its own window. Chromium by default; LYRA_CDN_BROWSER=firefox or webkit for the others.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright';

const root = join(fileURLToPath(new URL('..', import.meta.url)), 'dist');
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const integrity = `sha384-${createHash('sha384').update(readFileSync(join(root, 'lyra-ui.loader.js'))).digest('base64')}`;
const page = (attributes, body = '') => `<!doctype html><title>Page</title><body>${body}<script type="module" src="/lyra-ui.loader.js" data-lyra-autoload="false" ${attributes}></script></body>`;
const pages = {
  '/page.html': [page(`integrity="${integrity}" crossorigin="anonymous"`)],
  '/nonce.html': [page('nonce="abc"'), "script-src 'nonce-abc' 'strict-dynamic'"],
  '/blank.html': ['<!doctype html><title>Frame</title><body></body>'],
  '/strict.html': ['<!doctype html><title>Frame</title><body></body>', "script-src 'none'"],
  '/own.html': ['<!doctype html><title>Frame</title><body><lr-button>Own</lr-button><script type="module" src="/lyra-ui.loader.js"></script></body>'],
};
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (pages[path]) {
    const [body, policy] = pages[path];
    response.writeHead(200, { 'content-type': 'text/html', ...(policy ? { 'content-security-policy': policy } : {}) }).end(body);
    return;
  }
  const file = normalize(join(root, path));
  if (!file.startsWith(root + sep) || !existsSync(file) || !extname(file)) return void response.writeHead(404).end();
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, resolve));
const origin = `http://localhost:${server.address().port}`;
const engine = process.env.LYRA_CDN_BROWSER ?? 'chromium';
const browser = await playwright[engine].launch();
try {
  const open = async (path) => {
    const tab = await browser.newPage();
    const failures = [];
    tab.on('pageerror', (error) => failures.push(String(error)));
    await tab.goto(`${origin}${path}`);
    await tab.evaluate(() => {
      window.frameOf = async (attributes) => {
        const frame = document.createElement('iframe');
        for (const [name, value] of Object.entries(attributes)) frame.setAttribute(name, value);
        const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
        document.body.append(frame);
        if ('src' in attributes || 'srcdoc' in attributes) await loaded;
        return frame;
      };
      window.add = (frame, ...names) => names.map((name) => frame.contentDocument.body.appendChild(frame.contentDocument.createElement(name)));
      window.message = (promise) => promise.then((value) => `resolved ${JSON.stringify(value)}`, (error) => error.message);
    });
    return { tab, failures };
  };

  const main = await open('/page.html');
  for (const attributes of [{}, { src: '/blank.html' }, { srcdoc: '<!doctype html><title>Frame</title><body></body>' }, { src: '/blank.html', sandbox: 'allow-same-origin allow-scripts' }]) {
    const result = await main.tab.evaluate(async (given) => {
      const { discover } = await import('/lyra-ui.loader.js');
      const frame = await window.frameOf(given);
      const elements = window.add(frame, 'lr-button', 'lr-gen-devtools');
      const [first, second] = await Promise.all([discover(frame.contentDocument), discover(frame.contentDocument)]);
      const { customElements: registry, HTMLElement: Base } = frame.contentWindow;
      return {
        first: first.includes('lr-button'), second: Array.isArray(second),
        rendered: elements.map((element) => element.shadowRoot?.childElementCount > 0 && element instanceof Base && element.constructor === registry.get(element.localName)),
        page: ['lr-button', 'lr-gen-devtools'].map((name) => customElements.get(name) !== undefined),
        scripts: frame.contentDocument.querySelectorAll('script').length,
      };
    }, attributes);
    assert.deepEqual(result, { first: true, second: true, rendered: [true, true], page: [false, false], scripts: 0 }, `${engine} ${JSON.stringify(attributes)}`);
  }

  const watched = await main.tab.evaluate(async () => {
    const { start, stop } = await import('/lyra-ui.loader.js');
    const frame = await window.frameOf({ srcdoc: '<!doctype html><html lang="fr"><title>Frame</title><body></body></html>' });
    const [copy] = window.add(frame, 'lr-copy-button');
    await start(frame.contentDocument);
    const until = async (test) => { for (let turn = 0; turn < 200 && !test(); turn++) await new Promise((resolve) => setTimeout(resolve, 50)); return Boolean(test()); };
    const [late] = window.add(frame, 'lr-badge');
    const added = await until(() => late.shadowRoot);
    const translated = await until(() => /Copier/.test(copy.shadowRoot.innerHTML));
    stop();
    window.add(frame, 'lr-card');
    // wait-reason: a watcher that still runs would define lr-card within this window.
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { added, translated, stopped: frame.contentWindow.customElements.get('lr-card') === undefined };
  });
  assert.deepEqual(watched, { added: true, translated: true, stopped: true }, 'start() watches a frame and its language until stop()');

  const own = await main.tab.evaluate(async () => {
    const { discover } = await import('/lyra-ui.loader.js');
    const frame = document.createElement('iframe');
    frame.src = '/own.html';
    document.body.append(frame);
    while (frame.contentWindow.location.pathname !== '/own.html' || !frame.contentDocument.body) await new Promise((resolve) => setTimeout(resolve, 5));
    await discover(frame.contentDocument);
    const button = frame.contentDocument.querySelector('lr-button');
    return { rendered: button.shadowRoot?.childElementCount > 0, tags: frame.contentDocument.scripts.length };
  });
  assert.deepEqual(own, { rendered: true, tags: 1 }, 'a frame that loads the library keeps its one copy');

  const refused = await main.tab.evaluate(async () => {
    const { discover } = await import('/lyra-ui.loader.js');
    const policy = await window.frameOf({ src: '/strict.html' });
    window.add(policy, 'lr-button');
    const sandbox = await window.frameOf({ src: '/blank.html', sandbox: 'allow-same-origin' });
    return { policy: await window.message(discover(policy.contentDocument)), sandbox: await window.message(discover(sandbox.contentDocument)), left: policy.contentDocument.querySelectorAll('script').length };
  });
  assert.match(refused.policy, /Unable to load .*lyra-ui\.loader\.js in the frame: its Content-Security-Policy refuses the script/);
  assert.match(refused.sandbox, /its sandbox attribute does not allow scripts/);
  assert.equal(refused.left, 0);

  const gone = await main.tab.evaluate(async () => {
    const { discover, start, stop } = await import('/lyra-ui.loader.js');
    const removed = await window.frameOf({ src: '/blank.html' });
    window.add(removed, 'lr-button');
    const first = window.message(discover(removed.contentDocument));
    removed.remove();
    const moved = await window.frameOf({ src: '/blank.html' });
    const second = window.message(discover(moved.contentDocument));
    moved.src = '/blank.html?next';
    const stopped = await window.frameOf({ src: '/blank.html' });
    window.add(stopped, 'lr-button');
    const third = window.message(start(stopped.contentDocument));
    stop();
    return [await first, await second, await third, stopped.contentWindow.customElements.get('lr-button') === undefined];
  });
  assert.deepEqual([gone[0], gone[2], gone[3]], ['resolved []', 'resolved []', true], 'a removed frame and a stopped start() end quietly');
  assert.equal(gone[1], 'resolved []', 'a frame that navigates ends its scan');
  assert.deepEqual(main.failures, [], `${engine}: no page errors`);

  const nonce = await open('/nonce.html');
  const inherited = await nonce.tab.evaluate(async () => {
    const { discover } = await import('/lyra-ui.loader.js');
    // A srcdoc frame has the policy of the page, so it needs the nonce of the page.
    const frame = await window.frameOf({ srcdoc: '<!doctype html><title>Frame</title><body></body>' });
    const [button] = window.add(frame, 'lr-button');
    await discover(frame.contentDocument);
    return button.shadowRoot?.childElementCount > 0;
  });
  assert.equal(inherited, true, 'the script carries the nonce of the page');
  assert.deepEqual(nonce.failures, []);
  console.log(`lyra-cdn frame scans passed in ${engine}.`);
} finally {
  await browser.close();
  server.close();
}
