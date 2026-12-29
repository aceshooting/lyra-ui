import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import '../components/lr-agent-eval-dashboard.js';
import '../components/lr-bar-list.js';
import '../components/lr-image-editor.js';
import '../components/lr-json-viewer.js';
import '../components/lr-log-viewer.js';
import '../components/lr-pivot-table.js';
import '../components/lr-test-results.js';
import '../components/lr-todo-list.js';
import '../components/lr-treemap.js';
import '../components/lr-waterfall-chart.js';
import '../components/lr-xml-viewer.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> } & Record<string, unknown>;
interface Case {
  readonly name: string;
  readonly view: () => TemplateResult;
  /** The element that has the focus, and the one that must have it after `change`. */
  readonly from: string;
  readonly change: Record<string, unknown> | ((host: Host) => void);
  readonly to: string;
}

const inside = (host: Element, selector: string): HTMLElement | null => {
  const [outer, inner] = selector.split(' >> ');
  if (inner) return inside(inside(host, outer!) ?? host, inner);
  const [query, index] = selector.split(' @');
  return [...host.shadowRoot!.querySelectorAll<HTMLElement>(query!)].at(Number(index ?? 0)) ?? null;
};
const describeFocus = (host: Element): string => {
  const active = host.shadowRoot!.activeElement;
  return active ? `${active.localName}[${active.getAttribute('part') ?? ''}] ${(active.getAttribute('aria-label') ?? active.textContent ?? '').trim().slice(0, 40)}` : 'nothing';
};

const abc = (text: string) => ['a', 'b', 'c'].map((id) => ({ id, [text]: id.toUpperCase() }));
const todos = ['One', 'Two', 'Three'].map((text) => ({ text, action: text }));
const bars = [{ key: 'a', label: 'A', value: 3 }, { key: 'b', label: 'B', value: 2 }, { key: 'c', label: 'C', value: 1 }];
const steps = [{ id: 'a', label: 'A', value: 3 }, { id: 'b', label: 'B', value: 2 }, { id: 'c', label: 'C', value: 1 }];
const tests = (statuses: string[]) => [{ id: 's', name: 'Suite', tests: statuses.map((status, index) => ({ id: `t${index}`, name: `T${index}`, status, message: 'Why' })) }];
const runs = abc('label').map((run) => ({ ...run, status: 'done' }));
const logs = abc('message').map((entry) => ({ ...entry, level: 'info' }));
const sales = [{ region: 'N', city: 'x', v: 1 }, { region: 'S', city: 'y', v: 2 }];
const pivotFields = [{ id: 'region', label: 'Region' }, { id: 'city', label: 'City' }, { id: 'v', label: 'V', type: 'number' }];
const pixel = (): string => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  return canvas.toDataURL();
};
const pivot = () => html`<lr-pivot-table .data=${sales} .fields=${pivotFields} .rows=${['region', 'city']} .measures=${[{ field: 'v', aggregation: 'sum' }]}></lr-pivot-table>`;
const log = () => html`<lr-log-viewer style="block-size: 300px" .entries=${logs}></lr-log-viewer>`;
const image = () => html`<lr-image-editor .src=${pixel()} .tools=${['pen']}></lr-image-editor>`;

