import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path, { join } from 'node:path';
import { promisify } from 'node:util';
import { render } from '@lit-labs/ssr';
import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
import { html } from 'lit';
import { assertAgenticSsrFixtures } from './ssr-agentic-fixtures.mjs';
import { assertServerHelperFixtures } from './ssr-helper-fixtures.mjs';
import { assertPublicSsrInputFixtures } from './ssr-public-input-fixtures.mjs';
import { stripCssComments } from './generate-reservation-styles.mjs';
import { replaceHtmlComments } from './html-comments.mjs';
import { familyPreloadTags, serverPreloadTags, VARIANT_ENTRIES } from './lib/ssr-component-registration.mjs';
import {
  currencyPickerSsrTemplate,
  enumeratePublicSsrStateCases,
  loadSsrFixtureContext,
  readEditorHtmlData,
  renderSsrMatrix,
  renderSsrProbe,
  renderSsrStateProbe,
  packageDir,
} from './ssr-fixture.mjs';

assert.equal(
  globalThis.window,
  undefined,
  'SSR gate must run without a window shim'
);
assert.equal(
  globalThis.document,
  undefined,
  'SSR gate must run without a document shim'
);


function assertIsolatedNodeImport(label, source) {
  const result = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', source],
    { cwd: packageDir, encoding: 'utf8' }
  );
  assert.equal(
    result.status,
    0,
    `${label} failed under Node:\n${result.stderr || result.stdout}`
  );
}

// Keep each public import shape isolated. In particular, importing the all-components barrel before
// the granular registrations would populate Node's module cache and could conceal a top-level
// browser-global access in a granular module.
const noBrowserGlobals =
  "if (typeof window !== 'undefined' || typeof document !== 'undefined') process.exit(2);";
assertIsolatedNodeImport(
  'root package import',
  `${noBrowserGlobals} await import('@aceshooting/lyra-ui'); ${noBrowserGlobals}`
);
assertIsolatedNodeImport(
  'SSR diagnostics import',
  `${noBrowserGlobals} await import('@aceshooting/lyra-ui/ssr.js'); ${noBrowserGlobals}`
);
assertIsolatedNodeImport(
  'document-less public readiness and discovery helpers',
  `
    import assert from 'node:assert/strict';
    import { discover, start, stop } from '@aceshooting/lyra-ui/autoloader.js';
    import { allDefined } from '@aceshooting/lyra-ui/utilities/defined.js';
    import { invalidateLyraTheme } from '@aceshooting/lyra-ui/utilities/theme.js';
    import { diagnoseLyraHydration } from '@aceshooting/lyra-ui/ssr.js';
    import { supportsScopedRegistries, createScopedRegistry } from '@aceshooting/lyra-ui/utilities/scoped-registry.js';
    import { loadScopedRegistry } from '@aceshooting/lyra-ui/utilities/scoped-registry-loader.js';
    ${noBrowserGlobals}
    for (let pass = 0; pass < 2; pass++) {
      assert.deepEqual(await discover(), []);
      assert.deepEqual(await start(), []);
      assert.equal(await allDefined(), undefined);
      assert.deepEqual(await diagnoseLyraHydration(), []);
      assert.equal(invalidateLyraTheme(), undefined);
      assert.equal(stop(), undefined);
      assert.equal(stop(), undefined);
    }
    assert.equal(supportsScopedRegistries(), false);
    assert.throws(() => createScopedRegistry({}), /Scoped custom element registries are not supported/);
    await assert.rejects(() => loadScopedRegistry(['lr-empty']), /Scoped custom element registries are not supported/);
    await import('@aceshooting/lyra-ui/autoloader-cdn.js');
    assert.deepEqual(await discover(), []);
    ${noBrowserGlobals}
  `
);
assertServerHelperFixtures(assertIsolatedNodeImport);
assertIsolatedNodeImport(
  'shared public test setup stays inert in plain Node',
  `
    import assert from 'node:assert/strict';
    import {
      installHappyDomAriaControlsShim, installHappyDomCascadeLayerShim,
      installHappyDomFormAssociatedShims, installHappyDomShadowFocusShim, installHappyDomShims,
      installJsdomAdoptedStyleSheetsShim, installJsdomFormAssociatedShim, installJsdomShims,
    } from '@aceshooting/lyra-ui/testing';
    const absent = ['window', 'document', 'HTMLElement', 'Element', 'Document', 'ShadowRoot', 'CSSStyleSheet'];
    for (const name of absent) assert.equal(globalThis[name], undefined, name);
    for (let pass = 0; pass < 2; pass++) {
      assert.equal(installHappyDomAriaControlsShim(), undefined);
      assert.equal(installHappyDomFormAssociatedShims(), undefined);
      assert.equal(installHappyDomShims(), undefined);
      for (const install of [installHappyDomCascadeLayerShim, installHappyDomShadowFocusShim,
        installJsdomAdoptedStyleSheetsShim, installJsdomFormAssociatedShim, installJsdomShims]) {
        const cleanup = install();
        assert.equal(typeof cleanup, 'function');
        assert.equal(cleanup(), undefined);
        assert.equal(cleanup(), undefined);
      }
    }
    for (const name of absent) assert.equal(globalThis[name], undefined, name);
  `
);
assertIsolatedNodeImport(
  'public theme bootstrap testing runs isolated document-less requests',
  `
    import assert from 'node:assert/strict';
    import { runLyraThemeBootstrap } from '@aceshooting/lyra-ui/testing';
    ${noBrowserGlobals}
    const cookieKey = 'site appearance; é';
    const reads = [];
    const readStorage = key => {
      reads.push(key);
      return key === cookieKey ? '{"version":2,"mode":"dark","look":"terminal"}' : null;
    };
    const cookie = { storage: { type: 'cookie' }, storageKey: cookieKey, readStorage };
    const first = runLyraThemeBootstrap(cookie);
    assert.equal(first['data-lr-look'], 'terminal');
    assert.equal(first['data-lr-mode'], 'dark');
    assert.equal(first['data-lr-theme'], 'dark');
    assert.equal(first['data-theme'], 'dark');

    const unavailable = runLyraThemeBootstrap({ ...cookie, storageDenied: true });
    assert.equal(unavailable['data-lr-look'], 'shadcn');
    assert.equal(unavailable['data-lr-mode'], 'system');
    assert.equal(unavailable['data-lr-theme'], 'light');

    const absent = runLyraThemeBootstrap({ ...cookie, storageKey: 'other site', systemDark: true });
    assert.equal(absent['data-lr-mode'], 'system');
    assert.equal(absent['data-lr-theme'], 'dark');
    assert.deepEqual(reads, [cookieKey, 'other site']);

    const preferences = { storageKey: 'request-theme', restore: 'mode' };
    assert.deepEqual(runLyraThemeBootstrap({ ...preferences, stored: { mode: 'light' }, systemDark: true }), {
      'data-lr-mode': 'light', 'data-lr-theme': 'light', 'data-theme': 'light',
    });
    assert.deepEqual(runLyraThemeBootstrap({ ...preferences, stored: '{"mode":"unset"}' }), {});
    assert.equal(runLyraThemeBootstrap()['data-lr-theme'], 'light');
    assert.equal(first['data-lr-look'], 'terminal');
    ${noBrowserGlobals}
  `
);
assertIsolatedNodeImport(
  'jsdom browser API shims bridge and restore separated test globals',
  `
    import assert from 'node:assert/strict';
    import { JSDOM } from 'jsdom';
    import { installJsdomShims } from '@aceshooting/lyra-ui/testing';
    ${noBrowserGlobals}
    for (const name of ['matchMedia', 'ResizeObserver', 'IntersectionObserver']) {
      assert.equal(globalThis[name], undefined, name);
    }
    const { window: jsdomWindow } = new JSDOM();
    Object.defineProperty(globalThis, 'window', { configurable: true, value: jsdomWindow });
    const restore = installJsdomShims({ browserApis: true });
    try {
      assert.equal(globalThis.matchMedia('(forced-colors: active)').matches, false);
      assert.equal(globalThis.ResizeObserver, jsdomWindow.ResizeObserver);
      assert.equal(globalThis.IntersectionObserver, jsdomWindow.IntersectionObserver);
      assert.equal(jsdomWindow.document.createElement('span').getAnimations().length, 0);
    } finally {
      restore();
      restore();
      delete globalThis.window;
      jsdomWindow.close();
    }
    for (const name of ['matchMedia', 'ResizeObserver', 'IntersectionObserver']) {
      assert.equal(globalThis[name], undefined, name);
    }
    ${noBrowserGlobals}
  `
);
assertIsolatedNodeImport(
  'document-less style runtime and requested-axis attributes',
  `
    import assert from 'node:assert/strict';
    import {
      defineLyraLook, exportLyraStyle, getLyraStyle, importLyraStyle, lyraStyleAttributes, parseLyraStyleRecord,
      resetLyraStyle, setLyraStyle, startLyraStyle,
    } from '@aceshooting/lyra-ui/theme.js';
    ${noBrowserGlobals}
    assert.equal(typeof localStorage, 'undefined');
    const initial = getLyraStyle();
    assert.ok(Object.isFrozen(initial));
    assert.deepEqual(startLyraStyle(), initial);
    const tokens = { '--lr-theme-color-surface-default': { light: '#ffffff', dark: '#111111' } };
    const background = { light: '#eeeeee', dark: '#222222' };
    const overrides = { '--lr-theme-color-text-normal': '#123456' };
    const selected = setLyraStyle({
      look: defineLyraLook({ id: 'server-look', tokens }), mode: 'dark', density: 'compact',
      surface: 'solid', accent: '#123456', accentBackground: background, overrides,
    });
    assert.equal(selected.look, 'server-look');
    assert.equal(selected.lookForm, 'runtime');
    assert.equal(selected.resolvedMode, 'dark');
    assert.equal(selected.accent, '#123456');
    assert.deepEqual(selected.accentBackground, background);
    assert.deepEqual(selected.overrides, overrides);
    assert.ok([selected, selected.accentBackground, selected.overrides].every(Object.isFrozen));
    background.dark = '#999999'; overrides['--lr-theme-color-text-normal'] = '#999999';
    assert.equal(selected.accentBackground.dark, '#222222');
    assert.equal(selected.overrides['--lr-theme-color-text-normal'], '#123456');
    const exported = exportLyraStyle();
    const record = JSON.parse(exported);
    const parsedRequest = importLyraStyle(JSON.stringify({ ...record, motion: 'reduce', typography: 'automatic' }));
    assert.equal(parsedRequest.motion, 'reduce');
    assert.equal(lyraStyleAttributes(parsedRequest)['data-lr-typography'], 'automatic');
    assert.equal(exportLyraStyle(), exported);
    assert.throws(() => importLyraStyle(JSON.stringify({ ...record, motion: 'faster' })), TypeError);
    const otherProfile = startLyraStyle({ storageKey: 'other-style', defaults: { shape: 'square', accent: null } });
    assert.equal(otherProfile.shape, 'square');
    assert.equal(otherProfile.accent, null);
    assert.equal(otherProfile.look, 'shadcn');
    assert.deepEqual(getLyraStyle(), selected);
    assert.deepEqual(startLyraStyle(), selected);
    assert.deepEqual(lyraStyleAttributes(selected), {
      'data-lr-look': 'server-look', 'data-lr-mode': 'dark', 'data-lr-density': 'compact',
      'data-lr-surface': 'solid', 'data-lr-accent': 'custom',
    });
    const partial = resetLyraStyle(['mode', 'look']);
    assert.equal(partial.mode, initial.mode);
    assert.equal(partial.look, initial.look);
    assert.equal(partial.lookForm, 'stylesheet');
    assert.equal(partial.density, 'compact');
    assert.equal(partial.accent, '#123456');
    assert.deepEqual(partial.accentBackground, selected.accentBackground);
    assert.deepEqual(partial.overrides, selected.overrides);
    assert.equal(selected.mode, 'dark');
    assert.equal(setLyraStyle({ accent: {} }).accent, null);
    assert.equal(lyraStyleAttributes(getLyraStyle())['data-lr-accent'], 'none');
    const persisted = parseLyraStyleRecord({ version: 2, mode: 'system', density: 'touch' });
    assert.equal(persisted.mode, 'system');
    assert.equal(persisted.resolvedMode, null);
    assert.equal(persisted.density, 'touch');
    const attributes = lyraStyleAttributes(persisted);
    assert.equal(attributes['data-lr-mode'], 'system');
    assert.equal(attributes['data-lr-density'], 'touch');
    assert.equal(Object.hasOwn(attributes, 'data-lr-theme'), false);
    assert.equal(Object.hasOwn(attributes, 'data-theme'), false);
    assert.deepEqual(resetLyraStyle(), initial);
    assert.deepEqual(startLyraStyle(), initial);
    // A request-scoped adapter starts from its own record, receives the selection and never
    // becomes the store a later document-less call reads.
    const requestRecords = new Map([['request-style', JSON.stringify({ mode: 'light', density: 'touch' })]]);
    const requestStorage = {
      get: name => requestRecords.get(name) ?? null,
      set: (name, value) => { requestRecords.set(name, value); },
    };
    const requested = setLyraStyle({ mode: 'dark' }, { storageKey: 'request-style', storage: requestStorage });
    assert.equal(requested.mode, 'dark');
    assert.equal(requested.density, 'touch');
    assert.ok(Object.isFrozen(requested));
    assert.equal(JSON.parse(requestRecords.get('request-style')).mode, 'dark');
    assert.deepEqual(getLyraStyle(), initial);
    const failingStorage = { get: () => null, set: () => { throw new Error('quota'); } };
    assert.equal(setLyraStyle({ density: 'compact' }, { storage: failingStorage }).density, 'compact');
    assert.equal(setLyraStyle({ mode: 'light' }, { storage: { get: () => null } }).mode, 'light');
    assert.deepEqual(getLyraStyle(), initial);
    ${noBrowserGlobals}
  `
);
assertIsolatedNodeImport(
  'document-less announcement sinks and queued announcements',
  `
    import assert from 'node:assert/strict';
    import { Announcer, acquireAnnouncementSink } from '@aceshooting/lyra-ui/utilities/announcer.js';
    ${noBrowserGlobals}
    for (const politeness of ['polite', 'assertive']) {
      const sink = acquireAnnouncementSink(politeness);
      assert.equal(sink.politeness, politeness);
      assert.equal(sink.element, undefined);
      const flushed = [];
      const announcer = new Announcer({
        throttleMs: 10,
        onFlush(text) { flushed.push(text); assert.equal(sink.announce(text), false); },
      });
      try {
        announcer.announce('Partial result');
        assert.equal(announcer.isPending, true);
        announcer.announce('Complete result', { force: true });
        assert.equal(announcer.isPending, false);
        assert.deepEqual(flushed, ['Complete result']);
        announcer.announce('Canceled result');
        announcer.cancel();
        await new Promise(resolve => setTimeout(resolve, 30));
        assert.equal(announcer.isPending, false);
        assert.deepEqual(flushed, ['Complete result']);
        sink.release(); sink.release();
        assert.equal(sink.announce('Released result'), false);
      } finally { announcer.cancel(); sink.release(); }
    }
    ${noBrowserGlobals}
  `
);
assertIsolatedNodeImport(
  'granular registration imports',
  `
    import { readFile } from 'node:fs/promises';
    import { join } from 'node:path';
    import { pathToFileURL } from 'node:url';
    ${noBrowserGlobals}
    const packageDir = ${JSON.stringify(packageDir)};
    const inventory = JSON.parse(
      await readFile(join(packageDir, 'scripts', 'fixtures', 'component-inventory.json'), 'utf8'),
    );
    for (const component of inventory.components) {
      const modulePath = join(
        packageDir,
        'dist',
        component.registrationModule.slice('src/'.length).replace(/\\.ts$/, '.js'),
      );
      await import(pathToFileURL(modulePath));
    }
    ${noBrowserGlobals}
  `
);

