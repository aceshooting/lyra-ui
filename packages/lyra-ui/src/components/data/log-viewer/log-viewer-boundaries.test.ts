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

  it('clamps selectedIndex after filtering, normalizes non-string search, ignores out-of-range row clicks, and handles empty region label', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`);

    // Select the last row (index 2), then filter down to 1 row so selectedIndex clamps to 0.
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="row"]')];
    rows[2]!.click();
    await elementUpdated(el);
    el.search = 'First';
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelectorAll('[part~="row-selected"]').length).to.equal(1);

    // Non-string search falls back to empty string.
    el.search = null as unknown as string;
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
