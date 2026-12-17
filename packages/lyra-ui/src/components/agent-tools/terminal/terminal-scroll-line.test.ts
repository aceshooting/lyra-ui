import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-terminal.js';
import type { LyraTerminal } from '../../lr-terminal.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { settleClipboard, settleVirtualList } from '../../../../test/terminal-fixtures.js';

/** Reference oracle mirroring the *original* `highlightForLine()` implementation exactly (first
 *  match in array order wins any overlap) -- kept independent of the production code under test
 *  so the regression tests below actually prove the optimized `resolvedHighlightLines()` still
 *  computes the same per-line winner, not merely that it agrees with itself. */
function bruteForceHighlightForLine(
  highlights: LyraHighlight[],
  lineNumber: number,
): LyraHighlight | undefined {
  return highlights.find(
    (h) =>
      h.anchor.kind === 'line-range' &&
      lineNumber >= h.anchor.start &&
      lineNumber <= (h.anchor.end ?? h.anchor.start),
  );
}

function sinkElement(politeness: 'polite' | 'assertive'): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
}

describe('lr-terminal: line, scroll', () => {
  it('keeps array-order highlight priority for overlapping ranges even when start order disagrees', async () => {
    // Regression guard for the resolvedHighlightLines() perf rewrite: a naive "sort by start"
    // implementation of the same optimization would pick the wider/earlier-starting highlight as
    // the winner on the overlap -- but the original `.find()`-based behavior always prefers
    // whichever highlight is first in `this.highlights` array order, regardless of start value.
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write(Array.from({ length: 10 }, (_, i) => `line ${i + 1}`).join('\n'));
    el.highlights = [
      { id: 'narrow-later-start', anchor: { kind: 'line-range', start: 3, end: 6 }, tone: 'danger' },
      { id: 'wide-earlier-start', anchor: { kind: 'line-range', start: 1, end: 10 }, tone: 'warning' },
    ];
    await el.updateComplete;

    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const toneOf = (n: number) =>
      list.shadowRoot!.querySelector(`[data-line-number="${n}"]`)!.getAttribute('data-highlight-tone');
    for (const n of [3, 4, 5, 6]) expect(toneOf(n), `line ${n}`).to.equal('danger');
    for (const n of [1, 2, 7, 8, 9, 10]) expect(toneOf(n), `line ${n}`).to.equal('warning');

    const owners = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[role="button"]')];
    expect(owners.map((line) => line.getAttribute('data-line-number'))).to.deep.equal(['1', '3']);
  });

  it('matches the brute-force per-line highlight owner at scale (many lines, many overlapping highlights)', async () => {
    // Exercises resolvedHighlightLines() -- the O(lines + highlights) replacement for the old
    // O(lines * highlights) per-render scan -- at a scale where a subtle clamping/priority bug in
    // the rewrite would plausibly show up but a handful of hand-picked lines would not.
    const el = (await fixture(html`<lr-terminal max-scrollback="3000"></lr-terminal>`)) as LyraTerminal;
    const lineCount = 3000;
    el.write(Array.from({ length: lineCount }, (_, i) => `line ${i + 1}`).join('\n'));
    await el.updateComplete;

    // Deterministic, purposely NOT sorted by start -- array index and start position disagree for
    // most of these, the same condition the priority test above targets, just at scale.
    const highlights: LyraHighlight[] = Array.from({ length: 400 }, (_, i) => {
      const start = ((i * 37) % lineCount) + 1;
      const span = (i % 11) + 1; // 1..11 lines
      const end = Math.min(lineCount, start + span - 1);
      return {
        id: `h${i}`,
        anchor: { kind: 'line-range' as const, start, end },
        tone: (['accent', 'success', 'warning', 'danger', 'neutral'] as const)[i % 5],
      };
    });
    el.highlights = highlights;
    await el.updateComplete;

    const priv = el as unknown as {
      resolvedHighlightLines(): {
        perLine: Map<number, LyraHighlight>;
        owners: Map<LyraHighlight, number>;
      };
      lines: { number: number }[];
    };
    const { perLine, owners } = priv.resolvedHighlightLines();
    const expectedOwners = new Map<LyraHighlight, number>();

    for (const line of priv.lines) {
      const expected = bruteForceHighlightForLine(highlights, line.number);
      if (expected && !expectedOwners.has(expected)) expectedOwners.set(expected, line.number);
      expect(perLine.get(line.number)?.id, `perLine at line ${line.number}`).to.equal(expected?.id);
    }

    const ownerById = new Map([...owners].map(([highlight, line]) => [highlight.id, line]));
    for (const h of highlights) {
      expect(ownerById.get(h.id), `owner line of ${h.id}`).to.equal(expectedOwners.get(h));
    }
  });

  it('renders per-line match/active-match state via O(1) lookups, combined with highlight tone, correctly across every rendered line', async () => {
    // Exercises renderLine()'s precomputed Set<lineNumber> and single active-match line number,
    // instead of a per-row this.searchMatches.some() scan, together with the highlight map. It
    // checks every one of 12 lines against an independently
    // reasoned expectation. Search state is poked directly (bypassing search()/searchNext(),
    // which themselves scroll the view via activeItemId and would otherwise make which lines are
    // actually mounted depend on virtual-list's own scroll-into-view timing) so this test stays
    // about renderLine()'s lookup wiring, not virtualization/scrolling.
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    const lineCount = 12;
    el.write(Array.from({ length: lineCount }, (_, i) => `line ${i + 1}`).join('\n'));
    await el.updateComplete;

    el.highlights = [
      { id: 'first', anchor: { kind: 'line-range', start: 3, end: 6 }, tone: 'danger' },
      { id: 'second', anchor: { kind: 'line-range', start: 5, end: 8 }, tone: 'warning' },
    ];
    const matchedLines = [2, 5, 9, 12];
    const priv = el as unknown as {
      searchQuery: string;
      searchMatches: { lineNumber: number }[];
      searchActiveIndex: number;
      requestUpdate(): void;
    };
    priv.searchQuery = 'needle';
    priv.searchMatches = matchedLines.map((lineNumber) => ({ lineNumber }));
    priv.searchActiveIndex = 2; // active match is line 9
    priv.requestUpdate();
    await el.updateComplete;

    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    for (let n = 1; n <= lineCount; n++) {
      const row = list.shadowRoot!.querySelector(`[data-line-number="${n}"]`) as HTMLElement;
      // A derived primitive, never the node itself: handing chai a live DOM node as
      // actual/expected hangs the whole file in the runner's message serialization.
      expect(row != null, `line ${n} rendered`).to.equal(true);

      const expectedMatch = !matchedLines.includes(n) ? null : n === 9 ? 'active' : '';
      expect(row.getAttribute('data-match'), `line ${n} data-match`).to.equal(expectedMatch);

      // Array-order priority: 'first' (danger) wins lines 5-6 over 'second' (warning), which
      // matches only lines 7-8.
      const expectedTone = n >= 3 && n <= 6 ? 'danger' : n >= 7 && n <= 8 ? 'warning' : null;
      expect(row.getAttribute('data-highlight-tone'), `line ${n} tone`).to.equal(expectedTone);
    }
  });

  it('retints an accent-tone highlighted line via --lr-terminal-highlight-accent-bg, decoupled from the shared --lr-color-brand-quiet token used by the toolbar-button hover state', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 2, end: 2 }, tone: 'accent' }];
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = list.shadowRoot!.querySelector('[data-line-number="2"]') as HTMLElement;
    const defaultBg = getComputedStyle(line).backgroundColor;

    el.style.setProperty('--lr-terminal-highlight-accent-bg', 'rgb(9, 8, 7)');
    await el.updateComplete;
    expect(getComputedStyle(line).backgroundColor).to.equal('rgb(9, 8, 7)');

    // Retinting the highlight doesn't retint the toolbar-button hover token they used to share.
    el.style.setProperty('--lr-color-brand-quiet', 'rgb(1, 2, 3)');
    await el.updateComplete;
    expect(getComputedStyle(line).backgroundColor).to.equal('rgb(9, 8, 7)');

    el.style.removeProperty('--lr-terminal-highlight-accent-bg');
    el.style.removeProperty('--lr-color-brand-quiet');
    await el.updateComplete;
    expect(getComputedStyle(line).backgroundColor).to.equal(defaultBg);
  });

  it('scrollToAnchor resolves a highlight id and a line-range anchor', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 3 } }];
    await el.updateComplete;
    expect(await el.scrollToAnchor('h1')).to.be.true;
    expect(await el.scrollToAnchor({ kind: 'line-range', start: 99 })).to.be.false;
  });

  it('scrollToAnchor disengages follow without echoing a user-only follow event', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb');
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-follow-change', () => (fired = true));
    expect(await el.scrollToAnchor({ kind: 'line-range', start: 1 })).to.be.true;
    await el.updateComplete;
    expect(el.follow).to.be.false;
    expect(fired).to.be.false;
  });

  it('announce-output routes appended text into the shared light-DOM sink, not the shadow region', async () => {
    const el = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    el.write('build started');
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite').length > 0, 'announcement reached the sink');
    expect(sinkTexts('polite')).to.deep.equal(['build started']);
    const region = el.shadowRoot!.querySelector('[part="announcer"]')!;
    // The retained part is a styling/inspection mirror only -- it must not be a second live region,
    // or a browser that *does* announce shadow live regions reads every chunk twice.
    expect(region.getAttribute('role')).to.equal(null);
    expect(region.getAttribute('aria-live')).to.equal(null);
    expect(region.getAttribute('aria-hidden')).to.equal('true');
    expect(region.textContent).to.equal('build started');
  });

  it('announces a repeated identical chunk twice instead of silently rewriting one text node', async () => {
    const el = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    el.write('same line');
    await waitUntil(() => sinkTexts('polite').length === 1, 'first chunk announced');
    el.write('same line');
    await waitUntil(() => sinkTexts('polite').length === 2, 'second chunk announced');
    expect(sinkTexts('polite')).to.deep.equal(['same line', 'same line']);
  });

  it('ref-counts the shared sink away once the last terminal disconnects', async () => {
    const first = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    const second = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    expect(sinkElement('polite') !== null, 'a connected terminal holds the sink').to.be.true;
    first.remove();
    expect(sinkElement('polite') !== null, 'a still-connected terminal keeps it mounted').to.be.true;
    second.remove();
    expect(sinkElement('polite') === null, 'the last disconnect unmounts it').to.be.true;
  });

  it('does not populate the announcer region when announce-output is left off (default)', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('quiet output');
    await el.updateComplete;
    // wait-reason: asserting nothing is announced; the announcer throttle is a real timer
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(el.shadowRoot!.querySelector('[part="announcer"]')!.textContent).to.equal('');
  });

  it('clears transient copied and pending announcement state across disconnect/reconnect', async () => {
    const el = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    el.write('pending');
    (el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
    el.remove();
    document.body.append(el);
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).textContent!.trim()).to.equal(
      'Copy',
    );
    // wait-reason: asserting nothing is announced; the announcer throttle is a real timer
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(el.shadowRoot!.querySelector('[part="announcer"]')!.textContent).to.equal('');
  });

  it('schedules and cancels queued announcements with the adopted document window', async () => {
    const el = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const ownerWindow = iframe.contentWindow!;
    const originalSetTimeout = ownerWindow.setTimeout;
    const originalClearTimeout = ownerWindow.clearTimeout;
    const callbacks = new Map<number, () => void>();
    const clears: number[] = [];
    ownerWindow.setTimeout = ((handler: TimerHandler) => {
      if (typeof handler === 'function') callbacks.set(71, () => handler());
      return 71;
    }) as typeof ownerWindow.setTimeout;
    ownerWindow.clearTimeout = ((handle?: number) => {
      if (handle !== undefined) {
        clears.push(handle);
        callbacks.delete(handle);
      }
    }) as typeof ownerWindow.clearTimeout;

    try {
      iframe.contentDocument!.body.append(el);
      (el as unknown as { announcer: { announce(text: string): void } }).announcer.announce('frame output');
      expect(callbacks.has(71), 'the adopted window must schedule the announcement').to.be.true;

      el.remove();
      expect(clears).to.include(71);
      expect(callbacks.size).to.equal(0);
    } finally {
      el.remove();
      ownerWindow.setTimeout = originalSetTimeout;
      ownerWindow.clearTimeout = originalClearTimeout;
      iframe.remove();
    }
  });

  it('uses the adopted realm for clipboard, copy timing, downloads, and selection fallback', async () => {
    const el = (await fixture(html`<lr-terminal downloadable></lr-terminal>`)) as LyraTerminal;
    el.write('frame output');
    await el.updateComplete;
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const ownerDocument = iframe.contentDocument!;
    const ownerWindow = iframe.contentWindow!;
    const originalClipboard = Object.getOwnPropertyDescriptor(ownerWindow.navigator, 'clipboard');
    const originalSetTimeout = ownerWindow.setTimeout;
    const originalClearTimeout = ownerWindow.clearTimeout;
    const originalCreateObjectURL = ownerWindow.URL.createObjectURL;
    const originalRevokeObjectURL = ownerWindow.URL.revokeObjectURL;
    const originalAnchorClick = ownerWindow.HTMLAnchorElement.prototype.click;
    const originalGetSelection = ownerWindow.getSelection;
    const clipboardWrites: string[] = [];
    const timers = new Map<number, { callback: () => void; delay: number }>();
    const clears: number[] = [];
    const blobs: Blob[] = [];
    const revoked: string[] = [];
    let nextHandle = 100;
    let clickedAnchorDocument: Document | undefined;

    Object.defineProperty(ownerWindow.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => { clipboardWrites.push(text); return Promise.resolve(); } },
    });
    ownerWindow.setTimeout = ((handler: TimerHandler, delay?: number) => {
      const handle = ++nextHandle;
      if (typeof handler === 'function') timers.set(handle, { callback: () => handler(), delay: delay ?? 0 });
      return handle;
    }) as typeof ownerWindow.setTimeout;
    ownerWindow.clearTimeout = ((handle?: number) => {
      if (handle !== undefined) {
        clears.push(handle);
        timers.delete(handle);
      }
    }) as typeof ownerWindow.clearTimeout;
    ownerWindow.URL.createObjectURL = ((blob: Blob) => {
      blobs.push(blob);
      return 'blob:frame-terminal';
    }) as typeof ownerWindow.URL.createObjectURL;
    ownerWindow.URL.revokeObjectURL = ((url: string) => revoked.push(url)) as typeof ownerWindow.URL.revokeObjectURL;
    ownerWindow.HTMLAnchorElement.prototype.click = function () {
      clickedAnchorDocument = this.ownerDocument;
    };

    try {
      ownerDocument.body.append(el);
      await el.updateComplete;

      (el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
      await settleClipboard(el);
      expect(clipboardWrites).to.deep.equal(['frame output']);
      const copyTimer = [...timers].find(([, timer]) => timer.delay === 1500)?.[0];
      expect(copyTimer).to.be.a('number');

      (el.shadowRoot!.querySelector('[part="download-button"]') as HTMLButtonElement).click();
      expect(blobs.length).to.equal(1);
      expect(blobs[0] instanceof ownerWindow.Blob).to.be.true;
      expect(clickedAnchorDocument === ownerDocument).to.be.true;
      const revokeTimer = [...timers].reverse().find(([, timer]) => timer.delay === 5000)?.[0];
      expect(revokeTimer).to.be.a('number');
      timers.get(revokeTimer!)!.callback();
      expect(revoked).to.deep.equal(['blob:frame-terminal']);

      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      const line = list.shadowRoot!.querySelector('[data-line-number="1"]') as HTMLElement;
      const range = ownerDocument.createRange();
      range.selectNodeContents(line);
      const selection = {
        isCollapsed: false,
        anchorNode: line,
        focusNode: line,
        getRangeAt: () => range,
      } as unknown as Selection;
      ownerWindow.getSelection = () => selection;
      (list.shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection = () => null;
      (el.shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection = () => null;
      let anchor: unknown;
      el.addEventListener('lr-text-select', (event) => {
        anchor = (event as CustomEvent<{ anchor: unknown }>).detail.anchor;
      }, { once: true });
      el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(
        new ownerWindow.PointerEvent('pointerup', { bubbles: true }),
      );
      expect(anchor).to.deep.equal({ kind: 'line-range', start: 1, end: 1 });

      el.remove();
      expect(clears).to.include(copyTimer);
    } finally {
      el.remove();
      if (originalClipboard) Object.defineProperty(ownerWindow.navigator, 'clipboard', originalClipboard);
      else Reflect.deleteProperty(ownerWindow.navigator, 'clipboard');
      ownerWindow.setTimeout = originalSetTimeout;
      ownerWindow.clearTimeout = originalClearTimeout;
      ownerWindow.URL.createObjectURL = originalCreateObjectURL;
      ownerWindow.URL.revokeObjectURL = originalRevokeObjectURL;
      ownerWindow.HTMLAnchorElement.prototype.click = originalAnchorClick;
      ownerWindow.getSelection = originalGetSelection;
      iframe.remove();
    }
  });

  it('trims immediately when maxScrollback is lowered after output already exists', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('one\ntwo\nthree');
    el.maxScrollback = 2;
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('two\nthree');
  });

  it('emits lr-text-select with a resolved line-range anchor when a selection lands inside two mounted lines', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('first\nsecond\nthird');
    await el.updateComplete;
    // Rendered lines live inside <lr-virtual-list>'s own shadow root -- see the equivalent note
    // in the highlight-activate test above.
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const lines = [...list.shadowRoot!.querySelectorAll('[data-line-number]')];
    // Lit inserts a static per-expression marker comment before the dynamic text node it commits
    // (visible via `<span><!--?lit$...--> the actual text</span>`), so the real Text node is not
    // reliably `firstChild` -- find it directly instead of assuming a fixed sibling position.
    const textNodeOf = (line: Element): Node =>
      [...line.querySelector('span')!.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!;
    // WebKit does not expose ShadowRoot.getSelection(), so use a deterministic selection-shaped
    // value here and leave native cross-shadow selection support to the component's fail-closed path.
    const range = document.createRange();
    range.setStart(textNodeOf(lines[0]!), 0);
    range.setEnd(textNodeOf(lines[1]!), 3);
    const sourceRect = new DOMRect(1, 2, 3, 4);
    Object.defineProperty(range, 'getClientRects', {
      configurable: true,
      value: () => [sourceRect],
    });
    const selection = {
      isCollapsed: false,
      anchorNode: textNodeOf(lines[0]!),
      focusNode: textNodeOf(lines[1]!),
      getRangeAt: () => range,
    } as unknown as Selection;
    (list.shadowRoot as unknown as { getSelection: () => Selection }).getSelection = () => selection;
    el.addEventListener('lr-text-select', (rawEvent) => {
      const detail = (rawEvent as CustomEvent<{
        text: string;
        rects: readonly { x: number }[];
      }>).detail;
      try {
        (detail as { text: string }).text = 'mutated';
      } catch {
        // Frozen event snapshots reject listener mutation in strict mode.
      }
      try {
        (detail.rects as { x: number }[]).push({ x: 99 });
      } catch {
        // Frozen collection snapshots reject listener mutation in strict mode.
      }
      try {
        (detail.rects[0] as { x: number }).x = 99;
      } catch {
        // Frozen geometry snapshots reject listener mutation in strict mode.
      }
    }, { once: true });
    const listener = oneEvent(el, 'lr-text-select');
    el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    const event = (await listener) as CustomEvent<{
      text: string;
      anchor: { kind: string; start: number; end: number } | null;
      rects: readonly { x: number; y: number; width: number; height: number }[];
    }>;
    expect(event.detail.text).to.be.a('string').and.not.equal('');
    expect(event.detail.anchor).to.deep.equal({ kind: 'line-range', start: 1, end: 2 });
    expect(event.detail.rects).to.have.lengthOf(1);
    expect(event.detail.rects[0]).not.to.equal(sourceRect);
    expect(event.detail.rects[0]).to.include({ x: 1, y: 2, width: 3, height: 4 });
    expect(Object.isFrozen(event.detail)).to.be.true;
    expect(Object.isFrozen(event.detail.anchor)).to.be.true;
    expect(Object.isFrozen(event.detail.rects)).to.be.true;
    expect(Object.isFrozen(event.detail.rects[0])).to.be.true;
  });

  it('does not emit lr-text-select when nothing is selected (collapsed selection)', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('only line');
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-text-select', () => (fired = true));
    el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    // wait-reason: asserting no lr-text-select fires; drain one macrotask
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fired).to.be.false;
  });

  it('contains a platform selection that reports content but exposes no readable range', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    el.write('selected output');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const fakeSelection = {
      isCollapsed: false,
      getRangeAt: () => { throw new Error('range unavailable'); },
    } as unknown as Selection;
    (list.shadowRoot as unknown as { getSelection: () => Selection }).getSelection = () => fakeSelection;
    let selections = 0;
    el.addEventListener('lr-text-select', () => selections++);

    el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true }),
    );

    expect(selections).to.equal(0);
  });

  it('honors a .strings override for terminalLabel', async () => {
    const el = (await fixture(
      html`<lr-terminal .strings=${{ terminalLabel: 'Console de sortie' }}></lr-terminal>`,
    )) as LyraTerminal;
    expect(el.shadowRoot!.querySelector('[part="viewport"]')!.getAttribute('aria-label')).to.equal(
      'Console de sortie',
    );
  });

  it('is accessible with content, copy/download buttons, and a highlight set', async () => {
    const el = (await fixture(
      html`<lr-terminal downloadable></lr-terminal>`,
    )) as LyraTerminal;
    el.write('line one\nline two');
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 1 } }];
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('scrollToBottom() sets the virtual-list scroll target to the last buffered line even while follow is off', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.follow = false; // keep write() itself from moving the scroll target
    el.write('a\nb\nc');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { activeItemId: unknown };
    expect(list.activeItemId).to.equal('');
    el.scrollToBottom();
    await el.updateComplete;
    expect(list.activeItemId).to.equal(3);
  });

  it('a direct follow = true scrolls to the latest line, with no new output and no echo', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    await settleVirtualList(el);
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
    expect(list.activeItemId).to.equal(3);
    // The reader scrolls away with no new output: the scroll target already is the newest line, so
    // re-engaging follow cannot rely on an activeItemId change and must scroll explicitly.
    const released = oneEvent(el, 'lr-follow-change');
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 0 }, bubbles: true, composed: true }));
    await released;
    await el.updateComplete;
    const scrolls: Array<[number, unknown]> = [];
    const original = list.scrollToIndex.bind(list);
    list.scrollToIndex = (index, options) => { scrolls.push([index, options?.align]); original(index, options); };
    let echoed = false;
    el.addEventListener('lr-follow-change', () => { echoed = true; });
    el.follow = true;
    await el.updateComplete;
    await waitUntil(() => scrolls.length > 0, 'a direct follow = true must scroll to the latest line');
    expect(scrolls).to.deep.equal([[2, 'end']]);
    expect(echoed).to.be.false;
  });

  it('a direct follow = true after silent output targets the newest line', async () => {
    const el = (await fixture(html`<lr-terminal follow="false"></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { activeItemId: unknown };
    expect(list.activeItemId).to.equal('');
    el.follow = true;
    await el.updateComplete;
    expect(list.activeItemId).to.equal(3);
  });

  it('scrollToBottom() on an empty buffer clears the scroll target instead of throwing', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.scrollToBottom();
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { activeItemId: unknown };
    expect(list.activeItemId).to.equal('');
  });

  it('the "jump to latest" button re-engages follow, scrolls to the last line, and emits lr-follow-change', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { activeItemId: unknown };
    const released = oneEvent(el, 'lr-follow-change');
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', {
      detail: { start: 0, end: 0 },
      bubbles: true,
      composed: true,
    }));
    expect((await released as CustomEvent<{ following: boolean }>).detail.following).to.be.false;
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="jump-to-latest"]') as HTMLButtonElement;
    expect((button) != null).to.equal(true);
    const listener = oneEvent(el, 'lr-follow-change');
    button.click();
    const event = (await listener) as CustomEvent<{ following: boolean }>;
    expect(event.detail.following).to.be.true;
    expect(el.follow).to.be.true;
    expect(list.activeItemId).to.equal(3);
  });
});
