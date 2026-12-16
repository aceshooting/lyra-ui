import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '@aceshooting/lyra-translations/fr.js';
import { answerBlocksCatalog, dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import { numberFormatProperties, numberFormatter } from '../../src/catalogs/number-format.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from '../../src/types.js';

interface UpdatingElement extends HTMLElement { readonly updateComplete: Promise<boolean> }
const dashboard = dashboardCatalog();
const blocks = answerBlocksCatalog();
const squash = (text: string | null | undefined): string => (text ?? '').replace(/[\s  ]+/gu, ' ').trim();

async function mount(root: LyraGenNode, lang = 'fr', catalog: LyraGenCatalog = dashboard): Promise<{ host: LyraGenViewElement; subject: UpdatingElement }> {
  const document: LyraGenView = { version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'format', revision: 0, root };
  const parent = await fixture<HTMLElement>(html`<section lang=${lang}><lr-gen-view .catalog=${catalog} .document=${document}></lr-gen-view></section>`);
  const host = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
  await waitUntil(() => host.status === 'ready', 'Rendered', { timeout: 8000 });
  const subject = host.elementForNode('subject') as UpdatingElement;
  await subject.updateComplete;
  return { host, subject };
}

describe('the shared number format in rendered roles', () => {
  it('passes labelWrap to the bar list as label-wrap and keeps it off by default', async () => {
    const items = [{ label: 'a-very-long-identifier-0123456789', value: 3 }];
    const wrapped = await mount({ id: 'subject', type: 'bar-list', props: { label: 'Ids', items, labelWrap: true } }, 'en');
    expect(wrapped.subject.hasAttribute('label-wrap')).to.equal(true);
    const plain = await mount({ id: 'subject', type: 'bar-list', props: { label: 'Ids', items } }, 'en');
    expect(plain.subject.hasAttribute('label-wrap')).to.equal(false);
  });

  it('formats stat and kpi-row numbers in the view locale and reveals the exact value', async () => {
    const { host, subject } = await mount({ id: 'subject', type: 'stat', props: { label: 'Revenue', value: 1204000.5, format: { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 } } });
    const value = subject as UpdatingElement & { value: string; exactValue: string };
    expect(squash(value.value)).to.equal(squash(new Intl.NumberFormat('fr', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(1204000.5)));
    expect(squash(value.exactValue)).to.equal(squash(new Intl.NumberFormat('fr', { style: 'currency', currency: 'EUR', maximumFractionDigits: 12 }).format(1204000.5)));
    expect(host.status).to.equal('ready');
    const row = await mount({ id: 'subject', type: 'kpi-row', props: { items: [{ label: 'Visits', value: 1234.5 }, { label: 'Stored', value: '1.2M' }] } }, 'fr', blocks);
    const stats = [...row.host.shadowRoot!.querySelectorAll<HTMLElement & { value: string }>('lr-stat')];
    expect(stats.map(stat => squash(stat.value))).to.deep.equal([squash(new Intl.NumberFormat('fr').format(1234.5)), '1.2M']);
  });

  it('applies the format to chart ticks, flow values and gauge text', async () => {
    const chart = await mount({ id: 'subject', type: 'series-chart', props: { label: 'Revenue', type: 'bar', labels: ['Mon', 'Tue'], datasets: [{ label: 'Sales', data: [1200, 2400] }], format: { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 } } });
    const formatter = (chart.subject as UpdatingElement & { valueFormatter: (value: number, context: string) => string }).valueFormatter;
    expect(squash(formatter(1200, 'tick'))).to.equal(squash(new Intl.NumberFormat('fr', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(1200)));
    const gauge = await mount({ id: 'subject', type: 'gauge', props: { label: 'Load', value: 0.72, min: 0, max: 1, format: { style: 'percent' } } });
    expect(squash((gauge.subject as UpdatingElement & { valueText: string }).valueText)).to.equal(squash(new Intl.NumberFormat('fr', { style: 'percent' }).format(0.72)));
    const sankey = await mount({ id: 'subject', type: 'sankey', props: { label: 'Flow', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], links: [{ source: 'a', target: 'b', value: 1500 }], format: { style: 'decimal', notation: 'compact' } } });
    expect(typeof (sankey.subject as UpdatingElement & { valueFormatter: unknown }).valueFormatter).to.equal('function');
  });

  it('shows slider values as a clock time and as a duration', async () => {
    const slider = await mount({ id: 'subject', type: 'slider', props: { label: 'Opens at', min: 0, max: 24, step: 0.5, value: 8.5, withValue: true, format: { style: 'time', hourCycle: 'h23' } } });
    const formatTime = (slider.subject as UpdatingElement & { valueFormatter: (value: number) => string }).valueFormatter;
    expect(squash(formatTime(8.5)).replace(/^0/u, '')).to.equal('8:30');
    const duration = await mount({ id: 'subject', type: 'slider', props: { label: 'Length', min: 0, max: 8, step: 0.25, value: 2.5, withValue: true, format: { style: 'duration', unitDisplay: 'long' } } }, 'en-US');
    expect(squash((duration.subject as UpdatingElement & { valueFormatter: (value: number) => string }).valueFormatter(2.5))).to.match(/2 hours?.*30 minutes?/u);
  });

  it('keeps the lite chart legend free of a total while formatting its value axis', async () => {
    const { subject } = await mount({ id: 'subject', type: 'chart', props: { label: 'Sales', labels: ['Mon', 'Tue'], datasets: [{ label: 'Sales', data: [1200, 2400] }], withLegend: true, format: { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 } } });
    const text = squash(subject.shadowRoot!.textContent);
    expect(text).to.include(squash(new Intl.NumberFormat('fr', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(1200)).slice(0, 2));
    const legendText = subject.shadowRoot!.querySelector('[part~="legend-text"]');
    expect(squash(legendText?.textContent)).to.equal('');
  });
});

describe('number formats: signs and the unlocalized fallback', () => {
  type DurationFormatter = new (locale: string, options: { style: string }) => { format(value: Record<string, number>): string };
  const DurationFormat = (Intl as unknown as { DurationFormat?: DurationFormatter }).DurationFormat;

  it('lets the locale place the sign of a negative duration', () => {
    const format = numberFormatter({ style: 'duration', unit: 'hour' }, 'sw');
    const expected = DurationFormat
      ? new DurationFormat('sw', { style: 'short' }).format({ hours: -2 })
      : new Intl.NumberFormat('sw', { style: 'unit', unit: 'hour', unitDisplay: 'short' }).format(-2);
    expect(format(-2)).to.equal(expected);
  });

  it('keeps the sign where the locale pattern for the amount drops it', () => {
    const format = numberFormatter({ style: 'duration', unit: 'hour', unitDisplay: 'long' }, 'he');
    expect(format(-2)).to.not.equal(format(2));
  });

  it('formats a role without a view locale in English, not the platform default', () => {
    const props = numberFormatProperties({ format: { style: 'decimal', maximumFractionDigits: 1 } }) as { valueFormatter: (value: number) => string };
    expect(props.valueFormatter(1234.5)).to.equal(new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(1234.5));
  });
});
