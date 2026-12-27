import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import jsonGrammar from 'shiki/langs/json.mjs';
import {
  __setShikiModuleLoaderForTesting,
  loadShikiHighlighter,
  loadShikiLanguage,
} from '../../../internal/shiki/full.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-code-editor.js';
import type { LyraCodeEditor } from '../../lr-code-editor.js';

// A cold optional-peer load (module graph plus regex engine) can outlast one test's budget on a
// busy runner; warming it once keeps each test's own waits about the editor, not the network.
before(async function () {
  this.timeout(60_000);
  const highlighter = await loadShikiHighlighter();
  if (highlighter) for (const language of ['json', 'sql', 'yaml']) await loadShikiLanguage(highlighter, language);
});

// Resetting the loader drops the shared highlighter, so only tests that stub it reset it.
let stubbed = false;
function stubPeer(loader: () => Promise<unknown>): void {
  stubbed = true;
  __setShikiModuleLoaderForTesting(loader);
}
afterEach(() => {
  if (stubbed) __setShikiModuleLoaderForTesting(undefined);
  stubbed = false;
});

const layer = (el: LyraCodeEditor): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>('.editor-highlight');
const textareaOf = (el: LyraCodeEditor): HTMLTextAreaElement =>
  el.shadowRoot!.querySelector('textarea')!;

async function highlighted(el: LyraCodeEditor): Promise<HTMLElement> {
  await waitUntil(() => layer(el)?.querySelector('span[style]'), 'the highlight layer never painted', {
    timeout: 5_000,
  });
  await el.updateComplete;
  return layer(el)!;
}

/** Rect of the source character at `offset` inside `root`, walking its text nodes. */
function charRect(root: Element, offset: number): DOMRect {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent!.length;
    if (remaining < length) {
      const range = root.ownerDocument.createRange();
      range.setStart(node, remaining);
      range.setEnd(node, remaining + 1);
      return range.getBoundingClientRect();
    }
    remaining -= length;
  }
  throw new Error(`offset ${offset} is outside the rendered text`);
}

/** The private measurement layer is the geometry the textarea is sized to and the caret follows,
 *  so a highlight glyph sitting exactly on the measured glyph sits on the textarea's glyph. */
function expectAlignedWithMeasure(el: LyraCodeEditor, offsets: readonly number[]): void {
  const measure = el.shadowRoot!.querySelector('.editor-measure')!;
  const overlay = layer(el)!;
  const misaligned = offsets.flatMap((offset) => {
    const expected = charRect(measure, offset);
    const actual = charRect(overlay, offset);
    // WebKit rounds fractional glyph advances per text run, so a glyph after a token boundary can
    // land up to one device pixel from the single-run measurement; anything larger is drift.
    return Math.abs(expected.left - actual.left) > 1.01 || Math.abs(expected.top - actual.top) > 0.5
      ? [`${offset}: ${actual.left},${actual.top} vs ${expected.left},${expected.top}`]
      : [];
  });
  expect(misaligned.join('\n')).to.equal('');
}

