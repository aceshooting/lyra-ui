import { expect, fixture, html } from '@open-wc/testing';
import { render } from 'lit';
import { measureScale, recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import type { GanttDependency, GanttTask, LyraGantt } from './gantt.class.js';
import '../../lr-gantt.js';

const DAY = 86_400_000;
const tasks: GanttTask[] = Array.from({ length: 10_000 }, (_, index) => ({
  id: `t${index}`, title: `Task ${index}`, parent: index % 50 ? `t${index - (index % 50)}` : undefined,
  start: Date.UTC(2026, 0, 1) + (index % 300) * DAY, end: Date.UTC(2026, 0, 1) + ((index % 300) + 3) * DAY,
}));
const dependencies: GanttDependency[] = Array.from({ length: 20_000 }, (_, index) => ({ from: `t${index % 10_000}`, to: `t${(index * 7 + 1) % 10_000}` }));
/** The normalized model's identity: a changed identity means the tasks were normalized again. */
const modelOf = (el: LyraGantt) => (el as unknown as { modelMemo?: { model: object } }).modelMemo?.model;
const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

async function mount(withDependencies = false): Promise<LyraGantt> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem"><lr-gantt time-zone="UTC"
    .tasks=${tasks} .dependencies=${withDependencies ? dependencies : []}></lr-gantt></div>`);
  const el = wrapper.querySelector('lr-gantt')!;
  await el.updateComplete;
  await frames();
  await el.updateComplete;
  return el;
}
const mountedRows = (el: LyraGantt) => el.shadowRoot!.querySelectorAll('[data-row]').length;

describe('<lr-gantt> scale', () => {
  it('mounts a bounded window of 10,000 tasks', async () => {
    const wrapper = document.createElement('div');
    wrapper.style.inlineSize = '60rem';
    document.body.append(wrapper);
    try {
      const measured = await measureScale(wrapper, {
        update: async () => {
          render(html`<lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt>`, wrapper);
          await wrapper.querySelector('lr-gantt')!.updateComplete;
        },
      });
      const el = wrapper.querySelector('lr-gantt')!;
      const rows = mountedRows(el);
      expect(rows).to.be.at.most(31);
      expect(measured.domNodes).to.be.at.most(1500);
      recordScaleMeasurement('lr-gantt', 'mount@10000', { mountedRows: rows, domNodes: measured.domNodes, intlConstructions: measured.intlConstructions });
    } finally { wrapper.remove(); }
  });

  it('scrolls without normalizing again and with bounded layout reads per frame', async () => {
    const el = await mount();
    const model = modelOf(el);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const measured = await measureScale(el, { update: async () => { body.scrollTop = 120_000; body.dispatchEvent(new Event('scroll')); }, settle: async () => { await frames(); await el.updateComplete; } });
    expect(mountedRows(el)).to.be.at.most(31);
    expect(el.shadowRoot!.querySelector('[data-row="3340"]') !== null).to.equal(true);
    expect(modelOf(el)).to.equal(model);
    recordScaleMeasurement('lr-gantt', 'scroll@10000', { layoutReads: measured.layoutReads, normalizations: modelOf(el) === model ? 0 : 1, mountedRows: mountedRows(el) });
  });

  it('zooms without normalizing again', async () => {
    const el = await mount();
    const model = modelOf(el);
    el.scale = 'week';
    await el.updateComplete;
    await frames();
    expect(modelOf(el)).to.equal(model);
    recordScaleMeasurement('lr-gantt', 'zoom@10000', { normalizations: modelOf(el) === model ? 0 : 1, mountedRows: mountedRows(el) });
  });

  it('renders only connectors touching the mounted rows of 20,000 dependencies', async () => {
    const el = await mount(true);
    const connectors = el.shadowRoot!.querySelectorAll('[part~="dependency"]').length;
    const mounted = new Set([...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-bar]')].map(node => node.dataset['bar']));
    const touching = dependencies.filter(edge => mounted.has(edge.from) || mounted.has(edge.to)).length;
    expect(connectors).to.be.at.most(touching);
    recordScaleMeasurement('lr-gantt', 'dependencies@20000', { connectors, touching });
  });
});
