import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraExportButton, LyraExportFormatOption } from './export-button.class.js';
import '../../lr-export-button.js';

afterEach(async () => { await resetMouse(); });

it('skips sparse and accessor-owned format entries without evaluating them, preserving the later custom choice', async () => {
  let reads = 0;
  const formats: LyraExportFormatOption[] = [];
  formats.length = 4;
  Object.defineProperty(formats, '1', {
    configurable: true,
    get() { reads += 1; throw new Error('an accessor is not a format entry'); },
  });
  formats[3] = { formatId: 'workbook', label: 'Spreadsheet', description: 'Download a workbook', extension: 'xlsx' };
  const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${formats}></lr-export-button>`);
  expect(reads).to.equal(0);
  expect(el.formats).to.deep.equal([formats[3]]);
  expect(Object.isFrozen(el.formats)).to.equal(true);
  expect(Object.isFrozen(el.formats[0])).to.equal(true);
  const requested: string[] = [];
  let completed = 0;
  el.addEventListener('lr-export-request', event => { requested.push(event.detail.format); event.preventDefault(); });
  el.addEventListener('lr-export-complete', () => { completed += 1; });
  const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!;
  await focusByKeyboard(trigger);
  await sendKeys({ press: 'Enter' });
  expect(requested).to.deep.equal(['workbook']);
  expect(completed).to.equal(0);
  expect(el.open).to.equal(false);
  expect(reads).to.equal(0);
});

it('normalizes non-array rows and columns without coercion and recovers with fresh immutable arrays', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
  let coerced = 0;
  const nonArray = { toString() { coerced += 1; throw new Error('collection coercion is unnecessary'); } };
  for (const value of [null, undefined, nonArray]) {
    Reflect.set(el, 'rows', value);
    Reflect.set(el, 'columns', value);
    await el.updateComplete;
    expect(el.rows).to.deep.equal([]);
    expect(el.columns).to.deep.equal([]);
    expect(Object.isFrozen(el.rows)).to.equal(true);
    expect(Object.isFrozen(el.columns)).to.equal(true);
  }
  expect(coerced).to.equal(0);

  const rows = [{ name: 'Alpha' }];
  const columns = [{ key: 'name', label: 'Name' }];
  el.rows = rows;
  el.columns = columns;
  await el.updateComplete;
  rows[0]!.name = 'Changed';
  columns[0]!.label = 'Changed';
  expect(el.rows[0]?.['name']).to.equal('Alpha');
  expect(el.columns[0]?.label).to.equal('Name');
  expect(Object.isFrozen(el.rows[0])).to.equal(true);
  expect(Object.isFrozen(el.columns[0])).to.equal(true);
  expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!.disabled).to.equal(false);
});

it('keeps a format at any index of a sparse list', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
  for (const index of [10_000, 4_000_000_000]) {
    const formats: LyraExportFormatOption[] = [];
    formats[index] = 'json';
    el.formats = formats;
    await el.updateComplete;
    expect(el.formats, String(index)).to.deep.equal(['json']);
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!.disabled).to.equal(false);
  }
});

it('clears an earlier failure when the application takes over the next export', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button .getRows=${() => { throw new Error('Rows unavailable'); }}></lr-export-button>`);
  const failed = () => el.shadowRoot!.querySelector('[part~="trigger-error"]') !== null;
  el.click();
  await el.updateComplete;
  expect(failed()).to.equal(true);
  el.addEventListener('lr-export-request', (event) => { event.preventDefault(); el.loading = true; });
  el.click();
  await el.updateComplete;
  el.loading = false;
  await el.updateComplete;
  expect(failed()).to.equal(false);
});

it('caps accepted formats at the maximum allowed count without rendering', () => {
  const el = document.createElement('lr-export-button') as LyraExportButton;
  el.formats = Array.from({ length: 10_005 }, (_, index) => ({ formatId: `f-${index}`, label: `F ${index}` }));
  expect(el.formats.length).to.equal(10_000);
  expect((el.formats.at(-1) as { formatId: string }).formatId).to.equal('f-9999');
});
