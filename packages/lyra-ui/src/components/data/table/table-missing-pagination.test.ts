import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import '../../lr-widget.js';
import type { LyraTable } from '../../lr-table.js';
import { sharedBrowserRegistry } from '../../../internal/browser-registry.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';

const { owners } = sharedBrowserRegistry<{ owners: Map<string, { remaining: Map<string, () => Promise<unknown>> }> }>(
  Symbol.for('@aceshooting/lyra-ui.lazy-children.v1'), () => ({ owners: new Map() }),
);
const COLUMNS = [{ key: 'city', label: 'City' }];
const ROWS = Array.from({ length: 40 }, (_, index) => ({ city: `City ${index}` }));

// Its own file: a child registers once per page, and here the pagination must be missing.
it('keeps the message of a missing part and the table inside the box the table fills', async () => {
  owners.get('table')!.remaining.set('pagination', () => Promise.reject(new Error('offline')));
  await captureConsoleWarnings(async () => {
    const page = await fixture<HTMLElement>(html`<div>
      <div style="block-size: 150px; --_lr-fill-block-size: 100%; --_lr-fill-stretch: 100%; --_lr-fill-track: minmax(0, 1fr)">
        <lr-table id="filled" aria-label="Cities" paginate page-size="20" .columns=${COLUMNS} .rows=${ROWS}></lr-table>
      </div>
      <lr-table id="free" aria-label="Cities" paginate page-size="20" .columns=${COLUMNS} .rows=${ROWS}></lr-table>
      <lr-table id="sized" style="block-size: 900px" aria-label="Cities" .columns=${COLUMNS} .rows=${ROWS.slice(0, 2)}></lr-table>
    </div>`);
    const part = (id: string, name: string): HTMLElement | null => page.querySelector<LyraTable>(`#${id}`)!.shadowRoot!.querySelector(`[part="${name}"]`);
    await waitUntil(() => part('filled', 'load-error') && part('free', 'load-error'), 'both show the message');
    const box = page.querySelector('#filled')!.parentElement!.getBoundingClientRect();
    const notice = part('filled', 'load-error')!.getBoundingClientRect(), base = part('filled', 'base')!;
    expect(notice.top).to.be.closeTo(box.top, 0.5);
    expect(base.getBoundingClientRect().top).to.be.closeTo(notice.bottom, 0.5);
    expect(base.getBoundingClientRect().bottom).to.be.closeTo(box.bottom, 0.5);
    expect(base.scrollHeight, 'the rows scroll').to.be.greaterThan(base.clientHeight);
    // Without a box to fill, the table is as high as its rows.
    const free = page.querySelector('#free')!.getBoundingClientRect();
    expect(part('free', 'base')!.getBoundingClientRect().bottom).to.be.closeTo(free.bottom, 0.5);
    expect(part('free', 'base')!.scrollHeight - part('free', 'base')!.clientHeight).to.be.lessThan(2);
    expect(part('sized', 'base')!.getBoundingClientRect().height, 'a tall host does not stretch the table').to.be.lessThan(300);
  });
});