it('renders no highlight layer and never requests the optional peer while syntax-highlighting is unset', async () => {
  let imports = 0;
  stubPeer(async () => {
    imports++;
    throw new Error('must not load');
  });
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor language="json" value='{"a": 1}'></lr-code-editor>`);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await el.updateComplete;
  expect(el.syntaxHighlighting).to.equal(false);
  expect(el.hasAttribute('syntax-highlighting')).to.equal(false);
  expect(layer(el) === null).to.equal(true);
  expect(imports).to.equal(0);
  const textarea = textareaOf(el);
  expect(getComputedStyle(textarea).color).to.not.equal('rgba(0, 0, 0, 0)');
  expect(textarea.closest('.editor-content')!.hasAttribute('data-highlighted')).to.equal(false);
});

for (const [language, source] of [
  ['json', '{\n  "name": "lyra",\n  "count": 3,\n  "ok": true\n}'],
  ['sql', 'SELECT id, name\nFROM users\nWHERE id = 42;'],
  ['yaml', 'name: lyra\nitems:\n  - one\n  - 2\nok: true'],
] as const) {
  it(`highlights ${language} behind a transparent native textarea with identical text`, async () => {
    const el = await fixture<LyraCodeEditor>(html`
      <lr-code-editor syntax-highlighting language=${language} .value=${source}></lr-code-editor>
    `);
    const overlay = await highlighted(el);
    expect(overlay.textContent).to.equal(source);
    expect(overlay.getAttribute('aria-hidden')).to.equal('true');
    expect(overlay.querySelectorAll('span[style]').length).to.be.greaterThan(1);
    const textarea = textareaOf(el);
    const style = getComputedStyle(textarea);
    expect(style.color).to.equal('rgba(0, 0, 0, 0)');
    expect(style.caretColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(textarea.value).to.equal(source);
    expectAlignedWithMeasure(el, [0, 3, source.indexOf('\n') + 2, source.length - 1]);
    await expect(el).to.be.accessible();
  });
}

it('re-highlights in the same update as each edit, keeping caret, selection and undo native', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" value='{"a": 1}'></lr-code-editor>
  `);
  await highlighted(el);
  const textarea = textareaOf(el);
  await focusByKeyboard(textarea);
  textarea.setSelectionRange(7, 7);
  await sendKeys({ type: '23' });
  await el.updateComplete;
  expect(el.value).to.equal('{"a": 123}');
  expect(layer(el)!.textContent).to.equal(el.value);
  expect([textarea.selectionStart, textarea.selectionEnd]).to.deep.equal([9, 9]);
  expect(el.shadowRoot!.activeElement === textarea).to.equal(true);

  // Tab indentation goes through the native editing command, so the native undo stack restores it.
  textarea.setSelectionRange(0, 0);
  await sendKeys({ press: 'Tab' });
  await el.updateComplete;
  expect(el.value).to.equal('  {"a": 123}');
  expect(layer(el)!.textContent).to.equal(el.value);
  document.execCommand('undo');
  await el.updateComplete;
  expect(el.value).to.equal('{"a": 123}');
  expect(layer(el)!.textContent).to.equal(el.value);
});

it('keeps the highlight layer out of the accessibility tree, pointer hits and the tab order', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" label="Config" value='{"a": 1}'></lr-code-editor>
  `);
  const overlay = await highlighted(el);
  const textarea = textareaOf(el);
  expect(getComputedStyle(overlay).pointerEvents).to.equal('none');
  const box = textarea.getBoundingClientRect();
  expect(el.shadowRoot!.elementFromPoint(box.left + 12, box.top + 12) === textarea).to.equal(true);
  expect(overlay.querySelector('[tabindex], a, button') === null).to.equal(true);
  expect(textarea.labels?.[0]?.textContent?.trim()).to.equal('Config');
  await expect(el).to.be.accessible();
});

it('aligns with the textarea glyphs in right-to-left documents and while soft-wrapping', async () => {
  const source = '{"key": "a long value that wraps inside a narrow editor allocation", "n": 1}';
  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 220px">
        <lr-code-editor syntax-highlighting language="json" wrap="soft" .value=${source}></lr-code-editor>
      </div>
    `);
    const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
    await highlighted(el);
    expect(getComputedStyle(layer(el)!).direction).to.equal('ltr');
    expectAlignedWithMeasure(el, [0, 20, 40, source.length - 1]);
  }
});

it('mirrors the textarea scroll offset when capped auto-grow content scrolls inside it', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <style>
        lr-code-editor.capped::part(textarea) {
          max-block-size: 40px;
        }
      </style>
      <lr-code-editor
        class="capped"
        syntax-highlighting
        language="yaml"
        resize="auto"
        style="--lr-code-editor-min-block-size: 0px"
        value="a: 1&#10;b: 2&#10;c: 3&#10;d: 4&#10;e: 5&#10;f: 6"
      ></lr-code-editor>
    </div>
  `);
  const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
  const overlay = await highlighted(el);
  const textarea = textareaOf(el);
  expect(textarea.scrollHeight).to.be.greaterThan(textarea.clientHeight);
  textarea.scrollTop = 20;
  await waitUntil(() => overlay.scrollTop === textarea.scrollTop, 'the layer never followed the textarea scroll');
  expect(overlay.getBoundingClientRect().height).to.equal(textarea.clientHeight);
});

it('uses supplied grammars through the fine-grained highlighter without the full peer', async () => {
  let imports = 0;
  stubPeer(async () => {
    imports++;
    throw new Error('the full peer must not load for a supplied grammar');
  });
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor
      syntax-highlighting
      language="jsonc-config"
      .languages=${{ 'jsonc-config': jsonGrammar }}
      value='{"a": [1, 2]}'
    ></lr-code-editor>
  `);
  const overlay = await highlighted(el);
  expect(overlay.textContent).to.equal('{"a": [1, 2]}');
  expect(imports).to.equal(0);
});

