import { aTimeout, elementUpdated, expect, fixture, html, nextFrame, oneEvent } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import type {
  LyraLogCopyDetail,
  LyraLogCopyErrorDetail,
  LyraLogEntry,
  LyraLogExportDetail,
  LyraLogFollowChangeDetail,
  LyraLogViewer,
} from './log-viewer.class.js';
import '../../lr-log-viewer.js';

function makeEntries(count: number): LyraLogEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `id-${i}`,
    timestamp: 1768471200000 + i * 1000,
    level: i % 5 === 0 ? 'error' : i % 3 === 0 ? 'warn' : 'info',
    source: `svc-${i % 3}`,
    message: `Log message ${i} ${i % 4 === 0 ? 'needle' : 'plain'}`,
    fields: i % 2 === 0 ? { index: i, nested: { step: i } } : undefined,
  }));
}

describe('<lr-log-viewer> interactions, keyboard, follow, RTL, and visual contracts', () => {
  it('supports keyboard row navigation (ArrowDown/Up/Home/End/PageDown/PageUp), /, Escape, and RTL ArrowLeft/Right', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer .entries=${makeEntries(30)}></lr-log-viewer>
    `);
    const firstRow = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"][data-row-index="0"]')!;
    await focusByKeyboard(firstRow);

    // ArrowDown moves roving tabindex to row 1.
    firstRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await elementUpdated(el);
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]')?.getAttribute('data-row-index')).to.equal('1');

    // ArrowUp moves back to row 0.
    const row1 = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"][data-row-index="1"]')!;
    row1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]')?.getAttribute('data-row-index')).to.equal('0');

    // PageDown and PageUp move by page steps.
    firstRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    await elementUpdated(el);
    const afterPageDown = Number(
      el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]')?.getAttribute('data-row-index'),
    );
    expect(afterPageDown).to.be.greaterThan(1);

    const pagedRow = el.shadowRoot!.querySelector<HTMLButtonElement>(
      `[part~="row"][data-row-index="${afterPageDown}"]`,
    )!;
    pagedRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]')?.getAttribute('data-row-index')).to.equal('0');

    // End jumps to last row, Home jumps back to 0.
    firstRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]')?.getAttribute('data-row-index')).to.equal('29');

    const lastRow = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"][data-row-index="29"]')!;
    lastRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]')?.getAttribute('data-row-index')).to.equal('0');

    // LTR: ArrowRight expands row 0, ArrowLeft collapses it.
    const row0 = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"][data-row-index="0"]')!;
    row0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await elementUpdated(el);
    expect(row0.querySelector('[aria-expanded]')!.getAttribute('aria-expanded')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="detail"]') !== null).to.equal(true);

    // Escape collapses expanded detail.
    row0.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await elementUpdated(el);
    expect(row0.querySelector('[aria-expanded]')!.getAttribute('aria-expanded')).to.equal('false');

    // Expand again and collapse with ArrowLeft.
    row0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await elementUpdated(el);
    row0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await elementUpdated(el);
    expect(row0.querySelector('[aria-expanded]')!.getAttribute('aria-expanded')).to.equal('false');

    // '/' focuses the search input; Escape clears search.
    row0.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    await elementUpdated(el);
    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    expect(el.shadowRoot!.activeElement === searchInput).to.equal(true);

    searchInput.value = 'needle';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await elementUpdated(el);
    expect(el.search).to.equal('needle');

    // Enter / Shift+Enter steps through matches.
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="match-count"]')?.textContent).to.include('2');

    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="match-count"]')?.textContent).to.include('1');

    // Escape inside search clears search.
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await elementUpdated(el);
    expect(el.search).to.equal('');

    // RTL: ArrowLeft expands and ArrowRight collapses; level pills swap horizontal arrows too.
    el.setAttribute('dir', 'rtl');
    await elementUpdated(el);
    const rtlRow0 = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"][data-row-index="0"]')!;
    rtlRow0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await elementUpdated(el);
    expect(rtlRow0.querySelector('[aria-expanded]')!.getAttribute('aria-expanded')).to.equal('true');
    rtlRow0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await elementUpdated(el);
    expect(rtlRow0.querySelector('[aria-expanded]')!.getAttribute('aria-expanded')).to.equal('false');

    // Copy button also forwards row arrow navigation; modified keys are ignored.
    const copy0 = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    copy0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    expect(el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]')?.getAttribute('data-row-index')).to.equal('0');
    copy0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]')?.getAttribute('data-row-index')).to.equal('1');

    // ArrowRight on a plain row without fields is a no-op; Escape collapses any other expanded row.
    const freshRow0 = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"][data-row-index="0"]')!;
    const plainRow1 = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"][data-row-index="1"]')!;
    plainRow1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    freshRow0.click();
    await elementUpdated(el);
    plainRow1.focus();
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="detail"]') !== null).to.equal(true);
    plainRow1.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="detail"]') === null).to.equal(true);

    // Non-matching search input ignores modified Escape and unrelated keys.
    const freshSearch = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    freshSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', altKey: true, bubbles: true }));
    el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', altKey: true, bubbles: true }),
    );

    // Pinned-after row: focus last row, then scroll back to top so pinnedAfter keeps it mounted.
    plainRow1.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await elementUpdated(el);
    const vp = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    vp.scrollTop = 0;
    vp.dispatchEvent(new Event('scroll'));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part~="row"][data-row-index="29"]') !== null).to.equal(true);

    // Level filter keyboard navigation ignores non-arrow keys and modified keys.
    const levelButtons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="level-filter"]');
    await focusByKeyboard(levelButtons[0]!);
    levelButtons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true }));
    levelButtons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    levelButtons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(el.shadowRoot!.activeElement === levelButtons[1]).to.equal(true);
  });

  it('steps through search matches with Prev/Next buttons and clears via Escape outside input', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer .entries=${makeEntries(20)} search="needle"></lr-log-viewer>
    `);
    const nextBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-match"]')!;
    const prevBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="prev-match"]')!;
    const countText = (): string => el.shadowRoot!.querySelector('[part="match-count"]')?.textContent?.trim() ?? '';

    expect(countText()).to.equal('Match 1 of 5');
    nextBtn.click();
    await elementUpdated(el);
    expect(countText()).to.equal('Match 2 of 5');
    prevBtn.click();
    await elementUpdated(el);
    expect(countText()).to.equal('Match 1 of 5');
    prevBtn.click();
    await elementUpdated(el);
    expect(countText()).to.equal('Match 5 of 5');

    // Escape outside the input clears search when no row is expanded.
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await elementUpdated(el);
    expect(el.search).to.equal('');
  });

  it('manages live-tail follow, pauses on scroll-up, shows Jump to latest, and honors reduced motion', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer follow .entries=${makeEntries(60)}></lr-log-viewer>
    `);
    await nextFrame();
    await nextFrame();
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    expect(el.follow).to.equal(true);

    // Append while following keeps tail pinned.
    el.append({ level: 'info', message: 'Latest appended line' });
    await elementUpdated(el);
    await nextFrame();
    expect(viewport.scrollTop).to.be.greaterThan(0);

    // User scrolls away from bottom -> pauses follow and emits lr-follow-change(false).
    const pausePending = oneEvent(el, 'lr-follow-change');
    viewport.scrollTop = 0;
    viewport.dispatchEvent(new Event('scroll'));
    const pauseEvent = (await pausePending) as CustomEvent<LyraLogFollowChangeDetail>;
    await elementUpdated(el);
    expect(pauseEvent.detail.following).to.equal(false);
    expect(el.follow).to.equal(false);

    const jumpBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-to-latest"]');
    expect(jumpBtn !== null).to.equal(true);
    await expect(el).to.be.accessible();

    // Clicking Jump to latest re-enables follow and emits lr-follow-change(true) without smooth-scroll interruption.
    const resumePending = oneEvent(el, 'lr-follow-change');
    jumpBtn!.click();
    const resumeEvent = (await resumePending) as CustomEvent<LyraLogFollowChangeDetail>;
    await elementUpdated(el);
    expect(resumeEvent.detail.following).to.equal(true);
    expect(el.follow).to.equal(true);

    // Intermediate scroll during smooth scroll does NOT re-pause follow; arriving at bottom clears the guard.
    viewport.scrollTop = 100;
    viewport.dispatchEvent(new Event('scroll'));
    await elementUpdated(el);
    expect(el.follow).to.equal(true);
    viewport.scrollTop = viewport.scrollHeight;
    viewport.dispatchEvent(new Event('scroll'));
    await elementUpdated(el);
    expect(el.follow).to.equal(true);

    // Scroll back up to test smooth-scroll settlement watcher across idle animation frames, then wheel interrupt.
    viewport.scrollTop = 0;
    viewport.dispatchEvent(new Event('scroll'));
    await elementUpdated(el);
    const origScrollTo = viewport.scrollTo.bind(viewport);
    viewport.scrollTo = () => {};
    try {
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-to-latest"]')!.click();
      await elementUpdated(el);
      for (let f = 0; f < 5; f += 1) await nextFrame();
      // Smooth-scroll guard has settled after idle frames, so a non-bottom scroll now pauses follow.
      viewport.scrollTop = 50;
      viewport.dispatchEvent(new Event('scroll'));
      await elementUpdated(el);
      expect(el.follow).to.equal(false);
    } finally {
      viewport.scrollTo = origScrollTo;
    }

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-to-latest"]')!.click();
    await elementUpdated(el);
    viewport.dispatchEvent(new Event('wheel'));
    viewport.scrollTop = 50;
    viewport.dispatchEvent(new Event('scroll'));
    await elementUpdated(el);
    expect(el.follow).to.equal(false);

    // Reduced motion jumps directly without smooth scroll.
    try {
      await setReducedMotion('reduce');
      el.setAttribute('data-lr-motion', 'reduce');
      await elementUpdated(el);
      const jumpAgain = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-to-latest"]')!;
      jumpAgain.click();
      await elementUpdated(el);
      await nextFrame();
      expect(el.follow).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
      el.removeAttribute('data-lr-motion');
    }

    // Toolbar Follow (off & on) and Wrap toggle buttons and imperative scrollToLatest().
    const followToggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="follow-toggle"]')!;
    const wrapToggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="wrap-toggle"]')!;
    followToggle.click();
    await elementUpdated(el);
    expect(el.follow).to.equal(false);
    followToggle.click();
    await elementUpdated(el);
    expect(el.follow).to.equal(true);
    wrapToggle.click();
    await elementUpdated(el);
    expect(el.wrap).to.equal(true);
    el.scrollToLatest();
    await elementUpdated(el);
    await nextFrame();
    expect(el.follow).to.equal(true);
  });

  it('copies a row to clipboard (success and failure) and exports JSONL via toolbar button', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer .entries=${makeEntries(4)}></lr-log-viewer>
    `);

    let copiedText = '';
    let copied = 0;
    el.addEventListener('lr-copy', () => { copied += 1; });
    await withClipboard(
      {
        writeText: async (text: string) => {
          copiedText = text;
        },
      },
      async () => {
        const copyBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
        const copyPending = oneEvent(el, 'lr-copy');
        copyBtn.click();
        const copyEvent = (await copyPending) as CustomEvent<LyraLogCopyDetail>;
        await elementUpdated(el);
        expect(copyEvent.detail.ok).to.equal(true);
        expect(copyEvent.detail.entry.message).to.equal('Log message 0 needle');
        expect(copyEvent.detail.text).to.equal(copiedText);
        expect(copiedText).to.include('Log message 0');
        expect(copyBtn.getAttribute('data-copy-state')).to.equal('success');
        expect(sinkTexts('polite').some((msg) => msg.includes('Copied'))).to.equal(true);
      },
    );

    await withClipboard(
      {
        writeText: async () => {
          throw new DOMException('Denied', 'NotAllowedError');
        },
      },
      async () => {
        const copyBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
        const failPending = oneEvent(el, 'lr-copy-error');
        copyBtn.click();
        const failEvent = (await failPending) as CustomEvent<LyraLogCopyErrorDetail>;
        await elementUpdated(el);
        expect(failEvent.detail.ok).to.equal(false);
        expect(failEvent.detail.reason).to.equal('denied');
        expect((failEvent.detail.error as DOMException).name).to.equal('NotAllowedError');
        expect(failEvent.detail.entry.message).to.equal('Log message 0 needle');
        expect(failEvent.detail.text).to.include('Log message 0');
        expect(copied, 'a failed copy is not reported as a copy').to.equal(1);
        expect(copyBtn.getAttribute('data-copy-state')).to.equal('error');
      },
    );

    // Export button emits cancelable lr-export-request; non-prevented path triggers blob download.
    const exportBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="export-button"]')!;
    let exportedDetail: LyraLogExportDetail | undefined;
    el.addEventListener(
      'lr-export-request',
      (event) => {
        exportedDetail = (event as CustomEvent<LyraLogExportDetail>).detail;
        event.preventDefault();
      },
      { once: true },
    );
    exportBtn.click();
    expect(exportedDetail?.format).to.equal('jsonl');
    expect(exportedDetail?.count).to.equal(4);
    expect(exportedDetail?.content.split('\n').length).to.equal(4);

    // Non-prevented export path invokes URL.createObjectURL safely.
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    let blobUrlCreated = false;
    URL.createObjectURL = () => {
      blobUrlCreated = true;
      return 'blob:test-jsonl';
    };
    URL.revokeObjectURL = () => {};
    try {
      const exportEventPending = oneEvent(el, 'lr-export-request');
      exportBtn.click();
      await exportEventPending;
      expect(blobUrlCreated).to.equal(true);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }

    // Disconnecting while a clipboard write is pending suppresses stale feedback/events.
    let resolvePendingCopy!: () => void;
    let staleCopyFired = false;
    for (const type of ['lr-copy', 'lr-copy-error']) el.addEventListener(type, () => {
      staleCopyFired = true;
    });
    await withClipboard(
      {
        writeText: () =>
          new Promise<void>((resolve) => {
            resolvePendingCopy = resolve;
          }),
      },
      async () => {
        el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!.click();
        el.remove();
        resolvePendingCopy();
        await aTimeout(0);
        expect(staleCopyFired).to.equal(false);
      },
    );
  });

  it('maintains 320px zero-overflow layout, forced-colors styling, and disconnect/reconnect cleanup', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="width: 320px;">
        <lr-log-viewer
          wrap
          .entries=${[
            {
              level: 'error',
              source: 'very-long-service-name',
              message: 'A very long unwrapped diagnostic message without breaks: ' + 'x'.repeat(120),
              fields: { traceId: 'abc1234567890' },
            },
          ]}
        ></lr-log-viewer>
      </div>
    `);
    const el = wrapper.firstElementChild as LyraLogViewer;
    await elementUpdated(el);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.scrollWidth).to.be.at.most(322);

    // Resizing viewport height exercises ResizeObserver callback cleanly.
    el.style.setProperty('--lr-log-viewer-height', '200px');
    await nextFrame();
    await nextFrame();

    const active = await enterForcedColors();
    if (active) {
      try {
        el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"]')!.click();
        await elementUpdated(el);
        expect(el.shadowRoot!.querySelector('[part~="row-selected"]') !== null).to.equal(true);
      } finally {
        await setForcedColors('none');
      }
    }

    // Disconnect and reconnect cleanly without leaking timers or observers.
    el.follow = true;
    el.append({ level: 'info', message: 'Before disconnect' });
    const parent = el.parentElement!;
    el.remove();
    await aTimeout(10);
    parent.appendChild(el);
    await elementUpdated(el);
    el.adoptedCallback();
    expect(el.entries.length).to.equal(2);
  });
});

describe('<lr-log-viewer> buffer, dismissal and event edges', () => {
  const rows = (el: LyraLogViewer): HTMLButtonElement[] => Array.from(el.shadowRoot!.querySelectorAll('[part~="row"]'));
  const key = (target: Node, value: string): boolean =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true }));

  it('keeps the filtered export correct while a capped buffer evicts hundreds of entries', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer max-entries="300" .entries=${makeEntries(300)}></lr-log-viewer>`);
    el.append(makeEntries(310).slice(300));
    await elementUpdated(el);
    expect(el.exportJsonl().trim().split('\n')).to.have.lengthOf(300);
    el.append(makeEntries(700).slice(310));
    await elementUpdated(el);
    const lines = el.exportJsonl().trim().split('\n');
    expect(lines).to.have.lengthOf(300);
    expect((JSON.parse(lines[0]!) as { id: string }).id).to.equal('id-400');
  });

  it('refilters correctly as a level selection is narrowed, cleared and replaced', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${makeEntries(30)}></lr-log-viewer>`);
    const count = (): number => el.exportJsonl().split('\n').filter(Boolean).length;
    el.levels = ['info', 'error'];
    await elementUpdated(el);
    const both = count();
    el.levels = ['info'];
    await elementUpdated(el);
    const info = count();
    el.levels = [];
    await elementUpdated(el);
    expect(count()).to.equal(30);
    el.levels = ['info'];
    await elementUpdated(el);
    el.levels = ['warn'];
    await elementUpdated(el);
    expect([both > info, count() > 0, count() < 30]).to.deep.equal([true, true, true]);
  });

  it('collapses an expanded row from elsewhere with Escape and ignores keys on plain rows', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${makeEntries(10)}></lr-log-viewer>`);
    await focusByKeyboard(rows(el)[0]!);
    key(rows(el)[0]!, 'ArrowRight');
    await elementUpdated(el);
    key(rows(el)[0]!, 'ArrowRight');
    await elementUpdated(el);
    expect(rows(el)[0]!.querySelector('[aria-expanded]')!.getAttribute('aria-expanded')).to.equal('true');
    key(rows(el)[0]!, 'ArrowDown');
    await elementUpdated(el);
    key(rows(el)[1]!, 'ArrowRight');
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelectorAll('[part="detail"]')).to.have.lengthOf(1);
    key(rows(el)[1]!, 'Escape');
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelectorAll('[part="detail"]')).to.have.lengthOf(0);
  });

  it('ignores delegated events whose target is a text node or lies outside a row', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${makeEntries(3)}></lr-log-viewer>`);
    let selected = 0;
    el.addEventListener('lr-log-select', () => selected++);
    const row = rows(el)[0]!;
    const list = row.parentElement!;
    const text = document.createTextNode('x');
    list.append(text);
    for (const target of [text, list]) {
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      target.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
      key(target, 'ArrowDown');
    }
    await elementUpdated(el);
    text.remove();
    expect(selected).to.equal(0);
    expect(rows(el)[0]!.getAttribute('tabindex')).to.equal('0');
  });

  it('tolerates a detach while a keyboard focus move is pending', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${makeEntries(100)}></lr-log-viewer>`);
    await focusByKeyboard(rows(el)[0]!);
    key(rows(el)[0]!, 'End');
    const parent = el.parentElement!;
    el.remove();
    await elementUpdated(el);
    parent.append(el);
    await elementUpdated(el);
    expect(el.isConnected).to.equal(true);
  });

  it('keeps scrolling state sane while hidden, and settles a smooth scroll interrupted by a detach', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer follow .entries=${makeEntries(200)}></lr-log-viewer>`);
    await nextFrame();
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    viewport.style.blockSize = '80px';
    await nextFrame();
    viewport.scrollTop = 0;
    viewport.dispatchEvent(new Event('scroll'));
    await elementUpdated(el);
    el.scrollToLatest();
    const parent = el.parentElement!;
    el.remove();
    await aTimeout(60);
    parent.append(el);
    await elementUpdated(el);
    el.style.display = 'none';
    viewport.dispatchEvent(new Event('scroll'));
    await elementUpdated(el);
    el.style.display = '';
    el.follow = true;
    el.append(makeEntries(205).slice(200));
    await elementUpdated(el);
    el.remove();
    await nextFrame();
    parent.append(el);
    await elementUpdated(el);
    expect(rows(el).length).to.be.greaterThan(0);
  });

  it('steps to the previous search match before any match is active', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer search="needle" .entries=${makeEntries(20)}></lr-log-viewer>`);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="prev-match"]')!.click();
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part~="row"][tabindex="0"]') !== null).to.equal(true);
  });

  it('handles cross-realm Node append, row click/focus/keydown, and "/" search shortcut inside an iframe', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameDoc = iframe.contentDocument!;
      const frameWin = iframe.contentWindow!;
      const el = document.createElement('lr-log-viewer') as LyraLogViewer;
      el.entries = [
        { id: 'r1', level: 'info', message: 'First iframe log', fields: { trace: 'abc' } },
        { id: 'r2', level: 'warn', message: 'Second iframe log', fields: { trace: 'def' } },
      ];
      frameDoc.body.append(el);
      await elementUpdated(el);

      // Cross-realm DOM Node goes to Element.prototype.append, not log entry ingestion.
      const marker = frameDoc.createElement('span');
      marker.setAttribute('data-marker', 'iframe-child');
      el.append(marker);
      expect(el.querySelector('[data-marker="iframe-child"]') === marker).to.equal(true);
      expect(el.entries.length).to.equal(2);

      // Log entry object still appends as a log record inside the iframe.
      el.append({ id: 'r3', level: 'error', message: 'Third iframe log' });
      await elementUpdated(el);
      expect(el.entries.length).to.equal(3);

      // Click on a row owned by the iframe realm expands its fields.
      const row0 = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"][data-row-index="0"]')!;
      row0.dispatchEvent(new frameWin.MouseEvent('click', { bubbles: true, composed: true }));
      await elementUpdated(el);
      expect(el.shadowRoot!.querySelector('[part="detail"]') !== null).to.equal(true);

      // Focusin and ArrowDown keydown from iframe realm move focus to row 1.
      row0.dispatchEvent(new frameWin.FocusEvent('focusin', { bubbles: true, composed: true }));
      row0.dispatchEvent(new frameWin.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
      await elementUpdated(el);
      const row1 = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"][data-row-index="1"]')!;
      expect(row1.getAttribute('tabindex')).to.equal('0');

      // "/" inside the search input in the iframe is not hijacked by onBaseKeyDown.
      const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
      const inInputSlash = new frameWin.KeyboardEvent('keydown', { key: '/', bubbles: true, composed: true, cancelable: true });
      searchInput.dispatchEvent(inInputSlash);
      expect(inInputSlash.defaultPrevented).to.equal(false);

      // "/" outside the input focuses the search input cleanly.
      const outsideSlash = new frameWin.KeyboardEvent('keydown', { key: '/', bubbles: true, composed: true, cancelable: true });
      row1.dispatchEvent(outsideSlash);
      expect(outsideSlash.defaultPrevented).to.equal(true);
    } finally {
      iframe.remove();
    }
  });
});
