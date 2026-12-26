import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { writeAcceptedClipboardValue } from './clipboard.js';
import { DropSessionController, type DropSessionHost } from './drop-session-controller.js';
import { collectComposedFocusTargets, firstComposedFocusTarget } from './focus-navigation.js';
import { layeredLayout } from './layered-layout.js';
import { resolveListMove } from './list-navigation.js';
import { getLyraLocale, registerLyraLocale, resolveLyraStringWithLocale } from './localization-runtime.js';
import { resolveLyraServerLocale } from './localization-runtime-core.js';
import { OrientationBreakpointController } from './orientation-breakpoint.js';
import { MAX_RESOURCE_STREAM_CHUNKS, readResponseArrayBuffer } from './resource-loader.js';
import { sanitizeCssColor } from './safe-css.js';
import { snapshotStructuredData } from './structured-snapshot.js';
import { submitOnEnter } from './submit-on-enter.js';
import { unwrapTextMark } from './text-highlights.js';
import { findTextQuoteMatches, resolveTextQuote } from './text-quote-index.js';
import { scopeFromElement } from './text-quote.js';
import { fitTextareaToContent } from './textarea-auto-size.js';
import { watchThemeChanges } from './theme-watcher.js';
import { createXmlComplexityInspectorFactory } from './zip-resource-guard.js';
import { paintSvgToCanvas } from '../components/charts/chart/svg-raster.js';
import { restoreLyraLocaleAfterEach } from '../../test/active-locale.js';

