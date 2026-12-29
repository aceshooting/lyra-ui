import { setForcedColors } from '../../../../test/wtr-media.js';

import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-archive-viewer.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { highlightSheetCount, buildZip, stubFetch, listingWithEntries } from '../../../../test/archive-viewer-fixtures.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
ignoreResizeObserverLoopErrors('mounts the archive listing in a virtual list');


expectLocaleFallback('ar-EG', ['archiveViewerFile', 'documentPreviewEmpty', 'documentPreviewTypeDocument', 'loadingDocument']);

describe('lr-archive-viewer part reachability through the embedded virtual list', () => {
  // Entry rows are produced by this component's `renderItem` but committed into
  // `<lr-virtual-list>`'s OWN shadow root, one boundary deeper than this component's stylesheet.
  // Every assertion reads back the *rendered* result on the real row element -- a declaration that
  // never matches is indistinguishable from a working one when read off the stylesheet source.
  function resolveDeclaration(root: ShadowRoot, declaration: string, property: string): string {
    const probe = document.createElement('span');
    probe.setAttribute('style', declaration);
    root.appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }

  async function listing(className = ''): Promise<{ el: LyraArchiveViewer; vlistRoot: ShadowRoot; restore: () => void }> {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer class=${className} name="backup.zip"></lr-archive-viewer>`);
    const restore = stubFetch(await buildZip({ 'src/': '', 'README.txt': 'hello world' }, false));
    el.src = 'https://example.test/archive.zip';
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part~="entry"]') != null,
      undefined,
      { timeout: 5000 },
    );
    return { el, vlistRoot: el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!, restore };
  }

  it('applies the entry-row layout to rows rendered inside the virtual list', async () => {
    const { vlistRoot, restore } = await listing();
    try {
      const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
      const style = getComputedStyle(row);
      expect(style.display).to.equal('flex');
      expect(style.alignItems).to.equal('center');
      expect(style.fontSize).to.equal(resolveDeclaration(vlistRoot, 'font-size: var(--lr-font-size-sm)', 'font-size'));
      const quiet = resolveDeclaration(vlistRoot, 'color: var(--lr-color-text-quiet)', 'color');
      const size = vlistRoot.querySelector('[part~="entry-size"]') as HTMLElement;
      expect(getComputedStyle(size).color).to.equal(quiet);
      expect(getComputedStyle(size).fontSize).to.equal(
        resolveDeclaration(vlistRoot, 'font-size: var(--lr-font-size-md-sm)', 'font-size'),
      );
      const icon = vlistRoot.querySelector('[part~="entry-icon"]') as HTMLElement;
      // `inline-flex` blockifies to `flex` here because the icon is a flex item of the row; a
      // <span> with no rule applied would compute to `block` instead.
      expect(getComputedStyle(icon).display).to.equal('flex');
      expect(getComputedStyle(icon).color).to.equal(quiet);
      const name = vlistRoot.querySelector('[part~="entry-name"]') as HTMLElement;
      expect(getComputedStyle(name).textOverflow).to.equal('ellipsis');
      expect(getComputedStyle(name).whiteSpace).to.equal('nowrap');
    } finally {
      restore();
    }
  });

  it('gives a directory entry name the directory treatment and a file entry name the plain one', async () => {
    const { vlistRoot, restore } = await listing();
    try {
      const dirName = vlistRoot.querySelector('[part~="entry-name-dir"]') as HTMLElement;
      expect(dirName.textContent).to.equal('src/');
      const semibold = resolveDeclaration(vlistRoot, 'font-weight: var(--lr-font-weight-semibold)', 'font-weight');
      expect(getComputedStyle(dirName).fontWeight).to.equal(semibold);

      const names = vlistRoot.querySelectorAll('[part~="entry-name"]');
      expect(names).to.have.lengthOf(2);
      const fileName = Array.from(names).find((node) => node.textContent === 'README.txt') as HTMLElement;
      expect(fileName.getAttribute('part')).to.equal('entry-name');
      expect(getComputedStyle(fileName).fontWeight).to.not.equal(semibold);
    } finally {
      restore();
    }
  });

  it('isolates entry names and formatted sizes from an inherited RTL direction', async () => {
    const { el, vlistRoot, restore } = await listing();
    try {
      const names = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'));
      expect(names.every((name) => name.getAttribute('dir') === 'auto')).to.be.true;
      expect(vlistRoot.querySelector('[part~="entry-size"]')!.getAttribute('dir')).to.equal('auto');

      el.dir = 'rtl';
      el.style.inlineSize = '360px';
      await el.updateComplete;
      const firstName = names[0]!;
      expect(getComputedStyle(firstName).textAlign).to.equal('right');
      const range = document.createRange();
      range.selectNodeContents(firstName);
      expect(firstName.getBoundingClientRect().right - range.getBoundingClientRect().right).to.be.at.most(4);
    } finally {
      restore();
    }
  });

  it('lets a consumer stylesheet reach the virtualized rows through exportparts', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = `
      lr-archive-viewer.consumer-probe::part(entry) { background: rgb(1, 2, 3); }
      lr-archive-viewer.consumer-probe::part(entry-name-dir) { color: rgb(4, 5, 6); }
    `;
    document.head.append(sheet);
    const { vlistRoot, restore } = await listing('consumer-probe');
    try {
      const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
      expect(getComputedStyle(row).backgroundColor).to.equal('rgb(1, 2, 3)');
      const dirName = vlistRoot.querySelector('[part~="entry-name-dir"]') as HTMLElement;
      expect(getComputedStyle(dirName).color).to.equal('rgb(4, 5, 6)');
    } finally {
      restore();
      sheet.remove();
    }
  });

  it('emits one entry-scoped text-quote anchor for a selection inside the nested shadow root', async function () {
    const { el, vlistRoot, restore } = await listing();
    const name = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
      .find((node) => node.textContent === 'README.txt')!;
    const textNode = Array.from(name.childNodes)
      .find((node): node is Text => node.nodeType === Node.TEXT_NODE && node.textContent === 'README.txt')!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 'README'.length);
    const selection = (
      vlistRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.() ?? window.getSelection()!;
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      selection.removeAllRanges();
      selection.addRange(range);
      // WebKit silently drops a programmatic `addRange()` whose boundary nodes live in a shadow
      // tree (verified: `rangeCount` stays 0 and `getComposedRanges()` returns nothing, while
      // Chromium and Firefox both accept it). There is then no selection for the component to read,
      // so this asserts nothing about `lr-archive-viewer` -- a real drag-selection still works
      // there, it is only the *programmatic* setup that has no WebKit equivalent. Skip rather than
      // fail, so the gap stays visible in the report instead of reading as a product defect.
      if (selection.rangeCount === 0) this.skip();
      name.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(1);
      expect(events[0]!.detail.text).to.equal('README');
      expect(events[0]!.detail.anchor).to.deep.include({
        kind: 'text-quote',
        quote: 'README',
      });
    } finally {
      selection.removeAllRanges();
      restore();
    }
  });

  it('does not emit an archive anchor for a selection spanning two entry rows', async function () {
    const { el, vlistRoot, restore } = await listing();
    const names = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'));
    const textOf = (element: HTMLElement): Text => Array.from(element.childNodes)
      .find((node): node is Text => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 0)!;
    const range = document.createRange();
    range.setStart(textOf(names[0]!), 0);
    range.setEnd(textOf(names.at(-1)!), 2);
    const selection = (
      vlistRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.() ?? window.getSelection()!;
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      selection.removeAllRanges();
      selection.addRange(range);
      // See the single-entry selection test: WebKit drops programmatic shadow-tree ranges.
      if (selection.rangeCount === 0) this.skip();
      names[0]!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events.filter((event) => event.detail?.anchor != null)).to.have.lengthOf(0);
    } finally {
      selection.removeAllRanges();
      restore();
    }
  });

  it('reports a selection that only fires selectionchange (touch handles) once, and not again for an unchanged keyup', async () => {
    const { el, vlistRoot, restore } = await listing();
    const name = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
      .find((node) => node.textContent === 'README.txt')!;
    const textNode = Array.from(name.childNodes)
      .find((node): node is Text => node.nodeType === Node.TEXT_NODE && node.textContent === 'README.txt')!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 'README'.length);
    const originalGetSelection = window.getSelection;
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    const frames = async (count = 2): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    };
    try {
      // WebKit drops programmatic shadow selections, so the reported selection is stubbed.
      window.getSelection = (() => ({
        getComposedRanges: () => [{
          startContainer: range.startContainer,
          startOffset: range.startOffset,
          endContainer: range.endContainer,
          endOffset: range.endOffset,
        }],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(events.length, 'a settled selectionchange reports the selection').to.equal(1);
      expect(events[0]!.detail.text).to.equal('README');
      name.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', bubbles: true, composed: true }));
      name.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(events.length, 'an unchanged selection is not reported again').to.equal(1);
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it('does not emit lr-text-select when there is no active selection', async () => {
    const { el, vlistRoot, restore } = await listing();
    const selection = (
      vlistRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.() ?? window.getSelection()!;
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      selection.removeAllRanges();
      const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
      row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(0);
    } finally {
      restore();
    }
  });

  it('does not emit lr-text-select for a selection with no renderable text (the decorative icon)', async () => {
    // A real drag-selection over pure SVG glyph content (no text) gets auto-collapsed by the
    // engine before it can ever reach `addRange()` -- verified empirically in this environment, not
    // something this component controls. Stubbing `getComposedRanges()` to report a *valid*,
    // non-collapsed composed range over just the icon span (one sibling index to the next, no text
    // node in between) reaches the same `emitSelection()` code path deterministically instead.
    const { el, vlistRoot, restore } = await listing();
    const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
    const globalSelectionObj = window.getSelection() as (Selection & { getComposedRanges?: unknown }) | null;
    const hadOwn = globalSelectionObj
      ? Object.prototype.hasOwnProperty.call(globalSelectionObj, 'getComposedRanges')
      : false;
    const ownDescriptor = globalSelectionObj && hadOwn
      ? Object.getOwnPropertyDescriptor(globalSelectionObj, 'getComposedRanges')
      : undefined;
    if (globalSelectionObj) {
      Object.defineProperty(globalSelectionObj, 'getComposedRanges', {
        configurable: true,
        // Spans row's first child (the icon span) as a whole sibling range -- non-collapsed
        // (offset 0 to 1) but containing no text node at all.
        value: () => [{ startContainer: row, startOffset: 0, endContainer: row, endOffset: 1 }],
      });
    }
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(0);
    } finally {
      if (globalSelectionObj) {
        if (hadOwn && ownDescriptor) {
          Object.defineProperty(globalSelectionObj, 'getComposedRanges', ownDescriptor);
        } else {
          delete (globalSelectionObj as unknown as { getComposedRanges?: unknown }).getComposedRanges;
        }
      }
      restore();
    }
  });

  it('resolves a selection through the document-level selection fallback when composed-range lookup and the nested shadow selection are both unavailable', async function () {
    const { el, vlistRoot, restore } = await listing();
    const name = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
      .find((node) => node.textContent === 'README.txt')!;
    const textNode = Array.from(name.childNodes)
      .find((node): node is Text => node.nodeType === Node.TEXT_NODE && node.textContent === 'README.txt')!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 'README'.length);
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    // Forces the full fallback chain this test targets: without a supported `getComposedRanges`
    // *and* without the nested shadow root's own `getSelection()`, the component must fall all the
    // way back to the document-level `getSelection()` -- both stubs are restored afterward, since
    // these are shared built-ins (a prototype method and the shadow root instance itself).
    const globalSelectionObj = window.getSelection() as (Selection & { getComposedRanges?: unknown }) | null;
    const hadOwnComposed = globalSelectionObj
      ? Object.prototype.hasOwnProperty.call(globalSelectionObj, 'getComposedRanges')
      : false;
    const composedDescriptor = globalSelectionObj && hadOwnComposed
      ? Object.getOwnPropertyDescriptor(globalSelectionObj, 'getComposedRanges')
      : undefined;
    if (globalSelectionObj) {
      Object.defineProperty(globalSelectionObj, 'getComposedRanges', { configurable: true, value: undefined });
    }
    const hadOwnNestedSelection = Object.prototype.hasOwnProperty.call(vlistRoot, 'getSelection');
    const nestedSelectionDescriptor = hadOwnNestedSelection
      ? Object.getOwnPropertyDescriptor(vlistRoot, 'getSelection')
      : undefined;
    Object.defineProperty(vlistRoot, 'getSelection', { configurable: true, value: undefined });
    try {
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      // Same WebKit programmatic-selection gap noted above -- skip rather than fail.
      if (selection.rangeCount === 0) this.skip();
      name.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(1);
      expect(events[0]!.detail.text).to.equal('README');
      selection.removeAllRanges();
    } finally {
      if (globalSelectionObj) {
        if (hadOwnComposed && composedDescriptor) {
          Object.defineProperty(globalSelectionObj, 'getComposedRanges', composedDescriptor);
        } else {
          delete (globalSelectionObj as unknown as { getComposedRanges?: unknown }).getComposedRanges;
        }
      }
      if (hadOwnNestedSelection && nestedSelectionDescriptor) {
        Object.defineProperty(vlistRoot, 'getSelection', nestedSelectionDescriptor);
      } else {
        delete (vlistRoot as unknown as { getSelection?: unknown }).getSelection;
      }
      restore();
    }
  });

  it('reads no selection in a document without a window, and reads it again with one', async () => {
    const { el, vlistRoot, restore } = await listing();
    const name = [...vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]')].find((node) => node.textContent === 'README.txt')!;
    const text = [...name.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent === 'README.txt')!;
    const selection = window.getSelection()!;
    const composed = Object.getOwnPropertyDescriptor(selection, 'getComposedRanges');
    Object.defineProperty(selection, 'getComposedRanges', {
      configurable: true,
      value: () => [{ startContainer: text, startOffset: 0, endContainer: text, endOffset: 'README'.length }],
    });
    Object.defineProperty(vlistRoot, 'getSelection', { configurable: true, value: undefined });
    Object.defineProperty(el, 'ownerDocument', { configurable: true, get: () => ({ defaultView: null }) });
    const selected: string[] = [];
    el.addEventListener('lr-text-select', (event) => selected.push((event as CustomEvent<{ text: string }>).detail.text));
    const release = async (): Promise<void> => {
      name.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
    };
    try {
      await release();
      expect(selected).to.deep.equal([]);
      delete (el as unknown as { ownerDocument?: unknown }).ownerDocument;
      await release();
      expect(selected).to.deep.equal(['README']);
    } finally {
      delete (el as unknown as { ownerDocument?: unknown }).ownerDocument;
      delete (vlistRoot as unknown as { getSelection?: unknown }).getSelection;
      if (composed) Object.defineProperty(selection, 'getComposedRanges', composed);
      else delete (selection as unknown as { getComposedRanges?: unknown }).getComposedRanges;
      restore();
    }
  });

  it('runs the previous entry-selection cleanup when the archive reloads to an empty listing', async () => {
    const { el, restore } = await listing();
    const originalCleanup = (
      el as unknown as { selectionCleanup?: () => void }
    ).selectionCleanup;
    expect(originalCleanup).to.be.a('function');
    let cleanupCalls = 0;
    (el as unknown as { selectionCleanup?: () => void }).selectionCleanup = () => {
      cleanupCalls++;
      originalCleanup!();
    };
    restore();
    const restoreEmpty = stubFetch(await buildZip({}));
    try {
      el.src = 'https://example.test/empty.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('.empty-note') !== null);
      expect(cleanupCalls).to.equal(1);
    } finally {
      restoreEmpty();
    }
  });

  it('shows the entry kinds of a replaced catalog and lets go of the list when src is cleared', async () => {
    const register = (word: string) => registerLyraLocale('x-zipk', { ...LYRA_DEFAULT_STRINGS, archiveViewerFile: word });
    register('First');
    const { el, vlistRoot, restore } = await listing();
    try {
      const kinds = () => [...vlistRoot.querySelectorAll('[part~="entry-kind"]')].map((kind) => kind.textContent);
      el.locale = 'x-zipk';
      await waitUntil(() => kinds().includes('First'));
      register('Second');
      el.requestUpdate();
      await waitUntil(() => kinds().includes('Second'), 'the rows show the new word');
      el.src = '';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') === null);
      await el.updateComplete;
      expect((el as unknown as { styledVirtualListRoot: ShadowRoot | null }).styledVirtualListRoot === null).to.equal(true);
    } finally {
      restore();
    }
  });

  it('does not adopt a second highlight stylesheet when one is already adopted in the virtual-list shadow root', async () => {
    const { el, vlistRoot, restore } = await listing();
    try {
      expect(highlightSheetCount(vlistRoot)).to.equal(1);
      expect(vlistRoot.querySelectorAll('style').length).to.equal(0);
      (el as unknown as { styledVirtualListRoot: ShadowRoot | null }).styledVirtualListRoot = null;
      (el as unknown as { syncArchiveNestedRoot(): void }).syncArchiveNestedRoot();
      expect(highlightSheetCount(vlistRoot)).to.equal(1);
    } finally {
      restore();
    }
  });

  it('paints a visible entry-path text quote in the fallback highlight path', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const { el, vlistRoot, restore } = await listing();
      try {
        el.highlights = [{
          id: 'readme',
          tone: 'warning',
          anchor: { kind: 'text-quote', quote: 'README' },
        }];
        await el.updateComplete;
        await waitUntil(
          () => vlistRoot.querySelector('mark[data-lr-highlight-tone="warning"]') !== null,
        );
        const mark = vlistRoot.querySelector<HTMLElement>(
          'mark[data-lr-highlight-tone="warning"]',
        )!;
        expect(mark.getAttribute('part')).to.include('highlight');
        expect(getComputedStyle(mark).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('renders a neutral-tone highlight with real contrast against the ambient entry-row background', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const { el, vlistRoot, restore } = await listing();
      try {
        el.highlights = [{ id: 'readme', tone: 'neutral', anchor: { kind: 'text-quote', quote: 'README' } }];
        await el.updateComplete;
        await waitUntil(() => vlistRoot.querySelector('mark[data-lr-highlight-tone="neutral"]') !== null);
        const mark = vlistRoot.querySelector<HTMLElement>('mark[data-lr-highlight-tone="neutral"]')!;
        const row = mark.closest('[part~="entry"]') as HTMLElement;

        // `neutral` is a first-class documented LyraHighlightTone. Falling its background back to
        // the very token the viewer paints its own surface with makes the highlight invisible --
        // the row shows exactly that ambient colour, so the marked text reads as unhighlighted.
        const ambient = resolveDeclaration(vlistRoot, 'background: var(--lr-color-surface)', 'background-color');
        expect(getComputedStyle(mark).backgroundColor).to.not.equal(ambient);
        expect(getComputedStyle(mark).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
        expect(getComputedStyle(mark).backgroundColor).to.not.equal(getComputedStyle(row).backgroundColor);

        // Still fully retunable through the documented cssprop.
        el.style.setProperty('--lr-archive-viewer-highlight-neutral-bg', 'rgb(9, 8, 7)');
        expect(getComputedStyle(mark).backgroundColor).to.equal('rgb(9, 8, 7)');
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('is accessible with entries listed', async () => {
    const { el, vlistRoot, restore } = await listing();
    try {
      expect(vlistRoot.querySelectorAll('[part~="entry"]')).to.have.lengthOf(2);
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });
});

describe('lr-archive-viewer canonical -bg custom properties after alias retirement', () => {
  const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
  const names = ['alpha.txt', 'beta.txt', 'gamma.txt', 'delta.txt', 'omega.txt'];
  const colorFor = (index: number): string => `rgb(${index + 1}, ${index + 2}, ${index + 3})`;
  const declarations = (suffix: 'bg' | 'background', offset: number): string => [
    ...tones.map((tone, index) => `--lr-archive-viewer-highlight-${tone}-${suffix}: ${colorFor(index + offset)};`),
    `--lr-archive-viewer-highlight-active-${suffix}: ${colorFor(offset + 5)};`,
  ].join(' ');

  const paints = async (style: string): Promise<string[]> => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const { el, list, restore } = await listingWithEntries(names);
      try {
        el.setAttribute('style', style);
        el.highlights = tones.map((tone, index) => ({
          id: tone,
          tone,
          anchor: { kind: 'text-quote', quote: names[index]!.slice(0, -'.txt'.length) },
        }));
        await el.updateComplete;
        const root = list.shadowRoot!;
        const markFor = (tone: string) => root.querySelector<HTMLElement>(`mark[data-lr-highlight-tone="${tone}"]`);
        await waitUntil(() => tones.every((tone) => markFor(tone) !== null), 'every tone painted a fallback mark');
        return tones.map((tone) => getComputedStyle(markFor(tone)!).backgroundColor);
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  };

  const expected = (offset: number): string[] => tones.map((_, index) => colorFor(index + offset));

  // Active backgrounds use the native Highlight API; fallback active marks use an outline.
  const activePaint = async (style: string): Promise<string> => {
    const { el, list, restore } = await listingWithEntries(['active.txt']);
    try {
      el.setAttribute('style', style);
      el.highlights = [{ id: 'active', anchor: { kind: 'text-quote', quote: 'active' } }];
      el.activeHighlightId = 'active';
      await el.updateComplete;
      const registry = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights;
      const activeRange = (): Range | undefined => [...(registry.get('lr-highlight-active') ?? [])]
        .find((range) => list.shadowRoot!.contains(range.startContainer) && range.toString() === 'active');
      await waitUntil(() => activeRange() !== undefined, 'the archive entry owns a painted native active range');
      const target = activeRange()!.startContainer.parentElement!;
      return getComputedStyle(target, '::highlight(lr-highlight-active)').backgroundColor;
    } finally {
      restore();
    }
  };

  it('paints the native active range from its canonical background token', async () => {
    expect(await activePaint(declarations('bg', 0))).to.equal(colorFor(5));
  });

  it('ignores the retired active background token', async () => {
    expect(await activePaint(declarations('background', 50))).to.equal(await activePaint(''));
  });

  it('prefers the canonical active background when both spellings are set', async () => {
    expect(await activePaint(`${declarations('background', 50)} ${declarations('bg', 0)}`)).to.equal(colorFor(5));
  });

  it('paints every tone from the canonical -bg properties', async () => {
    expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
  });

  it('ignores the retired -background spellings while retaining the canonical paint baseline', async () => {
    expect(await paints(declarations('background', 50))).to.deep.equal(await paints(''));
    expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
  });

  it('lets the canonical -bg property win when both spellings are set', async () => {
    expect(await paints(`${declarations('background', 50)} ${declarations('bg', 0)}`)).to.deep.equal(expected(0));
  });
});

it('outlines an archive highlight in forced colors', async () => {
  const original = globalThis.Highlight;
  await setForcedColors('active');
  try {
    Reflect.set(globalThis, 'Highlight', undefined);
    const { el, list, restore } = await listingWithEntries(['sample.txt']);
    try {
      el.highlights = [{ id: 'path', tone: 'warning', anchor: { kind: 'text-quote', quote: 'sample' } }];
      const mark = () => list.shadowRoot!.querySelector('mark[data-lr-highlight-tone]');
      await waitUntil(() => !!mark());
      expect(getComputedStyle(mark()!).outlineStyle).to.equal('solid');
    } finally { restore(); }
  } finally {
    Reflect.set(globalThis, 'Highlight', original);
    await setForcedColors('none');
  }
});
