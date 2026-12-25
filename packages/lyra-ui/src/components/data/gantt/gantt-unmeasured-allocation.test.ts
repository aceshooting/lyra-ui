import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { RESOURCES, TASKS, bar, mountGantt, root } from '../../../../test/gantt-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraGantt } from './gantt.class.js';

const chart = (view = 'tasks') => html`<lr-gantt editable view=${view} time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
  .tasks=${TASKS} .resources=${RESOURCES}></lr-gantt>`;
const press = (target: Element, key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe('<lr-gantt> without a measured allocation', () => {
  it('renders its rows in a document without a window and lays out after moving to the page', async () => {
    const mount = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem"></div>`);
    const owner = document.implementation.createHTMLDocument('Detached editor');
    const el = owner.adoptNode(document.createElement('lr-gantt')) as LyraGantt;
    el.timeZone = 'UTC';
    el.tasks = TASKS;
    owner.body.append(el);
    await el.updateComplete;
    expect(el.ownerDocument.defaultView).to.equal(null);
    expect(root(el).querySelectorAll('[role="row"][data-row]').length).to.equal(TASKS.length);
    mount.append(document.adoptNode(el));
    await el.updateComplete;
    await waitUntil(() => (bar(el, 'spec')?.getBoundingClientRect().width ?? 0) > 0, 'the bars have no size on the page');
  });

  it('pages through rows and resizes the table while the chart is hidden', async () => {
    const el = await mountGantt(html`<lr-gantt style="display: none" time-zone="UTC" .tasks=${TASKS}></lr-gantt>`);
    const stop = () => root(el).querySelector<HTMLElement>('[data-grid] [tabindex="0"]')!;
    expect(press(stop(), 'PageDown').defaultPrevented).to.equal(true);
    await el.updateComplete;
    expect(stop().closest<HTMLElement>('[data-row]')!.dataset['row']).to.equal(String(TASKS.length - 1));
    const resized = oneEvent(el, 'lr-table-resize');
    press(root(el).querySelector('[part="splitter"]')!, 'End');
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect((await resized).detail.inlineSize).to.equal(`${6 * rem}px`);
  });

  it('scrolls to a date when the scroll box has no scrollTo method', async () => {
    const el = await mountGantt(chart(), '30rem');
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    Object.defineProperty(body, 'scrollTo', { configurable: true, value: undefined });
    el.scrollToDate('2026-03-12');
    expect(body.scrollLeft).to.be.greaterThan(0);
  });

  it('drops a held card that disappears in the same update as its reassignment', async () => {
    const el = await mountGantt(chart('resources'));
    await focusByKeyboard(bar(el, 'spec')!);
    await el.updateComplete;
    press(bar(el, 'spec')!, ' ');
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal('true');
    press(bar(el, 'spec')!, 'ArrowDown');
    el.tasks = TASKS.filter(task => task.id !== 'spec');
    await el.updateComplete;
    await el.updateComplete;
    expect(bar(el, 'spec') === null).to.equal(true);
    expect(root(el).querySelector('[data-preview]') === null).to.equal(true);
    expect(root(el).querySelectorAll('[data-grid] [tabindex="0"]').length).to.equal(1);
  });
});