const CASES: readonly Case[] = [
  { name: 'test-results filter', view: () => html`<lr-test-results .suites=${tests(['passed', 'failed', 'passed'])}></lr-test-results>`,
    from: '[part="test-name"] @0', change: { suites: tests(['passed', 'failed', 'passed']).map((suite) => ({ ...suite, tests: suite.tests.slice(1) })) }, to: '[part="test-name"] @0' },
  { name: 'test-results toggle of a test that passes', view: () => html`<lr-test-results .suites=${tests(['failed', 'passed'])}></lr-test-results>`,
    from: '[part="test-expand-toggle"]', change: { suites: tests(['passed', 'passed']) }, to: '[part="test-name"] @0' },
  { name: 'agent-eval-dashboard runs', view: () => html`<lr-agent-eval-dashboard .runs=${runs}></lr-agent-eval-dashboard>`,
    from: '[part="run"] @2', change: { runs: runs.slice(0, 2) }, to: '[part="run"] @1' },
  { name: 'agent-eval-dashboard without runs', view: () => html`<lr-agent-eval-dashboard .runs=${runs}></lr-agent-eval-dashboard>`,
    from: '[part="run"]', change: { runs: [] }, to: '[part="base"]' },
  { name: 'json-viewer copy buttons', view: () => html`<lr-json-viewer copyable expand-depth="3" .data=${{ a: { b: 1 }, c: { d: 2 } }}></lr-json-viewer>`,
    from: '[part~="copy-button"] @-1', change: { copyable: false }, to: '[part~="toggle"] @0' },
  { name: 'xml-viewer', view: () => html`<lr-xml-viewer .xml=${'<r><a><b/></a><c><d/></c></r>'}></lr-xml-viewer>`,
    from: '[part~="toggle"] @-1', change: { xml: '<r><a><b/></a></r>' }, to: '[part~="toggle"] @-1' },
  { name: 'log-viewer Escape on a search button', view: log,
    from: '[part="next-match"]', change: (host) => { host.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true })); }, to: '[part="search-input"]' },
  { name: 'log-viewer evicted entry', view: log, from: '[part~="row"] @0', change: { entries: logs.slice(1) }, to: '[part~="row"] @0' },
  { name: 'log-viewer without entries', view: log, from: '[part~="row"] @1', change: { entries: [] }, to: '[part="viewport"]' },
  { name: 'image-editor tools locked by the crop box', view: image, from: '[data-tool="pen"]', change: { cropBox: true }, to: 'select[name="preset"]' },
  { name: 'image-editor split comparison', view: image, from: '.actions button @0', change: { comparison: 'split' }, to: '[part="comparison-slider"]' },
  { name: 'treemap order', view: () => html`<lr-treemap .nodes=${steps}></lr-treemap>`,
    from: 'g[data-index] @0', change: { nodes: [{ ...steps[0], value: 0.5 }, steps[1], steps[2]] }, to: 'g[data-index][aria-label^="A"]' },
  { name: 'treemap without nodes', view: () => html`<lr-treemap .nodes=${steps}></lr-treemap>`,
    from: 'g[data-index]', change: { nodes: [] }, to: '[part="base"]' },
  { name: 'waterfall-chart order', view: () => html`<lr-waterfall-chart label="W" .steps=${steps}></lr-waterfall-chart>`,
    from: 'g[data-step-index] @0', change: { steps: [steps[1], steps[2], steps[0]] }, to: 'g[data-step-index] @2' },
  { name: 'pivot-table order', view: pivot, from: '[part~="toggle"] @0',
    change: { data: [{ region: 'A', city: 'z', v: 1 }, ...sales].reverse(), rowSort: { by: 'label', direction: 'descending' } }, to: '[part~="toggle"][data-key*="N"]' },
  { name: 'pivot-table without records', view: pivot, from: '[part~="toggle"]', change: { data: [] }, to: '[part="base"]' },
  { name: 'bar-list rank', view: () => html`<lr-bar-list selectable .items=${bars}></lr-bar-list>`,
    from: '[part="toggle"] @0', change: { items: [{ ...bars[0], value: 0.5 }, bars[1], bars[2]] }, to: '[part="toggle"] @2' },
  { name: 'bar-list removal', view: () => html`<lr-bar-list selectable .items=${bars}></lr-bar-list>`,
    from: '[part="toggle"] @1', change: { items: [bars[0], bars[2]] }, to: '[part="toggle"] @1' },
  { name: 'todo-list removal', view: () => html`<lr-todo-list open .items=${todos}></lr-todo-list>`,
    from: '[part="action"] @1', change: { items: [todos[0], todos[2]] }, to: '[part="action"] @1' },
  { name: 'todo-list closed', view: () => html`<lr-todo-list open .items=${todos}></lr-todo-list>`,
    from: '[part="action"] @1', change: { open: false }, to: 'summary' },
  { name: 'todo-list without items', view: () => html`<lr-todo-list open .items=${todos}></lr-todo-list>`,
    from: '[part="action"]', change: { items: [] }, to: '[part="base"]' },
];

describe('focus when the focused element goes away', () => {
  const settle = async (host: Host): Promise<void> => { await host.updateComplete; await nextFrame(); await host.updateComplete; };

  for (const entry of CASES) {
    it(entry.name, async () => {
      const host = await fixture<Host>(entry.view());
      const outside = document.createElement('button');
      host.after(outside);
      const apply = (): void => {
        if (typeof entry.change === 'function') entry.change(host);
        else Object.assign(host, entry.change);
      };
      if (entry.from === '[part="next-match"]') {
        const search = inside(host, '[part="search-input"]') as HTMLInputElement;
        search.value = 'A';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        await host.updateComplete;
      }
      await waitUntil(() => inside(host, entry.from)?.matches(':enabled, :not(button, input, select)'), `no ${entry.from}`);
      await focusByKeyboard(inside(host, entry.from)!);
      await settle(host);
      apply();
      await settle(host);
      await waitUntil(() => host.shadowRoot!.activeElement !== null, `focus is lost: ${describeFocus(host)}`);
      const target = inside(host, entry.to);
      expect(target !== null, `no ${entry.to}`).to.equal(true);
      expect(host.shadowRoot!.activeElement === target, `focus is on ${describeFocus(host)}`).to.equal(true);
    });

    if (typeof entry.change === 'function') continue;
    it(`${entry.name}: stays outside`, async () => {
      const host = await fixture<Host>(entry.view());
      const outside = document.createElement('button');
      host.after(outside);
      await waitUntil(() => inside(host, entry.from), `no ${entry.from}`);
      inside(host, entry.from)!.focus();
      outside.focus();
      Object.assign(host, entry.change);
      await settle(host);
      expect(document.activeElement === outside).to.equal(true);
      outside.remove();
    });
  }

  it('leaves the focus where a handler of the next bar put it', async () => {
    const chart = await fixture<Host>(html`<lr-waterfall-chart label="W" .steps=${[...steps, { id: 'd', label: 'D', value: 4 }]}></lr-waterfall-chart>`);
    const outside = document.createElement('input');
    chart.after(outside);
    await waitUntil(() => inside(chart, 'g[data-step-index] @3'));
    await focusByKeyboard(inside(chart, 'g[data-step-index] @1')!);
    let passedOn = false;
    inside(chart, 'g[data-step-index] @2')!.addEventListener('focusin', () => { passedOn = true; outside.focus(); }, { once: true });
    chart['steps'] = [steps[0], steps[2], { id: 'd', label: 'D', value: 4 }];
    await settle(chart);
    expect(passedOn).to.equal(true);
    expect(document.activeElement === outside).to.equal(true);
    outside.remove();
  });
});