it('runs a lazy grammar loader only when its language is requested', async () => {
  let loads = 0;
  const loader = async () => {
    loads++;
    return jsonGrammar;
  };
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor
      syntax-highlighting
      language="settings"
      .languageLoaders=${{ settings: loader, unused: async () => { throw new Error('unused'); } }}
      value='{"b": null}'
    ></lr-code-editor>
  `);
  await highlighted(el);
  expect(loads).to.equal(1);
});

it('fails closed to the plain textarea when the optional peer cannot load', async () => {
  expectDevWarning('lyra-code-block-shiki-unavailable');
  stubPeer(async () => {
    throw new Error('peer missing');
  });
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" value='{"a": 1}'></lr-code-editor>
  `);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await el.updateComplete;
  expect(layer(el) === null).to.equal(true);
  expect(getComputedStyle(textareaOf(el)).color).to.not.equal('rgba(0, 0, 0, 0)');
});

it('stays plain for an unknown language, an empty language and past the tokenization ceiling', async () => {
  const unknown = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="not-a-real-language" value="x = 1"></lr-code-editor>
  `);
  const known = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" value="[1]"></lr-code-editor>
  `);
  await highlighted(known);
  // wait-reason: proves a negative; an unknown language must stay plain after the shared highlighter has had time to settle.
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(layer(unknown) === null).to.equal(true);

  const empty = await fixture<LyraCodeEditor>(html`<lr-code-editor syntax-highlighting value="[1]"></lr-code-editor>`);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(layer(empty) === null).to.equal(true);

  known.value = `[${'1,'.repeat(5_000)}1]`;
  await known.updateComplete;
  expect(layer(known) === null).to.equal(true);
  expect(getComputedStyle(textareaOf(known)).color).to.not.equal('rgba(0, 0, 0, 0)');
  known.value = '[2]';
  await known.updateComplete;
  expect(layer(known)?.textContent).to.equal('[2]');
});

it('restores the plain textarea when syntax-highlighting is turned off or the language changes away', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" value="[1]"></lr-code-editor>
  `);
  await highlighted(el);
  el.syntaxHighlighting = false;
  await el.updateComplete;
  expect(layer(el) === null).to.equal(true);
  expect(getComputedStyle(textareaOf(el)).color).to.not.equal('rgba(0, 0, 0, 0)');

  el.syntaxHighlighting = true;
  await highlighted(el);
  el.language = '';
  await el.updateComplete;
  expect(layer(el) === null).to.equal(true);
});

it('switches token colors to the dark theme on a dark palette', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor data-lr-theme-scope
      syntax-highlighting
      language="json"
      style="--lr-color-text: #f5f5f5; --lr-color-surface: #101010"
      value='{"a": 1}'
    ></lr-code-editor>
  `);
  const overlay = await highlighted(el);
  await waitUntil(() => overlay.getAttribute('data-dark-theme') === 'true', 'the dark palette was never detected');
  const token = overlay.querySelector<HTMLElement>('span[style*="--shiki-dark"]')!;
  expect(token.style.color).to.not.equal('');
  expect(getComputedStyle(token).color).to.not.equal(token.style.color);
});

it('hands text painting back to the native textarea under forced colors', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" value='{"a": 1}'></lr-code-editor>
  `);
  await highlighted(el);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    expect(getComputedStyle(layer(el)!).display).to.equal('none');
    expect(getComputedStyle(textareaOf(el)).color).to.not.equal('rgba(0, 0, 0, 0)');
  } finally {
    await setForcedColors('none');
  }
});

it('keeps highlighting across a reconnect and supersedes a load pending at disconnection', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" value="[1]"></lr-code-editor>
  `);
  await highlighted(el);
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  el.value = '[1, 2]';
  await el.updateComplete;
  expect(layer(el)?.textContent).to.equal('[1, 2]');

  // Disconnected while its grammar is still loading: the pending load must not paint later.
  el.language = 'yaml';
  el.remove();
  // wait-reason: proves a negative; the grammar load abandoned at disconnection must not paint within a generous settle window.
  await new Promise((resolve) => setTimeout(resolve, 100));
  parent.append(el);
  el.value = 'a: 1';
  await highlighted(el);
  expect(layer(el)!.textContent).to.equal('a: 1');
});

