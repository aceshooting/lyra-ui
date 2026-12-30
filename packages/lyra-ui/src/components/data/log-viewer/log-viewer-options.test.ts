import { elementUpdated, expect, fixture, html, oneEvent } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraLogCopyDetail, LyraLogExportDetail, LyraLogEntry, LyraLogSelectDetail, LyraLogViewer } from './log-viewer.class.js';
import { extractFieldRows } from './log-viewer-model.js';
import '../../lr-log-viewer.js';

const part = <T extends HTMLElement>(el: LyraLogViewer, name: string): T | null =>
  el.shadowRoot!.querySelector<T>(`[part~="${name}"]`);
const has = (el: LyraLogViewer, ...names: string[]): boolean[] => names.map((name) => part(el, name) !== null);
const key = (target: Element, value: string): boolean =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true }));

const ENTRIES: readonly LyraLogEntry[] = [
  { message: 'Accepted', source: 'queue', fields: { id: 1 } },
  { message: 'Started', level: 'info', note: '2 fields withheld' },
];

describe('<lr-log-viewer> controls that can be left out', () => {
  it('shows toolbar, export and copy unless asked otherwise', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
    expect([el.withoutToolbar, el.withoutExport, el.withoutCopy, el.maxFieldLength]).to.deep.equal([false, false, false, 2_000]);
    expect(has(el, 'toolbar', 'export-button', 'copy-button')).to.deep.equal([true, true, true]);
  });

  it('leaves out export and copy, and keeps the other controls', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer without-export without-copy .entries=${ENTRIES}></lr-log-viewer>
    `);
    part(el, 'row')!.click();
    await elementUpdated(el);
    expect(has(el, 'export-button', 'copy-button', 'wrap-toggle', 'follow-toggle', 'detail')).to.deep.equal([
      false, false, true, true, true,
    ]);
    expect(el.exportJsonl().split('\n').length, 'the method stays').to.equal(2);
    await expect(el).to.be.accessible();
  });

  it('ignores a press on export or copy in the same task that takes them away', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
    const events: string[] = [];
    for (const type of ['lr-export-request', 'lr-copy', 'lr-copy-error']) el.addEventListener(type, () => events.push(type));
    await withClipboard({ writeText: async () => { events.push('written'); } }, async () => {
      el.withoutExport = el.withoutCopy = true;
      part(el, 'export-button')!.click();
      part(el, 'copy-button')!.click();
      await elementUpdated(el);
    });
    expect(events).to.deep.equal([]);
    expect(has(el, 'export-button', 'copy-button')).to.deep.equal([false, false]);
  });

  it('reports the same rows in export content and count after query and cap change', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
    el.query = 'Started';
    el.maxEntries = 1;
    const pending = oneEvent(el, 'lr-export-request');
    el.addEventListener('lr-export-request', (event) => event.preventDefault(), { once: true });
    part(el, 'export-button')!.click();
    const { content, count } = (await pending).detail as LyraLogExportDetail;
    expect(content).to.equal(el.exportJsonl());
    expect(content).to.include('"message":"Started"');
    expect(count).to.equal(1);
  });

  it('leaves out the toolbar without taking "/" or clearing a search the application set', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer without-toolbar query="ed" .entries=${ENTRIES}></lr-log-viewer>
    `);
    expect(has(el, 'toolbar', 'search-input', 'export-button', 'copy-button')).to.deep.equal([false, false, false, true]);
    const row = part(el, 'row')!;
    expect(key(row, '/'), 'not consumed').to.equal(true);
    key(row, 'Escape');
    expect(el.query).to.equal('ed');
    await expect(el).to.be.accessible();
  });
});

describe('<lr-log-viewer> copy that finishes late', () => {
  const moved = [{ message: 'Earlier' }, ...ENTRIES.map((entry) => ({ ...entry }))];
  // `row` is the row that shows the finished copy; without one, nothing may be reported.
  for (const [name, change, row] of [
    ['nothing changed', () => undefined, '0'],
    ['an entry arrived', el => el.append({ message: 'Later' }), '0'],
    ['a new array still holds the line', el => { el.entries = moved; }, '1'],
    ['a new array no longer holds the line', el => { el.entries = [{ message: 'Other' }]; }],
    ['the line has other fields in a new array', el => { el.entries = [{ ...ENTRIES[0]!, fields: { id: 2 } }]; }],
    ['later entries pushed the line out', el => { el.maxEntries = 2; el.append({ message: 'Later' }); }],
    ['copying was switched off', el => { el.withoutCopy = true; }],
    ['the log was cleared', el => el.clear()],
  ] as [string, (el: LyraLogViewer) => void, string?][]) {
    const expected = row ? ['lr-copy'] : [];
    it(`reports ${expected.length ? 'its outcome' : 'nothing'} when ${name}`, async () => {
      const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
      const events: string[] = [];
      for (const type of ['lr-copy', 'lr-copy-error']) el.addEventListener(type, () => events.push(type));
      let finish!: () => void;
      await withClipboard({ writeText: () => new Promise<void>((resolve) => { finish = resolve; }) }, async () => {
        part(el, 'copy-button')!.click();
        change(el);
        await elementUpdated(el);
        finish();
        await new Promise((resolve) => setTimeout(resolve));
      });
      await elementUpdated(el);
      expect(events).to.deep.equal(expected);
      expect(el.shadowRoot!.querySelector('[data-copy-state="success"]')?.getAttribute('data-row-index')).to.equal(row);
    });
  }
});