describe('unusual input to the shared helpers', () => {
  describe('files and streams', () => {
    it('stops a response that never stops sending tiny pieces', async () => {
      let sent = 0;
      let cancelled = false;
      const endless = new ReadableStream<Uint8Array>({
        pull(controller) { sent += 1; controller.enqueue(new Uint8Array(1)); },
        cancel() { cancelled = true; },
      });
      let message = '';
      await readResponseArrayBuffer(new Response(endless)).catch((error: Error) => { message = error.message; });
      expect(message).to.contain('too many chunks');
      expect(cancelled).to.equal(true);
      expect(sent).to.be.within(MAX_RESOURCE_STREAM_CHUNKS, MAX_RESOURCE_STREAM_CHUNKS + 8);
    });

    it('refuses an XML part in an encoding whose elements it cannot count', () => {
      const inspect = (bytes: number[]): string => {
        const inspector = createXmlComplexityInspectorFactory({ includeEntry: () => true, maxNodes: 10 })({ name: 'a.xml' } as never);
        try { inspector?.write(new Uint8Array(bytes)); inspector?.close(); return 'read'; } catch (error) { return (error as Error).message; }
      };
      const refused = inspect([0xff, 0xfe, 0x00, 0x3c, 0x3c, 0x00]);
      expect(refused).to.not.equal('read');
      expect(inspect([0xff, 0xfe, 0x3c, 0x00])).to.equal(refused);
      expect(inspect([0xff, 0xfe, 0x00, 0x61]), 'no markup').to.equal('read');
      expect(inspect([0x3c, 0x61, 0x2f, 0x3e])).to.equal('read');
    });
  });

  describe('structured data whose owner interferes', () => {
    it('drops arrays that stop describing their length', () => {
      let reads = 0;
      const fickle = new Proxy([1, 2], {
        getOwnPropertyDescriptor(target, key) {
          if (key === 'length' && (reads += 1) > 1) throw new Error('revoked');
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      });
      const result = snapshotStructuredData({ data: fickle, title: 'kept' }, { profile: 'chart' as never });
      expect((result.value as { title?: string }).title).to.equal('kept');
      expect(Array.isArray((result.value as { data?: unknown }).data)).to.equal(false);
    });
  });

  describe('clipboard', () => {
    const ownerWith = (write: () => Promise<void>): Window => ({
      navigator: { clipboard: { write } }, Blob, ClipboardItem: class { constructor(readonly items: unknown) {} },
    }) as unknown as Window;
    const pending = new Promise<string>(() => {});
    for (const [name, value, expected] of [
      ['before the text exists', pending, ''],
      ['after the text arrived', Promise.resolve('copied'), 'copied'],
    ] as const) {
      it(`reports a write refused ${name}`, async () => {
        const outcome = await writeAcceptedClipboardValue(ownerWith(async () => {
          if (value !== pending) { await value; await Promise.resolve(); await Promise.resolve(); }
          throw new DOMException('no', 'NotAllowedError');
        }), value, () => true);
        expect(outcome?.ok).to.equal(false);
        expect((outcome as { text?: string }).text).to.equal(expected);
      });
    }
  });

  it('leaves a drag that names no files and lists no items to the page', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const controller = new DropSessionController(
      Object.assign(host, { addController() {}, removeController() {}, requestUpdate() {}, updateComplete: Promise.resolve(true) }) as unknown as DropSessionHost,
      { isDisabled: () => false, previewRejects: () => false, onStateChange: () => {} }, { fileDragsOnly: true },
    );
    for (const [types, claimed] of [[['text/plain'], false], [['Files'], true]] as const) {
      const drag = Object.assign(new Event('dragenter', { cancelable: true }), { dataTransfer: { types } });
      controller.onDragEnter(drag as unknown as DragEvent);
      expect(drag.defaultPrevented, types[0]).to.equal(claimed);
      expect(controller.state).to.equal('default');
    }
  });

  describe('focus search through boxless elements', () => {
    const boxless = (depth: number): string => '<div style="display:contents">'.repeat(depth) + '<button style="display:contents">x</button>' + '</div>'.repeat(depth);
    it('finds a control in boxless wrappers and stops at the depth limit', async () => {
      const root = await fixture<HTMLElement>(html`<div></div>`);
      root.innerHTML = boxless(6);
      expect(collectComposedFocusTargets(root).truncated).to.equal(false);
      const limited = collectComposedFocusTargets(root.querySelector('button')!, { maxDepth: 2 });
      expect(limited.elements.length).to.equal(0);
      expect([...limited.truncationReasons]).to.deep.equal(['depth']);
    });

    it('does not return a control in a closed disclosure', async () => {
      const root = await fixture<HTMLElement>(html`<div></div>`);
      root.innerHTML = `<details><summary>s</summary>${boxless(2)}</details>`;
      const button = root.querySelector('button')!;
      expect(firstComposedFocusTarget(button, { skipRootAncestorValidation: true }) === null).to.equal(true);
      root.querySelector('details')!.open = true;
      expect(collectComposedFocusTargets(root, { mode: 'programmatic' }).elements.some((entry) => entry.localName === 'summary')).to.equal(true);
    });
  });

  it('places nodes at the largest supported coordinates or refuses them', () => {
    const limit = Number.MAX_SAFE_INTEGER;
    // One unit from the limit the rounding leaves no other place, so only the side is certain there.
    for (const [x, width, expected] of [[limit - 1, 1, null], [limit / 2, 3, limit / 2 + 3.5], [limit - 3, 3, 'RangeError']] as const) {
      let placed: number | string;
      try {
        placed = layeredLayout({
          nodes: [{ id: 'a', width, height: 1 }, { id: 'b', width, height: 1 }], edges: [],
          options: { gapX: 0, fixedPositions: new Map([['a', { x, y: 1 }]]) },
        }).positions.get('b')!.x;
      } catch (error) { placed = (error as Error).name; }
      if (expected === null) expect(placed).to.be.at.least(x);
      else expect(placed, `${width} wide at ${x}`).to.equal(expected);
    }
  });

  it('answers no move when every row of a list is unavailable', () => {
    for (const key of ['ArrowUp', 'ArrowDown']) for (const backwardFromMissing of ['first', 'last'] as const) {
      expect(resolveListMove(key, {
        count: 2, current: -1, orientation: 'vertical', wrap: false, clamp: true, backwardFromMissing, isAvailable: () => false,
      }), key).to.equal(null);
    }
  });

  describe('locales', () => {
    restoreLyraLocaleAfterEach();
    it('orders equally close regional catalogs by name', () => {
      registerLyraLocale('qae-CC', { close: 'cc' });
      registerLyraLocale('qae-AA', { close: 'aa' });
      registerLyraLocale('qae-BB', { close: 'bb' });
      expect(resolveLyraStringWithLocale(() => 'qae-ZZ', 'close')).to.equal('aa');
    });

    it('reads a server element whose locale is blank', () => {
      const element = document.createElement('div');
      for (const [locale, lang, expected] of [[' ', 'fr', 'fr'], ['de', 'fr', 'de'], ['', ' ', getLyraLocale() || 'en']] as const) {
        element.setAttribute('locale', locale);
        element.setAttribute('lang', lang);
        expect(resolveLyraServerLocale(element), `${locale}|${lang}`).to.equal(expected);
      }
    });

    it('formats numbers for a tag no engine knows', () => {
      expect(resolveLyraStringWithLocale(() => '!!', 'missing', undefined, '{n} rows', { n: 2 })).to.equal('2 rows');
      expect(resolveLyraStringWithLocale(() => 'en', 3 as never, undefined, undefined, { n: 2 })).to.equal('');
      expect(resolveLyraStringWithLocale(() => 'en', 'bad', undefined, undefined, undefined, { bad: 3 } as never)).to.equal('bad');
    });
  });

  it('keeps an orientation breakpoint that is no finite number switched off', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const controller = new OrientationBreakpointController(
      Object.assign(host, { addController() {}, removeController() {}, requestUpdate() {}, updateComplete: Promise.resolve(true) }) as never, () => {},
    );
    for (const [raw, below] of [[Number.NaN, false], [Number.POSITIVE_INFINITY, false], [300, true], ['20rem', true], ['50%', false]] as const) {
      controller.configure(raw, 'container');
      expect(controller.isBelow(200), String(raw)).to.equal(below);
    }
  });

  it('refuses colors that are not one plain color', () => {
    for (const value of ['(red)', 'rgb(1 2 3', 'rgb(1 2 3))', 'rgb(1 2 3) x']) {
      expect(sanitizeCssColor(value), value).to.equal(undefined);
    }
  });

  it('submits once for a key that reaches two controls of the form', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><div><input /></div></form>`);
    let submits = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
    const input = form.querySelector('input')!;
    const answers: boolean[] = [];
    for (const target of [input, form.querySelector('div')!]) {
      target.addEventListener('keydown', (event) => { answers.push(submitOnEnter(target, event as KeyboardEvent)); });
    }
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => submits > 0);
    expect(submits).to.equal(1);
    expect(answers).to.deep.equal([true, false]);
  });

  it('removes a highlight mark the page has emptied', async () => {
    const root = await fixture<HTMLElement>(html`<p></p>`);
    for (const [markup, text, nodes] of [
      ['<mark></mark>after', 'after', 1], ['<b>x</b><mark></mark>after', 'xafter', 2], ['<b>x</b><mark></mark>', 'x', 1], ['one <mark>two</mark> three', 'one two three', 1],
    ] as const) {
      root.innerHTML = markup;
      unwrapTextMark(root.querySelector('mark')!);
      expect(root.textContent).to.equal(text);
      expect(root.childNodes.length, markup).to.equal(nodes);
    }
  });

  describe('quoted text', () => {
    it('matches an inexact quote with words added, removed and spaced differently', async () => {
      const root = await fixture<HTMLElement>(html`<p>The quick brown fox jumps over the lazy dog near the river bank</p>`);
      const scope = scopeFromElement(root);
      for (const quote of ['quick brwn fox jumps', 'quick browwn fox jumps', 'quick brown fx jumps over ', ' quick brown foxjumps', 'quick  brown fox jumqs over th']) {
        const match = resolveTextQuote(scope, { quote, fuzzy: true, maxDistance: 4 });
        expect(match === null ? 'none' : match.toString(), quote).to.contain('brown');
      }
      expect(resolveTextQuote(scope, { quote: 'nothing like this at all', fuzzy: true }) === null).to.equal(true);
    });

    it('reads as much text as its limit allows, up to a space or a soft hyphen', async () => {
      const root = await fixture<HTMLElement>(html`<p></p>`);
      for (const [text, limit, expected] of [['abc def', 3, 'abc'], ['abc def', 4, 'abc '], ['a\u00ad\u00adb c', 9, 'ab c'], ['e\u0301\u00ad \u00a8x', 9, '\u00e9 \u00a8x']] as const) {
        root.textContent = text;
        const scope = scopeFromElement(root, { maxCorpusCodeUnits: limit });
        expect(scope.text, text).to.equal(expected);
        expect([...findTextQuoteMatches(scope, 'zz')].length).to.equal(0);
      }
    });
  });

  it('shows all lines of a text field that was scrolled in a smaller box', async () => {
    const field = await fixture<HTMLTextAreaElement>(html`<textarea rows="1" style="block-size: 30px; line-height: 20px"></textarea>`);
    field.value = Array.from({ length: 12 }, (_, index) => `line ${index}`).join('\n');
    field.scrollTop = 60;
    fitTextareaToContent(field);
    expect(field.clientHeight).to.be.at.least(field.scrollHeight - 1);
    expect(field.scrollTop).to.equal(0);
  });

  it('follows a media list changed inside a nested rule and on an import', async () => {
    const host = await fixture<HTMLElement>(html`<div><style>@layer a { @media (min-width: 1px) { .x { color: red } } }</style></div>`);
    const imported = URL.createObjectURL(new Blob(['.y { color: blue }'], { type: 'text/css' }));
    const importing = document.createElement('style');
    importing.textContent = `@import url("${imported}") screen;`;
    const loaded = new Promise((resolve) => { importing.addEventListener('load', resolve, { once: true }); });
    host.append(importing);
    await loaded;
    let changes = 0;
    const stop = watchThemeChanges(host, () => { changes += 1; });
    try {
      const layer = host.querySelector('style')!.sheet!.cssRules[0] as CSSLayerBlockRule;
      const rule = importing.sheet!.cssRules[0] as CSSImportRule;
      for (const [name, list] of [['nested', (layer.cssRules[0] as CSSMediaRule).media], ['import', rule.media], ['imported sheet', rule.styleSheet!.media]] as const) {
        const before = changes;
        list.appendMedium('print');
        await waitUntil(() => changes > before, `${name} change was not reported`);
      }
    } finally {
      stop();
      URL.revokeObjectURL(imported);
    }
  });

  it('paints shapes sized in percent and rounded on one side only', async () => {
    const host = await fixture<HTMLElement>(html`<div><svg viewBox="0 0 100 100" style="display:block;width:100px;height:100px">
      <rect width="50%" height="50%" rx="10%" style="ry:auto" fill="#f00"></rect>
      <circle cx="75%" cy="75%" r="10%" fill="#00f" stroke="#0f0" stroke-linejoin="bevel" stroke-width="2"></circle>
    </svg></div>`);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    const context = canvas.getContext('2d')!;
    paintSvgToCanvas(host.querySelector('svg')!, context, 100, 100);
    const at = (x: number, y: number): number[] => [...context.getImageData(x, y, 1, 1).data];
    expect(at(25, 25)).to.deep.equal([255, 0, 0, 255]);
    expect(at(75, 75)).to.deep.equal([0, 0, 255, 255]);
    expect(at(0, 0)[3], 'rounded corner').to.be.lessThan(200);
    expect(at(60, 25)[3]).to.equal(0);
  });
});
