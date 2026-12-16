import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

import storybook from './main.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourcePlugins = new Set(['lyra-source-diagnostic-condition', 'lyra-source-shiki-wasm']);

/** Serves the docs source directly, so these checks need neither a library nor a Storybook build. */
async function openFixture(t, { viewport = { width: 1280, height: 900 }, plugins = [] } = {}) {
  const cacheDir = await mkdtemp(join(tmpdir(), 'lyra-storybook-source-'));
  t.after(() => rm(cacheDir, { recursive: true, force: true }));
  const configured = await storybook.viteFinal({});
  const server = await createServer({
    configFile: false, root, cacheDir, logLevel: 'error', appType: 'custom',
    plugins: [
      ...configured.plugins.filter(plugin => sourcePlugins.has(plugin.name)), ...plugins,
      {
        name: 'storybook-fixture-page',
        configureServer: ({ middlewares }) => {
          middlewares.use('/fixture.html', (_request, response) => {
            response.setHeader('Content-Type', 'text/html');
            response.end('<!doctype html><html lang="en"><head><title>Fixture</title></head><body><main></main></body></html>');
          });
        },
      },
    ],
    optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom/client', 'react-dom'] },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack ?? String(error)));
  page.setDefaultTimeout(60_000);
  await page.goto(`${server.resolvedUrls.local[0]}fixture.html`);
  return { page, errors };
}

/** Mounts one CSF story through Lit, like the web-components renderer. */
async function renderStory(page, file, name) {
  await page.evaluate(async ([path, exportName]) => {
    const [{ render }, stories] = await Promise.all([import('/node_modules/lit/index.js'), import(path)]);
    globalThis.litRender = render;
    const story = stories[exportName];
    render(story.render(story.args ?? {}), document.querySelector('main'));
    await new Promise(resolve => setTimeout(resolve, 50));
  }, [`/.storybook/${file}`, name]);
}

test('theme builder keeps state, exports and diagnostics consistent', async t => {
  const { page, errors } = await openFixture(t);
  await page.evaluate(() => {
    globalThis.canvases = 0;
    const createElement = Document.prototype.createElement;
    Document.prototype.createElement = function (name, ...rest) {
      if (String(name).toLowerCase() === 'canvas') globalThis.canvases++;
      return createElement.call(this, name, ...rest);
    };
    globalThis.disconnectCallbacks = 0;
    const Native = globalThis.MutationObserver;
    globalThis.MutationObserver = class extends Native {
      constructor(callback) {
        super((records, observer) => {
          if (observer.watchesHost) globalThis.disconnectCallbacks++;
          callback(records, observer);
        });
      }
      observe(target, options) {
        if (options.childList && !options.attributes && !options.characterData && target.contains(document.querySelector('[data-theme-builder]'))) this.watchesHost = true;
        super.observe(target, options);
      }
    };
  });
  await renderStory(page, 'ThemeBuilder.stories.js', 'Editor');
  await page.waitForFunction(() => document.querySelector('[data-theme-builder]')?.themeBuilder);
  await page.evaluate(() => document.querySelector('[data-theme-builder]').themeBuilder.whenSettled());

  await t.test('named accents export the canonical record importLyraStyle accepts', async () => {
    const rejected = await page.evaluate(async () => {
      const { themeBuilder: builder } = document.querySelector('[data-theme-builder]');
      const { importLyraStyle, resetLyraStyle } = await import('/packages/lyra-ui/src/theme/theme.ts');
      const { GEMSTONES } = await import('/packages/lyra-ui/src/theme/gemstones-data.ts');
      const failures = [];
      for (const name of Object.keys(GEMSTONES)) {
        builder.change({ type: 'axis', name: 'accent', value: name });
        const { text } = builder.model.exportDraft(builder.draft, 'style-record');
        try { if (importLyraStyle(text).accentName !== name) failures.push(name); } catch (error) { failures.push(`${name}: ${error.message}`); }
        if (!CSS.supports('color', JSON.parse(text).accent)) failures.push(`${name} is not a color`);
      }
      resetLyraStyle();
      builder.change({ type: 'reset' });
      await builder.whenSettled();
      return failures;
    });
    assert.deepEqual(rejected, []);
  });

  await t.test('replacing or clearing a token discards its old error', async () => {
    const token = '--lr-theme-border-radius-m';
    const settle = () => page.evaluate(() => document.querySelector('[data-theme-builder]').themeBuilder.whenSettled());
    const error = () => page.evaluate(name => document.querySelector(`[data-token="${name}"]`).errorText, token);
    const type = async value => {
      await page.evaluate(([name, next]) => {
        const input = document.querySelector(`[data-token="${name}"]`);
        input.value = next;
        input.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
      }, [token, value]);
      await settle();
    };
    const choose = async (control, value) => {
      await page.evaluate(([name, next]) => {
        const select = document.querySelector(`[data-control="${name}"]`);
        select.value = next;
        select.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
      }, [control, value]);
      await settle();
    };
    const actions = {
      preset: () => choose('preset-shape', 'soft'),
      pairing: () => choose('font-pair', 'system'),
      branch: () => choose('branch', 'light'),
      'group reset': () => page.evaluate(() => [...document.querySelectorAll('[data-group="shape"] lr-button')].at(-1).click()),
      'clear changed token': () => page.evaluate(name => [...document.querySelectorAll('.tb-changed p')].find(row => row.textContent.includes(name)).querySelector('lr-button').click(), token),
      import: async () => {
        await page.evaluate(() => document.querySelector('[data-action="import"]').click());
        await settle();
        await page.evaluate(async () => {
          const input = document.querySelector('[data-import-text]');
          input.value = JSON.stringify({ id: 'replacement', tokens: {} });
          input.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
          await document.querySelector('[data-apply-import]').updateComplete;
          document.querySelector('[data-apply-import]').click();
        });
      },
    };
    for (const [name, action] of Object.entries(actions)) {
      await type('1rem');
      await type('not-a-radius');
      assert.notEqual(await error(), '', `${name}: the invalid value must report an error first`);
      await action();
      await settle();
      assert.equal(await error(), '', name);
    }
    await page.evaluate(() => document.querySelector('[data-theme-builder]').themeBuilder.change({ type: 'reset' }));
    await settle();
  });

  await t.test('editor dividers and diagnostic rows have painted borders', async () => {
    const borders = await page.evaluate(async () => {
      const builder = document.querySelector('[data-theme-builder]').themeBuilder;
      builder.measure();
      return ['.tb-header', '.tb-editor lr-details', '.tb-diagnostics td'].map(selector => {
        const style = getComputedStyle(document.querySelector(selector));
        const side = selector.includes('lr-details') ? 'Top' : 'Bottom';
        return { selector, width: style[`border${side}Width`], line: style[`border${side}Style`], color: style[`border${side}Color`] };
      });
    });
    for (const border of borders) {
      assert.equal(border.width, '1px', border.selector);
      assert.equal(border.line, 'solid', border.selector);
      assert.notEqual(border.color, 'rgba(0, 0, 0, 0)', border.selector);
    }
  });

  await t.test('repeated measurements reuse one canvas and do not wake the disconnect watcher', async () => {
    const result = await page.evaluate(async () => {
      const builder = document.querySelector('[data-theme-builder]').themeBuilder;
      builder.measure();
      await new Promise(resolve => setTimeout(resolve, 0));
      globalThis.canvases = 0; globalThis.disconnectCallbacks = 0;
      const first = JSON.stringify(builder.measure().rows);
      const second = JSON.stringify(builder.measure().rows);
      await new Promise(resolve => setTimeout(resolve, 0));
      return { canvases: globalThis.canvases, callbacks: globalThis.disconnectCallbacks, stable: first === second, rows: JSON.parse(first) };
    });
    assert.equal(result.canvases, 0);
    assert.equal(result.callbacks, 0);
    assert.ok(result.stable, 'a reused canvas must not leak one sample into the next');
    assert.ok(result.rows.some(row => row.result === 'pass'));
  });

  await t.test('a missing 2D context reports unknown contrast instead of throwing', async () => {
    const results = await page.evaluate(async () => {
      const { measureBuilderPreview } = await import('/.storybook/theme-builder/diagnostics.js?blocked');
      const { paintPalette } = await import('/.storybook/theme-builder/preview.js');
      const native = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = () => null;
      try {
        const roots = [...document.querySelectorAll('[data-preview]')];
        paintPalette(roots[0], 'light');
        return [...new Set(measureBuilderPreview(roots, 1).rows.map(row => row.result))];
      } finally { HTMLCanvasElement.prototype.getContext = native; }
    });
    assert.deepEqual(results, ['unknown']);
  });

  await t.test('removing an ancestor still disposes the editor', async () => {
    const disposed = await page.evaluate(async () => {
      const host = document.querySelector('[data-theme-builder]');
      const wrapper = document.createElement('div');
      const main = document.querySelector('main');
      // A connected move keeps the editor and renews the watched ancestors.
      main.before(wrapper); wrapper.append(main);
      await new Promise(resolve => setTimeout(resolve, 0));
      const kept = Boolean(host.themeBuilder);
      wrapper.remove();
      await new Promise(resolve => setTimeout(resolve, 0));
      return { kept, disposed: !host.themeBuilder && host.childElementCount === 0 };
    });
    assert.deepEqual(disposed, { kept: true, disposed: true });
  });
  assert.deepEqual(errors, []);
});

test('theme stories stay inside their own scopes', async t => {
  const { page, errors } = await openFixture(t);

  await t.test('the script typography story covers every preset', async () => {
    await renderStory(page, 'StyleOptions.stories.js', 'ScriptTypography');
    const { sections, presets } = await page.evaluate(async () => ({
      sections: [...document.querySelectorAll('main section')].map(section => [section.querySelector('h2').textContent, section.lang, section.dir]),
      presets: Object.keys((await import('/packages/lyra-ui/src/theme/options/typography.ts')).LYRA_TYPOGRAPHY_PRESETS),
    }));
    assert.deepEqual(sections.map(([name]) => name), presets);
    assert.deepEqual(sections.find(([name]) => name === 'urdu'), ['urdu', 'ur', 'rtl']);
  });

  await t.test('the gemstone story leaves the document and saved style alone', async () => {
    const result = await page.evaluate(async () => {
      const [{ render, html }, { GemstoneAccent }, theme] = await Promise.all([
        import('/node_modules/lit/index.js'), import('/.storybook/ShadcnLook.stories.js'), import('/packages/lyra-ui/src/theme/theme.ts')]);
      const main = document.querySelector('main');
      render(html``, main);
      theme.setLyraStyle({ mode: 'light', accent: 'ruby' });
      const snapshot = () => JSON.stringify([localStorage.getItem('lyra-theme'), document.documentElement.getAttributeNames().map(name => [name, document.documentElement.getAttribute(name)])]);
      const before = snapshot();
      render(GemstoneAccent.render(), main);
      await new Promise(resolve => setTimeout(resolve, 50));
      const section = main.querySelector('section');
      return { same: before === snapshot(), brand: getComputedStyle(section).getPropertyValue('--lr-theme-color-brand-fill-loud').trim(),
        outside: getComputedStyle(document.documentElement).getPropertyValue('--lr-theme-color-brand-fill-loud').trim() };
    });
    assert.equal(result.same, true);
    assert.notEqual(result.brand, '');
    assert.notEqual(result.brand, result.outside);
  });

  for (const [file, name] of [['StyleOptions.stories.js', 'TonalElevation'], ['ChartPalettes.stories.js', 'AllLooksAndModes'],
    ['Preferences.stories.js', 'AcrossLooks'], ['ShadcnLook.stories.js', 'GemstoneAccent']]) {
    await t.test(`${file} clears its scopes on unmount`, async () => {
      await renderStory(page, file, name);
      const result = await page.evaluate(async () => {
        const main = document.querySelector('main');
        // The accent story authors `data-lr-look`; the runtime owns the remaining scope state.
        const state = element => element.getAttributeNames().filter(attribute => /^data-lr-(?:mode|accent|theme)/.test(attribute));
        const scoped = [...main.querySelectorAll('section')];
        const mounted = scoped.filter(element => state(element).length).length;
        const { html } = await import('/node_modules/lit/index.js');
        globalThis.litRender(html``, main);
        await new Promise(resolve => setTimeout(resolve, 0));
        return { sections: scoped.length, mounted, left: scoped.flatMap(state) };
      });
      assert.ok(result.sections > 0);
      assert.equal(result.mounted, result.sections);
      assert.deepEqual(result.left, []);
    });
  }
  assert.deepEqual(errors, []);
});

test('a docs page follows every presentation global', async t => {
  const { page, errors } = await openFixture(t, {
    plugins: [{
      name: 'docs-container-stub', enforce: 'pre',
      resolveId: id => id === 'virtual:fixture-react' ? '\0fixture-react' : id === '@storybook/addon-docs/blocks' ? '\0docs-blocks'
        : id === 'storybook/theming' ? '\0docs-theming' : id === 'storybook/internal/core-events' ? '\0docs-events' : undefined,
      load: id => id === '\0fixture-react' ? `export { createElement } from 'react'; export { createRoot } from 'react-dom/client';`
        : id === '\0docs-blocks' ? `export const DocsContainer = ({ theme, children }) => { globalThis.docsTheme = theme; return children; };`
        : id === '\0docs-theming' ? 'export const create = value => value;'
          : id === '\0docs-events' ? `export const GLOBALS_UPDATED = 'globalsUpdated';` : undefined,
    }],
  });
  const result = await page.evaluate(async () => {
    await import('/packages/lyra-ui/src/theme.css');
    const [{ createElement, createRoot }, { LyraDocsContainer }, theme] = await Promise.all([
      import('/@id/virtual:fixture-react'),
      import('/.storybook/docs-container.js'), import('/packages/lyra-ui/src/theme/theme.ts')]);
    const listeners = new Set();
    const context = { channel: { on: (_name, listener) => listeners.add(listener), off: (_name, listener) => listeners.delete(listener) }, componentStories: () => [] };
    const root = createRoot(document.querySelector('main'));
    root.render(createElement(LyraDocsContainer, { context }, 'Guide'));
    const settle = () => new Promise(resolve => setTimeout(resolve, 100));
    await settle();
    const steps = [];
    for (const globals of [
      { theme: 'light', look: 'shadcn', surface: 'glass', accent: 'emerald', direction: 'ltr' },
      { theme: 'light', look: 'lyra', surface: 'solid', accent: 'none', direction: 'rtl' },
    ]) {
      for (const listener of listeners) listener({ globals });
      await settle();
      const { mode, look, surface, accent } = theme.getLyraStyle();
      steps.push({ mode, look, surface, accent, dir: document.documentElement.dir, primary: globalThis.docsTheme.colorPrimary,
        live: getComputedStyle(document.documentElement).getPropertyValue('--lr-theme-color-brand-fill-loud').trim() });
    }
    root.unmount();
    return { steps, listeners: listeners.size };
  });
  const [first, second] = result.steps;
  assert.deepEqual([first.mode, first.look, first.surface, first.accent, first.dir], ['light', 'shadcn', 'glass', 'emerald', 'ltr']);
  assert.deepEqual([second.mode, second.look, second.surface, second.accent, second.dir], ['light', 'lyra', 'solid', null, 'rtl']);
  for (const step of result.steps) assert.equal(step.primary, step.live);
  assert.notEqual(first.primary, second.primary);
  assert.equal(result.listeners, 0);
  assert.deepEqual(errors, []);
});

test('the landing page keeps contrast and reduced motion while interactive', async t => {
  const { page, errors } = await openFixture(t);
  await page.evaluate(async () => {
    await import('/.storybook/landing.css');
    document.querySelector('main').innerHTML = `<div class="lr-landing"><div class="lr-landing__constellation"><img alt=""></div>
      <a class="lr-landing__button lr-landing__button--primary" href="#start">Start</a><a class="lr-landing__card" href="#card"><strong>Card</strong></a></div>`;
  });
  const primary = page.locator('.lr-landing__button--primary');
  for (const mode of ['dark', 'light']) {
    await page.evaluate(value => { document.documentElement.dataset.lrMode = value; }, mode);
    for (const state of ['hover', 'focus']) {
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.activeElement.blur());
      if (state === 'hover') await primary.hover();
      // The sequential starting point survives blur, so tab until the cycle reaches the action.
      else for (let step = 0; step < 4 && !await primary.evaluate(element => element.matches(':focus')); step++) await page.keyboard.press('Tab');
      assert.equal(await primary.evaluate((element, name) => element.matches(name === 'hover' ? ':hover' : ':focus-visible'), state), true);
      const ratios = await primary.evaluate(async element => {
        await Promise.all(element.getAnimations().map(animation => animation.finished));
        const style = getComputedStyle(element);
        const context = document.createElement('canvas').getContext('2d');
        const sample = color => { context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]; };
        const luminance = rgb => rgb.slice(0, 3).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
          .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
        const text = luminance(sample(style.color));
        const stops = style.backgroundImage.match(/(?:rgba?|color)\([^()]*\)/g) ?? [];
        return stops.map(stop => {
          const color = sample(stop); const value = luminance(color);
          return color[3] < 255 ? 0 : (Math.max(text, value) + 0.05) / (Math.min(text, value) + 0.05);
        });
      });
      assert.ok(ratios.length >= 2, `${mode} ${state}: the opaque fill must remain`);
      assert.ok(Math.min(...ratios) >= 4.5, `${mode} ${state}: ${ratios.join(', ')}`);
    }
  }
  await page.evaluate(() => { document.documentElement.dataset.lrMotion = 'reduce'; });
  const motion = [];
  for (const selector of ['.lr-landing__button--primary', '.lr-landing__card']) {
    await page.locator(selector).hover();
    motion.push(await page.locator(selector).evaluate(element => [getComputedStyle(element).transform, getComputedStyle(element).transitionDuration]));
  }
  assert.deepEqual(motion, [['none', '0s'], ['none', '0s']]);
  assert.equal(await page.locator('.lr-landing__constellation img').evaluate(element => getComputedStyle(element).animationName), 'none');
  const shrunk = await page.locator('.lr-landing').evaluate(element => { element.style.inlineSize = 'fit-content'; return element.getBoundingClientRect().width; });
  assert.ok(shrunk > 300, `the page must not collapse in a shrink-to-fit parent: ${shrunk}`);
  assert.deepEqual(errors, []);
});
