import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenStateChange } from '../../src/gen-view.class.js';
import type { LyraGenNode, LyraGenView } from '../../src/types.js';

void LyraGenViewElement;
interface Updating extends HTMLElement { readonly updateComplete: Promise<boolean> }
const catalog = dashboardCatalog();
const view = (root: LyraGenNode): LyraGenView => ({ version: '1', surfaceId: 'extras', revision: 0, catalog: { id: catalog.id, version: catalog.version }, root });
async function mounted(root: LyraGenNode): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(root)}></lr-gen-view>`);
  await waitUntil(() => element.status === 'ready' || element.status === 'error', 'Settled', { timeout: 10000 });
  expect(element.status).to.equal('ready');
  return element;
}
const node = <T extends HTMLElement = Updating>(element: LyraGenViewElement, id: string): T => element.shadowRoot!.querySelector<T>(`[data-gen-id="${id}"]`)!;

describe('dashboard roles for periods, facts and stat details', () => {
  it('writes a picked period string and its resolved ISO bounds to state', async () => {
    const element = await mounted({ id: 'root', type: 'stack', children: [
      { id: 'period', type: 'period-picker', props: { ariaLabel: 'Reporting period', value: 'month:2026-11' }, bindings: { value: '/period/value', period: '/period/range' } },
      { id: 'since', type: 'text', text: 'Since 2026', visible: { source: 'state', pointer: '/period/range/start', op: 'equals', value: '2026-01-01' } },
    ] });
    const picker = node<Updating & { value: string }>(element, 'period');
    expect(picker.getAttribute('aria-label')).to.equal('Reporting period');
    const changes: LyraGenStateChange[] = [];
    element.addEventListener('lr-gen-state-change', event => changes.push(event.detail));
    picker.value = 'year:2026';
    const pending = oneEvent(element, 'lr-gen-state-change');
    picker.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    await pending;
    await waitUntil(() => changes.length === 2, 'Both bindings published');
    await element.updateComplete;
    expect(changes.at(-1)!.values).to.deep.equal({ period: { value: 'year:2026', range: { granularity: 'year', start: '2026-01-01', end: '2026-12-31' } } });
    expect(node(element, 'since').hidden).to.equal(false);
  });

  const november = { granularity: 'month', start: '2026-11-01', end: '2026-11-30' };
  const year = { granularity: 'year', start: '2026-01-01', end: '2026-12-31' };
  type Picker = Updating & { value: string; readonly period: unknown };
  const pick = async (element: LyraGenViewElement): Promise<void> => {
    const picker = node<Picker>(element, 'period');
    const change = oneEvent(element, 'lr-gen-state-change');
    picker.value = 'year:2026';
    picker.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    await change;
    await element.updateComplete;
  };
  for (const [authored, value] of Object.entries({ value: 'month:2026-11', period: november })) {
    for (const bound of [['period'], ['value'], ['value', 'period']]) {
      it(`shows a picker's authored ${authored} until the reader picks, and again after a reset, with ${bound.join(' and ')} bound`, async () => {
        const element = await mounted({ id: 'root', type: 'stack', children: [{ id: 'period', type: 'period-picker', props: { ariaLabel: 'Reporting period', [authored]: value }, bindings: Object.fromEntries(bound.map(name => [name, `/${name}`])) }] });
        const picker = node<Picker>(element, 'period');
        const shown = [picker.period];
        await pick(element);
        shown.push(picker.period);
        element.resetState();
        await element.updateComplete;
        shown.push(picker.period);
        expect(shown).to.deep.equal([november, year, november]);
        element.controlled = true;
        await pick(element);
        expect(picker.period, 'a pick the host does not accept').to.deep.equal(november);
      });
    }
  }

  it('renders a stat with a sub line, breakdown rows and a sparkline in its spark slot', async () => {
    const element = await mounted({ id: 'stat', type: 'stat', props: { label: 'Revenue', value: '1.2 M', sub: 'vs last month', rows: [{ label: 'EU', value: '0.7 M' }] }, children: [
      { id: 'trend', type: 'sparkline', slot: 'spark', props: { label: 'Revenue trend', values: [1, 3, 2, 4] } },
    ] });
    const stat = node(element, 'stat');
    await stat.updateComplete;
    expect(node(element, 'trend').slot).to.equal('spark');
    expect(node(element, 'trend').parentElement === stat).to.equal(true);
    expect(stat.shadowRoot!.querySelector('[part="sub"]')?.textContent?.trim()).to.equal('vs last month');
    expect(stat.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(1);
    await expect(element).to.be.accessible();
  });

  it('labels epoch-millisecond time-range handles as UTC dates', async () => {
    const day = 86_400_000;
    const element = await mounted({ id: 'range', type: 'time-range', props: { min: Date.UTC(2026, 0, 1), max: Date.UTC(2026, 11, 31), start: Date.UTC(2026, 2, 1), end: Date.UTC(2026, 5, 30), step: day, startLabel: 'From', endLabel: 'To', format: { kind: 'date', timeZone: 'UTC' } } });
    const range = node(element, 'range');
    await range.updateComplete;
    const texts = [...range.shadowRoot!.querySelectorAll('[aria-valuetext]')].map(handle => handle.getAttribute('aria-valuetext'));
    expect(texts.some(text => text?.includes('2026') === true)).to.equal(true);
  });
});
