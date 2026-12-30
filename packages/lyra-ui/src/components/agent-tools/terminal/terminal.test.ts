import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import { LyraTerminal } from '../../lr-terminal.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { settleVirtualList } from '../../../../test/terminal-fixtures.js';

function recordVirtualListOffsetRebuilds(list: LyraVirtualList): {
  count: () => number;
  updates: () => string[][];
  restore: () => void;
} {
  const seam = list as unknown as { recomputeOffsets: () => void };
  const updateSeam = list as unknown as { willUpdate: (changed: Map<PropertyKey, unknown>) => void };
  const original = seam.recomputeOffsets;
  const originalWillUpdate = updateSeam.willUpdate;
  let count = 0;
  const updates: string[][] = [];
  seam.recomputeOffsets = () => {
    count += 1;
    original.call(list);
  };
  updateSeam.willUpdate = (changed) => {
    updates.push([...changed.keys()].map(String));
    originalWillUpdate.call(list, changed);
  };
  return {
    count: () => count,
    updates: () => updates,
    restore: () => {
      seam.recomputeOffsets = original;
      updateSeam.willUpdate = originalWillUpdate;
    },
  };
}

describe('lr-terminal', () => {
  it('defaults to follow=true, withoutWrap=false, withoutCopy=false, maxScrollback=5000', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    expect(el.follow).to.be.true;
    expect(el.withoutWrap).to.be.false;
    expect(el.withoutCopy).to.be.false;
    expect(el.maxScrollback).to.equal(5000);
  });

  it('accepts follow="false", without-wrap, and without-copy as plain-HTML attributes', async () => {
    const el = (await fixture(
      html`<lr-terminal follow="false" without-wrap without-copy></lr-terminal>`,
    )) as LyraTerminal;
    expect(el.follow).to.be.false;
    expect(el.withoutWrap).to.be.true;
    expect(el.withoutCopy).to.be.true;
    expect(el.hasAttribute('follow')).to.be.false;
    expect(el.hasAttribute('without-wrap')).to.be.true;
    expect(el.hasAttribute('without-copy')).to.be.true;
  });

  it('renders content as plain lines and getPlainText() returns the SGR-stripped text', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.content = 'line one\n\x1b[31mline two\x1b[0m';
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('line one\nline two');
  });

  it('reads pending output in a scoped registry before the first render', function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({ 'lr-terminal': LyraTerminal });
    const el = scope.createElement('lr-terminal') as LyraTerminal;
    el.maxScrollback = 2;
    el.content = 'old\n\x1b[31mprogress\x1b[0m\rOK\x1b[K\nab\tX\bY';
    expect(el.getPlainText()).to.equal('OK\nab      Y');
    el.write('!');
    expect(el.getPlainText()).to.equal('OK\nab      Y!');
  });

  it('reads pending output without constructing another terminal or replacing streamed text', () => {
    let instances = 0;
    class OutputTerminal extends LyraTerminal {
      constructor() {
        super();
        instances += 1;
      }
    }
    customElements.define('test-output-terminal', OutputTerminal);
    const el = new OutputTerminal();
    el.replace('original');
    el.write(' + streamed');
    el.content = 'pending\r\x1b[2Knext';
    expect(el.getPlainText()).to.equal('next');
    el.content = 'original';
    expect(el.getPlainText()).to.equal('original + streamed');
    expect(instances).to.equal(1);
  });

  it('write() appends without resetting scrollback, unlike reassigning content', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.content = 'first\n';
    await el.updateComplete;
    el.write('second');
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('first\nsecond');
    el.content = 'reset';
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('reset');
  });

  it('a burst of writes snapshots the line list once per render, not once per write', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    const priv = el as unknown as { lines: unknown[]; linesSnapshot: unknown[] | null };
    await el.updateComplete;
    el.write('a\n');
    expect(priv.linesSnapshot).to.equal(null);
    el.write('b\n');
    el.write('c');
    expect(priv.linesSnapshot).to.equal(null);
    await el.updateComplete;
    const snapshot = priv.linesSnapshot;
    expect(snapshot).to.not.equal(null);
    expect(priv.lines).to.equal(snapshot);
    expect(snapshot!.length).to.equal(3);
  });

  it('keeps terminal virtual-list key and item callbacks stable', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal without-wrap></lr-terminal>`);
    el.write(Array.from({ length: 300 }, (_, index) => `line ${index}`).join('\n'));
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
    await list.updateComplete;
    const keyFunction = list.keyFunction;
    const renderItem = list.renderItem;

    el.withoutCopy = true;
    await el.updateComplete;
    await list.updateComplete;

    expect(list.keyFunction).to.equal(keyFunction);
    expect(list.renderItem).to.equal(renderItem);
  });

  it('avoids terminal virtual-list offset rebuilds for unrelated parent updates while new lines reconcile', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal without-wrap></lr-terminal>`);
    el.write(Array.from({ length: 300 }, (_, index) => `line ${index}`).join('\n'));
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
    await list.updateComplete;
    await settleVirtualList(el);
    const items = list.source;
    const rebuilds = recordVirtualListOffsetRebuilds(list);
    try {
      el.withoutCopy = true;
      await el.updateComplete;
      await list.updateComplete;
      expect(rebuilds.count(), JSON.stringify(rebuilds.updates())).to.equal(0);
      expect(list.source).to.equal(items);

      el.write('\nnew terminal line');
      await el.updateComplete;
      await list.updateComplete;
      expect(rebuilds.count()).to.equal(1);
      expect(list.source).to.not.equal(items);
    } finally {
      rebuilds.restore();
    }
  });

  it('commits same-turn replace/write/clear operations in call order', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    el.content = 'base';
    el.write(' + streamed');
    expect(el.getPlainText()).to.equal('base + streamed');

    el.content = 'must not resurrect';
    el.clear();
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('');

    el.replace('synchronous replacement');
    expect(el.getPlainText()).to.equal('synchronous replacement');
  });

  it('\\r moves the write cursor to line start so following text overwrites (progress bar)', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('50%\rdone!');
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('done!');
  });

  it('applies CSI K progress erasure across split writes without stale text', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('Downloading 100%');
    el.write('\r\x1b[');
    el.write('KDone');
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('Done');
  });

  it('erases from the cursor, through the cursor, or the whole line for CSI 0K/1K/2K', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('abcdefgh\rabc\x1b[0K');
    expect(el.getPlainText()).to.equal('abc');
    el.replace('abcdefgh\rabc\x1b[1K');
    expect(el.getPlainText()).to.equal('    efgh');
    el.replace('abcdefgh\rabc\x1b[2K');
    expect(el.getPlainText()).to.equal('');
    el.write('Z');
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('   Z');
  });

  it('\\b steps back one cell and \\t advances to 8-column stops', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('abc\bX');
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('abX');
    const tabEl = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    tabEl.write('ab\tX');
    await tabEl.updateComplete;
    expect(tabEl.getPlainText()).to.equal('ab      X');
  });

  it('trims scrollback to maxScrollback, keeping absolute (1-based) line numbers', async () => {
    const el = (await fixture(html`<lr-terminal max-scrollback="3"></lr-terminal>`)) as LyraTerminal;
    el.write('l1\nl2\nl3\nl4\nl5');
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('l3\nl4\nl5');
    const found = await el.scrollToAnchor({ kind: 'line-range', start: 1 });
    expect(found).to.be.false; // trimmed line -- no longer resolvable
    const stillThere = await el.scrollToAnchor({ kind: 'line-range', start: 4 });
    expect(stillThere).to.be.true;
  });

  it('normalizes an invalid max-scrollback (negative, NaN, or fractional) instead of trusting it directly', async () => {
    const negative = (await fixture(html`<lr-terminal max-scrollback="-5"></lr-terminal>`)) as LyraTerminal;
    negative.write('l1\nl2\nl3');
    await negative.updateComplete;
    // A negative limit still keeps at least the most-recently-appended line (the same 1-line
    // floor the pre-existing ad hoc guard already enforced) rather than trimming everything away.
    expect(negative.getPlainText()).to.equal('l3');

    const fractional = (await fixture(html`<lr-terminal max-scrollback="3.9"></lr-terminal>`)) as LyraTerminal;
    fractional.write('l1\nl2\nl3\nl4\nl5');
    await fractional.updateComplete;
    expect(fractional.getPlainText()).to.equal('l3\nl4\nl5');

    const nan = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    nan.maxScrollback = NaN;
    nan.write('l1\nl2\nl3\nl4\nl5\nl6');
    await nan.updateComplete;
    // NaN falls back to the 5000-line default, not to a 1-line floor.
    expect(nan.getPlainText()).to.equal('l1\nl2\nl3\nl4\nl5\nl6');
  });

  it('bounds newline-free cells, retained cells, newline bursts, and huge finite scrollback', async () => {
    const single = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    single.write('x'.repeat(25_000));
    expect(single.getPlainText()).to.have.length(20_000);

    const retained = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    retained.maxScrollback = Number.MAX_VALUE;
    retained.write(`${'x'.repeat(20_001)}\n`.repeat(11));
    const retainedLines = retained.getPlainText().split('\n');
    expect(retainedLines).to.have.length(12);
    expect(retainedLines.reduce((count, line) => count + line.length, 0)).to.equal(220_000);

    const burst = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    burst.maxScrollback = Number.MAX_VALUE;
    burst.write('\n'.repeat(10_050));
    expect(burst.getPlainText().split('\n')).to.have.length(10_000);
  });

  it('clear() resets scrollback and parser state', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('\x1b[31msome text');
    await el.updateComplete;
    el.clear();
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('');
    el.write('fresh');
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('fresh');
  });

  it('recovers visible streamed output after an overlong unterminated OSC sequence', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    el.write(`\x1b]0;${'x'.repeat(5_000)}`);
    el.write('\x1b[31mrecovered');
    await el.updateComplete;
    expect(el.getPlainText()).to.equal('recovered');
  });

  it('copy button emits lr-copy with the SGR-stripped plain text', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    try {
      const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
      el.write('\x1b[31mred\x1b[0m plain');
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      const listener = oneEvent(el, 'lr-copy');
      button.click();
      const event = (await listener) as CustomEvent<{ ok: true; text: string }>;
      expect(event.detail).to.deep.equal({ ok: true, text: 'red plain' });
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('download button emits lr-download-request with the configured filename', async () => {
    const el = (await fixture(
      html`<lr-terminal downloadable filename="out.log"></lr-terminal>`,
    )) as LyraTerminal;
    el.write('hi');
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="download-button"]') as HTMLButtonElement;
    const listener = oneEvent(el, 'lr-download-request');
    button.click();
    const event = (await listener) as CustomEvent<{ filename: string }>;
    expect(event.detail.filename).to.equal('out.log');
  });

  it('retires a download if the listener disconnects the terminal, even when it reattaches it', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div><lr-terminal downloadable content="retained output"></lr-terminal></div>
    `);
    const terminal = wrapper.querySelector('lr-terminal')!;
    const button = terminal.shadowRoot!.querySelector<HTMLButtonElement>('[part="download-button"]')!;
    const OriginalBlob = window.Blob;
    const createObjectURL = URL.createObjectURL;
    const anchorClick = HTMLAnchorElement.prototype.click;
    const downloads: string[] = [];
    let blobCount = 0;
    window.Blob = class extends OriginalBlob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        super(parts, options);
        blobCount++;
      }
    };
    URL.createObjectURL = () => 'blob:terminal-test';
    HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
    try {
      terminal.addEventListener('lr-download-request', () => terminal.remove(), { once: true });
      button.click();
      expect(blobCount).to.equal(0);
      expect(downloads).to.deep.equal([]);

      wrapper.append(terminal);
      terminal.addEventListener('lr-download-request', () => {
        terminal.remove();
        wrapper.append(terminal);
      }, { once: true });
      button.click();
      expect(blobCount).to.equal(0);
      expect(downloads).to.deep.equal([]);

      button.click();
      expect(blobCount).to.equal(1);
      expect(downloads).to.deep.equal(['terminal.log']);
    } finally {
      window.Blob = OriginalBlob;
      URL.createObjectURL = createObjectURL;
      HTMLAnchorElement.prototype.click = anchorClick;
    }
  });

  it('lets a download listener reenter the button without opening a second request or download', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal downloadable filename="report.log"></lr-terminal>`);
    el.write('Task completed');
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="download-button"]')!;
    const createObjectURL = URL.createObjectURL;
    const anchorClick = HTMLAnchorElement.prototype.click;
    const blobs: Blob[] = [];
    const downloads: string[] = [];
    URL.createObjectURL = blob => { if (blob instanceof Blob) blobs.push(blob); return 'blob:terminal-request'; };
    HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
    let requests = 0;
    try {
      el.addEventListener('lr-download-request', () => {
        requests++;
        if (requests !== 1) return;
        // Use event dispatch because the platform suppresses a nested HTMLElement.click().
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      });
      button.click();
      expect(requests).to.equal(1);
      expect(downloads).to.deep.equal(['report.log']);
      expect(blobs.length).to.equal(1);
      expect(await blobs[0]!.text()).to.equal('Task completed');
    } finally {
      URL.createObjectURL = createObjectURL;
      HTMLAnchorElement.prototype.click = anchorClick;
    }
  });

  it('lr-download-request is cancelable; preventDefault() suppresses the built-in Blob download', async () => {
    const el = (await fixture(
      html`<lr-terminal downloadable filename="out.log"></lr-terminal>`,
    )) as LyraTerminal;
    el.write('hi');
    await el.updateComplete;
    const original = URL.createObjectURL;
    let createObjectURLCalled = false;
    URL.createObjectURL = ((blob: Blob) => {
      createObjectURLCalled = true;
      return original.call(URL, blob);
    }) as typeof URL.createObjectURL;
    try {
      el.addEventListener('lr-download-request', (e) => e.preventDefault(), { once: true });
      const button = el.shadowRoot!.querySelector('[part="download-button"]') as HTMLButtonElement;
      const listener = oneEvent(el, 'lr-download-request');
      button.click();
      const event = (await listener) as CustomEvent<{ filename: string }>;
      expect(event.detail.filename).to.equal('out.log');
      expect(event.defaultPrevented).to.be.true;
      expect(createObjectURLCalled).to.be.false;
    } finally {
      URL.createObjectURL = original;
    }
  });

  it('search() resolves match count and lr-search-change reports query/matchCount/matchCountExact/activeIndex', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('error: bad\ninfo: ok\nerror: worse');
    await el.updateComplete;
    const listener = oneEvent(el, 'lr-search-change');
    const count = await el.search('error');
    expect(count).to.equal(2);
    const event = (await listener) as CustomEvent<{
      query: string;
      matchCount: number;
      matchCountExact: boolean;
      activeIndex: number;
    }>;
    expect(event.detail).to.deep.equal({ query: 'error', matchCount: 2, matchCountExact: true, activeIndex: 0 });
  });

  it('bounds the number of occurrence matches retained for an adversarial single line, and reports matchCountExact: false', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a'.repeat(12_000));
    const listener = oneEvent(el, 'lr-search-change');
    expect(await el.search('a')).to.equal(10_000);
    const event = (await listener) as CustomEvent<{ matchCount: number; matchCountExact: boolean }>;
    expect(event.detail.matchCount).to.equal(10_000);
    expect(event.detail.matchCountExact).to.equal(false); // the 10,000-match ceiling was hit
  });

  it('searchNext()/searchPrevious() wrap around the match list', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\na');
    await el.updateComplete;
    await el.search('a');
    el.searchNext();
    let active = -1;
    el.addEventListener('lr-search-change', (e) => {
      active = (e as CustomEvent<{ activeIndex: number }>).detail.activeIndex;
    });
    el.searchNext();
    expect(active).to.equal(0); // wrapped from index 1 back to 0
    el.searchPrevious();
    expect(active).to.equal(1);
  });

  it('clearSearch() clears matches and emits a zero-count lr-search-change', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('error');
    await el.updateComplete;
    await el.search('error');
    const listener = oneEvent(el, 'lr-search-change');
    el.clearSearch();
    const event = (await listener) as CustomEvent<{ matchCount: number; matchCountExact: boolean }>;
    expect(event.detail.matchCount).to.equal(0);
    expect(event.detail.matchCountExact).to.equal(true);
  });

  it('emits exactly once for search-state changes caused by writes, trims, clears, and content replacement', async () => {
    const el = (await fixture(html`<lr-terminal max-scrollback="3"></lr-terminal>`)) as LyraTerminal;
    el.write('error\nok');
    await el.updateComplete;
    await el.search('error');
    const details: Array<{
      query: string;
      matchCount: number;
      matchCountExact: boolean;
      activeIndex: number;
    }> = [];
    el.addEventListener('lr-search-change', (event) => {
      details.push(
        (event as CustomEvent<{ query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }>)
          .detail,
      );
    });

    el.write('\nerror');
    await el.updateComplete;
    expect(details).to.deep.equal([{ query: 'error', matchCount: 2, matchCountExact: true, activeIndex: 0 }]);

    details.length = 0;
    el.maxScrollback = 2;
    await el.updateComplete;
    expect(details).to.deep.equal([{ query: 'error', matchCount: 1, matchCountExact: true, activeIndex: 0 }]);

    details.length = 0;
    el.clear();
    await el.updateComplete;
    expect(details).to.deep.equal([{ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 }]);

    el.write('error');
    await el.search('error');
    details.length = 0;
    el.content = 'replacement';
    await el.updateComplete;
    expect(details).to.deep.equal([{ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 }]);
  });

  it('does not emit lr-search-change when normalization leaves public search state unchanged', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('one match');
    await el.search('match');
    let deliveries = 0;
    el.addEventListener('lr-search-change', () => deliveries++);
    await el.search('match');
    el.searchNext();
    el.maxScrollback = 5000;
    await el.updateComplete;
    expect(deliveries).to.equal(0);
  });

  it('scrolling away from the bottom disengages follow and emits lr-follow-change', async () => {
    const el = (await fixture(
      html`<div style="height:60px;display:block"><lr-terminal></lr-terminal></div>`,
    )) as HTMLDivElement;
    const term = el.querySelector('lr-terminal') as LyraTerminal;
    // Kept well under lr-virtual-list's own row-height="auto" per-row ResizeObserver measurement
    // batch that (independent of lr-terminal -- reproducible with a bare <lr-virtual-list>
    // rendering this many freshly-added rows at once) triggers the browser's real "ResizeObserver
    // loop completed with undelivered notifications" report above roughly 20-25 rows in one go.
    for (let i = 0; i < 15; i++) term.write(`line ${i}\n`);
    await term.updateComplete;
    const list = term.shadowRoot!.querySelector('lr-virtual-list')!;
    // Real per-row measurement keeps settling asynchronously for a few more frames after
    // updateComplete resolves, each capable of firing its own genuine `lr-visible-range-change`
    // -- letting it fully settle first, before registering the listener and dispatching the mocked
    // range below, avoids a late genuine event racing the mocked one (this component reacts to
    // virtual-list's real range exactly the same way it reacts to a mocked one, so whichever lands
    // last wins the assertion).
    await settleVirtualList(term);
    const listener = oneEvent(term, 'lr-follow-change');
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 3 }, bubbles: true, composed: true }));
    const event = (await listener) as CustomEvent<{ following: boolean }>;
    expect(event.detail.following).to.be.false;
    expect(term.follow).to.be.false;
  });

  it('does not leak the child virtual-list visible-range event through the terminal wrapper', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('one\ntwo');
    await el.updateComplete;
    let leaked = false;
    el.addEventListener('lr-visible-range-change', () => (leaked = true));
    el.shadowRoot!.querySelector('lr-virtual-list')!.dispatchEvent(
      new CustomEvent('lr-visible-range-change', {
        detail: { start: 0, end: 1 },
        bubbles: true,
        composed: true,
      }),
    );
    expect(leaked).to.be.false;
  });

  it('mirrors a non-empty host aria-label onto the nested log, falling back to the generic label when unset', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
    expect(viewport.getAttribute('role')).to.equal('log');
    expect(viewport.getAttribute('aria-label')).to.equal('Terminal output');
    const labeled = (await fixture(html`<lr-terminal aria-label="Build output"></lr-terminal>`)) as LyraTerminal;
    const labeledViewport = labeled.shadowRoot!.querySelector('[part="viewport"]')!;
    expect(labeled.getAttribute('aria-label')).to.equal('Build output');
    expect(labeledViewport.getAttribute('aria-label')).to.equal('Build output');

    labeled.setAttribute('aria-label', '');
    await labeled.updateComplete;
    expect(labeledViewport.getAttribute('aria-label')).to.equal('Terminal output');
  });

  it('disables the log role implicit live behavior so announce-output has one dedicated announcer', async () => {
    const el = (await fixture(html`<lr-terminal announce-output></lr-terminal>`)) as LyraTerminal;
    expect(el.shadowRoot!.querySelector('[part="viewport"]')!.getAttribute('aria-live')).to.equal('off');
  });

  it('renders a line-range highlight with data-highlight-tone and emits lr-highlight-activate on click', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('a\nb\nc');
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 2, end: 2 }, tone: 'warning' }];
    await el.updateComplete;
    // Rendered lines live inside <lr-virtual-list>'s own shadow root (it's the renderItem
    // delegate's real render root, not this component's) -- reach one level in to find them.
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const line = list.shadowRoot!.querySelector('[data-line-number="2"]') as HTMLElement;
    expect(line.getAttribute('data-highlight-tone')).to.equal('warning');
    const listener = oneEvent(el, 'lr-highlight-activate');
    line.click();
    const event = (await listener) as CustomEvent<{ highlightId: string }>;
    expect(event.detail.highlightId).to.equal('h1');
    await el.updateComplete;
    expect(line.getAttribute('aria-current')).to.equal('true');
  });

  it('drops missing or null highlight anchors from the first update without losing the terminal', async () => {
    const el = document.createElement('lr-terminal') as LyraTerminal;
    el.content = 'ready';
    el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraHighlight[];
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="base"]').length).to.equal(1);
      expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);

      el.highlights = [{ id: 'null-anchor', anchor: null }] as unknown as LyraHighlight[];
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="base"]').length).to.equal(1);
      expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
    } finally {
      el.remove();
    }
  });

  it('gives a multi-line highlight one named interactive owner and leaves blank continuation lines non-interactive', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('first line\n\nthird line');
    el.highlights = [{
      id: 'range',
      label: 'Failure context',
      anchor: { kind: 'line-range', start: 1, end: 3 },
      tone: 'danger',
    }];
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const highlighted = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[data-highlight-tone="danger"]')];
    expect(highlighted.length).to.equal(3);
    const buttons = highlighted.filter((line) => line.getAttribute('role') === 'button');
    expect(buttons.length).to.equal(1);
    expect(buttons[0]!.getAttribute('data-line-number')).to.equal('1');
    expect(buttons[0]!.getAttribute('aria-label') ?? '').to.include('Failure context');
    expect(highlighted[1]!.getAttribute('tabindex')).to.equal(null);
  });

  it('rehomes a trimmed line-range highlight owner to its first surviving covered line', async () => {
    const el = (await fixture(html`<lr-terminal max-scrollback="3"></lr-terminal>`)) as LyraTerminal;
    el.write('first\nsecond\nthird');
    el.highlights = [{
      id: 'range',
      label: 'Failure context',
      anchor: { kind: 'line-range', start: 1, end: 3 },
      tone: 'danger',
    }];
    await el.updateComplete;

    el.write('\nfourth');
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const highlighted = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[data-highlight-tone="danger"]')];
    const buttons = highlighted.filter((line) => line.getAttribute('role') === 'button');
    expect(highlighted.map((line) => line.getAttribute('data-line-number'))).to.deep.equal(['2', '3']);
    expect(buttons).to.have.lengthOf(1);
    expect(buttons[0]!.getAttribute('data-line-number')).to.equal('2');

    const activated = oneEvent(el, 'lr-highlight-activate');
    buttons[0]!.click();
    expect(((await activated) as CustomEvent<{ highlightId: string }>).detail.highlightId)
      .to.equal('range');
  });

  it('gives every visibly resolved overlapping highlight exactly one interactive owner', async () => {
    const el = (await fixture(html`<lr-terminal></lr-terminal>`)) as LyraTerminal;
    el.write('one\ntwo\nthree\nfour');
    el.highlights = [
      { id: 'first', anchor: { kind: 'line-range', start: 1, end: 3 }, tone: 'danger' },
      { id: 'second', anchor: { kind: 'line-range', start: 2, end: 4 }, tone: 'warning' },
    ];
    await el.updateComplete;

    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const owners = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[role="button"]')];
    expect(owners.map((line) => line.getAttribute('data-line-number'))).to.deep.equal(['1', '4']);
  });
});