describe('<lr-log-viewer> entries without a level', () => {
  it('states no level in the row, the copy, the export, the events or the counts', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer .entries=${[...ENTRIES, { message: 'Odd', level: 'notice' as never }]}></lr-log-viewer>
    `);
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="row"]')];
    expect(rows.map((row) => row.querySelector('[part~="level"]')?.textContent)).to.deep.equal([undefined, 'Info', undefined]);
    expect(rows[0]!.textContent!.toLowerCase()).not.to.include('info');
    expect(rows[0]!.closest('[part~="entry"]')!.hasAttribute('data-level')).to.equal(false);
    expect(part(el, 'level-filter-info')!.querySelector('[part="level-count"]')!.textContent).to.equal('1');
    expect(el.exportJsonl().split('\n').map((line) => (JSON.parse(line) as LyraLogEntry).level)).to.deep.equal([
      undefined, 'info', undefined,
    ]);
    const selected = oneEvent(el, 'lr-log-select') as Promise<CustomEvent<LyraLogSelectDetail>>;
    rows[0]!.click();
    expect('level' in (await selected).detail.entry).to.equal(false);
    await withClipboard({ writeText: async () => {} }, async () => {
      const copied = oneEvent(el, 'lr-copy') as Promise<CustomEvent<LyraLogCopyDetail>>;
      part(el, 'copy-button')!.click();
      expect((await copied).detail.text.split('\n')[0]).to.equal('[queue] Accepted');
    });

    el.levels = ['info'];
    await elementUpdated(el);
    expect(el.exportJsonl().split('\n').length, 'hidden while a level is selected').to.equal(1);
  });
});

describe('<lr-log-viewer> notes and cut values', () => {
  it('shows the note in the closed row, in its accessible text, the copy and the export', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer dir="rtl" .entries=${[...ENTRIES, { message: 'Blank', note: '  ' }]}></lr-log-viewer>
    `);
    const notes = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="note"]');
    expect(notes.length).to.equal(1);
    expect(notes[0]!.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(notes[0]!.closest('[part~="row"]')!.textContent!.replace(/\s+/g, ' ').trim()).to.equal('Info 2 fields withheld Started');
    expect((JSON.parse(el.exportJsonl().split('\n')[1]!) as LyraLogEntry).note).to.equal('2 fields withheld');
    await expect(el).to.be.accessible();
    if (await enterForcedColors()) {
      try {
        expect(getComputedStyle(notes[0]!).borderTopStyle).to.equal('solid');
      } finally {
        await setForcedColors('none');
      }
    }
  });

  it('keeps a long note and message inside a narrow wrapped row', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-log-viewer wrap .entries=${[{ message: 'word '.repeat(40), source: 'upload', note: 'some fields are withheld '.repeat(3) }]}></lr-log-viewer>
      </div>
    `);
    const el = wrapper.querySelector<LyraLogViewer>('lr-log-viewer')!;
    const viewport = part(el, 'viewport')!;
    expect(viewport.scrollWidth - viewport.clientWidth).to.be.lessThan(2);
    expect(part(el, 'message')!.getBoundingClientRect().width).to.be.greaterThan(150);
  });

  it('cuts string values at max-field-length, says so, and keeps copy and export whole', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer .entries=${[{ message: 'Big', fields: { short: 'ok', body: 'x'.repeat(2_500) } }]}></lr-log-viewer>
    `);
    part(el, 'row')!.click();
    await elementUpdated(el);
    const mark = (): string | undefined => part(el, 'field-value-truncated')?.textContent ?? undefined;
    expect(mark()).to.equal('Shortened: 2,000 of 2,500 characters shown.');
    await expect(el).to.be.accessible();
    el.strings = { logViewerValueTruncated: '{shown}/{total}' };
    el.setAttribute('max-field-length', '10');
    await elementUpdated(el);
    expect(mark()).to.equal('10/2,500');
    el.maxFieldLength = 5_000;
    await elementUpdated(el);
    expect(mark()).to.equal(undefined);
    el.maxFieldLength = Number.NaN;
    await elementUpdated(el);
    expect(mark()).to.equal('2,000/2,500');
    expect(el.exportJsonl()).to.include('x'.repeat(2_500));
  });

  it('never cuts between the halves of a surrogate pair', () => {
    const [row] = extractFieldRows({ text: 'ab😀cd' }, '', 3).rows;
    expect([row!.valueText, row!.cut]).to.deep.equal(['ab…', { shown: 2, total: 6 }]);
  });
});
