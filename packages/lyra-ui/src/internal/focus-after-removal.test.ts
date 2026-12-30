import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { captureReentrantUpdateWarning } from '../../test/expected-lit-update.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import '../components/lr-agent-eval-dashboard.js';
import '../components/lr-bar-list.js';
import '../components/lr-color-picker.js';
import '../components/lr-image-editor.js';
import '../components/lr-json-viewer.js';
import '../components/lr-knowledge-base-admin.js';
import '../components/lr-log-viewer.js';
import '../components/lr-markdown-editor.js';
import '../components/lr-neighbor-list.js';
import '../components/lr-pivot-table.js';
import '../components/lr-rich-text-editor.js';
import '../components/lr-step.js';
import '../components/lr-stepper.js';
import '../components/lr-task-list.js';
import '../components/lr-test-results.js';
import '../components/lr-todo-list.js';
import '../components/lr-tree.js';
import '../components/lr-tree-item.js';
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

/** A row of a data tree: a child of the tree, or in the shadow root of the row above it. */
const treeRow = (root: Element, id: string): Host | undefined => {
  for (const row of [...root.children, ...root.shadowRoot!.querySelectorAll('lr-tree-item')] as Host[]) {
    if (row.localName !== 'lr-tree-item') continue;
    const found = row['nodeId'] === id ? row : treeRow(row, id);
    if (found) return found;
  }
  return undefined;
};
const focusedRow = (root: DocumentOrShadowRoot): unknown => {
  const active = root.activeElement as Host | null;
  return active?.localName === 'lr-tree-item' ? focusedRow(active.shadowRoot!) ?? active['nodeId'] : undefined;
};
const neighborSource = () => ({
  revision: 1,
  records: {
    revision: 1,
    query: async () => ({ total: 1, rows: [{ key: 'node:a', order: 0, value: { kind: 'node', value: { id: 'a' } } }], summary: { nodes: 1, edges: 0 } }),
    lookup: async () => [],
    locate: async () => null,
  },
  scene: async () => { throw new Error('unused'); },
});