// Browser entries defer these assets. Each granular server specifier must produce a complete
// synchronous render even in a process that never imports the rest of the library.
for (const [component, markup, expected] of [
  [
    'swatch-picker',
    'html`<lr-swatch-picker mode="gemstone" value="ruby" .items=${[{ value: "ruby", color: "#b33", label: "Ruby", gemstone: "ruby" }]}></lr-swatch-picker>`',
    ['data-lr-gemstone-selected', '<svg'],
  ],
  [
    'tool-call-block',
    'html`<lr-tool-call-block expanded .args=${{ argumentproof: true }} .result=${{ resultproof: true }}></lr-tool-call-block>`',
    ['<lr-tool-result-view', 'argumentproof', 'resultproof'],
  ],
  [
    'tool-result-view',
    'html`<lr-tool-result-view .result=${{ argumentproof: true }}></lr-tool-result-view>`',
    ['<lr-json-viewer', 'argumentproof'],
  ],
  [
    'lite-chart',
    `html\`<lr-lite-chart type="line" .preparedData=\${await import('@aceshooting/lyra-ui/utilities/data-preparation.js').then(({ prepareLyraSeriesData }) => prepareLyraSeriesData([
      { id: 'samples', label: 'Samples', input: { count: 3, revision: 'r', read: (start, count) => [{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 2 }].slice(start, start + count) } },
    ]))}></lr-lite-chart>\``,
    ['part="line"'],
  ],
]) {
  assertIsolatedNodeImport(
    `granular synchronous render for lr-${component}`,
    `
      import assert from 'node:assert/strict';
      import { LitElementRenderer, render } from '@lit-labs/ssr';
      import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
      import { html } from 'lit';
      import { lyraSsrElementRenderers } from '@aceshooting/lyra-ui/ssr.js';
      await import(${JSON.stringify(`@aceshooting/lyra-ui/components/lr-${component}.js`)});
      const result = await collectResult(render(${markup}, {
        elementRenderers: lyraSsrElementRenderers(LitElementRenderer),
      }));
      for (const fragment of ${JSON.stringify(expected)}) assert.ok(result.includes(fragment), fragment);
      ${noBrowserGlobals}
    `,
  );
}

// A family barrel alone has to do the same: here the table's loading state, whose spinner is not in the family.
assertIsolatedNodeImport(
  'family barrel synchronous render',
  `
    import assert from 'node:assert/strict';
    import { LitElementRenderer, render } from '@lit-labs/ssr';
    import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
    import { html } from 'lit';
    import { lyraSsrElementRenderers } from '@aceshooting/lyra-ui/ssr.js';
    await import('@aceshooting/lyra-ui/components/data');
    for (const child of ${JSON.stringify(familyPreloadTags('data'))}) assert.ok(customElements.get(child), child + ' is not registered');
    const result = await collectResult(render(html\`<lr-table loading label="Rows"></lr-table>\`, {
      elementRenderers: lyraSsrElementRenderers(LitElementRenderer),
    }));
    assert.match(result, /<lr-spinner[^>]*>\\s*(?:<!--.*?-->\\s*)*<template shadowroot/);
    ${noBrowserGlobals}
  `,
);

// The same holds for every entry that defers child registrations: its server specifier alone must
// define those children and render.
const deferringTags = readdirSync(join(packageDir, 'src', 'components'))
  .filter((name) => /^lr-[a-z0-9-]+\.ts$/.test(name))
  .map((name) => name.slice(0, -'.ts'.length))
  .filter((tag) => serverPreloadTags(tag).length > 0);
