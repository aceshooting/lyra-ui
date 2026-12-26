import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { supportsCustomHighlights } from '../../../internal/text-highlights.js';
import { HIGHLIGHT_SNAPSHOT_LIMIT } from '../../../internal/highlight-collection.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { stubFetch, useLibrary, BUFFER, loadWithMarkup, highlightPainted } from '../../../../test/docx-viewer-fixtures.js';

/** Whether the single "active" highlight channel (distinct from the tone-based ones above) is
 *  currently painted, via whichever paint path this browser uses. */
function activeHighlightPainted(el: LyraDocxViewer): boolean {
  if (supportsCustomHighlights()) {
    const registry = (globalThis as unknown as { CSS: { highlights: Map<string, { size: number }> } }).CSS.highlights;
    return (registry.get('lr-highlight-active')?.size ?? 0) > 0;
  }
  return el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]') !== null;
}

describe('scrollToAnchor / highlights (text-quote)', () => {
  it('resolves a quote spanning an inline <strong> boundary', async () => {
    const { el, restore } = await loadWithMarkup('<p>The <strong>quick brown</strong> fox jumps.</p>');
    try {
      let scrolled = false;
      // The quote starts inside <strong>, so the resolved range's own scroll target may be that
      // inline element rather than the paragraph itself -- stub scrollIntoView on every element in
      // the rendered content so the assertion doesn't depend on exactly which one is targeted.
      el.shadowRoot!.querySelectorAll('[part="content"] *').forEach((node) => {
        (node as HTMLElement).scrollIntoView = () => {
          scrolled = true;
        };
      });
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'quick brown fox' })).to.be.true;
      expect(scrolled).to.be.true;
    } finally {
      restore();
    }
  });

  it('resolves false for a text-quote anchor that matches nothing', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'nothing to see here' })).to.be.false;
    } finally {
      restore();
    }
  });

  it('paints a text-quote highlight (CSS Custom Highlight API, or a <mark> fallback)', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.true;
    } finally {
      restore();
    }
  });

  it('clears a previously-painted highlight once highlights is set back to empty', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.true;
      el.highlights = [];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.false;
    } finally {
      restore();
    }
  });

  it('emits lr-highlight-activate when a painted highlight is clicked', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;

      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const textNode = paragraph.firstChild as Text;
      const offset = textNode.data.indexOf('world');
      const range = document.createRange();
      range.setStart(textNode, offset);
      range.setEnd(textNode, offset + 'world'.length);
      const rect = range.getClientRects()[0];
      if (rect === undefined) throw new Error('Expected a client rect for the highlighted text');

      const listener = oneEvent(el, 'lr-highlight-activate');
      paragraph.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          composed: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        }),
      );
      const event = (await listener) as CustomEvent<{ highlightId: string }>;
      expect(event.detail).to.deep.equal({ highlightId: 'h1' });
    } finally {
      restore();
    }
  });

  it('bounds highlight hit-testing when a range reports too many client rects', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    const originalGetClientRects = Range.prototype.getClientRects;
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      Range.prototype.getClientRects = (() => Array.from(
        { length: 1_001 },
        () => new DOMRect(100, 100, 1, 1),
      ) as unknown as DOMRectList) as typeof Range.prototype.getClientRects;
      let activations = 0;
      el.addEventListener('lr-highlight-activate', () => { activations++; });

      el.shadowRoot!.querySelector('[part="content"] p')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true, composed: true, clientX: 0, clientY: 0 }),
      );
      await aTimeout(0);
      expect(activations).to.equal(0);
    } finally {
      Range.prototype.getClientRects = originalGetClientRects;
      restore();
    }
  });

  it('paints highlight actions with the shared highlight-action recipe', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [{ id: 'ada', label: 'Ada passage', anchor: { kind: 'text-quote', quote: 'Ada wrote' } }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight-action"]')!;
      const probe = document.createElement('span');
      probe.setAttribute('style', 'color: var(--lr-color-text); border-radius: var(--lr-radius-xs)');
      el.shadowRoot!.appendChild(probe);
      const expected = { color: getComputedStyle(probe).color, radius: getComputedStyle(probe).borderStartStartRadius };
      probe.remove();
      expect(getComputedStyle(action).color).to.equal(expected.color);
      expect(getComputedStyle(action).borderStartStartRadius).to.equal(expected.radius);
    } finally {
      restore();
    }
  });

  it('paints highlight actions from --lr-docx-viewer-action-bg', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.style.setProperty('--lr-docx-viewer-action-bg', 'rgb(1, 2, 3)');
      el.highlights = [{ id: 'ada', label: 'Ada passage', anchor: { kind: 'text-quote', quote: 'Ada wrote' } }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight-action"]')!;
      expect(getComputedStyle(action).backgroundColor).to.equal('rgb(1, 2, 3)');
    } finally {
      restore();
    }
  });

  it('renders a native keyboard action for each resolved text-quote highlight', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector('[part="highlight-action"]') as HTMLButtonElement | null;
      expect(action?.localName).to.equal('button');
      expect(action?.getAttribute('aria-label')).to.equal('Highlight: Ada passage');
      const eventPromise = oneEvent(el, 'lr-highlight-activate');
      action!.click();
      expect((await eventPromise).detail).to.deep.equal({ highlightId: 'ada' });
    } finally {
      restore();
    }
  });

  it('reveals an activated highlight without animation under reduced motion', async () => {
    const { el, restore } = await loadWithMarkup(`${'<p>Filler paragraph.</p>'.repeat(80)}<p>Ada wrote the first program.</p>`);
    const scrollTo = Element.prototype.scrollTo;
    const scrollIntoView = Element.prototype.scrollIntoView;
    const behaviors: unknown[] = [];
    try {
      el.style.cssText = 'display:block;block-size:160px';
      el.highlights = [{ id: 'ada', label: 'Ada passage', anchor: { kind: 'text-quote', quote: 'Ada wrote' } }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      await setReducedMotion('reduce');
      Element.prototype.scrollTo = function (this: Element, ...args: unknown[]) {
        behaviors.push((args[0] as ScrollToOptions | undefined)?.behavior);
      } as typeof Element.prototype.scrollTo;
      Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions) {
        behaviors.push(typeof options === 'object' ? options.behavior : undefined);
      };
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="highlight-action"]')!.click();
      expect(behaviors.length, 'the activation reveals its target').to.be.greaterThan(0);
      expect(behaviors.every((behavior) => behavior === 'instant'), String(behaviors)).to.equal(true);
    } finally {
      Element.prototype.scrollTo = scrollTo;
      Element.prototype.scrollIntoView = scrollIntoView;
      await setReducedMotion('no-preference');
      restore();
    }
  });

  it('honors the composite focus-ring shorthand on a rendered highlight action', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.style.setProperty('--lr-focus-ring', '5px dashed rgb(1, 2, 3)');
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector('[part="highlight-action"]') as HTMLButtonElement;
      await focusByKeyboard(action);
      expect(action.matches(':focus-visible')).to.equal(true);
      const computed = getComputedStyle(action);
      expect(computed.outlineStyle).to.equal('dashed');
      expect(computed.outlineWidth).to.equal('5px');
      expect(computed.outlineColor).to.equal('rgb(1, 2, 3)');
    } finally {
      restore();
    }
  });

  it('names an unlabeled cross-inline quote action by position and scrolls its element ancestor', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada <strong>wrote</strong> the first program.</p>');
    try {
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p') as HTMLElement;
      let scrolls = 0;
      paragraph.scrollIntoView = () => { scrolls++; };
      el.highlights = [{
        id: 'cross-inline',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector('[part="highlight-action"]') as HTMLButtonElement;
      expect(action.getAttribute('aria-label')).to.equal('Highlight 1 of 1');

      const eventPromise = oneEvent(el, 'lr-highlight-activate');
      action.click();
      expect((await eventPromise).detail).to.deep.equal({ highlightId: 'cross-inline' });
      expect(scrolls).to.equal(1);
    } finally {
      restore();
    }
  });

  it('renders native actions only for text-quote highlights that resolve in the current document', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [
        {
          id: 'missing',
          label: 'Missing passage',
          anchor: { kind: 'text-quote', quote: 'This passage is absent' },
        },
        {
          id: 'ada',
          label: 'Ada passage',
          anchor: { kind: 'text-quote', quote: 'Ada wrote' },
        },
      ];
      await el.updateComplete;
      await aTimeout(0);
      await el.updateComplete;
      const actions = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight-action"]');
      expect(actions).to.have.lengthOf(1);
      expect(actions[0]!.textContent).to.equal('Ada passage');
      const eventPromise = oneEvent(el, 'lr-highlight-activate');
      actions[0]!.click();
      expect((await eventPromise).detail).to.deep.equal({ highlightId: 'ada' });
    } finally {
      restore();
    }
  });

  it('synchronously drops a same-id action when its replacement anchor no longer resolves', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [{
        id: 'same',
        label: 'Present passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);

      el.highlights = [{
        id: 'same',
        label: 'Missing passage',
        anchor: { kind: 'text-quote', quote: 'This text is absent' },
      }];
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('does not expose an unresolved duplicate-id highlight through a resolved sibling', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [
        {
          id: 'duplicate',
          label: 'Present passage',
          anchor: { kind: 'text-quote', quote: 'Ada wrote' },
        },
        {
          id: 'duplicate',
          label: 'Missing passage',
          anchor: { kind: 'text-quote', quote: 'This text is absent' },
        },
      ];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const actions = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight-action"]');
      expect(actions).to.have.lengthOf(1);
      expect(actions[0]!.textContent).to.equal('Present passage');
    } finally {
      restore();
    }
  });

  it('keeps highlight actions absent while the first document is loading, then exposes resolved ones', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    let finishConversion: ((value: { value: string; messages: unknown[] }) => void) | undefined;
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => new Promise<{ value: string; messages: unknown[] }>((resolve) => {
          finishConversion = resolve;
        }),
      },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER);
    try {
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      expect((el.shadowRoot!.querySelector('[part="highlight-action"]')) == null).to.be.true;
      await waitUntil(() => finishConversion !== undefined);
      finishConversion!({ value: '<p>Ada wrote the first program.</p>', messages: [] });
      await waitUntil(
        () => el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length === 1,
      );
      expect(el.shadowRoot!.querySelector('[part="highlight-action"]')!.textContent).to.equal('Ada passage');
    } finally {
      restore();
    }
  });

  it('never renders a stale resolved highlight action while src starts loading a replacement', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    let finishConversion: ((value: { value: string; messages: unknown[] }) => void) | undefined;
    let sawStaleLoadingAction = false;
    const observer = new MutationObserver(() => {
      if (
        el.shadowRoot!.querySelector('[part="spinner"]')
        && el.shadowRoot!.querySelector('[part="highlight-action"]')
      ) {
        sawStaleLoadingAction = true;
      }
    });
    observer.observe(el.shadowRoot!, { childList: true, subtree: true });
    try {
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      useLibrary(el, {
        mammoth: {
          convertToHtml: () => new Promise<{ value: string; messages: unknown[] }>((resolve) => {
            finishConversion = resolve;
          }),
        },
        DOMPurify: { sanitize: (value: string) => value },
      });
      el.src = 'https://example.test/replacement.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      await aTimeout(0);
      expect(sawStaleLoadingAction).to.be.false;
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
      await waitUntil(() => finishConversion !== undefined);
      finishConversion!({ value: '<p>A replacement document.</p>', messages: [] });
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')?.textContent?.includes('replacement') === true);
    } finally {
      observer.disconnect();
      finishConversion?.({ value: '<p>A replacement document.</p>', messages: [] });
      restore();
    }
  });

  it('does not retain a resolved highlight action across disconnect and reconnect loading', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    const reconnectHost = document.createElement('div');
    document.body.append(reconnectHost);
    let finishConversion: ((value: { value: string; messages: unknown[] }) => void) | undefined;
    try {
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      useLibrary(el, {
        mammoth: {
          convertToHtml: () => new Promise<{ value: string; messages: unknown[] }>((resolve) => {
            finishConversion = resolve;
          }),
        },
        DOMPurify: { sanitize: (value: string) => value },
      });
      el.remove();
      await aTimeout(0); // a genuine disconnect: the highlight actions are released a microtask later
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
      reconnectHost.append(el);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
      await waitUntil(() => finishConversion !== undefined);
      finishConversion!({ value: '<p>A replacement document.</p>', messages: [] });
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')?.textContent?.includes('replacement') === true);
    } finally {
      finishConversion?.({ value: '<p>A replacement document.</p>', messages: [] });
      reconnectHost.remove();
      restore();
    }
  });

  it('emits lr-text-select with a text-quote anchor on selection', async () => {
    const { el, restore } = await loadWithMarkup('<p>The quick brown fox jumps over the lazy dog.</p>');
    const originalGetSelection = window.getSelection;
    try {
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const textNode = paragraph.firstChild!;
      const range = document.createRange();
      range.setStart(textNode, 10);
      range.setEnd(textNode, 15);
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
      const listener = oneEvent(el, 'lr-text-select');
      (paragraph as HTMLElement).dispatchEvent(new MouseEvent('pointerup', { bubbles: true, composed: true }));
      const event = (await listener) as CustomEvent<{ text: string; anchor: unknown }>;
      expect(event.detail.text).to.equal('brown');
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it('reads selection and binds selectionchange in its owner document after cross-realm adoption', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => Promise.resolve({
          value: '<p>The quick brown fox.</p>',
          messages: [],
        }),
      },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER, true, frameWindow);
    frameDocument.body.append(el);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] p') !== null);
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const text = paragraph.firstChild!;
      const range = frameDocument.createRange();
      range.setStart(text, 10);
      range.setEnd(text, 15);
      const originalGetSelection = frameWindow.getSelection;
      frameWindow.getSelection = (() => ({
        getComposedRanges: () => [{
          startContainer: range.startContainer,
          startOffset: range.startOffset,
          endContainer: range.endContainer,
          endOffset: range.endOffset,
        }],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof frameWindow.getSelection;
      const events: CustomEvent[] = [];
      el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
      try {
        paragraph.dispatchEvent(new MouseEvent('pointerup', {
          bubbles: true,
          composed: true,
        }));
        await twoFrames();
        expect(events).to.have.lengthOf(1);
        expect(events[0]!.detail.text).to.equal('brown');
      } finally {
        frameWindow.getSelection = originalGetSelection;
      }
    } finally {
      el.remove();
      iframe.remove();
      restore();
    }
  });

  it('skips a non-text-quote highlight and a text-quote highlight that resolves to nothing', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [
        { id: 'h-page', anchor: { kind: 'page', page: 1 } },
        { id: 'h-miss', anchor: { kind: 'text-quote', quote: 'not present anywhere' } },
        { id: 'h-hit', anchor: { kind: 'text-quote', quote: 'world' } },
      ];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.true;
    } finally {
      restore();
    }
  });

  it('marks the highlight matching activeHighlightId as the active one', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      el.activeHighlightId = 'h1';
      await el.updateComplete;
      expect(activeHighlightPainted(el)).to.be.true;
    } finally {
      restore();
    }
  });

  it('bounds active-id inspection and retains an active quote inside the candidate cap', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      let idReads = 0;
      el.highlights = Array.from({ length: 50_000 }, (_, index) => ({
        get id() {
          idReads++;
          return index === 999 ? 'active-at-cap' : `ordinary-${index}`;
        },
        anchor: { kind: 'text-quote' as const, quote: index === 999 ? 'world' : 'Hello' },
      }));
      el.activeHighlightId = 'active-at-cap';
      await el.updateComplete;

      const resolved = (el as unknown as { resolvedHighlightRanges: unknown[] }).resolvedHighlightRanges;
      expect(resolved).to.have.length(100);
      expect(idReads).to.be.at.most(HIGHLIGHT_SNAPSHOT_LIMIT + 1);
      expect(activeHighlightPainted(el)).to.be.true;
    } finally {
      restore();
    }
  });

  it('falls back to <mark>-wrapped highlights, stamping a highlight part, without the CSS Custom Highlight API', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
      useLibrary(el, {
        mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Hello world</p>', messages: [] }) },
        DOMPurify: { sanitize: (value: string) => value },
      });
      const restore = stubFetch(BUFFER);
      try {
        el.src = 'https://example.test/report.docx';
        await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
        el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
        await el.updateComplete;
        const mark = el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-tone="accent"]');
        expect(mark !== null).to.equal(true);
        expect(mark!.getAttribute('part')).to.equal('highlight');
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('repaints fallback <mark> highlights cleanly when activeHighlightId or highlights change', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const { el, restore } = await loadWithMarkup('<p>Alpha beta gamma delta epsilon</p>');
      try {
        el.highlights = [
          { id: 'h1', tone: 'accent', anchor: { kind: 'text-quote', quote: 'beta' } },
          { id: 'h2', tone: 'warning', anchor: { kind: 'text-quote', quote: 'delta' } },
        ];
        el.activeHighlightId = 'h1';
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('beta');

        el.activeHighlightId = 'h2';
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-accent"]')?.textContent).to.equal('beta');
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-warning"]')?.textContent).to.equal('delta');
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('delta');

        expectLocaleFallback('fr', ['docxViewerLabel', 'loadingDocument', 'highlightOfTotal', 'scrollerLabel']);
        el.locale = 'fr';
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-accent"]')?.textContent).to.equal('beta');
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-warning"]')?.textContent).to.equal('delta');
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('delta');
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('removes fallback mark transitions under reduced motion', async () => {
    const globals = globalThis as { Highlight?: unknown };
    const originalHighlight = globals.Highlight;
    globals.Highlight = undefined;
    try {
      await setReducedMotion('no-preference');
      const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
      try {
        el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
        await el.updateComplete;
        const mark = el.shadowRoot!.querySelector<HTMLElement>('[part="content"] mark[data-lr-highlight-tone]')!;
        expect(getComputedStyle(mark).transitionProperty.split(', ')).to.include('background-color');
        await setReducedMotion('reduce');
        expect(getComputedStyle(mark).transitionProperty).to.equal('none');
      } finally {
        restore();
      }
    } finally {
      globals.Highlight = originalHighlight;
      await setReducedMotion('no-preference');
    }
  });

  it('renders a neutral-tone highlight with real contrast against the ambient content background', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
      useLibrary(el, {
        mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Hello world</p>', messages: [] }) },
        DOMPurify: { sanitize: (value: string) => value },
      });
      const restore = stubFetch(BUFFER);
      try {
        el.src = 'https://example.test/report.docx';
        await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
        el.highlights = [{ id: 'h1', tone: 'neutral', anchor: { kind: 'text-quote', quote: 'world' } }];
        await el.updateComplete;
        const mark = el.shadowRoot!.querySelector<HTMLElement>('[part="content"] mark[data-lr-highlight-tone="neutral"]')!;

        // `neutral` is a first-class documented tone. [part='content'] paints no background of its
        // own, so it shows [part='base']'s --lr-color-surface -- falling the neutral highlight
        // back to that same token renders it with zero contrast, i.e. visibly unhighlighted.
        const probe = document.createElement('span');
        probe.setAttribute('style', 'background: var(--lr-color-surface)');
        el.shadowRoot!.appendChild(probe);
        const ambient = getComputedStyle(probe).backgroundColor;
        probe.remove();
        expect(getComputedStyle(mark).backgroundColor).to.not.equal(ambient);
        expect(getComputedStyle(mark).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');

        // Still fully retunable through the documented cssprop. `mark` is already rendered and
        // painted, so this is a live change to a transition-eligible property (background-color
        // eases over --lr-transition-fast) -- poll for the retinted value instead of reading
        // synchronously.
        el.style.setProperty('--lr-docx-viewer-highlight-neutral-bg', 'rgb(9, 8, 7)');
        await waitUntil(
          () => getComputedStyle(mark).backgroundColor === 'rgb(9, 8, 7)',
          'the neutral highlight never retinted to rgb(9, 8, 7)',
        );
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('stamps the fallback part when its adopted owner registry rejects CSS highlight registration', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const ownerDocument = iframe.contentDocument!;
    const ownerWindow = iframe.contentWindow!;
    const ambientHighlight = Object.getOwnPropertyDescriptor(window, 'Highlight');
    const ambientCss = Object.getOwnPropertyDescriptor(window, 'CSS');
    const ownerHighlight = Object.getOwnPropertyDescriptor(ownerWindow, 'Highlight');
    const ownerCss = Object.getOwnPropertyDescriptor(ownerWindow, 'CSS');
    const ambientCssValue = window.CSS;
    class AmbientHighlight extends Set<Range> {
      priority = 0;
    }
    const cssWithHighlights = Object.create(ambientCssValue ?? null) as typeof window.CSS & {
      highlights: Map<string, AmbientHighlight>;
    };
    Object.defineProperty(cssWithHighlights, 'highlights', { value: new Map() });
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    el.remove();
    let restoreFetch: (() => void) | undefined;

    try {
      Object.defineProperty(window, 'Highlight', {
        configurable: true,
        value: AmbientHighlight,
      });
      Object.defineProperty(window, 'CSS', {
        configurable: true,
        value: cssWithHighlights,
      });
      Object.defineProperty(ownerWindow, 'Highlight', {
        configurable: true,
        value: AmbientHighlight,
      });
      Object.defineProperty(ownerWindow, 'CSS', {
        configurable: true,
        value: {
          highlights: {
            set() {
              throw new Error('owner registry rejected highlight registration');
            },
          },
        },
      });
      expect(supportsCustomHighlights(document)).to.be.true;
      expect(supportsCustomHighlights(ownerDocument)).to.be.true;

      useLibrary(el, {
        mammoth: {
          convertToHtml: () => Promise.resolve({ value: '<p>Hello world</p>', messages: [] }),
        },
        DOMPurify: { sanitize: (value: string) => value },
      });
      restoreFetch = stubFetch(BUFFER, true, ownerWindow);
      ownerDocument.body.append(ownerDocument.adoptNode(el));
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;

      const mark = el.shadowRoot!.querySelector(
        '[part="content"] mark[data-lr-highlight-tone="accent"]',
      );
      expect(supportsCustomHighlights(ownerDocument)).to.be.false;
      expect(mark !== null).to.equal(true);
      expect(mark!.getAttribute('part')).to.equal('highlight');
    } finally {
      el.remove();
      restoreFetch?.();
      if (ambientHighlight) Object.defineProperty(window, 'Highlight', ambientHighlight);
      else Reflect.deleteProperty(window, 'Highlight');
      if (ambientCss) Object.defineProperty(window, 'CSS', ambientCss);
      else Reflect.deleteProperty(window, 'CSS');
      if (ownerHighlight) Object.defineProperty(ownerWindow, 'Highlight', ownerHighlight);
      else Reflect.deleteProperty(ownerWindow, 'Highlight');
      if (ownerCss) Object.defineProperty(ownerWindow, 'CSS', ownerCss);
      else Reflect.deleteProperty(ownerWindow, 'CSS');
      iframe.remove();
    }
  });

  it('lets component-scoped properties theme fallback highlights and search states', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    const { el, restore } = await loadWithMarkup('<p>Hello world Hello</p>');
    try {
      el.style.setProperty('--lr-docx-viewer-highlight-accent-bg', 'rgb(1, 2, 3)');
      el.style.setProperty('--lr-docx-viewer-search-match-bg', 'rgb(4, 5, 6)');
      el.style.setProperty('--lr-docx-viewer-search-match-active-bg', 'rgb(7, 8, 9)');
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      const highlight = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="content"] mark[data-lr-highlight-tone="accent"]',
      );
      expect(highlight !== null).to.equal(true);
      expect(getComputedStyle(highlight!).backgroundColor).to.equal('rgb(1, 2, 3)');

      await el.search('Hello');
      const matches = Array.from(
        el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="search-match"]'),
      );
      expect(matches.length).to.equal(2);
      const active = matches.find((match) => match.getAttribute('part')?.includes('search-match-active'));
      const inactive = matches.find((match) => !match.getAttribute('part')?.includes('search-match-active'));
      expect(active !== undefined).to.equal(true);
      expect(inactive !== undefined).to.equal(true);
      expect(getComputedStyle(active!).backgroundColor).to.equal('rgb(7, 8, 9)');
      expect(getComputedStyle(inactive!).backgroundColor).to.equal('rgb(4, 5, 6)');
    } finally {
      restore();
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  describe('canonical -bg/-color custom properties after alias retirement', () => {
    const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
    const colorFor = (index: number): string => `rgb(${index + 1}, ${index + 2}, ${index + 3})`;
    const declarations = (legacy: boolean, offset: number): [string, string][] => {
      const bg = legacy ? 'background' : 'bg';
      return [
        [`--lr-docx-viewer-table-header-${bg}`, colorFor(offset)],
        ...tones.map((tone, index): [string, string] => [
          `--lr-docx-viewer-highlight-${tone}-${bg}`,
          colorFor(offset + 1 + index),
        ]),
        [`--lr-docx-viewer-highlight-active-${bg}`, colorFor(offset + 9)],
        [`--lr-docx-viewer-search-match-${bg}`, colorFor(offset + 10)],
        [`--lr-docx-viewer-search-match-active-${bg}`, colorFor(offset + 11)],
        [`--lr-docx-viewer-search-match-active-${legacy ? 'foreground' : 'color'}`, colorFor(offset + 12)],
      ];
    };

    const paints = async (...sets: [string, string][][]): Promise<string[]> => {
      const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
      (globalThis as { Highlight?: unknown }).Highlight = undefined;
      const { el, restore } = await loadWithMarkup(
        '<table><tr><th>Head</th></tr></table><p>alpha beta gamma delta omega Hello Hello</p>',
      );
      try {
        for (const [name, value] of sets.flat()) el.style.setProperty(name, value);
        const words = ['alpha', 'beta', 'gamma', 'delta', 'omega'];
        el.highlights = tones.map((tone, index) => ({
          id: tone,
          tone,
          anchor: { kind: 'text-quote', quote: words[index]! },
        }));
        await el.updateComplete;
        const root = el.shadowRoot!;
        const result = [getComputedStyle(root.querySelector('[part="content"] th')!).backgroundColor];
        for (const tone of tones) {
          const mark = root.querySelector(`[part="content"] mark[data-lr-highlight-tone="${tone}"]`)!;
          result.push(getComputedStyle(mark).backgroundColor);
        }
        await el.search('Hello');
        const matches = Array.from(root.querySelectorAll<HTMLElement>('[part~="search-match"]'));
        const active = matches.find((match) => match.getAttribute('part')?.includes('search-match-active'))!;
        const inactive = matches.find((match) => !match.getAttribute('part')?.includes('search-match-active'))!;
        result.push(
          getComputedStyle(inactive).backgroundColor,
          getComputedStyle(active).backgroundColor,
          getComputedStyle(active).color,
        );
        return result;
      } finally {
        restore();
        (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
      }
    };

    const expected = (offset: number): string[] => [
      colorFor(offset),
      ...tones.map((_, index) => colorFor(offset + 1 + index)),
      colorFor(offset + 10),
      colorFor(offset + 11),
      colorFor(offset + 12),
    ];

    // Active backgrounds use the native Highlight API; fallback active marks use an outline.
    const activePaint = async (...sets: [string, string][][]): Promise<string> => {
      const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
      try {
        for (const [name, value] of sets.flat()) el.style.setProperty(name, value);
        el.highlights = [{ id: 'active', anchor: { kind: 'text-quote', quote: 'world' } }];
        el.activeHighlightId = 'active';
        await el.updateComplete;
        const registry = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights;
        const activeRange = (): Range | undefined => [...(registry.get('lr-highlight-active') ?? [])]
          .find((range) => el.shadowRoot!.contains(range.startContainer) && range.toString() === 'world');
        await waitUntil(() => activeRange() !== undefined, 'the document owns a painted native active range');
        const target = activeRange()!.startContainer.parentElement!;
        return getComputedStyle(target, '::highlight(lr-highlight-active)').backgroundColor;
      } finally {
        restore();
      }
    };

    it('paints the native active range from its canonical background token', async () => {
      expect(await activePaint(declarations(false, 0))).to.equal(colorFor(9));
    });

    it('ignores the retired active background token', async () => {
      expect(await activePaint(declarations(true, 50))).to.equal(await activePaint());
    });

    it('prefers the canonical active background when both spellings are set', async () => {
      expect(await activePaint(declarations(true, 50), declarations(false, 0))).to.equal(colorFor(9));
    });

    it('paints the table header, every tone and both search states from the canonical names', async () => {
      expect(await paints(declarations(false, 0))).to.deep.equal(expected(0));
    });

    it('ignores the retired spellings while canonical names still paint all states', async () => {
      expect(await paints(declarations(true, 50))).to.deep.equal(await paints());
      expect(await paints(declarations(false, 0))).to.deep.equal(expected(0));
    });

    it('lets the canonical name win when both spellings are set', async () => {
      expect(await paints(declarations(true, 50), declarations(false, 0))).to.deep.equal(expected(0));
    });
  });

  it('resolves a non-accent tone through the carrier and visibly mixes it on pointer hover', async () => {
    // Each tone sets one private carrier that the resting background and the hover/active mixes all
    // read, instead of declaring `background` per tone -- a per-tone background is invisible to the
    // generic mark[data-lr-highlight-tone]:hover rule, which is why the hover used to be a
    // subtree-wide filter. This asserts the toned highlight still paints its own colour.
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.style.setProperty('--lr-docx-viewer-highlight-success-bg', 'rgb(10, 20, 30)');
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' }, tone: 'success' }];
      await el.updateComplete;
      const toned = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="content"] mark[data-lr-highlight-tone="success"]',
      );
      expect(toned !== null).to.equal(true);
      const resting = getComputedStyle(toned!).backgroundColor;
      expect(resting).to.equal('rgb(10, 20, 30)');
      const box = toned!.getBoundingClientRect();
      await resetMouse();
      await sendMouse({
        type: 'move',
        position: [
          Math.round(box.left + box.width / 2),
          Math.round(box.top + box.height / 2),
        ],
      });
      await waitUntil(
        () => getComputedStyle(toned!).backgroundColor !== resting,
        'the fallback highlight mark never entered its rendered hover state',
      );
      expect(getComputedStyle(toned!).backgroundColor).to.not.equal(resting);
    } finally {
      await resetMouse();
      restore();
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('does not activate a highlight when a click misses every painted range', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      let activated = false;
      el.addEventListener('lr-highlight-activate', () => {
        activated = true;
      });
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: -9999, clientY: -9999 }));
      await twoFrames();
      expect(activated).to.be.false;
    } finally {
      restore();
    }
  });

  it('skips offscreen blocks of a large document only while max-height bounds it, and steps in-window search and active highlights in O(1)', async () => {
    const paragraphs = Array.from(
      { length: 75 },
      (_unused, index) => `<p>Section paragraph ${index} mentions needle once.</p>`,
    ).join('');
    const markup = `<h1>Overview</h1>${paragraphs}<h2>Data Table</h2><table><thead><tr><th>Col</th></tr></thead><tbody><tr><td>Cell needle</td></tr></tbody></table>`;
    const { el, restore } = await loadWithMarkup(markup);
    const originalCreateTreeWalker = document.createTreeWalker;
    try {
      const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
      const skips = async (maxHeight: string, fill = false): Promise<boolean> => {
        el.maxHeight = maxHeight;
        el.fill = fill;
        await el.updateComplete;
        return content.hasAttribute('data-large-document');
      };
      expect(await skips('')).to.equal(false);
      expect(await skips('50%')).to.equal(false);
      expect(await skips('20rem', true)).to.equal(false);
      expect(await skips('20rem')).to.equal(true);
      const firstParagraph = content.querySelector<HTMLElement>('p')!;
      const table = content.querySelector<HTMLElement>('table')!;
      const heading = content.querySelector<HTMLElement>('h2')!;
      expect(getComputedStyle(firstParagraph).contentVisibility).to.equal('auto');
      expect(getComputedStyle(table).contentVisibility).to.equal('auto');
      expect(getComputedStyle(heading).contentVisibility).to.equal('visible');

      // Fragment and text-quote anchors reach skipped blocks.
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'data-table' })).to.equal(true);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'Cell needle' })).to.equal(true);

      // Search stepping inside the 200-match window flips active mark parts with zero TreeWalkers.
      expect(await el.search('needle')).to.equal(76);
      let walkerCalls = 0;
      document.createTreeWalker = ((...args: Parameters<typeof document.createTreeWalker>) => {
        walkerCalls++;
        return originalCreateTreeWalker.apply(document, args);
      }) as typeof document.createTreeWalker;
      expect(await el.searchNext()).to.equal(true);
      expect(await el.searchNext()).to.equal(true);
      expect(await el.searchPrevious()).to.equal(true);
      expect(walkerCalls).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('mark[part~="search-match-active"]').length).to.equal(1);

      // Active highlight changes under Custom Highlights avoid re-walking the DOM.
      document.createTreeWalker = originalCreateTreeWalker;
      el.clearSearch();
      el.activeHighlightId = 'none-yet';
      await el.updateComplete;
      el.highlights = [
        { id: 'h1', anchor: { kind: 'text-quote', quote: 'Section paragraph 0' } },
        { id: 'h2', anchor: { kind: 'text-quote', quote: 'Section paragraph 1' } },
      ];
      await el.updateComplete;
      if (supportsCustomHighlights()) {
        walkerCalls = 0;
        document.createTreeWalker = ((...args: Parameters<typeof document.createTreeWalker>) => {
          walkerCalls++;
          return originalCreateTreeWalker.apply(document, args);
        }) as typeof document.createTreeWalker;
        el.activeHighlightId = 'h1';
        await el.updateComplete;
        expect(activeHighlightPainted(el)).to.equal(true);
        el.activeHighlightId = 'h2';
        await el.updateComplete;
        expect(activeHighlightPainted(el)).to.equal(true);
        el.activeHighlightId = null;
        await el.updateComplete;
        expect(activeHighlightPainted(el)).to.equal(false);
        expect(walkerCalls).to.equal(0);
      }
    } finally {
      document.createTreeWalker = originalCreateTreeWalker;
      restore();
    }
  });
});