const abc = (text: string) => ['a', 'b', 'c'].map((id) => ({ id, [text]: id.toUpperCase() }));
const todos = ['One', 'Two', 'Three'].map((text) => ({ text, action: text }));
const bars = [{ key: 'a', label: 'A', value: 3 }, { key: 'b', label: 'B', value: 2 }, { key: 'c', label: 'C', value: 1 }];
const steps = [{ id: 'a', label: 'A', value: 3 }, { id: 'b', label: 'B', value: 2 }, { id: 'c', label: 'C', value: 1 }];
const tasks = abc('label').map((task) => ({ ...task, status: 'pending' }));
const neighbors = ['a', 'b', 'c'].map((id) => ({ relation: 'knows', direction: 'out', node: { id, label: id, type: 'person' } }));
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
const color = () => html`<lr-color-picker inline opacity swatches="#f00;#0f0;#00f"></lr-color-picker>`;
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
  { name: 'rich-text-editor readonly', view: () => html`<lr-rich-text-editor label="Text" value="<p>a</p>"></lr-rich-text-editor>`,
    from: '[data-action="bold"]', change: { readonly: true }, to: '[contenteditable], [part="content"] [tabindex]' },
  { name: 'markdown-editor to preview', view: () => html`<lr-markdown-editor label="Text" value="a"></lr-markdown-editor>`,
    from: 'textarea', change: { mode: 'preview' }, to: '[part="preview"]' },
  { name: 'markdown-editor to write', view: () => html`<lr-markdown-editor label="Text" value="a" mode="preview"></lr-markdown-editor>`,
    from: '[part="preview"]', change: { mode: 'write' }, to: 'textarea' },
  { name: 'markdown-editor action', view: () => html`<lr-markdown-editor label="Text" actions="bold italic"></lr-markdown-editor>`,
    from: '[data-action="italic"]', change: { actions: 'bold' }, to: '[data-action="bold"]' },
  { name: 'neighbor-list removal', view: () => html`<lr-neighbor-list .rows=${neighbors}></lr-neighbor-list>`,
    from: '[part="node-label"] @1', change: { rows: [neighbors[0], neighbors[2]] }, to: '[part="node-label"] @1' },
  { name: 'neighbor-list expand buttons', view: () => html`<lr-neighbor-list expandable .rows=${neighbors}></lr-neighbor-list>`,
    from: '[part="expand-button"] @1', change: { expandable: false }, to: '[part="node-label"] @1' },
  { name: 'neighbor-list expand buttons in a long list', view: () => html`<lr-neighbor-list expandable virtualize-at="0" style="--lr-virtual-list-height: 200px" .rows=${neighbors}></lr-neighbor-list>`,
    from: 'lr-virtual-list >> [part="expand-button"] @1', change: { expandable: false }, to: 'lr-virtual-list >> [part="node-label"] @1' },
  { name: 'neighbor-list that is no longer long', view: () => html`<lr-neighbor-list virtualize-at="2" style="--lr-virtual-list-height: 200px" .rows=${neighbors}></lr-neighbor-list>`,
    from: 'lr-virtual-list >> [part="node-label"] @1', change: { rows: [neighbors[0], neighbors[1]] }, to: '[part="node-label"] @1' },
  { name: 'neighbor-list without rows', view: () => html`<lr-neighbor-list .rows=${neighbors}></lr-neighbor-list>`,
    from: '[part="node-label"]', change: { rows: [] }, to: '[part="base"]' },
  { name: 'task-list removal', view: () => html`<lr-task-list reorderable .items=${tasks}></lr-task-list>`,
    from: '[part="item"] @1', change: { items: [tasks[0], tasks[2]] }, to: '[part="item"] @1' },
  { name: 'task-list order', view: () => html`<lr-task-list reorderable .items=${tasks}></lr-task-list>`,
    from: '[part="item"] @0', change: { items: [tasks[1], tasks[2], tasks[0]] }, to: '[part="item"] @2' },
  { name: 'task-list no longer reorderable', view: () => html`<lr-task-list reorderable .items=${tasks}></lr-task-list>`,
    from: '[part="item"] @1', change: { reorderable: false }, to: '[part="header"]' },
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
  { name: 'color-picker no longer inline', view: color, from: '[part="input"]', change: { inline: false }, to: '[part~="trigger"]' },
  { name: 'color-picker readonly', view: color, from: '[part~="swatch"] @1', change: { readonly: true }, to: '[part="input"]' },
  { name: 'color-picker swatches', view: color, from: '[part~="swatch"] @2', change: { swatches: '#f00;#0f0' }, to: '[part~="swatch"] @1' },
  { name: 'color-picker format button', view: color, from: '[part~="format-button"]', change: { withoutFormatToggle: true }, to: '[part="input"]' },
  { name: 'knowledge-base-admin tab', view: () => html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`,
    from: 'lr-knowledge-base >> lr-button', change: { activeTab: 'ingestion' }, to: '[role="tab"] @1' },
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
      expect((target!.getRootNode() as ShadowRoot).activeElement === target, `focus is on ${describeFocus(host)}`).to.equal(true);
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

  it('lr-stepper hands the focus to its container when its steps are no longer buttons', async () => {
    const stepper = await fixture<Host>(html`<lr-stepper clickable><lr-step name="a">A</lr-step><lr-step name="b">B</lr-step></lr-stepper>`);
    const step = stepper.querySelector('lr-step')!;
    await waitUntil(() => step.shadowRoot!.querySelector('[part="button"]'));
    await focusByKeyboard(step.shadowRoot!.querySelector<HTMLElement>('[part="button"]')!);
    stepper['clickable'] = false;
    await waitUntil(() => stepper.shadowRoot!.activeElement?.getAttribute('part') === 'stepper');
  });

  it('lr-tree moves on to the row beside a removed or disabled one, and to a branch that closes', async () => {
    const tree = await fixture<Host>(html`<lr-tree label="Rows">${['a', 'b', 'c', 'd'].map((id) => html`<lr-tree-item id=${id}>${id}</lr-tree-item>`)}
      <lr-tree-item id="p" expanded>p<lr-tree-item id="q" slot="children">q</lr-tree-item></lr-tree-item></lr-tree>`);
    const item = (id: string) => tree.querySelector<Host>(`#${id}`)!;
    await settle(tree);
    await focusByKeyboard(item('b'));
    item('b').remove();
    await waitUntil(() => document.activeElement?.id === 'c', 'after a removal');
    item('c')['disabled'] = true;
    await waitUntil(() => document.activeElement?.id === 'd', 'after disabling');
    await focusByKeyboard(item('q'));
    item('p')['expanded'] = false;
    await waitUntil(() => document.activeElement?.id === 'p', 'after closing');

    // Focus the reader gave away is not taken back.
    item('p').blur();
    await settle(tree);
    item('p').remove();
    await settle(tree);
    expect(document.activeElement === document.body).to.equal(true);
  });

  for (const elsewhere of ['outside', 'a'] as const) {
    it(`lr-tree leaves the focus on ${elsewhere === 'a' ? 'another row' : 'a button outside'} that took it right after a branch closed`, async () => {
      const root = await fixture(html`<div><lr-tree label="Rows"><lr-tree-item id="a">a</lr-tree-item>
        <lr-tree-item id="p" expanded>p<lr-tree-item id="q" slot="children">q</lr-tree-item></lr-tree-item></lr-tree><button id="outside">Outside</button></div>`);
      const tree = root.querySelector<Host>('lr-tree')!;
      await settle(tree);
      await focusByKeyboard(root.querySelector<HTMLElement>('#q')!);
      (root.querySelector('#p') as unknown as { collapse(): void }).collapse();
      root.querySelector<HTMLElement>(`#${elsewhere}`)!.focus();
      await settle(tree);
      await settle(tree);
      expect(document.activeElement?.id).to.equal(elsewhere);
    });
  }

  it('lr-stepper keeps the focus when its only step is removed', async () => {
    const stepper = await fixture<Host>(html`<lr-stepper clickable><lr-step name="a">A</lr-step></lr-stepper>`);
    const step = stepper.querySelector('lr-step')!;
    await waitUntil(() => step.shadowRoot!.querySelector('[part="button"]'));
    await focusByKeyboard(step.shadowRoot!.querySelector<HTMLElement>('[part="button"]')!);
    step.remove();
    await waitUntil(() => stepper.shadowRoot!.activeElement?.getAttribute('part') === 'base', describeFocus(stepper));
    stepper['label'] = 'Steps';
    await settle(stepper);
    expect(describeFocus(stepper)).to.match(/^div\[base\]/);
  });

  for (const [name, left, part] of [
    ['is emptied', [], 'base'],
    ['has only other, disabled steps left', [{ stepId: 'x', label: 'X', state: 'pending', disabled: true }], 'base'],
    ['has only its own steps left, all disabled', [{ stepId: 'a', label: 'A', state: 'pending', disabled: true }], 'step'],
  ] as const) {
    it(`lr-stepper keeps the focus when its array ${name}`, async () => {
      const stepper = await fixture<Host>(html`<lr-stepper .steps=${[{ stepId: 'a', label: 'A', state: 'current' }]}></lr-stepper>`);
      await focusByKeyboard(inside(stepper, '[part="step"]')!);
      stepper['steps'] = left;
      await settle(stepper);
      expect(stepper.shadowRoot!.activeElement?.getAttribute('part')).to.equal(part);
      stepper['label'] = 'Steps';
      await settle(stepper);
      expect(stepper.shadowRoot!.activeElement?.getAttribute('part')).to.equal(part);
    });
  }

  for (const clickable of [true, false]) {
    it(`lr-stepper hands the focus of its array to its ${clickable ? 'child steps' : 'container without buttons'}`, async () => {
      const stepper = await fixture<Host>(html`<lr-stepper ?clickable=${clickable} .steps=${[{ stepId: 'x', label: 'X', state: 'current' }]}><lr-step name="a">A</lr-step><lr-step name="b">B</lr-step></lr-stepper>`);
      await focusByKeyboard(inside(stepper, '[part="step"]')!);
      stepper['steps'] = [];
      await waitUntil(() => clickable
        ? document.activeElement === stepper.querySelector('lr-step')
        : stepper.shadowRoot!.activeElement?.getAttribute('part') === 'stepper', describeFocus(stepper));
    });
  }

  for (const [name, left] of [['emptied', []], ['replaced', [{ stepId: 'y', label: 'Y', state: 'current' }]]] as const) {
    it(`lr-stepper leaves the focus where an orientation listener put it while its array is ${name}`, async () => {
      const root = await fixture<HTMLElement>(html`<div><lr-stepper orientation-breakpoint-basis="viewport" .steps=${[{ stepId: 'a', label: 'A', state: 'current' }]}></lr-stepper><input aria-label="Outside"></div>`);
      const stepper = root.querySelector('lr-stepper') as unknown as Host;
      const outside = root.querySelector('input')!;
      await settle(stepper);
      await focusByKeyboard(inside(stepper, '[part="step"]')!);
      let turned = 0;
      stepper.addEventListener('lr-stepper-orientation-change', () => { turned += 1; outside.focus(); });
      Object.assign(stepper, { orientation: 'vertical', steps: left });
      await settle(stepper);
      expect(turned).to.equal(1);
      expect(document.activeElement === outside, describeFocus(stepper)).to.equal(true);
    });
  }

  it('lr-stepper keeps the scroll stop that its container became while it held the focus', async () => {
    const stepper = await fixture<Host>(html`<lr-stepper style="inline-size: 160px" .steps=${[{ stepId: 'a', label: 'A', state: 'current' }]}></lr-stepper>`);
    await focusByKeyboard(inside(stepper, '[part="step"]')!);
    stepper['steps'] = [];
    await settle(stepper);
    const base = inside(stepper, '[part="base"]')!;
    expect(stepper.shadowRoot!.activeElement === base).to.equal(true);
    Object.assign(stepper, { readonly: true, steps: Array.from({ length: 12 }, (_, index) => ({ stepId: `s${index}`, label: `Long step ${index}`, state: 'pending' })) });
    await waitUntil(() => base.getAttribute('tabindex') === '0', 'the overflowing strip becomes a tab stop');
    base.blur();
    expect(base.getAttribute('tabindex')).to.equal('0');
  });

  it('lr-tree goes to the row that closed over the focus, also when its data rows are gone at once', async () => {
    const data = [{ id: 'a', label: 'A' }, { id: 'p', label: 'P', children: [{ id: 'q', label: 'Q', children: [{ id: 'r', label: 'R' }] }] }];
    for (const close of [(row: Host) => { row['expanded'] = false; }, (row: Host) => { (row as unknown as { collapse(): void }).collapse(); }]) {
      const tree = await fixture<Host>(html`<lr-tree label="Rows" .data=${data}></lr-tree>`);
      const row = (id: string) => treeRow(tree, id);
      row('p')!['expanded'] = true;
      await waitUntil(() => row('q'));
      row('q')!['expanded'] = true;
      await waitUntil(() => row('r'));
      await settle(tree);
      await focusByKeyboard(row('r')!);
      close(row('p')!);
      await waitUntil(() => focusedRow(document) === 'p', 'focus is not on the closed row');
    }
  });

  for (const [removed, to] of [[['b', 'c'], 'd'], [['c', 'b'], 'd'], [['b', 'd', 'c', 'e'], 'a']] as const) {
    it(`lr-tree goes to ${to} when ${removed.join(', ')} are removed at once`, async () => {
      const tree = await fixture<Host>(html`<lr-tree label="Rows"></lr-tree>`);
      // Without the nodes a template leaves between them, which would outlast the rows.
      tree.replaceChildren(...['a', 'b', 'c', 'd', 'e'].map((id) => Object.assign(document.createElement('lr-tree-item'), { id, textContent: id })));
      await waitUntil(() => tree.querySelector<HTMLElement>('#a')!.tabIndex === 0);
      await settle(tree);
      await focusByKeyboard(tree.querySelector<HTMLElement>('#b')!);
      for (const id of removed) tree.querySelector(`#${id}`)!.remove();
      await waitUntil(() => document.activeElement?.localName === 'lr-tree-item');
      expect(document.activeElement!.id).to.equal(to);
    });
  }

  const branch = () => html`<lr-tree label="Rows"><lr-tree-item id="a">a</lr-tree-item><lr-tree-item id="p" expanded>p<lr-tree-item id="x" slot="children">x</lr-tree-item><lr-tree-item id="y" slot="children">y</lr-tree-item></lr-tree-item><lr-tree-item id="z">z</lr-tree-item></lr-tree>`;
  const TREE_CASES: ReadonlyArray<readonly [name: string, from: string, change: (tree: Host, row: (id: string) => Host) => void, to: string]> = [
    ['goes past the branch whose last row is removed', 'y', (_tree, row) => { row('y').remove(); }, 'z'],
    ['goes past the branch whose rows are all removed', 'y', (_tree, row) => { row('x').remove(); row('y').remove(); }, 'z'],
    ['goes to the row before when nothing follows', 'z', (_tree, row) => { row('z').remove(); }, 'y'],
    ['goes to a row that closes together with another change', 'y', (tree, row) => { tree['selection'] = 'multiple'; row('p')['expanded'] = false; }, 'p'],
    ['holds the focus itself when every row is removed', 'a', (tree) => { tree.replaceChildren(); }, 'tree'],
    ['holds the focus itself when every row is disabled', 'a', (_tree, row) => { for (const id of ['a', 'p', 'x', 'y', 'z']) row(id)['disabled'] = true; }, 'tree'],
  ];
  for (const [name, from, change, to] of TREE_CASES) {
    it(`lr-tree ${name}`, async () => {
      const tree = await fixture<Host>(branch());
      const row = (id: string): Host => tree.querySelector<Host>(`#${id}`)!;
      await settle(tree);
      await focusByKeyboard(row(from));
      change(tree, row);
      const reached = (): boolean => to === 'tree' ? tree.shadowRoot!.activeElement?.getAttribute('role') === 'tree' : document.activeElement === row(to);
      await waitUntil(reached, `focus is on ${document.activeElement?.id || document.activeElement?.localName}`);
      await settle(tree);
      expect(reached()).to.equal(true);
    });
  }

  for (const count of [3, 1_500]) {
    it(`lr-tree holds the focus itself when the last of ${count} data rows is gone or disabled`, async () => {
      const data = Array.from({ length: count }, (_, index) => ({ id: `r${index}`, label: `Row ${index}` }));
      for (const left of [[], data.map((item) => ({ ...item, disabled: true }))]) {
        const tree = await fixture<Host>(html`<lr-tree label="Rows" .data=${data}></lr-tree>`);
        await waitUntil(() => treeRow(tree, 'r0'));
        await settle(tree);
        await focusByKeyboard(treeRow(tree, 'r0')!);
        tree['data'] = left;
        const holds = (): boolean => tree.shadowRoot!.activeElement?.getAttribute('role') === 'tree';
        await waitUntil(holds, `focus is on ${describeFocus(tree)}`);
        tree['label'] = 'Other rows';
        await settle(tree);
        expect(holds()).to.equal(true);
      }
    });
  }

  it('lr-tree leaves the focus in a tree inside a row that took it right after a branch closed', async () => {
    const tree = await fixture<Host>(html`<lr-tree label="Outer"><lr-tree-item id="a">a<lr-tree label="Inner"><lr-tree-item id="inner">inner</lr-tree-item></lr-tree></lr-tree-item>
      <lr-tree-item id="p" expanded>p<lr-tree-item id="q" slot="children">q</lr-tree-item></lr-tree-item></lr-tree>`);
    await settle(tree);
    await focusByKeyboard(tree.querySelector<HTMLElement>('#q')!);
    (tree.querySelector('#p') as unknown as { collapse(): void }).collapse();
    tree.querySelector<HTMLElement>('#inner')!.focus();
    await settle(tree);
    await settle(tree);
    expect(document.activeElement?.id).to.equal('inner');
  });

  it('lr-stepper falls back to its container when a listener removes the step that would take the focus', async () => {
    const stepper = await fixture<Host>(html`<lr-stepper clickable active="a"><lr-step name="a">A</lr-step><lr-step name="b">B</lr-step><lr-step name="c" disabled>C</lr-step></lr-stepper>`);
    const step = (name: string) => stepper.querySelector<Host>(`lr-step[name="${name}"]`)!;
    await waitUntil(() => step('a').shadowRoot!.querySelector('[part="button"]'));
    await focusByKeyboard(step('a').shadowRoot!.querySelector<HTMLElement>('[part="button"]')!);
    let forced = 0;
    stepper.addEventListener('lr-step-change', () => { forced += 1; step('b').remove(); });
    step('a').hidden = true;
    await waitUntil(() => stepper.shadowRoot!.activeElement?.getAttribute('part') === 'stepper', describeFocus(stepper));
    expect(forced).to.equal(1);
  });

  it('lr-task-list leaves the focus in a field inside a row when rows stop being reorderable', async () => {
    const list = await fixture<Host>(html`<lr-task-list reorderable .items=${tasks.map((task) => ({ ...task, detail: 'More' }))}><input slot="detail-a" aria-label="Note"></lr-task-list>`);
    await settle(list);
    const toggle = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"] [aria-expanded="false"]')];
    for (const button of toggle) button.click();
    await settle(list);
    const input = list.querySelector('input')!;
    input.focus();
    expect(document.activeElement === input, 'the field can have the focus').to.equal(true);
    list['reorderable'] = false;
    await settle(list);
    expect(document.activeElement === input).to.equal(true);
  });

  it('lr-knowledge-base-admin leaves the focus in a panel that stays', async () => {
    const admin = await fixture<Host>(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`);
    await waitUntil(() => inside(admin, 'lr-knowledge-base >> lr-button'));
    await focusByKeyboard(inside(admin, 'lr-knowledge-base >> lr-button')!);
    admin['activeTab'] = 'ingestion';
    admin['activeTab'] = 'sources';
    await settle(admin);
    expect(admin.shadowRoot!.activeElement?.localName).to.equal('lr-knowledge-base');
  });

  it('lr-knowledge-base-admin leaves the focus where something else put it while its tab changes', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-knowledge-base-admin></lr-knowledge-base-admin><input aria-label="Outside"></div>`);
    const admin = root.querySelector('lr-knowledge-base-admin')!;
    const host = admin as unknown as Host;
    const outside = root.querySelector('input')!;
    await waitUntil(() => inside(host, 'lr-knowledge-base >> lr-button'));
    await focusByKeyboard(inside(host, 'lr-knowledge-base >> lr-button')!);
    admin.addController({ hostUpdated: () => { outside.focus(); } });
    admin.activeTab = 'ingestion';
    await settle(host);
    expect(document.activeElement === outside).to.equal(true);
  });

  it('leaves the focus in the first document when its host is adopted by another one during the update', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-task-list .items=${tasks.map((task) => ({ ...task, detail: 'More' }))}><input slot="detail-a" aria-label="Note"></lr-task-list><input id="outside" aria-label="Outside"><iframe title="Other document"></iframe></div>`);
    const list = root.querySelector('lr-task-list')!;
    const outside = root.querySelector<HTMLElement>('#outside')!;
    const other = root.querySelector('iframe')!.contentDocument!;
    await settle(list as unknown as Host);
    for (const button of list.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"] [aria-expanded="false"]')) button.click();
    await settle(list as unknown as Host);
    const note = list.querySelector('input')!;
    note.focus();
    expect(document.activeElement === note, 'the field can have the focus').to.equal(true);
    let moved = false;
    list.addController({ hostUpdated: () => {
      if (moved) return;
      moved = true;
      other.body.append(list);
      outside.focus();
    } });
    // The adoption asks for another update from inside this one.
    await captureReentrantUpdateWarning('lr-task-list', async () => {
      (list as unknown as Host)['items'] = tasks.slice(1);
      await waitUntil(() => moved);
      await nextFrame();
    });
    expect(document.activeElement === outside && other.activeElement === other.body).to.equal(true);
  });

  it('lr-neighbor-list keeps the focus when its source loses its center', async () => {
    const list = await fixture<Host>(html`<lr-neighbor-list .graphSource=${neighborSource()} .centerKey=${'node:c'}></lr-neighbor-list>`);
    await waitUntil(() => inside(list, '[part="node-label"]'));
    await focusByKeyboard(inside(list, '[part="node-label"]')!);
    list['centerKey'] = null;
    await waitUntil(() => list.shadowRoot!.activeElement?.getAttribute('part') === 'base', describeFocus(list));
  });

  it('makes no container focusable that cannot take the focus', async () => {
    const list = await fixture<Host>(html`<lr-neighbor-list .rows=${neighbors}></lr-neighbor-list>`);
    await focusByKeyboard(inside(list, '[part="node-label"]')!);
    list.inert = true;
    list['rows'] = [];
    await settle(list);
    expect(inside(list, '[part="base"]')!.hasAttribute('tabindex')).to.equal(false);
  });

  it('lr-rich-text-editor takes the focus of an app button whose toolbar goes away', async () => {
    const editor = await fixture<Host>(html`<lr-rich-text-editor label="Text" value="<p>a</p>"><button slot="toolbar-end">Own</button></lr-rich-text-editor>`);
    await waitUntil(() => inside(editor, '[data-action="bold"]')?.matches(':enabled'));
    await focusByKeyboard(editor.querySelector('button')!);
    editor['readonly'] = true;
    await waitUntil(() => editor.shadowRoot!.activeElement !== null, 'focus is lost');
    expect(editor.shadowRoot!.activeElement!.matches('[contenteditable], [part="content"] [tabindex]')).to.equal(true);
  });
});
