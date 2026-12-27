import { elementUpdated, expect, fixture, html, oneEvent } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import type { LyraLogCopyDetail, LyraLogEntry, LyraLogViewer } from './log-viewer.class.js';
import { extractFieldRows } from './log-viewer-model.js';
import '../../lr-log-viewer.js';

const all = (el: LyraLogViewer, name: string): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`)];
const part = (el: LyraLogViewer, name: string): HTMLElement => all(el, name)[0]!;
const opened = (el: LyraLogViewer): boolean => all(el, 'detail').length > 0;
const press = (target: Element, key: string, init: KeyboardEventInit = {}): boolean =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init }));
const textOf = (el: LyraLogViewer, ids: string | null): string[] =>
  (ids ?? '').split(' ').filter(Boolean).map((id) => el.shadowRoot!.getElementById(id)!.textContent!.trim());

const MOMENT = Date.UTC(2026, 0, 15, 10, 0, 0, 12);
const ENTRIES: readonly LyraLogEntry[] = [
  { message: 'Upload interrupted after the third part', source: 'upload', level: 'warn', note: 'cut', timestamp: MOMENT, fields: { attempt: 2 } },
  { message: 'Only a message' },
  { message: 'Odd time', timestamp: 'third step' },
];

describe('<lr-log-viewer> rows', () => {
  it('discloses details with a button of its own and keeps the message out of its name', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer without-copy .entries=${ENTRIES}></lr-log-viewer>`);
    const rows = all(el, 'row');
    expect(rows.map((row) => row.querySelectorAll('button').length)).to.deep.equal([1, 0, 0]);
    expect(part(el, 'message').closest('button') === null).to.equal(true);
    const button = part(el, 'expand-button');
    expect([button.getAttribute('aria-label'), button.getAttribute('aria-expanded')]).to.deep.equal(['Entry details', 'false']);

    expect(textOf(el, rows[0]!.getAttribute('aria-labelledby')).slice(1)).to.deep.equal(['Warn', 'upload', 'cut']);
    expect(textOf(el, rows[0]!.getAttribute('aria-describedby'))).to.deep.equal([ENTRIES[0]!.message]);
    expect(textOf(el, rows[1]!.getAttribute('aria-labelledby'))).to.deep.equal(['Only a message']);
    expect(rows[1]!.hasAttribute('aria-describedby')).to.equal(false);

    button.click();
    await elementUpdated(el);
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(el.shadowRoot!.getElementById(button.getAttribute('aria-controls')!) === part(el, 'detail')).to.equal(true);
    await expect(el).to.be.accessible();
    button.click();
    await elementUpdated(el);
    expect(opened(el)).to.equal(false);
  });

  it('activates the focused row with Enter and Space once, and leaves the keys of its buttons alone', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
    const row = part(el, 'row');
    await focusByKeyboard(row);
    for (const [key, expected] of [['Enter', true], [' ', false]] as const) {
      expect(press(row, key), 'consumed').to.equal(false);
      expect(press(row, key, { repeat: true }), 'a held key does not scroll').to.equal(false);
      await elementUpdated(el);
      expect(opened(el), key).to.equal(expected);
    }
    expect(press(part(el, 'expand-button'), 'Enter'), 'the native click follows').to.equal(true);
    expect(press(part(el, 'copy-button'), ' ')).to.equal(true);
    await elementUpdated(el);
    expect(opened(el)).to.equal(false);
    press(part(el, 'expand-button'), 'ArrowDown');
    await elementUpdated(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-row-index')).to.equal('1');
  });

  it('selects text by dragging or double-clicking without toggling, and toggles on a plain click', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
    try {
      await hoverUntilMatched(part(el, 'message'), 'message not hovered', (rect) => [rect.left + 2, rect.top + rect.height / 2]);
      const box = part(el, 'message').getBoundingClientRect();
      const y = box.top + box.height / 2;
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: [box.left + 90, y] });
      await sendMouse({ type: 'up' });
      await settlePointer();
      expect(opened(el), 'after a drag').to.equal(false);
      const root = el.shadowRoot as ShadowRoot & { getSelection?: () => Selection | null };
      expect((root.getSelection?.() ?? document.getSelection())!.toString()).to.include('pload');
      await sendMouse({ type: 'click', position: [box.left + 200, y] });
      await settlePointer();
      expect(opened(el), 'after a click').to.equal(true);
    } finally {
      await resetMouse();
      document.getSelection()?.removeAllRanges();
    }
    const click = async (init: MouseEventInit): Promise<void> => {
      part(el, 'message').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      part(el, 'message').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, ...init }));
      await elementUpdated(el);
    };
    await click({ detail: 1, shiftKey: true });
    expect(opened(el), 'extending the selection').to.equal(true);
    // Browsers report a double-click as one click with detail 1 and another one with detail 2.
    await click({ detail: 1 });
    expect(opened(el), 'the first click of a double-click').to.equal(false);
    await click({ detail: 2 });
    expect(opened(el), 'a double-click').to.equal(true);
    await click({ detail: 3 });
    expect(opened(el), 'a triple click').to.equal(true);
  });

  it('leaves the row as it was after a double-click and reports both changes', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
    const reported: boolean[] = [];
    el.addEventListener('lr-log-select', (event) => reported.push(event.detail.expanded));
    for (const detail of [1, 2]) {
      part(el, 'message').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail }));
    }
    await elementUpdated(el);
    expect(opened(el)).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part~="row-selected"]') === null).to.equal(true);
    expect(reported).to.deep.equal([true, false]);
  });

  it('keeps a long source and message readable in a narrow wrapped row', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 390px">
        <lr-log-viewer wrap .entries=${[
          { message: 'word '.repeat(60), source: `service.${'segment-'.repeat(12)}end`, level: 'info', timestamp: MOMENT },
          { message: 'short', source: 'api' },
        ]}></lr-log-viewer>
      </div>
    `);
    const el = wrapper.querySelector<LyraLogViewer>('lr-log-viewer')!;
    for (const [width, dir] of [['390px', 'ltr'], ['320px', 'rtl'], ['900px', 'ltr']] as const) {
      wrapper.style.inlineSize = width;
      wrapper.dir = dir;
      await elementUpdated(el);
      const viewport = part(el, 'viewport');
      expect(viewport.scrollWidth - viewport.clientWidth, width).to.be.lessThan(2);
      expect(part(el, 'message').getBoundingClientRect().width, width).to.be.greaterThan(190);
      expect(part(el, 'row').getBoundingClientRect().height, width).to.be.lessThan(500);
    }
    const [message, source] = [all(el, 'message')[1]!, all(el, 'source')[1]!].map((node) => node.getBoundingClientRect());
    expect(Math.abs(message!.top - source!.top), 'short facts share a line').to.be.lessThan(3);
  });

  it('outlines rows in forced colors, where a fill would hide the text selection', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
    if (!(await enterForcedColors())) return;
    try {
      all(el, 'row')[1]!.click();
      await elementUpdated(el);
      const row = part(el, 'row-selected');
      const style = getComputedStyle(row);
      const system = (color: string): string => {
        const probe = document.createElement('div');
        probe.style.backgroundColor = color;
        document.body.append(probe);
        const value = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return value;
      };
      // The row changes its color over time, so the final color counts.
      void style.backgroundColor;
      await Promise.all(row.getAnimations().map((animation) => animation.finished));
      expect([style.backgroundColor, style.outlineStyle]).to.deep.equal([system('Canvas'), 'solid']);
      expect(style.backgroundColor).to.not.equal(system('Highlight'));
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('<lr-log-viewer> timestamps and detail limits', () => {
  it('gives the exact moment, adds the date on request and copies what is shown', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer wrap .entries=${ENTRIES}></lr-log-viewer>`);
    const [time, raw] = all(el, 'timestamp') as [HTMLElement, HTMLElement];
    expect([time.localName, time.getAttribute('datetime')]).to.deep.equal(['time', '2026-01-15T10:00:00.012Z']);
    expect([raw.localName, raw.textContent]).to.deep.equal(['span', 'third step']);
    expect([el.timestampFormat, time.textContent!.includes('2026')]).to.deep.equal(['time', false]);

    el.setAttribute('timestamp-format', 'datetime');
    await elementUpdated(el);
    const shown = part(el, 'timestamp').textContent!;
    expect(shown).to.equal(new Intl.DateTimeFormat((el as unknown as { effectiveLocale: string }).effectiveLocale, {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, hour12: false,
    }).format(MOMENT));
    await withClipboard({ writeText: async () => {} }, async () => {
      const copied = oneEvent(el, 'lr-copy') as Promise<CustomEvent<LyraLogCopyDetail>>;
      part(el, 'copy-button').click();
      expect((await copied).detail.text.startsWith(shown)).to.equal(true);
    });
    el.setAttribute('timestamp-format', 'unknown');
    await elementUpdated(el);
    expect(el.timestampFormat).to.equal('time');
  });

  it('shows deeper values and more rows on request, and copies every array item', async () => {
    let deep: unknown = 'the end';
    for (let level = 0; level < 9; level += 1) deep = { child: deep };
    const list = Array.from({ length: 300 }, (_, index) => `item ${index}`);
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer .entries=${[{ message: 'Big', fields: { deep, list, text: 'one\n  two' } }]}></lr-log-viewer>
    `);
    part(el, 'expand-button').click();
    await elementUpdated(el);
    const values = (): string[] => all(el, 'field-value').map((cell) => cell.textContent!);
    expect([values().length, all(el, 'fields-truncated').length]).to.deep.equal([200, 1]);
    expect(values()).to.include('{…}').and.not.include('the end');
    expect(values(), 'a cut branch does not stop the next one').to.include('item 0');

    el.setAttribute('max-field-depth', '10');
    el.setAttribute('max-field-rows', '1000');
    await elementUpdated(el);
    expect(values()).to.include('the end').and.include('item 299');
    expect(all(el, 'fields-truncated').length).to.equal(0);
    const text = all(el, 'field-value').at(-1)!;
    expect(text.textContent).to.equal('one\n  two');
    expect(text.getBoundingClientRect().height, 'two lines').to.be.greaterThan(all(el, 'field-value')[0]!.getBoundingClientRect().height * 1.3);

    el.maxFieldDepth = 0;
    el.maxFieldRows = Number.NaN;
    await elementUpdated(el);
    expect(values()).to.deep.equal(['{…}', '[…]', 'one\n  two']);
    expect((JSON.parse(el.exportJsonl()) as { fields: { list: string[] } }).fields.list.length).to.equal(300);
  });

  it('reports a list that exactly fills the rows as complete and one more item as cut', () => {
    const rowsOf = (items: number) => extractFieldRows({ list: Array.from({ length: items }, () => 1) }, '', 10, 6, 5);
    expect([rowsOf(4), rowsOf(5)].map(({ rows, truncated }) => [rows.length, truncated])).to.deep.equal([[5, false], [5, true]]);
  });

  it('keeps the time and the source of a hovered row readable', async () => {
    const entry = { message: 'Stored', source: 'upload', level: 'info', timestamp: MOMENT } as const;
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer data-lr-theme-scope style="--lr-transition-fast: 0s" .entries=${[entry]}></lr-log-viewer>`);
    try {
      await hoverUntilMatched(part(el, 'row'), 'the row is hovered');
      const text = getComputedStyle(part(el, 'message')).color;
      expect([getComputedStyle(part(el, 'timestamp')).color, getComputedStyle(part(el, 'source')).color]).to.deep.equal([text, text]);
      await expect(el).to.be.accessible();
    } finally {
      await resetMouse();
    }
  });
});