assert.ok(deferringTags.length >= 60, 'the deferring registration entries must be found');
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let tag = deferringTags.pop(); tag; tag = deferringTags.pop()) {
    const element = VARIANT_ENTRIES[tag] ?? tag;
    const source = `
      import assert from 'node:assert/strict';
      import { LitElementRenderer, render } from '@lit-labs/ssr';
      import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
      import { html } from 'lit';
      import { getLyraSsrMode, lyraSsrElementRenderers } from '@aceshooting/lyra-ui/ssr.js';
      await import('@aceshooting/lyra-ui/components/${tag}.js');
      assert.equal(getLyraSsrMode('${element}'), 'render-and-hydrate');
      for (const child of ${JSON.stringify(serverPreloadTags(tag))}) assert.ok(customElements.get(child), child + ' is not registered');
      const result = await collectResult(render(html\`<${element}></${element}>\`, {
        elementRenderers: lyraSsrElementRenderers(LitElementRenderer),
      }));
      assert.ok(result.includes('shadowrootmode="open"'));
      ${noBrowserGlobals}
    `;
    await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', source], { cwd: packageDir })
      .catch((error) => assert.fail(`server preloads of ${tag} failed under Node:\n${error.stderr || error.stdout || error}`));
  }
}));

// Disabled writes also run under the document-less HTMLElement shim during SSR property binding.
assertIsolatedNodeImport(
  'form controls document-less disabled writes',
  `
    import assert from 'node:assert/strict';
    ${noBrowserGlobals}
    for (const [path, name] of [
      ['lr-input', 'LyraInput'],
      ['lr-number-input', 'LyraNumberInput'],
      ['lr-native-time-input', 'LyraNativeTimeInput'],
      ['lr-textarea', 'LyraTextarea'],
      ['lr-otp-input', 'LyraOtpInput'],
    ]) {
      const module = await import('./dist/components/' + path + '.js');
      const control = new module[name]();
      control.disabled = true;
      assert.equal(control.disabled, true, name);
      assert.equal(control.effectiveDisabled, true, name);
      control.disabled = false;
      assert.equal(control.disabled, false, name);
      assert.equal(control.effectiveDisabled, false, name);
    }
    ${noBrowserGlobals}
  `
);

// Animated Image's reduced-motion branch used to assume a browser-owned document during render.
// Keep a named, document-less server-render regression ahead of the aggregate traversal so a
// recurrence points to the exact component instead of aborting anonymously partway through it.
const animatedImageContext = await loadSsrFixtureContext();
await assertAgenticSsrFixtures(animatedImageContext.elementRenderers);
const animatedImageHtml = await renderSsrProbe(
  'lr-animated-image',
  animatedImageContext.elementRenderers
);
assert.match(
  animatedImageHtml,
  /part="base"/,
  'lr-animated-image must render without an owner document on the server'
);

for (const [width, height, expected] of [
  ['12rem', '2rem', 'margin-inline:1rem;--lr-skeleton-w:12rem;--lr-skeleton-h:2rem'],
  ['calc(100% - 2rem)', 'var(--placeholder-height)', 'margin-inline:1rem;--lr-skeleton-w:calc(100% - 2rem);--lr-skeleton-h:var(--placeholder-height)'],
  ['12px;position:fixed', 'url(https://example.test/image)', 'margin-inline:1rem'],
  [undefined, undefined, 'margin-inline:1rem'],
]) {
  const skeletonHtml = await collectResult(render(html`<lr-skeleton
    style="margin-inline:1rem" .width=${width} .height=${height}
  ></lr-skeleton>`, { elementRenderers: animatedImageContext.elementRenderers }));
  const host = skeletonHtml.match(/<lr-skeleton\b[^>]*>/)?.[0];
  assert.ok(host, 'skeleton SSR must retain its host');
  assert.equal(host.match(/\sstyle="([^"]*)"/)?.[1], expected);
  assert.match(skeletonHtml, /part="base indicator"/);
}

