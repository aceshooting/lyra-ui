import { elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import type { LyraLogEntry, LyraLogViewer } from './log-viewer.class.js';
import '../../lr-log-viewer.js';

const ENTRIES: readonly LyraLogEntry[] = [
  { message: 'First entry', level: 'info', source: 'api', timestamp: '2026-01-01T00:00:00Z' },
  { message: 'Second entry', level: 'warn', source: 'worker', timestamp: '2026-01-01T00:00:01Z' },
  { message: 'Third entry', level: 'error', source: 'db', timestamp: '2026-01-01T00:00:02Z' },
];

describe('<lr-log-viewer> boundary paths and deprecated aliases', () => {
  it('synchronizes deprecated showTimestamps and showSources aliases bidirectionally', async () => {
    const warnings = await captureDeprecationWarnings(
      [
        { tag: 'lr-log-viewer', kind: 'property', name: 'showTimestamps' },
        { tag: 'lr-log-viewer', kind: 'property', name: 'showSources' },
      ],
      async () => {
        const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);
        el.withoutTimestamps = true;
        await elementUpdated(el);
        expect(el.showTimestamps).to.equal(false);

        el.showTimestamps = true;
        await elementUpdated(el);
        expect(el.withoutTimestamps).to.equal(false);

        el.withoutSources = true;
        await elementUpdated(el);
        expect(el.showSources).to.equal(false);

        el.showSources = true;
        await elementUpdated(el);
        expect(el.withoutSources).to.equal(false);
      },
    );
    expect(warnings.length).to.equal(2);
  });

  it('appends entries and DOM nodes when ambient Node is unavailable or owner Node throws', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDoc = frame.contentDocument!;
      const frameWin = frame.contentWindow as Window & typeof globalThis;
      const el = document.createElement('lr-log-viewer') as LyraLogViewer;
      frameDoc.body.append(el);
      await el.updateComplete;

      const nodeDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Node')!;
      Object.defineProperty(globalThis, 'Node', { configurable: true, value: undefined });
      try {
        el.append({ message: 'Fallback entry' });
        const marker = frameDoc.createElement('span');
        marker.textContent = 'child';
        el.append(marker);
        expect(el.entries.length).to.equal(1);
        expect(el.querySelector('span')?.textContent).to.equal('child');

        const frameNodeDescriptor = Object.getOwnPropertyDescriptor(frameWin, 'Node');
        Object.defineProperty(frameWin, 'Node', {
          configurable: true,
          get() {
            throw new TypeError('restricted realm Node');
          },
        });
        try {
          el.append({ message: 'After throwing Node' });
          expect(el.entries.length).to.equal(2);
        } finally {
          if (frameNodeDescriptor) Object.defineProperty(frameWin, 'Node', frameNodeDescriptor);
        }
      } finally {
        Object.defineProperty(globalThis, 'Node', nodeDescriptor);
      }
      el.remove();
    } finally {
      frame.remove();
    }
  });

  it('ends a selection that the filter hides, normalizes non-string search, ignores out-of-range row clicks, and handles empty region label', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);

    // Select the last row (index 2), then filter it out.
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="row"]')];
    rows[2]!.click();
    await elementUpdated(el);
    el.query = 'First';
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelectorAll('[part~="row-selected"]').length).to.equal(0);

    // Non-string search falls back to empty string.
    el.query = null as unknown as string;
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelectorAll('[part~="row"]').length).to.equal(3);

    // Out-of-range rowIndex on row and copy button is safely ignored.
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
    const copyButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    let selectCount = 0;
    let copyCount = 0;
    el.addEventListener('lr-log-select', () => { selectCount += 1; });
    for (const type of ['lr-copy', 'lr-copy-error']) el.addEventListener(type, () => { copyCount += 1; });
    row.dataset['rowIndex'] = '999';
    row.click();
    copyButton.dataset['rowIndex'] = '-1';
    copyButton.click();
    expect([selectCount, copyCount]).to.deep.equal([0, 0]);

    // Blank localized fallback produces an empty region aria-label via regionLabel ?? ''.
    el.strings = { logViewerLabel: '' };
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('');

    // Host aria-describedby forwards onto the internal [part="base"] region.
    const describedWrapper = await fixture<HTMLDivElement>(html`
      <div>
        <p id="log-viewer-help">Live cluster logs</p>
        <lr-log-viewer aria-describedby="log-viewer-help" .entries=${ENTRIES}></lr-log-viewer>
      </div>
    `);
    const describedViewer = describedWrapper.querySelector<LyraLogViewer>('lr-log-viewer')!;
    const baseRegion = describedViewer.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(
      () => [...(baseRegion.ariaDescribedByElements ?? [])].map((node) => node.id).join() === 'log-viewer-help',
      'base region received host aria-describedby',
    );
  });
});

describe('<lr-log-viewer> filters, selection and matches agree', () => {
  const list: LyraLogEntry[] = [
    { message: 'keep one', level: 'info', source: 'keep' },
    { message: 'drop two', level: 'info' },
    { message: 'keep three', level: 'warn' },
  ];
  const mount = (): Promise<LyraLogViewer> => fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${list}></lr-log-viewer>`);
  const part = <T extends HTMLElement>(el: LyraLogViewer, name: string): T => el.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
  const exported = (el: LyraLogViewer): string[] =>
    el.exportJsonl().trim().split('\n').map((line) => (JSON.parse(line) as { message: string }).message);

  for (const [name, act] of [
    ['a level button after a new query', (el: LyraLogViewer) => { el.query = 'keep'; part(el, 'level-filter-info').click(); }],
    ['typing after new levels', (el: LyraLogViewer) => {
      el.levels = ['info'];
      const input = part<HTMLInputElement>(el, 'search-input');
      input.value = 'keep';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    }],
    ['a level button after new levels', (el: LyraLogViewer) => {
      el.query = 'keep';
      el.levels = ['info', 'warn'];
      part(el, 'level-filter-warn').click();
    }],
  ] as const) it(`applies both filters in one turn: ${name}`, async () => {
    const el = await mount();
    act(el);
    expect(exported(el)).to.deep.equal(['keep one']);
    await elementUpdated(el);
    expect(exported(el)).to.deep.equal(['keep one']);
    expect([el.query, [...el.levels]]).to.deep.equal(['keep', ['info']]);
  });

  it('keeps the selection on its entry while the filter changes around it', async () => {
    const el = await mount();
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="row"]')[1]!.click();
    for (const [query, selected] of [['t', 'drop two'], ['', 'drop two'], ['keep', undefined], ['', undefined]] as const) {
      el.query = query;
      await elementUpdated(el);
      expect(el.shadowRoot!.querySelector('[part~="row-selected"] [part="message"]')?.textContent, query).to.equal(selected);
    }
  });

  it('marks one active match, in the source when it is shown and matches', async () => {
    const el = await mount();
    el.query = 'keep';
    for (const [withoutSources, owner] of [[false, 'source'], [true, 'message']] as const) {
      el.withoutSources = withoutSources;
      await elementUpdated(el);
      const marks = [...el.shadowRoot!.querySelectorAll('[part~="match-active"]')];
      expect(marks.map((mark) => mark.parentElement!.getAttribute('part'))).to.deep.equal([owner]);
    }
  });
});
