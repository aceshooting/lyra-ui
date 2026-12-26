import { expect, fixture, html } from '@open-wc/testing';
import type { LyraExportButton } from './export-button.class.js';
import '../../lr-export-button.js';

/** Runs the built-in JSON download and returns the rows it wrote. */
async function downloadedRows(rows: unknown): Promise<unknown> {
  const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['json']}></lr-export-button>`);
  el.rows = rows as LyraExportButton['rows'];
  const blobs: Blob[] = [];
  const createObjectURL = URL.createObjectURL.bind(URL), click = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (blob: Blob) => { blobs.push(blob); return 'blob:export'; };
  HTMLAnchorElement.prototype.click = () => undefined;
  try {
    el.click();
  } finally {
    URL.createObjectURL = createObjectURL;
    HTMLAnchorElement.prototype.click = click;
  }
  expect(blobs).to.have.length(1);
  return JSON.parse(await blobs[0]!.text());
}

describe('lr-export-button caller rows', () => {
  it('exports only the index entries of a very long sparse array, in index order', async () => {
    const rows: unknown[] = [];
    rows[1_500_000] = { id: 'late' };
    rows[3] = { id: 'early' };
    Object.assign(rows, { [Symbol('note')]: { id: 'symbol' }, note: { id: 'named' } });
    expect(await downloadedRows(rows)).to.deep.equal([{ id: 'early' }, { id: 'late' }]);
  });

  it('exports no rows from an array whose keys or length cannot be read', async () => {
    const long: unknown[] = [];
    long[1_500_000] = { id: 'late' };
    expect(await downloadedRows(new Proxy(long, { ownKeys() { throw new Error('keys unavailable'); } }))).to.deep.equal([]);
    expect(await downloadedRows(new Proxy([{ id: 1 }], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('length unavailable');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }))).to.deep.equal([]);
  });

  it('omits a row whose fields cannot be listed and keeps its neighbours', async () => {
    const hostile = new Proxy({ id: 'hostile' }, { ownKeys() { throw new Error('fields unavailable'); } });
    expect(await downloadedRows([{ id: 'before' }, hostile, { id: 'after' }])).to.deep.equal([{ id: 'before' }, { id: 'after' }]);
  });
});

describe('lr-export-button export and menu guards', () => {
  it('leaves arrow keys alone while there is no menu to open', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv']}></lr-export-button>`);
    const press = (): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
      el.shadowRoot!.querySelector('[part~="trigger"]')!.dispatchEvent(event);
      return event;
    };
    expect(press().defaultPrevented, 'one format').to.equal(false);
    el.formats = ['csv', 'json'];
    el.disabled = true;
    await el.updateComplete;
    expect(press().defaultPrevented, 'disabled').to.equal(false);
    el.disabled = false;
    el.loading = true;
    await el.updateComplete;
    expect(press().defaultPrevented, 'loading').to.equal(false);
    expect(el.open).to.equal(false);
    el.loading = false;
    await el.updateComplete;
    expect(press().defaultPrevented, 'two formats').to.equal(true);
    expect(el.open).to.equal(true);
  });

  it('aborts the built-in export when focusing the trigger removes the button after request acceptance', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv']}></lr-export-button>`);
    const requested: string[] = [];
    let rowReads = 0;
    let completed = 0;
    el.getRows = () => {
      rowReads += 1;
      return [{ id: 'a' }];
    };
    el.addEventListener('lr-export-request', event => { requested.push(event.detail.format); });
    el.addEventListener('lr-export-complete', () => { completed += 1; });
    el.addEventListener('focusin', () => { el.remove(); }, { once: true });
    const host = el.parentElement!;
    el.click();
    expect(el.isConnected).to.equal(false);
    expect(requested).to.deep.equal(['csv']);
    expect(rowReads).to.equal(0);
    expect(completed).to.equal(0);
    host.append(el);
    await el.updateComplete;
    el.addEventListener('lr-export-request', event => { event.preventDefault(); }, { once: true });
    el.click();
    expect(requested).to.deep.equal(['csv', 'csv']);
  });
});