// Color-picker's pre-render disabled check must also work without Element.matches on the server.
for (const disabled of [false, true]) {
  const colorPickerHtml = await collectResult(render(html`<lr-color-picker
    .disabled=${disabled} value="#123456" inline opacity
    label="Server color" hint="Server guidance" swatches="#abcdef"
  ></lr-color-picker>`, { elementRenderers: animatedImageContext.elementRenderers }));
  assert.match(colorPickerHtml, /<template shadowroot="open" shadowrootmode="open">/);
  assert.match(colorPickerHtml, /Server guidance/);
  assert.match(colorPickerHtml, /#123456/);
  const colorInput = colorPickerHtml.match(/<input\b[^>]*part="input"[^>]*>/)?.[0];
  assert.ok(colorInput, 'lr-color-picker SSR must expose its native color field');
  assert.equal(/\sdisabled(?:[\s=>]|$)/.test(colorInput), disabled);
  assert.match(colorPickerHtml, new RegExp(`aria-disabled="${disabled}"`));
}

// The Markdown plain-text fallback is what the server emits before the parser peers load. Its
// content part must hold exactly the content, with no template indentation around the binding.
for (const template of [
  html`<lr-markdown content="Hello"></lr-markdown>`,
  html`<lr-markdown-core streaming content="Hello"></lr-markdown-core>`,
]) {
  const markdownHtml = await collectResult(
    render(template, { elementRenderers: animatedImageContext.elementRenderers })
  );
  const tagName = markdownHtml.match(/<(lr-markdown(?:-core)?)\b/)?.[1];
  const inner = markdownHtml.match(/<div\b[^>]*part="content"[^>]*>([\s\S]*?)<\/div\s*>/)?.[1];
  assert.notEqual(inner, undefined, `${tagName} SSR must render its content part`);
  assert.equal(
    replaceHtmlComments(inner, () => ''),
    'Hello',
    `${tagName} SSR fallback must be exactly the content`
  );
}

// The fallback isolates recognizable code runs so code reads left-to-right under RTL before the
// parser peers load. The server markup must segment them, keep the code escaped, and never claim a
// parsed code block.
{
  const content = 'Use `--verbose` here\n```html\n<script>alert(1)</script>\n```\n';
  const markdownHtml = await collectResult(
    render(html`<lr-markdown .content=${content}></lr-markdown>`, {
      elementRenderers: animatedImageContext.elementRenderers,
    })
  );
  assert.match(markdownHtml, /class="fallback-code"/, 'lr-markdown SSR fallback must isolate fenced code');
  assert.match(markdownHtml, /class="fallback-inline-code"/, 'lr-markdown SSR fallback must isolate inline code');
  assert.match(markdownHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/, 'lr-markdown SSR fallback must escape code');
  assert.doesNotMatch(markdownHtml, /<script>alert/, 'lr-markdown SSR fallback must never emit authored markup');
  assert.doesNotMatch(markdownHtml, /part="code-block"/, 'lr-markdown SSR fallback must not claim a parsed code block');
}

// Checkbox seeds browser slot-presence state on its first connection. Keep that optimization from
// making server rendering depend on a browser-owned render root or light-DOM child collections.
const checkboxHtml = await renderSsrProbe(
  'lr-checkbox',
  animatedImageContext.elementRenderers
);
assert.match(
  checkboxHtml,
  /part="base checkbox"/,
  'lr-checkbox must render before browser slot assignment is observable'
);

// Menu-item state changes are browser notifications, but their first reactive update also runs in
// the server renderer. Exercise the mapped subclass that exposed the ownerless event path.
const dropdownItemHtml = await renderSsrProbe(
  'lr-dropdown-item',
  animatedImageContext.elementRenderers
);
assert.match(
  dropdownItemHtml,
  /part="base"/,
  'lr-dropdown-item must render when no owner document is available for event construction'
);

// Flow Node resolves reduced-motion from its current browser owner. On the server that owner is
// intentionally absent, so a running-card decoration must fail closed instead of aborting render.
const flowNodeHtml = await renderSsrProbe(
  'lr-flow-node',
  animatedImageContext.elementRenderers
);
assert.match(
  flowNodeHtml,
  /part="card"/,
  'lr-flow-node must render without an owner window for reduced-motion detection'
);

// Flow Canvas resolves edge reduced-motion from its current browser owner. Server rendering has
// no owner document, so its empty surface must still complete the no-window render path.
const flowCanvasHtml = await renderSsrProbe(
  'lr-flow-canvas',
  animatedImageContext.elementRenderers
);
assert.match(
  flowCanvasHtml,
  /part="base"/,
  'lr-flow-canvas must render edges without an owner document on the server'
);

// Tree Item's browser-only declarative-label sampling participates in its first-render state. The
// server has neither a render root nor light-DOM collections, and must retain the fallback state.
const treeItemHtml = await renderSsrProbe(
  'lr-tree-item',
  animatedImageContext.elementRenderers
);
assert.match(
  treeItemHtml,
  /part="base tree-item"/,
  'lr-tree-item must render before declarative label assignment is observable'
);

// Table captures a browser roving-focus owner before collection updates. Server rendering has no
// HTMLElement constructor or active element, so the first reactive update must skip that browser-
// only focus snapshot without aborting the otherwise server-renderable table.
const tableHtml = await renderSsrProbe(
  'lr-table',
  animatedImageContext.elementRenderers
);
assert.match(
  tableHtml,
  /part="base"/,
  'lr-table must render without a browser HTMLElement constructor'
);

// Property bindings are the primary authoring surface for collection/model components. The
// inventory crawl above only exercises empty defaults, which previously let every one of these
// populated states crash, disappear, or serialize a false empty state while the tag still claimed
// render-and-hydrate support.
const populatedKanbanHtml = await collectResult(
  render(
    html`<lr-kanban
      .columns=${[{ id: 'todo', label: 'To do' }]}
      .cards=${[{ id: 'draft', column: 'todo', label: 'Write draft' }]}
    ></lr-kanban>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(populatedKanbanHtml, /data-card-id="draft"/);
assert.match(populatedKanbanHtml, /Write draft/);

for (const mode of ['preview', 'split']) {
  const editorHtml = await collectResult(render(
    html`<lr-markdown-editor mode=${mode} .value=${'Draft <sample>'}></lr-markdown-editor>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  ));
  const fallback = editorHtml.match(/<div[^>]*part="preview-fallback"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  // Strip template marker comments until none remain, so a removal cannot splice a new `<!--`.
  let fallbackText = fallback;
  for (let previous; fallbackText !== previous;) {
    previous = fallbackText;
    fallbackText = fallbackText?.replace(/<!--[\s\S]*?-->/g, '');
  }
  assert.equal(fallbackText, 'Draft &lt;sample&gt;');
}

const populatedFlowNodes = [
  { id: 'fetch', data: { label: 'Fetch' }, position: { x: 0, y: 0 } },
  { id: 'answer', data: { label: 'Answer' }, position: { x: 240, y: 0 } },
];
const populatedFlowEdges = [
  { id: 'fetch-answer', source: 'fetch', target: 'answer' },
];
const populatedFlowCanvasHtml = await collectResult(
  render(
    html`<lr-flow-canvas
      .nodes=${populatedFlowNodes}
      .edges=${populatedFlowEdges}
    ></lr-flow-canvas>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  populatedFlowCanvasHtml,
  /data-node-id="fetch"/,
  'populated lr-flow-canvas SSR lost its first node'
);
assert.match(
  populatedFlowCanvasHtml,
  /data-edge-id="fetch-answer"/,
  'populated lr-flow-canvas SSR lost its edge'
);

const populatedDashboardHtml = await collectResult(
  render(
    html`<lr-dashboard-grid
      .layout=${[{ cellId: 'summary', x: 0, y: 0, w: 3, h: 1, label: 'Summary' }]}
    ></lr-dashboard-grid>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  populatedDashboardHtml,
  /data-cell-id="summary"/,
  'populated lr-dashboard-grid SSR lost its cell'
);
assert.doesNotMatch(
  populatedDashboardHtml,
  /<(?:div|p|span)[^>]*part="empty"/,
  'populated lr-dashboard-grid SSR serialized a false empty state'
);

const populatedTableHtml = await collectResult(
  render(
    html`<lr-table
      aria-label="Documents"
      .columns=${[{ key: 'name', label: 'Name', cell: (row) => row.name }]}
      .rows=${[{ name: 'Alpha.pdf' }]}
    ></lr-table>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  populatedTableHtml,
  /Alpha\.pdf/,
  'populated lr-table SSR lost its row content'
);
assert.doesNotMatch(
  populatedTableHtml,
  /<(?:div|p|span)[^>]*part="empty"/,
  'populated lr-table SSR serialized a false empty state'
);

const populatedDocumentLibraryHtml = await collectResult(
  render(
    html`<lr-document-library
      .documents=${[
        { id: 'alpha', name: 'Alpha.pdf', mimeType: 'application/pdf' },
      ]}
    ></lr-document-library>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  populatedDocumentLibraryHtml,
  /Alpha\.pdf/,
  'populated lr-document-library SSR lost its document row'
);
assert.doesNotMatch(
  populatedDocumentLibraryHtml,
  /<(?:div|p|span)[^>]*part="empty"/,
  'populated lr-document-library SSR serialized a false empty table'
);

const renderTransferQueue = async (transfers) => replaceHtmlComments(await collectResult(
  render(html`<lr-transfer-manager .transfers=${transfers}></lr-transfer-manager>`, {
    elementRenderers: animatedImageContext.elementRenderers,
  })
), () => '');
const emptyQueue = await renderTransferQueue([]);
assert.match(emptyQueue, /<p part="empty">No transfers<\/p>/);
assert.doesNotMatch(emptyQueue, /<li\b/);
const populatedQueue = await renderTransferQueue([
  { id: 'archive', name: 'Archive.zip', status: 'active', bytesDone: 25, bytesTotal: 100 },
  { id: 'notes', name: 'Notes.txt', status: 'done', bytesDone: 100, bytesTotal: 100 },
]);
assert.match(populatedQueue, /<bdi part="name">Archive\.zip<\/bdi><\/div><span part="status"[^>]*>Running<\/span>/);
assert.match(populatedQueue, /<bdi part="name">Notes\.txt<\/bdi>/);
assert.match(populatedQueue, /<progress part="progress"[^>]*value="25"/);
assert.match(populatedQueue, /<progress part="overall-progress"[^>]*value="62\.5"/);
assert.doesNotMatch(populatedQueue, /<p part="empty">/);

const emojiGroups = (count) => [
  {
    key: 'faces',
    label: 'Faces',
    emojis: Array.from({ length: count }, (_value, index) => ({
      emoji: '😀',
      name: `face-${index}`,
    })),
  },
];
for (const count of [199, 200, 201]) {
  const emojiHtml = await collectResult(
    render(
      html`<lr-emoji-picker .groups=${emojiGroups(count)}></lr-emoji-picker>`,
      {
        elementRenderers: animatedImageContext.elementRenderers,
      }
    )
  );
  assert.match(
    emojiHtml,
    /part="emoji"/,
    `lr-emoji-picker SSR lost options at the ${count}-item threshold`
  );
  assert.doesNotMatch(
    emojiHtml,
    /<(?:div|p|span)[^>]*part="empty"/,
    `lr-emoji-picker SSR serialized false empty state at ${count} items`
  );
}

const populatedVirtualListHtml = await collectResult(
  render(
    html`<lr-virtual-list
      aria-label="Results"
      row-height="48"
      .items=${['Alpha', 'Beta']}
      .renderItem=${(item) => item}
    ></lr-virtual-list>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  populatedVirtualListHtml,
  /data-row-index="0"/,
  'populated lr-virtual-list SSR emitted no initial row window'
);
assert.match(
  populatedVirtualListHtml,
  /Alpha/,
  'populated lr-virtual-list SSR lost its first item'
);

const populatedQrHtml = await collectResult(
  render(html`<lr-qr-code value="hello"></lr-qr-code>`, {
    elementRenderers: animatedImageContext.elementRenderers,
  })
);
assert.match(
  populatedQrHtml,
  /part="loading"/,
  'populated lr-qr-code SSR must serialize an honest pending state'
);
assert.doesNotMatch(
  populatedQrHtml,
  /part="empty"/,
  'populated lr-qr-code SSR must not claim it has no data'
);

const populatedVideoPlaylistHtml = await collectResult(
  render(
    html`<lr-video-playlist
      .items=${[
        {
          title: 'Server introduction',
          poster: 'https://example.test/intro.jpg',
          duration: 125,
        },
        { title: 'Unavailable lesson', unavailable: true },
      ]}
      ><lr-video
        title="Server introduction"
        poster="https://example.test/intro.jpg"
      ></lr-video
      ><lr-video title="Unavailable lesson" inert></lr-video
    ></lr-video-playlist>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.equal(
  [...populatedVideoPlaylistHtml.matchAll(/<button[^>]*part="playlist-item"/g)]
    .length,
  2,
  'populated lr-video-playlist SSR must serialize every seeded playlist row'
);
assert.match(
  populatedVideoPlaylistHtml,
  /Server introduction/,
  'populated lr-video-playlist SSR lost its first title'
);
assert.match(
  populatedVideoPlaylistHtml,
  /part="playlist-duration"[^]*2:05/,
  'populated lr-video-playlist SSR lost its deterministic duration'
);

// Light-DOM collection APIs are equally absent from Lit's server element model. These populated
// slot probes make fallback duplication and missing interactive structure visible independently of
// the generic light-DOM-preservation assertion below.
const populatedResultFieldHtml = await collectResult(
  render(
    html`<lr-result-field label="Status" value="fallback"
      ><span data-rich-value>Live</span></lr-result-field
    >`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.doesNotMatch(
  populatedResultFieldHtml,
  /part="value"[^]*>[^<]*fallback[^]*<slot/,
  'lr-result-field SSR must not duplicate its value fallback beside rich slotted content'
);

const populatedResultCardHtml = await collectResult(
  render(
    html`<lr-result-card with-actions
      ><button slot="actions">Copy</button>Body</lr-result-card
    >`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  populatedResultCardHtml,
  /<div part="header"(?![^>]*\bhidden\b)/,
  'actions-only lr-result-card SSR must expose its header'
);
assert.match(
  populatedResultCardHtml,
  /<div part="actions"(?![^>]*\bhidden\b)/,
  'actions-only lr-result-card SSR must expose its actions wrapper'
);

const populatedMenubarHtml = await collectResult(
  render(
    html`<lr-menubar label="App"><lr-menubar-item>File<lr-menu slot="menu"><lr-menu-item>New</lr-menu-item></lr-menu></lr-menubar-item><lr-menubar-item>Help</lr-menubar-item></lr-menubar>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(populatedMenubarHtml, /part="base"[^>]*role="menubar"/, 'menubar semantics render before hydration');
const menubarMenuWrappers = populatedMenubarHtml.match(/<span[^>]*class="menu"[^>]*>/g) ?? [];
assert.equal(menubarMenuWrappers.length, 2, 'each menubar item renders one menu wrapper');
for (const wrapper of menubarMenuWrappers) assert.match(wrapper, /\bhidden\b/, 'menubar menus remain hidden before hydration');
assert.match(populatedMenubarHtml, /File/, 'menubar labels survive SSR');

const populatedTabGroupHtml = await collectResult(
  render(
    html`<lr-tab-group active="two">
      <lr-tab panel="one">One</lr-tab><lr-tab panel="two">Two</lr-tab>
      <lr-tab-panel name="one">Panel one</lr-tab-panel><lr-tab-panel name="two">Panel two</lr-tab-panel>
    </lr-tab-group>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  populatedTabGroupHtml,
  /<slot(?![^>]*\bhidden\b)[^>]*><\/slot>/,
  'populated lr-tab-group SSR must expose its native light-DOM fallback before enhancement'
);
// A panel without `active` is hidden by its own stylesheet.
assert.deepEqual(
  [...populatedTabGroupHtml.matchAll(/<lr-tab-panel\b([^>]*)>/g)].map(([, attributes]) =>
    [/\bname="([^"]*)"/.exec(attributes)?.[1], /\sactive\b/.test(attributes)]),
  [['one', false], ['two', true]],
  'populated lr-tab-group SSR must show its selected panel and hide the other'
);
assert.match(populatedTabGroupHtml, /Panel two/, 'populated lr-tab-group SSR lost its selected panel');

const populatedMultiSplitHtml = await collectResult(
  render(
    html`<lr-multi-split .sizes=${[50, 50]}
      ><section>One</section>
      <section>Two</section></lr-multi-split
    >`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  populatedMultiSplitHtml,
  /role="separator"/,
  'two-panel lr-multi-split SSR emitted no divider'
);

// A pinned floating state already disables the divider on the server, but the collapsing pane
// cannot be hidden there: its decoration and the host data-collapse-state are client-only. The
// divider's floating track release is keyed off that host attribute, so the pre-hydration paint
// keeps the ordinary gutter between two visible panes. If the server ever starts decorating, this
// fails and the stylesheet's keying has to be revisited.
const pinnedFloatingMultiSplitHtml = await collectResult(
  render(
    html`<lr-multi-split collapse="end" collapse-state="floating" .sizes=${[50, 50]}
      ><section>One</section>
      <section>Two</section></lr-multi-split
    >`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  pinnedFloatingMultiSplitHtml,
  /aria-disabled="true"/,
  'pinned floating lr-multi-split SSR no longer disables the divider beside the pane'
);
// Whitespace-anchored so the shadow stylesheet's own selector text never counts: only a real
// attribute on the host or a panel element does.
assert.doesNotMatch(
  pinnedFloatingMultiSplitHtml,
  /\sdata-collapse-state=/,
  'pinned floating lr-multi-split SSR decorated the host or pane; revisit the floating divider rule keying'
);

// A server cannot inspect light-DOM slot assignment. Presence-driven components therefore use a
// progressive fallback: named/default slot wrappers stay visible in DSD so authored content works
// without JavaScript, then browser hydration collapses only genuinely empty wrappers.
const progressiveSlotCases = [
  {
    tag: 'lr-badge',
    template: html`<lr-badge
      ><span slot="start">●</span>Ready<span slot="end">✓</span></lr-badge
    >`,
    parts: ['start', 'end'],
  },
  {
    tag: 'lr-tag',
    template: html`<lr-tag
      ><span slot="start">●</span>Alpha<span slot="end">✓</span></lr-tag
    >`,
    parts: ['start', 'end'],
  },
  {
    tag: 'lr-chip',
    template: html`<lr-chip
      ><span slot="start">●</span>Alpha<span slot="end">✓</span></lr-chip
    >`,
    parts: ['start', 'end'],
  },
  {
    tag: 'lr-alert',
    template: html`<lr-alert open><span slot="icon">!</span>Message</lr-alert>`,
    parts: ['icon'],
  },
  {
    tag: 'lr-callout',
    template: html`<lr-callout
      ><span slot="icon">!</span
      ><strong slot="heading">Attention</strong>Message</lr-callout
    >`,
    parts: ['icon', 'heading'],
  },
  {
    tag: 'lr-empty',
    template: html`<lr-empty
      ><span>Illustration</span><strong slot="heading">No results</strong
      ><span slot="description">Try another query</span
      ><button slot="actions">Reset</button></lr-empty
    >`,
    parts: ['icon', 'heading', 'description', 'actions'],
  },
  {
    tag: 'lr-lightbox',
    template: html`<lr-lightbox open
      ><button slot="actions">Download</button></lr-lightbox
    >`,
    parts: ['actions'],
  },
  {
    tag: 'lr-model-select',
    template: html`<lr-model-select
      ><span slot="label">Model</span><span slot="error">Choose a model</span
      ><span slot="hint">Available models</span></lr-model-select
    >`,
    parts: ['form-control-label', 'error', 'hint'],
  },
  {
    tag: 'lr-voice-picker',
    template: html`<lr-voice-picker
      ><span slot="label">Voice</span><span slot="error">Choose a voice</span
      ><span slot="hint">Preview a voice</span></lr-voice-picker
    >`,
    parts: ['form-control-label', 'error', 'hint'],
  },
  {
    tag: 'lr-combobox',
    template: html`<lr-combobox>
      <span slot="label">Country</span><span slot="start">&#x1f30d;</span
      ><span slot="end">&#x2713;</span><span slot="error">Choose a country</span
      ><span slot="hint">Start typing</span>
    </lr-combobox>`,
    parts: ['form-control-label', 'start', 'end', 'error', 'hint'],
  },
  {
    tag: 'lr-option',
    template: html`<lr-option value="alpha"
      ><span slot="start">&#x25cf;</span>Alpha<span slot="end"
        >Primary</span
      ></lr-option
    >`,
    parts: ['start', 'end'],
  },
  {
    tag: 'lr-input',
    template: html`<lr-input>
      <span slot="label">Name</span><span slot="start">@</span
      ><span slot="end">&#x2713;</span><span slot="error">Enter a name</span
      ><span slot="hint">Public name</span>
    </lr-input>`,
    parts: ['form-control-label', 'start', 'end', 'error', 'hint'],
  },
  {
    tag: 'lr-select',
    template: html`<lr-select>
      <span slot="label">Status</span><span slot="start">&#x25cf;</span
      ><span slot="end">&#x2713;</span><span slot="error">Choose a status</span
      ><span slot="hint">One status</span>
    </lr-select>`,
    parts: ['form-control-label', 'start', 'end', 'error', 'hint'],
  },
  {
    tag: 'lr-textarea',
    template: html`<lr-textarea>
      <span slot="label">Notes</span><span slot="error">Enter notes</span
      ><span slot="hint">Markdown supported</span>
    </lr-textarea>`,
    parts: ['form-control-label', 'error', 'hint'],
  },
  {
    tag: 'lr-breadcrumb-item',
    template: html`<lr-breadcrumb-item
      ><span slot="start">&#x2302;</span>Home<span slot="end"
        >1</span
      ></lr-breadcrumb-item
    >`,
    parts: ['start', 'end'],
  },
  {
    tag: 'lr-file-input',
    template: html`<lr-file-input>
      <span slot="label">Attachments</span
      ><span slot="error">Choose a smaller file</span
      ><span slot="hint">PDF only</span>
    </lr-file-input>`,
    parts: ['form-control-label', 'error', 'hint'],
  },
];
for (const { tag, template, parts } of progressiveSlotCases) {
  const markup = await collectResult(
    render(template, {
      elementRenderers: animatedImageContext.elementRenderers,
    })
  );
  for (const part of parts) {
    const opening = markup.match(
      new RegExp(`<[^>]+part="[^"]*\\b${part}\\b[^"]*"[^>]*>`)
    )?.[0];
    assert.ok(
      opening && !/(?:^|\s)hidden(?:\s|=|>)/.test(opening),
      `${tag} populated SSR must expose its ${part} slot wrapper without JavaScript`
    );
  }
}

for (const [tag, template, overflowPart] of [
  [
    'lr-chip-group',
    html`<lr-chip-group max-visible="2"
      ><lr-chip>One</lr-chip><lr-chip>Two</lr-chip
      ><lr-chip>Three</lr-chip></lr-chip-group
    >`,
    'overflow-indicator',
  ],
  [
    'lr-avatar-group',
    html`<lr-avatar-group max="2"
      ><lr-avatar label="One"></lr-avatar><lr-avatar label="Two"></lr-avatar
      ><lr-avatar label="Three"></lr-avatar
    ></lr-avatar-group>`,
    'overflow-badge',
  ],
]) {
  const markup = await collectResult(
    render(template, {
      elementRenderers: animatedImageContext.elementRenderers,
    })
  );
  assert.doesNotMatch(
    markup,
    new RegExp(`part="${overflowPart}"`),
    `${tag} SSR must progressively expose every authored child instead of claiming a false count`
  );
}

if (process.argv.includes('--populated-only')) {
  console.log('Populated SSR property/slot probes passed.');
  process.exit(0);
}

function openingTag(markup, tag) {
  const match = markup.match(new RegExp(`<${tag}\\b[^>]*>`));
  assert.ok(match, `${tag}: server output lost its opening tag`);
  return match[0];
}

function serializedAttributeCount(markup, attribute, value) {
  return (
    markup.match(new RegExp(`\\s${attribute}="${value}"`, 'g'))?.length ?? 0
  );
}

// These host-vs-shadow ownership checks use the real Lit server renderer. The aggregate crawl
// below proves that each tag emits declarative shadow DOM, but cannot tell one semantic owner from
// a host plus a duplicate role hidden inside that shadow tree.
const badgeSemanticHtml = await collectResult(
  render(html`<lr-badge>Deployment complete</lr-badge>`, {
    elementRenderers: animatedImageContext.elementRenderers,
  })
);
const badgeOpeningTag = openingTag(badgeSemanticHtml, 'lr-badge');
assert.doesNotMatch(
  badgeOpeningTag,
  /\srole="status"/,
  'lr-badge must keep static content out of a live-region role by default'
);
assert.equal(
  serializedAttributeCount(badgeSemanticHtml, 'role', 'status'),
  0,
  'lr-badge SSR must expose no default status role in either host or shadow DOM'
);

const liveBadgeSemanticHtml = await collectResult(
  render(html`<lr-badge role="status">Deployment complete</lr-badge>`, {
    elementRenderers: animatedImageContext.elementRenderers,
  })
);
assert.match(
  openingTag(liveBadgeSemanticHtml, 'lr-badge'),
  /\srole="status"/,
  'lr-badge must serialize an author-supplied status role on the host'
);
assert.equal(
  serializedAttributeCount(liveBadgeSemanticHtml, 'role', 'status'),
  1,
  'lr-badge SSR must keep an authored status role host-owned with no shadow duplicate'
);

const tagSemanticHtml = await collectResult(
  render(html`<lr-tag>Selection</lr-tag>`, {
    elementRenderers: animatedImageContext.elementRenderers,
  })
);
assert.doesNotMatch(
  openingTag(tagSemanticHtml, 'lr-tag'),
  /\srole="status"/,
  'lr-tag must not inherit badge status semantics on its host'
);
assert.equal(
  serializedAttributeCount(tagSemanticHtml, 'role', 'status'),
  0,
  'lr-tag SSR must expose no status role in either host or shadow DOM'
);

const ratingSemanticHtml = await collectResult(
  render(
    html`<lr-rating
      aria-label="Quality score"
      value="3"
      max="7"
      required
      readonly
      disabled
    ></lr-rating>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
const ratingOpeningTag = openingTag(ratingSemanticHtml, 'lr-rating');
const ratingHostSemantics = [
  ['role', 'slider'],
  ['tabindex', '-1'],
  ['aria-label', 'Quality score'],
  ['aria-valuemin', '0'],
  ['aria-valuemax', '7'],
  ['aria-valuenow', '3'],
  ['aria-valuetext', '3'],
  ['aria-disabled', 'true'],
  ['aria-readonly', 'true'],
  ['aria-description', 'This field is required.'],
];
assert.doesNotMatch(
  ratingOpeningTag,
  /\saria-required=/,
  'lr-rating SSR host slider must not emit disallowed aria-required'
);
for (const [attribute, value] of ratingHostSemantics) {
  assert.match(
    ratingOpeningTag,
    new RegExp(`\\s${attribute}="${value}"`),
    `lr-rating SSR host is missing ${attribute}=${JSON.stringify(value)}`
  );
  assert.equal(
    serializedAttributeCount(ratingSemanticHtml, attribute, value),
    1,
    `lr-rating SSR must serialize ${attribute}=${JSON.stringify(
      value
    )} on its one host owner only`
  );
}
assert.doesNotMatch(
  ratingOpeningTag,
  /\sdata-lr-rating-managed-label=/,
  'lr-rating SSR must preserve an authored accessible name rather than marking it as generated'
);
assert.equal(
  serializedAttributeCount(ratingSemanticHtml, 'role', 'slider'),
  1,
  'lr-rating SSR must expose exactly one host slider and no shadow slider'
);
assert.match(
  ratingSemanticHtml,
  /<div(?=[^>]*\bpart="base rating")(?=[^>]*\baria-hidden="true")[^>]*>/,
  'lr-rating SSR shadow symbols must remain presentational chrome'
);

// Populated native SVG tooltips must remain renderable as fragments without browser globals.
const nativeTitleText = 'Tooltip & <tag> &amp; </title><script>throw 42</script>\r\nالعربية';
const escapedNativeTitleText = 'Tooltip &amp; &lt;tag&gt; &amp;amp; &lt;/title&gt;&lt;script&gt;throw 42&lt;/script&gt;&#13;\nالعربية';
const nativeTitleCases = [
  ...['bar', 'rounded', 'line'].map((mode) => ({
    name: `lr-lite-chart ${mode}`,
    expected: escapedNativeTitleText,
    template: html`<lr-lite-chart
      type=${mode === 'line' ? 'line' : 'bar'}
      .roundedBars=${mode === 'rounded'}
      .labels=${['A']}
      .datasets=${[{ label: 'Values', data: [1] }]}
      .pointText=${() => nativeTitleText}
    ></lr-lite-chart>`,
  })),
  ...['radial', 'linear', 'ring'].map((shape) => ({
    name: `lr-gauge ${shape}`,
    expected: `${escapedNativeTitleText}: Value`,
    template: html`<lr-gauge .shape=${shape} .label=${nativeTitleText} value-text="Value"></lr-gauge>`,
  })),
  {
    name: 'lr-context-meter ring',
    expected: `${escapedNativeTitleText}: 25`,
    template: html`<lr-context-meter shape="ring" total="100"
      .segments=${[{ label: nativeTitleText, value: 25 }]}
    ></lr-context-meter>`,
  },
  {
    name: 'lr-embedding-explorer point',
    expected: `${escapedNativeTitleText}, embedding point 1`,
    template: html`<lr-embedding-explorer
      .points=${[{ id: 'p', x: 1, y: 2, label: nativeTitleText }]}
    ></lr-embedding-explorer>`,
  },
];
for (const { name, expected, template } of nativeTitleCases) {
  const markup = await collectResult(render(template, {
    elementRenderers: animatedImageContext.elementRenderers,
  }));
  assert.match(markup, /<template[^>]*shadowrootmode="open"/, `${name} must retain declarative shadow DOM`);
  assert.equal((markup.match(/<title>/g) ?? []).length, 1, `${name} must render one native tooltip`);
  assert.ok(markup.includes(`<title>${expected}</title>`), `${name} must preserve escaped native tooltip text`);
  assert.doesNotMatch(markup, /<script>throw 42<\/script>/, `${name} must treat caller text as text`);
}
assert.equal(globalThis.window, undefined, 'populated SVG tooltip rendering must not create a window shim');
assert.equal(globalThis.document, undefined, 'populated SVG tooltip rendering must not create a document shim');

const { entries, inventory, loader } = await renderSsrMatrix();
// An open anchor retains its content and controls on the server, but never paints at an
// unmeasured coordinate. Its owning map reveals it only after browser placement can run.
const mapAnchorHtml = replaceHtmlComments(await collectResult(render(html`<lr-map-anchor
  open closable label="Place details" .lngLat=${[6.13, 49.61]}
  .strings=${{ mapCloseWithLabel: 'Dismiss {label}' }}
><button data-anchor-content>Inspect &amp; compare</button></lr-map-anchor>`, {
  elementRenderers: animatedImageContext.elementRenderers,
})), () => '');
assert.match(mapAnchorHtml, /<template[^>]*shadowrootmode="open"/, 'map anchors must retain declarative shadow DOM');
assert.match(mapAnchorHtml, /part="base" hidden/, 'open SSR anchors must stay hidden before placement');
assert.match(mapAnchorHtml, /role="group"[^>]*aria-label="Place details"/, 'SSR anchors retain their accessible group name');
assert.match(mapAnchorHtml, /part="close-button"[^>]*aria-label="Dismiss Place details"/, 'SSR anchor controls honor caller strings');
assert.equal((mapAnchorHtml.match(/data-anchor-content/g) ?? []).length, 1, 'SSR anchors preserve caller content exactly once');
assert.ok(mapAnchorHtml.includes('Inspect &amp; compare'), 'SSR anchors preserve escaped caller content');
assert.equal(globalThis.window, undefined, 'open anchor SSR must not create a window shim');
assert.equal(globalThis.document, undefined, 'open anchor SSR must not create a document shim');
const selectedCurrencyHtml = replaceHtmlComments(await collectResult(render(currencyPickerSsrTemplate(), {
  elementRenderers: animatedImageContext.elementRenderers,
})), () => '');
const selectedCurrencyDisplay = selectedCurrencyHtml.match(/<span[^>]*part="display-input"[^>]*>([\s\S]*?)<\/span\s*>/);
assert.ok(selectedCurrencyDisplay, 'selected currency SSR must render the nested display');
assert.equal(selectedCurrencyDisplay[1].trim(), '<bdi dir="auto">USD</bdi>', 'selected currency SSR renders its catalog value bidi-isolated, never as unavailable');
assert.match(selectedCurrencyHtml, /<lr-option[^>]*value="USD"/, 'selected currency SSR must retain its selected catalog entry');
assert.doesNotMatch(selectedCurrencyHtml, /<lr-option[^>]*value="EUR"/, 'closed currency SSR must defer unselected catalog entries');
assert.equal((selectedCurrencyHtml.match(/<lr-option\s/g) ?? []).length, 1, 'closed currency SSR must retain only its selected catalog entry');
const inventoryTags = inventory.components.map(({ tag }) => tag).sort();
const declaredTags = [
  ...loader.LYRA_SSR_RENDER_AND_HYDRATE_TAGS,
  ...loader.LYRA_SSR_CLIENT_RENDER_TAGS,
].sort();

assert.deepEqual(
  declaredTags,
  inventoryTags,
  'SSR support matrix must classify every inventory tag once'
);
assert.equal(
  new Set(declaredTags).size,
  declaredTags.length,
  'SSR support tiers must be disjoint'
);
assert.ok(
  loader.LYRA_SSR_RENDER_AND_HYDRATE_TAGS.length >= 264,
  'SSR support must not regress below the approved 264 declarative-shadow-DOM components'
);
assert.ok(
  loader.LYRA_SSR_CLIENT_RENDER_TAGS.length <= 19,
  'SSR support must not exceed the approved 19 evidence-backed client fallbacks'
);

// Every render-and-hydrate tag must carry an explicit 'static-safe'/'hydration-required'
// classification -- either a non-empty LYRA_SSR_TAG_CAPABILITIES entry or membership in
// LYRA_SSR_AUDITED_STATIC_SAFE_TAGS. A tag in neither is unaudited and fails closed here instead
// of silently reading as 'static-safe'.
const staticSafetyResult = loader.buildLyraSsrStaticSafety(
  loader.LYRA_SSR_RENDER_AND_HYDRATE_TAGS,
  loader.LYRA_SSR_TAG_CAPABILITIES,
  loader.LYRA_SSR_AUDITED_STATIC_SAFE_TAGS
);
assert.deepEqual(
  staticSafetyResult.unaudited,
  [],
  `SSR static safety is unaudited for: ${staticSafetyResult.unaudited.join(', ')}`
);
assert.deepEqual(
  loader.LYRA_SSR_SUPPORT_MATRIX.declarativeShadowDom.staticSafety,
  staticSafetyResult.classification,
  'LYRA_SSR_SUPPORT_MATRIX.declarativeShadowDom.staticSafety must match the derived classification'
);
const staticSafeCount = Object.values(staticSafetyResult.classification).filter(
  (value) => value === 'static-safe'
).length;
const hydrationRequiredCount = Object.values(staticSafetyResult.classification).filter(
  (value) => value === 'hydration-required'
).length;

// Every client-render tag emits a shadowless host on SSR and must carry a :not(:defined)
// reservation in reservations.css so initial paint avoids layout shift before upgrade.
const reservationRules = stripCssComments(
  readFileSync(path.join(packageDir, 'src', 'styles', 'reservations.css'), 'utf8'),
);
const unreservedClientTags = loader.LYRA_SSR_CLIENT_RENDER_TAGS.filter(
  (tagName) => !new RegExp(`(?<![a-z0-9-])${tagName}(?![a-z0-9-])`).test(reservationRules),
);
assert.deepEqual(
  unreservedClientTags,
  [],
  `reservations.css is missing :not(:defined) rules for client-render tags: ${unreservedClientTags.join(', ')}`
);

// Static-safe dependency closure: a tag promising static-safe DSD output must not compose a
// client-render or hydration-required child. Built-in inline `<lr-icon>` (without remote `src`)
// renders synchronously as inline SVG on SSR and is the one documented inline-glyph exception.
{
  const allTagSet = new Set(inventoryTags);
  const classByTag = new Map(inventory.components.map(({ tag, classModule }) => [tag, classModule]));
  const clientRenderSet = new Set(loader.LYRA_SSR_CLIENT_RENDER_TAGS);
  const nonStaticChildViolations = [];
  const stripSourceComments = (source) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  const collectComposedChildren = (tagName) => {
    const entry = classByTag.get(tagName);
    if (!entry) return [];
    const dir = path.posix.dirname(entry);
    const visited = new Set();
    const queue = [entry];
    const children = new Set();
    while (queue.length > 0) {
      const rel = queue.pop();
      if (visited.has(rel)) continue;
      visited.add(rel);
      let source;
      try {
        source = readFileSync(path.join(packageDir, rel), 'utf8');
      } catch {
        continue;
      }
      const clean = stripSourceComments(source);
      for (const match of clean.matchAll(/<(lr-[a-z0-9-]+)(?=[\s/>])/g)) {
        if (match[1] !== tagName && allTagSet.has(match[1])) children.add(match[1]);
      }
      for (const match of clean.matchAll(/(?:staticTag|unsafeStatic\(tag)\s*\(\s*'([a-z0-9-]+)'/g)) {
        const child = `lr-${match[1]}`;
        if (child !== tagName && allTagSet.has(child)) children.add(child);
      }
      for (const match of clean.matchAll(/from\s+'(\.\/[^']+\.js)'/g)) {
        const imported = path.posix.normalize(
          path.posix.join(path.posix.dirname(rel), match[1].replace(/\.js$/, '.ts')),
        );
        if (imported.startsWith(`${dir}/`) && !imported.endsWith('.class.ts') && !imported.endsWith('.styles.ts')) {
          queue.push(imported);
        }
      }
      for (const match of clean.matchAll(/from\s+'(\.\.\/[^']+\.js)'/g)) {
        const imported = path.posix.normalize(
          path.posix.join(path.posix.dirname(rel), match[1].replace(/\.js$/, '.ts')),
        );
        if (
          imported.startsWith('src/components/') &&
          !imported.endsWith('.class.ts') &&
          !imported.endsWith('.styles.ts') &&
          !imported.includes('/lr-')
        ) {
          queue.push(imported);
        }
      }
    }
    return [...children];
  };
  for (const tagName of loader.LYRA_SSR_AUDITED_STATIC_SAFE_TAGS) {
    const composed = collectComposedChildren(tagName);
    const bad = composed.filter(
      (child) =>
        child !== 'lr-icon' &&
        (clientRenderSet.has(child) || staticSafetyResult.classification[child] === 'hydration-required'),
    );
    if (bad.length > 0) {
      nonStaticChildViolations.push(`${tagName} composes non-static-safe child(ren): ${bad.join(', ')}`);
    }
  }
  assert.deepEqual(
    nonStaticChildViolations,
    [],
    `LYRA_SSR_AUDITED_STATIC_SAFE_TAGS violates dependency closure:\n${nonStaticChildViolations.join('\n')}`
  );
}

// Parent-to-child SSR coordination probes: disabled checkbox-group, styled accordion with roving
// tabindex and slotted label, ordered timeline numbering, and multi-textarea prompt-studio.
{
  const disabledCheckboxGroupHtml = await collectResult(
    render(
      html`<lr-checkbox-group disabled label="Flags"><lr-checkbox value="a">Alpha</lr-checkbox></lr-checkbox-group>`,
      { elementRenderers: animatedImageContext.elementRenderers },
    ),
  );
  assert.match(
    disabledCheckboxGroupHtml,
    /<span[^>]*\bpart="row"[^>]*\bdata-disabled\b/,
    'lr-checkbox inside disabled lr-checkbox-group must emit data-disabled on SSR'
  );
  assert.match(
    disabledCheckboxGroupHtml,
    /role="checkbox"[^>]*\btabindex="-1"/,
    'lr-checkbox inside disabled lr-checkbox-group must emit tabindex="-1" on SSR'
  );
  assert.match(
    disabledCheckboxGroupHtml,
    /role="checkbox"[^>]*\baria-disabled="true"/,
    'lr-checkbox inside disabled lr-checkbox-group must emit aria-disabled="true" on SSR'
  );

  const accordionHtml = await collectResult(
    render(
      html`<lr-accordion appearance="filled" icon-placement="start" heading-level="2">
        <lr-accordion-item label="First">Body 1</lr-accordion-item>
        <lr-accordion-item><span slot="label">Second</span>Body 2</lr-accordion-item>
      </lr-accordion>`,
      { elementRenderers: animatedImageContext.elementRenderers },
    ),
  );
  assert.equal(
    (accordionHtml.match(/<div\b[^>]*\bpart="accordion-item"[^>]*\bdata-appearance="filled"/g) ?? []).length,
    2,
    'lr-accordion-item SSR must inherit parent appearance'
  );
  assert.equal(
    (accordionHtml.match(/<div\b[^>]*\bpart="accordion-item"[^>]*\bdata-icon-placement="start"/g) ?? []).length,
    2,
    'lr-accordion-item SSR must inherit parent icon-placement'
  );
  assert.equal(
    (accordionHtml.match(/<h2\b[^>]*part="heading"/g) ?? []).length,
    2,
    'lr-accordion-item SSR must inherit parent heading-level'
  );
  const accordionTabIndices = [...accordionHtml.matchAll(/<button\b[^>]*part="button"[^>]*\btabindex="(-?\d+)"/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(
    accordionTabIndices,
    ['0', '-1'],
    'lr-accordion-item SSR must emit roving tabindex (first tabbable, rest -1)'
  );
  assert.doesNotMatch(
    accordionHtml,
    />Details<\/span>/,
    'lr-accordion-item with a slotted label must not emit fallback "Details" text on SSR'
  );

  const orderedTimelineHtml = replaceHtmlComments(
    await collectResult(
      render(
        html`<lr-timeline ordered start="3">
          <lr-timeline-item>First</lr-timeline-item>
          <lr-timeline-item>Second</lr-timeline-item>
        </lr-timeline>`,
        { elementRenderers: animatedImageContext.elementRenderers },
      ),
    ),
    () => '',
  );
  assert.match(orderedTimelineHtml, /<ol\b[^>]*part="base timeline"/, 'ordered lr-timeline SSR must emit <ol>');
  assert.deepEqual(
    [...orderedTimelineHtml.matchAll(/<span\b[^>]*part="marker-number"[^>]*>([^<]+)<\/span\s*>/g)].map((m) => m[1].trim()),
    ['3', '4'],
    'lr-timeline-item inside ordered lr-timeline must emit step numbers on SSR'
  );

  const promptStudioHtml = replaceHtmlComments(
    await collectResult(
      render(
        html`<lr-prompt-studio .messages=${[
          { id: 'm1', role: 'system', content: 'First prompt\nline 2' },
          { id: 'm2', role: 'user', content: 'Second prompt & <tag>' },
        ]}></lr-prompt-studio>`,
        { elementRenderers: animatedImageContext.elementRenderers },
      ),
    ),
    () => '',
  );
  assert.deepEqual(
    [...promptStudioHtml.matchAll(/<textarea\b[^>]*>([\s\S]*?)<\/textarea>/g)].map((m) => m[1]),
    ['First prompt\nline 2', 'Second prompt &amp; &lt;tag&gt;'],
    'lr-prompt-studio SSR must populate every message textarea in document order'
  );
}

for (const tag of [
  'lr-bar-chart',
  'lr-box-plot',
  'lr-bubble-chart',
  'lr-chart',
  'lr-doughnut-chart',
  'lr-graph',
  'lr-histogram',
  'lr-line-chart',
  'lr-lite-chart',
  'lr-pie-chart',
  'lr-polar-area-chart',
  'lr-radar-chart',
  'lr-scatter-chart',
  'lr-progress-ring',
]) {
  assert.equal(
    loader.getLyraSsrMode(tag),
    'render-and-hydrate',
    `${tag} must render on the server`
  );
}

for (const entry of entries) {
  assert.ok(entry.mode, `${entry.tag}: missing SSR support mode`);
  assert.match(
    entry.html,
    new RegExp(`<${entry.tag}\\b`),
    `${entry.tag}: server output lost its host`
  );
  assert.match(
    entry.html,
    /data-ssr-probe="lr-[^"]+"/,
    `${entry.tag}: host attributes were not serialized`
  );
  assert.match(
    entry.html,
    new RegExp(`data-ssr-light="${entry.tag}"`),
    `${entry.tag}: light DOM was not preserved`
  );

  if (entry.mode === 'render-and-hydrate') {
    assert.match(
      entry.html,
      /<template shadowroot="open" shadowrootmode="open">/,
      `${entry.tag}: supported SSR tier did not emit declarative shadow DOM`
    );
  } else {
    assert.doesNotMatch(
      entry.html,
      /<template shadowroot=/,
      `${entry.tag}: client-render fallback unexpectedly emitted shadow DOM`
    );
  }
}

// The default crawl proves that every component renders, but public boolean and enum attributes
// frequently select code that the default state never reaches. Derive this matrix from generated
// editor metadata so a newly documented state enters the SSR gate automatically.
const publicStateCases = enumeratePublicSsrStateCases(
  await readEditorHtmlData(),
  loader.LYRA_SSR_RENDER_AND_HYDRATE_TAGS
);
assert.ok(
  publicStateCases.length >= 2_750,
  `public SSR state coverage unexpectedly fell to ${publicStateCases.length} cases`
);
assert.equal(
  new Set(
    publicStateCases.map(
      ({ tag, attribute, value }) => `${tag}\0${attribute}\0${value}`
    )
  ).size,
  publicStateCases.length,
  'public SSR state matrix must not contain duplicate cases'
);

const publicStateFailures = [];
for (const stateCase of publicStateCases) {
  const label = `${stateCase.tag}[${stateCase.attribute}=${JSON.stringify(
    stateCase.value
  )}]`;
  try {
    const stateHtml = await renderSsrStateProbe(
      stateCase,
      animatedImageContext.elementRenderers
    );
    assert.match(
      stateHtml,
      new RegExp(`<${stateCase.tag}\\b`),
      `${label}: server output lost its host`
    );
    assert.match(
      stateHtml,
      /<template shadowroot="open" shadowrootmode="open">/,
      `${label}: server output lost its declarative shadow root`
    );
  } catch (error) {
    publicStateFailures.push(`${label}: ${error?.stack ?? error}`);
  }
}
if (publicStateFailures.length > 0) {
  assert.fail(
    `public SSR state matrix failed:\n${publicStateFailures.join('\n\n')}`
  );
}

const page = entries.find(({ tag }) => tag === 'lr-page');
assert.equal(
  page?.mode,
  'render-and-hydrate',
  'lr-page is a required SSR/hydration fixture'
);
assert.match(
  page.html,
  /part="base page"/,
  'lr-page SSR output is missing its semantic base'
);

// File Input used to inspect `this.children` during its first update. Lit's server renderer does
// not expose that browser-only collection, so keep a named regression in addition to the generic
// matrix traversal above.
const fileInput = entries.find(({ tag }) => tag === 'lr-file-input');
assert.equal(
  fileInput?.mode,
  'render-and-hydrate',
  'lr-file-input must remain in the SSR render tier'
);
assert.match(
  fileInput.html,
  /part="[^"]*\bfile-input\b[^"]*"/,
  'lr-file-input did not complete its server render'
);
assert.match(
  fileInput.html,
  /part="[^"]*\bform-control\b[^"]*"/,
  'lr-file-input SSR output is missing form-control chrome'
);
assert.match(
  fileInput.html,
  /part="error"/,
  'lr-file-input SSR output is missing its error surface'
);
const semanticDropzoneDescribesError =
  /<button(?=[^>]*\bpart="[^"]*\bfile-input\b[^"]*")(?=[^>]*\baria-describedby="[^"]*\bfile-input-error\b[^"]*")[^>]*>/;

const fileInputErrorHtml = await renderSsrStateProbe(
  {
    tag: 'lr-file-input',
    attribute: 'error-text',
    value: 'Choose a supporting document.',
  },
  animatedImageContext.elementRenderers
);
assert.match(
  fileInputErrorHtml,
  /id="file-input-error"/,
  'lr-file-input SSR error text is missing its owned id'
);
assert.match(
  fileInputErrorHtml,
  /part="error"/,
  'lr-file-input SSR error text is missing its public part'
);
assert.match(
  fileInputErrorHtml,
  /Choose a supporting document\./,
  'lr-file-input SSR error text did not render'
);
assert.doesNotMatch(
  fileInputErrorHtml,
  /<div id="file-input-error"[^>]*\bhidden\b/,
  'lr-file-input SSR error text must not leave its owned error surface hidden'
);
assert.match(
  fileInputErrorHtml,
  semanticDropzoneDescribesError,
  'lr-file-input SSR error text is not associated with its semantic dropzone'
);

const fileInputSlottedErrorHtml = await renderSsrStateProbe(
  { tag: 'lr-file-input', attribute: 'with-error', value: '', slot: 'error' },
  animatedImageContext.elementRenderers
);
assert.match(
  fileInputSlottedErrorHtml,
  /<span slot="error"[^>]*>State probe<\/span>/,
  'lr-file-input SSR probe did not provide rich error slot content'
);
assert.doesNotMatch(
  fileInputSlottedErrorHtml,
  /<div id="file-input-error"[^>]*\bhidden\b/,
  'lr-file-input SSR-hinted rich error content must not leave its error surface hidden'
);
assert.match(
  fileInputSlottedErrorHtml,
  /<div id="file-input-error"(?=[^>]*\bpart="error")(?![^>]*\bhidden\b)[^>]*>(?:(?!<\/div>)[\s\S])*?<slot name="error">/,
  'lr-file-input SSR-hinted rich error content must project through the visible error frame'
);
assert.match(
  fileInputSlottedErrorHtml,
  semanticDropzoneDescribesError,
  'lr-file-input SSR-hinted rich error content is not associated with its semantic dropzone'
);

// The form-control label and the dropzone instruction are two independent surfaces: setting
// `label` must not repaint the dropzone's own localized instruction with the label text, and the
// label text itself must render exactly once (inside form-control-label), not also leak into the
// dropzone. A direct render(), not renderSsrStateProbe(): that helper's own bookkeeping attributes
// (`data-ssr-state-probe`/`data-ssr-state-light`) echo the case value, including this label text,
// which would otherwise inflate the occurrence count below.
const fileInputLabelHtml = await collectResult(
  render(html`<lr-file-input label="Reference files"></lr-file-input>`, {
    elementRenderers: animatedImageContext.elementRenderers,
  })
);
const fileInputLabelHtmlWithoutHostAttribute = fileInputLabelHtml.replace(
  /\blabel="Reference files"/,
  ''
);
const referenceFilesOccurrences = (
  fileInputLabelHtmlWithoutHostAttribute.match(/Reference files/g) ?? []
).length;
assert.equal(
  referenceFilesOccurrences,
  1,
  'lr-file-input SSR output must render the label text exactly once outside the host label attribute'
);
assert.match(
  fileInputLabelHtmlWithoutHostAttribute,
  /part="form-control-label"[^>]*>(?:(?!<\/label>)[\s\S])*?Reference files/,
  'lr-file-input SSR output must render the label text inside its form-control-label element'
);
// Anchor on the actual `<span ... part="dropzone-text" ...>` opening tag, not a bare
// `part="dropzone-text"` substring: the component's own `<style>` block (rendered earlier in the
// same shadow root) contains the CSS attribute selector `[part="dropzone-text"]` verbatim, and a
// pattern that starts matching there has no `</span>` between it and the unrelated
// form-control-label span further down the document, so it can cross the whole stylesheet and
// falsely "find" the label text inside what is actually CSS.
const dropzoneTextElementMatch = fileInputLabelHtml.match(
  /<span[^>]*\bpart="dropzone-text"[^>]*>((?:(?!<\/span>)[\s\S])*)<\/span>/
);
assert.ok(
  dropzoneTextElementMatch,
  'lr-file-input SSR output must render a dropzone-text element'
);
const dropzoneTextContent = dropzoneTextElementMatch[1];
assert.match(
  dropzoneTextContent,
  /Drop files here or click to browse/,
  'lr-file-input SSR output must keep the localized dropzone instruction in the dropzone-text element even when a label is set'
);
assert.doesNotMatch(
  dropzoneTextContent,
  /Reference files/,
  'lr-file-input SSR output must not leak the label text into the dropzone-text element'
);

// Tool Call Block restores header focus after a collapse, and its first update looks like one
// (`expanded` defaults to false). The focus bookkeeping must never touch the render root on the
// server, so render the expanded-with-payload state explicitly.
const toolCallBlockHtml = await collectResult(
  render(
    html`<lr-tool-call-block
      name="web_search"
      call-id="call-1"
      status="running"
      expanded
      .args=${{ query: 'lyra' }}
      .result=${{ hits: 1 }}
    ></lr-tool-call-block>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  toolCallBlockHtml,
  /aria-expanded="true"/,
  'lr-tool-call-block SSR output is missing its expanded header state'
);
assert.match(
  toolCallBlockHtml,
  /<div(?=[^>]*\bpart="body")(?![^>]*\bhidden\b)[^>]*>/,
  'lr-tool-call-block SSR output must render a visible body while expanded'
);

// enumeratePublicSsrStateCases (ssr-fixture.mjs) only ever sets one public attribute at a time, so
// it never reaches `streaming` and `streaming-render="progressive"` together. Nothing progressive
// can run on the server (the parser peer loads in connectedCallback), so this combined state must
// still render the exact same plain-text fallback as every other markdown state -- an explicit
// probe closes that gap instead of relying on the single-attribute matrix to happen to cover it.
const markdownStreamingProgressiveHtml = await collectResult(
  render(
    html`<lr-markdown
      streaming
      streaming-render="progressive"
      content=${'Use `--verbose` here\n```html\n<script>alert(1)</script>\n```\n'}
    ></lr-markdown>`,
    { elementRenderers: animatedImageContext.elementRenderers }
  )
);
assert.match(
  markdownStreamingProgressiveHtml,
  /<template shadowroot="open" shadowrootmode="open">/,
  'lr-markdown SSR output lost its declarative shadow root while streaming and streaming-render="progressive" are combined'
);
assert.match(
  markdownStreamingProgressiveHtml,
  /<div[^>]*\bpart="content"[^>]*\bdata-fallback\b[^>]*>/,
  'lr-markdown must still render its plain-text fallback on the server when streaming and streaming-render="progressive" are combined -- nothing progressive can run before peers load'
);
assert.match(
  markdownStreamingProgressiveHtml,
  /class="fallback-code"/,
  'lr-markdown SSR fallback lost its fenced-code segment while streaming and streaming-render="progressive" are combined'
);

await assertPublicSsrInputFixtures(animatedImageContext.elementRenderers);

assert.equal(
  globalThis.window,
  undefined,
  'server rendering must not install a window shim'
);
assert.equal(
  globalThis.document,
  undefined,
  'server rendering must not install a document shim'
);

console.log(
  `SSR imports and render matrix passed: ${loader.LYRA_SSR_RENDER_AND_HYDRATE_TAGS.length} ` +
    `declarative-shadow-DOM tags + ${loader.LYRA_SSR_CLIENT_RENDER_TAGS.length} client fallbacks; ` +
    `${publicStateCases.length} public boolean/enum states; ` +
    `static safety ${staticSafeCount} static-safe / ${hydrationRequiredCount} hydration-required.`
);
