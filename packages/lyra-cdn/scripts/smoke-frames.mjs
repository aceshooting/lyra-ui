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
  '/plain.html': [page('')],
  '/malformed.html': ['<!doctype html><title>Page</title><body><script data-lyra-loader data-lyra-autoload="false" src="http://[::invalid"></script></body>'],
  '/frame.xhtml': ['<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Frame</title></head><body></body></html>', undefined, 'application/xhtml+xml'],
  '/frame.svg': ['<svg xmlns="http://www.w3.org/2000/svg"></svg>', undefined, 'image/svg+xml'],
  '/strict.xhtml': ['<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Frame</title></head><body></body></html>', "script-src 'none'", 'application/xhtml+xml'],
  '/sandboxed.html': ['<!doctype html><title>Frame</title><body></body>', 'sandbox allow-same-origin'],
  '/outer.html': ['<!doctype html><title>Outer</title><body><iframe src="/blank.html"></iframe></body>'],
  '/slow.html': ['<!doctype html><title>Frame</title><body><img alt="" src="/never.png"></body>'],
  '/blank.html': ['<!doctype html><title>Frame</title><body></body>'],
  '/strict.html': ['<!doctype html><title>Frame</title><body></body>', "script-src 'none'"],
  '/manual.html': ['<!doctype html><title>Frame</title><body><script type="module" src="/lyra-ui.loader.js" data-lyra-autoload="false"></script><script type="module">import * as loader from "/lyra-ui.loader.js"; window.loader = loader;</script></body>'],
  '/own-none.html': ['<!doctype html><title>Frame</title><body><script type="module" src="/lyra-ui.loader.js" data-lyra-optional-peers="none"></script></body>'],
  '/own.html': ['<!doctype html><title>Frame</title><body><lr-button>Own</lr-button><script type="module" src="/lyra-ui.loader.js"></script></body>'],
};
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  // An image that stays pending keeps its page from completing.
  if (path === '/never.png') return;
  if (pages[path]) {
    const [body, policy, type = 'text/html'] = pages[path];
    response.writeHead(200, { 'content-type': type, ...(policy ? { 'content-security-policy': policy } : {}) }).end(body);
    return;
  }
  const file = normalize(join(root, path));
  if (!file.startsWith(root + sep) || !existsSync(file) || !extname(file)) return void response.writeHead(404).end();
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, resolve));
const origin = `http://localhost:${server.address().port}`;
const otherOrigin = `http://127.0.0.1:${server.address().port}`;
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

  const removed = await open('/page.html');
  const endings = await removed.tab.evaluate(async () => {
    const loader = await import('/lyra-ui.loader.js');
    const results = [];
    for (const method of ['discover', 'start']) for (const stage of ['none', 'lr-autoload-preload', 'lr-autoload-loaded']) {
      const frame = await window.frameOf({ src: '/blank.html' });
      window.add(frame, 'lr-button');
      frame.contentDocument.addEventListener(stage, (event) => { if (event.detail.tag === 'lr-button') frame.remove(); });
      const answer = window.message(loader[method](frame.contentDocument, { events: true }));
      results.push([method, stage, await Promise.race([answer, new Promise((resolve) => setTimeout(resolve, 5000, 'pending'))])]);
      loader.stop();
      frame.remove();
    }
    return results;
  });
  for (const [method, stage, answer] of endings) {
    if (stage === 'none') assert.match(answer, /^resolved \[.*"lr-button"/, `${method} finds the button`);
    else assert.equal(answer, 'resolved []', `${engine}: ${method}, frame removed on ${stage}`);
  }

  const later = await open('/page.html');
  const normal = await later.tab.evaluate(async () => {
    const { discover } = await import('/lyra-ui.loader.js');
    const until = async (test) => { for (let turn = 0; turn < 100 && !test(); turn++) await new Promise((resolve) => setTimeout(resolve, 50)); return Boolean(test()); };
    const frame = await window.frameOf({ src: '/blank.html' });
    const doc = frame.contentDocument;
    const [companion] = window.add(frame, 'lr-gen-devtools');
    await discover(doc);
    const [button] = window.add(frame, 'lr-button');
    // wait-reason: a scan that keeps watching would define lr-button within this window.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const quiet = !button.shadowRoot;
    const script = doc.createElement('script');
    script.type = 'module';
    script.src = '/lyra-ui.loader.js';
    doc.body.append(script);
    const existing = await until(() => button.shadowRoot);
    const [card] = window.add(frame, 'lr-card');
    const watching = await until(() => card.shadowRoot);
    const same = companion.constructor === frame.contentWindow.customElements.get('lr-gen-devtools');
    return { scanned: Boolean(companion.shadowRoot), quiet, existing, watching, same };
  });
  assert.deepEqual(normal, { scanned: true, quiet: true, existing: true, watching: true, same: true }, 'the script of the frame starts after a scan by the page');
  assert.deepEqual(later.failures, []);

  const separate = await open('/page.html');
  const watches = await separate.tab.evaluate(async () => {
    const parent = await import('/lyra-ui.loader.js');
    const until = async (test) => { for (let turn = 0; turn < 100 && !test(); turn++) await new Promise((resolve) => setTimeout(resolve, 50)); return Boolean(test()); };
    const results = {};
    for (const [name, src] of [['manual', '/manual.html'], ['automatic', '/own.html']]) {
      const frame = await window.frameOf({ src });
      const doc = frame.contentDocument;
      const section = doc.body.appendChild(doc.createElement('section'));
      const put = (tag) => section.appendChild(doc.createElement(tag));
      const child = frame.contentWindow.loader;
      await parent.start(doc);
      const byParent = put('lr-badge');
      const first = await until(() => byParent.shadowRoot);
      if (child) await child.start(section);
      parent.stop();
      const late = put('lr-card');
      const kept = await until(() => late.shadowRoot);
      // A watch of the frame that the page replaced for a while comes back.
      let resumed = true;
      if (child) {
        await parent.start(doc);
        parent.stop();
        const last = put('lr-tag');
        resumed = await until(() => last.shadowRoot);
        child.stop();
      }
      results[name] = { first, kept, resumed };
      frame.remove();
    }
    return results;
  });
  assert.deepEqual(watches, { manual: { first: true, kept: true, resumed: true }, automatic: { first: true, kept: true, resumed: true } }, 'stop() of the page leaves the watches of the frame alone');
  assert.deepEqual(separate.failures, []);

  // The page and the frame watch at once with different peers: each watch keeps its own.
  const peers = await open('/page.html');
  for (const first of ['page', 'frame']) for (const stoppedFirst of ['page', 'frame']) for (const wide of ['page', 'frame']) {
    const label = `${engine}: ${first} starts first, ${stoppedFirst} stops first, ${wide} allows companions`;
    const result = await peers.tab.evaluate(async ([starts, stops, allows]) => {
      const until = async (test) => { for (let turn = 0; turn < 300 && !test(); turn++) await new Promise((resolve) => setTimeout(resolve, 50)); return Boolean(test()); };
      // wait-reason: a watch that should not act needs time to act wrongly.
      const pause = () => new Promise((resolve) => setTimeout(resolve, 400));
      const frame = await window.frameOf({ src: '/manual.html' });
      const doc = frame.contentDocument;
      const loaders = { page: await import('/lyra-ui.loader.js'), frame: frame.contentWindow.loader };
      const other = (name) => (name === 'page' ? 'frame' : 'page');
      for (const name of [starts, other(starts)]) await loaders[name].start(doc, { optionalPeers: name === allows ? 'all' : [] });
      const late = (tag) => window.add(frame, tag)[0];
      const [devtools, button] = [late('lr-gen-devtools'), late('lr-button')];
      const both = [await until(() => devtools.shadowRoot), await until(() => button.shadowRoot)];
      loaders[stops].stop();
      const remaining = other(stops);
      const [editor, card] = [late('lr-docx-editor'), late('lr-card')];
      const core = await until(() => card.shadowRoot);
      if (remaining === allows) await until(() => editor.shadowRoot);
      else await pause();
      const companion = Boolean(editor.shadowRoot);
      loaders[remaining].stop();
      const last = late('lr-tag');
      await pause();
      const ended = !last.shadowRoot;
      frame.remove();
      return { both, core, companion, ended };
    }, [first, stoppedFirst, wide]);
    assert.deepEqual(result, { both: [true, true], core: true, companion: stoppedFirst !== wide, ended: true }, label);
  }
  // Whatever the frame does with its own watch, elements that come later follow the watch of the page.
  const late = await peers.tab.evaluate(async () => {
    const page = await import('/lyra-ui.loader.js');
    const until = async (test) => { for (let turn = 0; turn < 300 && !test(); turn++) await new Promise((resolve) => setTimeout(resolve, 50)); return Boolean(test()); };
    const run = async (steps) => {
      const frame = await window.frameOf({ src: '/manual.html' });
      const result = await steps(frame.contentDocument, frame.contentWindow.loader, frame);
      page.stop();
      frame.contentWindow.loader.stop();
      frame.remove();
      return result;
    };
    return {
      lateShadowRoot: await run(async (doc, own) => {
        const section = doc.body.appendChild(doc.createElement('section'));
        await own.start(doc);
        const shadow = section.attachShadow({ mode: 'open' });
        await page.start(shadow);
        const badge = shadow.appendChild(doc.createElement('lr-badge'));
        return until(() => badge.shadowRoot);
      }),
      rejectedStart: await run(async (doc, own, frame) => {
        const refused = await own.start(doc, { optionalPeers: [''] }).then(() => false, () => true);
        await page.start(doc);
        const [badge] = window.add(frame, 'lr-badge');
        return refused && until(() => badge.shadowRoot);
      }),
      events: await run(async (doc, own, frame) => {
        await own.start(doc);
        await page.start(doc, { events: true });
        const loaded = [];
        doc.addEventListener('lr-autoload-loaded', (event) => loaded.push(event.detail.tag));
        window.add(frame, 'lr-badge');
        await until(() => loaded.includes('lr-badge'));
        return loaded.filter((tag) => tag === 'lr-badge').length;
      }),
    };
  });
  assert.deepEqual(late, { lateShadowRoot: true, rejectedStart: true, events: 1 }, `${engine}: late elements in a frame with a watch of its own`);
  for (const stoppedFirst of ['page', 'frame']) {
    const counts = await peers.tab.evaluate(async (stops) => {
      const frame = await window.frameOf({ src: '/manual.html' });
      const doc = frame.contentDocument;
      const loaders = { page: await import('/lyra-ui.loader.js'), frame: frame.contentWindow.loader };
      const loaded = [];
      doc.addEventListener('lr-autoload-loaded', (event) => loaded.push(event.detail.tag));
      await loaders.page.start(doc, { events: true });
      await loaders.frame.start(doc, { events: true });
      const count = async (tag, expected) => {
        window.add(frame, tag);
        const found = () => loaded.filter((entry) => entry === tag).length;
        for (let turn = 0; turn < 300 && found() < expected; turn++) await new Promise((resolve) => setTimeout(resolve, 50));
        // wait-reason: one event too many would arrive now.
        await new Promise((resolve) => setTimeout(resolve, 200));
        return found();
      };
      const both = await count('lr-badge', 2);
      loaders[stops].stop();
      const one = await count('lr-card', 1);
      loaders[stops === 'page' ? 'frame' : 'page'].stop();
      frame.remove();
      return { both, one };
    }, stoppedFirst);
    assert.deepEqual(counts, { both: 2, one: 1 }, `${engine}: each watch with events reports a tag, ${stoppedFirst} stops first`);
  }
  const automatic = await peers.tab.evaluate(async () => {
    const { start, stop } = await import('/lyra-ui.loader.js');
    const frame = await window.frameOf({ src: '/own-none.html' });
    await start(frame.contentDocument);
    const [companion] = window.add(frame, 'lr-gen-devtools');
    for (let turn = 0; turn < 300 && !companion.shadowRoot; turn++) await new Promise((resolve) => setTimeout(resolve, 50));
    stop();
    return Boolean(companion.shadowRoot);
  });
  assert.equal(automatic, true, 'a frame that starts by itself without peers does not narrow the watch of the page');
  assert.deepEqual(peers.failures, []);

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

  const lives = await open('/page.html');
  await lives.tab.evaluate(() => { window.soon = (promise) => Promise.race([window.message(promise), new Promise((resolve) => setTimeout(resolve, 8000, 'pending'))]); });
  const moved = await lives.tab.evaluate(async (other) => {
    const { discover, start, stop } = await import('/lyra-ui.loader.js');
    const answers = [];
    for (const method of [discover, start]) for (const wait of [0, 20, 100, 300]) {
      const frame = await window.frameOf({ src: '/blank.html' });
      window.add(frame, 'lr-button', 'lr-gen-devtools');
      const doc = frame.contentDocument;
      const landed = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
      const answer = window.soon(method(doc));
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      frame.src = `${other}/blank.html`;
      // A scan that is quicker than the navigation finds its elements.
      answers.push((await answer).startsWith('resolved [') ? 'resolved' : await answer);
      await landed;
      stop();
      answers.push(await window.soon(discover(doc)));
      frame.remove();
    }
    return answers;
  }, otherOrigin);
  assert.deepEqual(moved, Array.from({ length: 8 }, () => ['resolved', 'resolved []']).flat(), `${engine}: a frame that shows another origin ends its scan`);

  const removedBefore = await lives.tab.evaluate(async () => {
    const { discover, start, stop } = await import('/lyra-ui.loader.js');
    const answers = [];
    for (const method of [discover, start]) {
      const frame = await window.frameOf({ src: '/blank.html' });
      window.add(frame, 'lr-button', 'lr-gen-devtools');
      const doc = frame.contentDocument;
      frame.remove();
      answers.push(await window.soon(method(doc)));
      stop();
    }
    return answers;
  });
  assert.deepEqual(removedBefore, ['resolved []', 'resolved []'], `${engine}: the document of a removed frame has nothing to load`);

  const foreign = await lives.tab.evaluate(async (other) => {
    const { discover, start, stop } = await import('/lyra-ui.loader.js');
    const frame = await window.frameOf({ src: `${other}/blank.html` });
    const observed = [];
    const Native = window.MutationObserver;
    window.MutationObserver = class extends Native {
      observe(target, options) { observed.push(target.nodeName); return super.observe(target, options); }
    };
    try {
      const answers = [frame.contentDocument, await start(frame.contentDocument), await discover(frame.contentDocument)];
      return { answers, observed };
    } finally {
      stop();
      window.MutationObserver = Native;
      frame.remove();
    }
  }, otherOrigin);
  assert.deepEqual(foreign, { answers: [null, [], []], observed: [] }, `${engine}: a frame of another origin leaves the page alone`);

  // The page itself and a frame: what ends a watch, and what leaves it alone.
  const control = await open('/manual.html');
  const ends = await control.tab.evaluate(async (other) => {
    const { discover, start, stop } = await import('/lyra-ui.loader.js');
    const { frameOf, add, message } = window;
    const until = async (test) => { for (let turn = 0; turn < 200 && !test(); turn++) await new Promise((resolve) => setTimeout(resolve, 50)); return Boolean(test()); };
    // wait-reason: a watch that should have ended needs time to act wrongly.
    const pause = () => new Promise((resolve) => setTimeout(resolve, 500));
    const put = (doc, name) => doc.body.appendChild(doc.createElement(name));
    const root = document.documentElement;
    const copy = put(document, 'lr-copy-button');
    const translated = (text) => copy.shadowRoot.innerHTML.includes(text);
    const seen = {};

    await start(document);
    const foreign = await frameOf({ src: `${other}/blank.html` });
    seen.foreign = await start(foreign.contentDocument);
    const badge = put(document, 'lr-badge');
    root.lang = 'fr';
    seen.keptByNull = [await until(() => badge.shadowRoot), await until(() => translated('Copier'))];
    stop();

    seen.refused = (await message(start(document, { optionalPeers: [''] }))).startsWith('resolved');
    root.lang = 'es';
    await pause();
    seen.localeAfterRefusal = translated('Copiar');

    const frame = await frameOf({ src: '/blank.html' });
    for (const doc of [document, frame.contentDocument]) {
      const name = doc === document ? 'page' : 'frame';
      const first = put(doc, 'lr-tag');
      doc.addEventListener('lr-autoload-preload', () => stop(), { once: true });
      await start(doc, { events: true });
      const late = put(doc, 'lr-card');
      doc.documentElement.lang = 'de';
      await pause();
      seen[`stoppedIn_${name}`] = [Boolean(first.shadowRoot), Boolean(late.shadowRoot), translated('Kopieren')];
    }

    // A listener that starts another watch owns it, whatever the older call still does.
    const next = await frameOf({ src: '/blank.html' });
    let newer;
    frame.contentDocument.addEventListener('lr-autoload-preload', () => { newer = start(next.contentDocument); }, { once: true });
    await start(frame.contentDocument, { events: true });
    await newer;
    const [old, current] = [put(frame.contentDocument, 'lr-divider'), put(next.contentDocument, 'lr-divider')];
    seen.newer = [await until(() => current.shadowRoot), Boolean(old.shadowRoot)];
    stop();
    const afterStop = put(next.contentDocument, 'lr-switch');
    await pause();
    seen.newerStops = !afterStop.shadowRoot;

    // Options are those of the moment of the call.
    seen.options = [];
    for (const method of [discover, start]) for (const make of [() => [], () => new Set()]) {
      const own = await frameOf({ src: '/blank.html' });
      const [editor] = add(own, 'lr-gen-devtools');
      const peers = make(), options = { optionalPeers: peers };
      const scan = method(own.contentDocument, options);
      if (Array.isArray(peers)) peers.push('@aceshooting/lyra-gen');
      else peers.add('@aceshooting/lyra-gen');
      options.optionalPeers = 'all';
      await scan;
      seen.options.push(Boolean(editor.shadowRoot));
      stop();
    }
    seen.invalid = [];
    for (const optionalPeers of [null, 'marked', 7]) seen.invalid.push((await message(discover(document, { optionalPeers }))).startsWith('optionalPeers must'));
    return seen;
  }, otherOrigin);
  assert.deepEqual(ends, {
    foreign: [], keptByNull: [true, true], refused: false, localeAfterRefusal: false,
    stoppedIn_page: [false, false, false], stoppedIn_frame: [false, false, false], newer: [true, false], newerStops: true,
    options: [false, false, false, false], invalid: [true, true, true],
  }, `${engine}: the ends of a watch`);
  assert.deepEqual(control.failures, []);

  const pending = await open('/plain.html');
  const stalledChunk = /\/chunks\/devtools-[^/]+\.js$/;
  await pending.tab.route(stalledChunk, () => {});
  const requestedChunk = pending.tab.waitForRequest(stalledChunk);
  await pending.tab.evaluate(async () => {
    const { start } = await import('/lyra-ui.loader.js');
    const frame = await window.frameOf({ src: '/blank.html' });
    window.add(frame, 'lr-gen-devtools');
    window.pendingStart = start(frame.contentDocument);
  });
  await requestedChunk;
  const cancelled = await pending.tab.evaluate(async () => {
    const { stop } = await import('/lyra-ui.loader.js');
    stop();
    return Promise.race([
      window.pendingStart,
      // wait-reason: distinguish a settled start() from one still waiting for the paused chunk.
      new Promise((resolve) => setTimeout(() => resolve('still waiting'), 1000)),
    ]);
  });
  assert.deepEqual(cancelled, [], `${engine}: stop() settles start() while a frame component chunk is pending`);
  assert.deepEqual(pending.failures, []);
  await pending.tab.close();

  const quick = await lives.tab.evaluate(async () => {
    const { discover, start, stop } = await import('/lyra-ui.loader.js');
    const timed = async (doc) => {
      const from = performance.now();
      const text = await window.message(discover(doc));
      return { text, quick: performance.now() - from < 3000 };
    };
    const outer = await window.frameOf({ src: '/outer.html', sandbox: 'allow-same-origin' });
    const header = await window.frameOf({ src: '/sandboxed.html' });
    const slow = document.createElement('iframe');
    slow.src = '/slow.html';
    document.body.append(slow);
    while (slow.contentWindow.location.pathname !== '/slow.html' || slow.contentDocument.readyState !== 'interactive') await new Promise((resolve) => setTimeout(resolve, 5));
    const from = performance.now();
    const answer = start(slow.contentDocument);
    stop();
    const stopped = { found: await answer, quick: performance.now() - from < 1000 };
    // wait-reason: a load that goes on would install the loader after the frame is given five seconds.
    await new Promise((resolve) => setTimeout(resolve, 6000));
    stopped.left = Object.getOwnPropertySymbols(slow.contentWindow).filter((key) => key.description?.includes('lyra-cdn')).length;
    slow.remove();
    return { nested: await timed(outer.contentDocument.querySelector('iframe').contentDocument), header: await timed(header.contentDocument), stopped };
  });
  for (const name of ['nested', 'header']) {
    assert.match(quick[name].text, /sandbox/, `${engine}: ${name} sandbox`);
    assert.equal(quick[name].quick, true, `${engine}: ${name} sandbox is reported at once`);
  }
  assert.deepEqual(quick.stopped, { found: [], quick: true, left: 0 }, `${engine}: stop() ends a start() that waits for its frame`);
  assert.deepEqual(lives.failures, []);

  const formats = await open('/plain.html');
  for (const src of ['/frame.xhtml', '/frame.svg']) {
    const result = await formats.tab.evaluate(async (address) => {
      const { discover, start, stop } = await import('/lyra-ui.loader.js');
      const frame = await window.frameOf({ src: address });
      const doc = frame.contentDocument;
      const put = (tag) => (doc.body ?? doc.documentElement).appendChild(doc.createElementNS('http://www.w3.org/1999/xhtml', tag));
      const button = put('lr-button');
      const found = await window.message(discover(doc));
      await start(doc);
      const badge = put('lr-badge');
      for (let turn = 0; turn < 200 && !badge.shadowRoot; turn++) await new Promise((resolve) => setTimeout(resolve, 50));
      stop();
      return { found: found.includes('lr-button'), rendered: Boolean(button.shadowRoot), late: Boolean(badge.shadowRoot), scripts: doc.querySelectorAll('script').length };
    }, src);
    assert.deepEqual(result, { found: true, rendered: true, late: true, scripts: 0 }, `${engine}: ${src}`);
  }
  const strict = await formats.tab.evaluate(async () => {
    const { discover } = await import('/lyra-ui.loader.js');
    const frame = await window.frameOf({ src: '/strict.xhtml' });
    return window.message(discover(frame.contentDocument));
  });
  assert.match(strict, /its Content-Security-Policy refuses the script/);
  assert.deepEqual(formats.failures, []);

  const malformed = await open('/malformed.html');
  const fallback = await malformed.tab.evaluate(async () => {
    const { discover } = await import('/lyra-ui.loader.js');
    const frame = await window.frameOf({ src: '/blank.html' });
    window.add(frame, 'lr-button');
    return window.message(discover(frame.contentDocument));
  });
  assert.match(fallback, /^resolved \[.*"lr-button"/, `${engine}: a loader tag with a malformed address`);
  console.log(`lyra-cdn frame scans passed in ${engine}.`);
} finally {
  await browser.close();
  server.close();
}