it('re-resolves the highlight theme after moving into a differently themed subtree', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <div class="light"><lr-code-editor syntax-highlighting language="json" value='{"a": 1}'></lr-code-editor></div>
    <div class="dark" data-lr-theme-scope style="--lr-color-text: #f5f5f5; --lr-color-surface: #101010"></div>
  </div>`);
  const el = wrapper.querySelector<LyraCodeEditor>('lr-code-editor')!;
  const overlay = await highlighted(el);
  expect(overlay.hasAttribute('data-dark-theme')).to.equal(false);
  wrapper.querySelector('.dark')!.append(el);
  await el.updateComplete;
  await waitUntil(
    () => layer(el)?.getAttribute('data-dark-theme') === 'true',
    'the moved editor kept the light highlight theme',
    { timeout: 2_000 },
  );
});

it('arms the highlight geometry observer on reconnect after an update while detached', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" value="[1]"></lr-code-editor>
  `);
  await highlighted(el);
  const parent = el.parentElement!;
  el.remove();
  el.value = '[1, 2]';
  await el.updateComplete;
  parent.append(el);
  await el.updateComplete;
  const textarea = textareaOf(el);
  textarea.style.inlineSize = '240px';
  textarea.style.blockSize = '173px';
  await waitUntil(
    () => Math.abs(layer(el)!.getBoundingClientRect().height - textarea.clientHeight) < 1,
    'the highlight layer stopped following the textarea after reconnection',
    { timeout: 2_000 },
  );
});

it('stops watching the theme once highlighting is turned off', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor syntax-highlighting language="json" value="[1]"></lr-code-editor>
  `);
  await highlighted(el);
  const seam = el as unknown as { highlightThemeWatcher?: unknown };
  expect(seam.highlightThemeWatcher !== undefined).to.equal(true);
  el.syntaxHighlighting = false;
  await el.updateComplete;
  expect(seam.highlightThemeWatcher === undefined, 'the theme watcher outlived highlighting').to.equal(true);
});

it('tries highlighting code that could not be loaded again on focus, not on every edit', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor label="Data" language="json" .value=${'{"a": 1}'}></lr-code-editor>`);
  const seam = el as unknown as { loadHighlightRuntime: () => Promise<unknown> };
  const load = seam.loadHighlightRuntime;
  let attempts = 0;
  let online = false;
  seam.loadHighlightRuntime = () => { attempts += 1; return online ? load() : Promise.reject(new Error('chunk unavailable')); };
  el.syntaxHighlighting = true;
  await waitUntil(() => attempts === 1);
  for (const value of ['{"a": 2}', '{"a": 3}']) { el.value = value; await el.updateComplete; }
  expect(attempts).to.equal(1);
  online = true;
  await focusByKeyboard(textareaOf(el));
  await highlighted(el);
  expect(attempts).to.equal(2);
});

it('tries highlighting code that could not be loaded again with a later edit, without a new focus', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor label="Data" language="json" .value=${'{"a": 1}'}></lr-code-editor>`);
  const seam = el as unknown as { loadHighlightRuntime: () => Promise<unknown>; highlightLoadFailed: boolean; highlightFailedAt: number };
  const load = seam.loadHighlightRuntime;
  let attempts = 0;
  seam.loadHighlightRuntime = () => { attempts += 1; return attempts > 1 ? load() : Promise.reject(new Error('chunk unavailable')); };
  el.syntaxHighlighting = true;
  await waitUntil(() => seam.highlightLoadFailed);
  el.value = '{"a": 2}';
  await el.updateComplete;
  expect(attempts, 'an edit right after the failure').to.equal(1);
  seam.highlightFailedAt -= 10_000;
  el.value = '{"a": 3}';
  await highlighted(el);
  expect(attempts).to.equal(2);
});

for (const part of ['optional package', 'grammar'] as const) {
  it(`highlights on the next focus after the ${part} could not be loaded once`, async () => {
    let online = false;
    let attempts = 0;
    const offline = () => { attempts += 1; return Promise.reject(new TypeError('Failed to fetch dynamically imported module')); };
    if (part === 'optional package') {
      expectDevWarning('lyra-code-block-shiki-unavailable');
      stubPeer(() => (online ? import('shiki') : offline()));
    }
    if (part === 'grammar') expectDevWarning('lyra-shiki-lazy-language-source-failed');
    const languageLoaders = part === 'grammar' ? { json: () => (online ? Promise.resolve(jsonGrammar) : offline()) } : undefined;
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor label="Data" language="json" .value=${'{"a": 1}'} .languageLoaders=${languageLoaders}></lr-code-editor>`);
    const seam = el as unknown as { highlightLoadFailed: boolean };
    el.syntaxHighlighting = true;
    await waitUntil(() => seam.highlightLoadFailed, 'the failure was not noticed', { timeout: 10_000 });
    expect(attempts).to.equal(1);
    online = true;
    await focusByKeyboard(textareaOf(el));
    await highlighted(el);
  }).timeout(30_000);
}
