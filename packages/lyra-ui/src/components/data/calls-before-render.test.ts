import { aTimeout, expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../test/expected-dev-warnings.js';
import '../lr-data-grid.js';
import '../lr-flow-canvas.js';
import '../lr-gantt.js';
import '../lr-graph.js';
import '../lr-heatmap.js';
import '../lr-knowledge-graph-explorer.js';
import '../lr-org-chart.js';
import '../lr-table.js';
import '../lr-virtual-list.js';
import type { LyraDataGrid } from '../lr-data-grid.js';
import type { LyraFlowCanvas } from '../lr-flow-canvas.js';
import type { LyraGantt } from '../lr-gantt.js';
import type { LyraGraph } from '../lr-graph.js';
import type { LyraHeatmap } from '../lr-heatmap.js';
import type { LyraKnowledgeGraphExplorer } from '../lr-knowledge-graph-explorer.js';
import type { LyraOrgChart } from '../lr-org-chart.js';
import type { LyraTable } from '../lr-table.js';
import type { LyraVirtualList } from '../lr-virtual-list.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> };

const rows = (count: number) => Array.from({ length: count }, (_, id) => ({ id: `r${id}`, name: `Row ${id}` }));

/** Runs `call` in the task that mounts the element, and in the task that gives a rendered one new data. */
function inTheTaskOf<T extends Host>(
  create: () => T,
  call: (el: T) => void,
  check: (el: T) => Promise<void> | void,
): void {
  for (const mounted of [false, true]) {
    it(mounted ? 'new data' : 'mounting', async () => {
      const box = await fixture<HTMLElement>(html`<div style="inline-size: 600px"></div>`);
      const el = create();
      if (mounted) {
        box.append(el);
        await el.updateComplete;
        await nextFrame();
        await nextFrame();
        call(el);
      } else {
        box.append(el);
        call(el);
      }
      await el.updateComplete;
      await check(el);
    });
  }
}

const make = <T extends Host>(name: string, props: object = {}): T =>
  Object.assign(document.createElement(name) as unknown as T, props);

describe('methods called in the task that changes the data', () => {
  for (const rowHeight of ['auto', 40] as const) {
    describe(`virtual list with row height ${rowHeight}`, () => {
      const create = () => {
        const el = make<LyraVirtualList>('lr-virtual-list', {
          rowHeight,
          renderItem: (item: unknown) => html`<div style="block-size: 40px">${(item as { name: string }).name}</div>`,
        });
        el.style.setProperty('--lr-virtual-list-height', '200px');
        return el;
      };
      describe('scrollToIndex', () => inTheTaskOf(create, (el) => {
        el.items = rows(500);
        el.scrollToIndex(10, { behavior: 'instant' });
        el.scrollToIndex(400, { behavior: 'instant' });
      }, async (el) => {
        await waitUntil(() => el.shadowRoot!.querySelector('[data-row-index="400"]') !== null, 'row 400 is rendered');
        expect(el.shadowRoot!.querySelector('[data-row-index="10"]') === null).to.equal(true);
      }));
    });
  }

  describe('virtual list with a waiting jump', () => {
    const mounted = async () => {
      const el = make<LyraVirtualList>('lr-virtual-list', {
        rowHeight: 40, items: rows(200), renderItem: (item: unknown) => html`${(item as { name: string }).name}`,
      });
      el.style.setProperty('--lr-virtual-list-height', '200px');
      await fixture(html`${el}`);
      await nextFrame();
      await nextFrame();
      return el;
    };
    const jump = (el: LyraVirtualList, index: number) => el.scrollToIndex(index, { align: 'start', behavior: 'instant' });

    it('jumps in the data that a range listener sets', async () => {
      expectDevWarning('change-in-update');
      const el = await mounted();
      el.addEventListener('lr-visible-range-change', () => { el.items = rows(100); jump(el, 80); }, { once: true });
      el.items = rows(3);
      jump(el, 1);
      await waitUntil(() => el.items.length === 100, 'the listener runs');
      await nextFrame();
      await nextFrame();
      expect(el.scrollContainer!.scrollTop).to.equal(3200);
    });

    it('gives it up for a scroll in a range listener', async () => {
      const el = await mounted();
      el.items = rows(3);
      await el.updateComplete;
      await nextFrame();
      await nextFrame();
      el.addEventListener('lr-visible-range-change', () => { el.scrollContainer!.scrollTop = 400; }, { once: true });
      el.items = rows(100);
      jump(el, 80);
      await waitUntil(() => el.scrollContainer!.scrollTop > 0, 'the list has moved');
      for (let frame = 0; frame < 4; frame++) await nextFrame();
      expect(el.scrollContainer!.scrollTop).to.equal(400);
    });

    it('gives it up for a scroll between the render and the jump', async () => {
      const el = await mounted();
      el.items = rows(300);
      jump(el, 80);
      queueMicrotask(() => { el.scrollContainer!.scrollTop = 400; });
      for (let frame = 0; frame < 4; frame++) await nextFrame();
      expect(el.scrollContainer!.scrollTop).to.equal(400);
    });

    for (const [name, act, top] of [
      ['a wheel turn', (el) => {
        el.scrollContainer!.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, bubbles: true }));
        el.scrollContainer!.scrollTop = 400;
      }, 400],
      ['a scroll by the page', (el) => { el.scrollContainer!.scrollTop = 400; }, 400],
      ['a newer active row', (el) => { el.activeItemId = 20; }, 640],
    ] as [string, (el: LyraVirtualList) => void, number][]) {
      it(`gives it up for ${name}`, async () => {
        const el = await mounted();
        el.items = rows(300);
        jump(el, 80);
        act(el);
        await waitUntil(() => Math.abs(el.scrollContainer!.scrollTop - top) <= 1, 'the newer position');
        for (let frame = 0; frame < 4; frame++) await nextFrame();
        expect(el.scrollContainer!.scrollTop).to.be.closeTo(top, 1);
      });
    }
  });

  describe('data grid scrollToIndex', () => {
    const create = () => {
      const el = make<LyraDataGrid>('lr-data-grid', {
        label: 'Rows', data: rows(3), columns: [{ field: 'name', label: 'Name' }],
      });
      el.style.blockSize = '240px';
      return el;
    };
    inTheTaskOf(create, (el) => {
      el.data = rows(1000);
      el.scrollToIndex(500);
    }, (el) => waitUntil(() => el.shadowRoot!.querySelector('[data-visible-index="500"]') !== null, 'row 500 is rendered'));

    it('gives a waiting jump up for a scroll', async () => {
      const el = await fixture<LyraDataGrid>(create());
      el.data = rows(1000);
      await el.updateComplete;
      await nextFrame();
      await nextFrame();
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      el.data = rows(900);
      el.scrollToIndex(500);
      body.scrollTop = 300;
      body.dispatchEvent(new Event('scroll'));
      for (let frame = 0; frame < 4; frame++) await nextFrame();
      expect(body.scrollTop).to.be.closeTo(300, 40);
    });
  });

  describe('gantt', () => {
    const create = () => make<LyraGantt>('lr-gantt', { timeZone: 'UTC', label: 'Plan' });
    const tasks = [
      { id: 'all', title: 'All', start: '2026-01-01', end: '2026-12-31' },
      ...Array.from({ length: 60 }, (_, index) => ({
        id: `t${index}`, parent: 'all', title: `Task ${index}`, start: '2026-11-01', end: '2026-11-05',
      })),
    ];
    const body = (el: LyraGantt) => el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    describe('scrollToDate', () => {
      const day = 86_400_000;
      let start = 0;
      inTheTaskOf(() => {
        start = 0;
        const el = create();
        el.addEventListener('lr-range-change', (event) => { start = event.detail.start.getTime(); });
        return el;
      }, (el) => {
        el.tasks = tasks;
        el.scrollToDate('2026-10-01');
      }, () => waitUntil(() => Math.abs(start - Date.UTC(2026, 9, 1)) < day, 'the date is at the start', { timeout: 4000 }));
    });
    describe('scrollToTask', () => inTheTaskOf(create, (el) => {
      el.tasks = tasks;
      el.scrollToTask('t50');
    }, (el) => waitUntil(() => body(el).scrollTop > 0 && body(el).scrollLeft > 0, 'the task is in view')));
    it('opens at the date asked for, not at the selected task', async () => {
      const el = create();
      let start = 0;
      el.addEventListener('lr-range-change', (event) => { start = event.detail.start.getTime(); });
      Object.assign(el, { tasks, selectedKey: 't50' });
      const box = await fixture<HTMLElement>(html`<div style="inline-size: 600px"></div>`);
      box.append(el);
      el.scrollToDate('2026-03-01');
      await waitUntil(() => Math.abs(start - Date.UTC(2026, 2, 1)) < 86_400_000, 'the date is at the start', { timeout: 4000 });
      expect(body(el).scrollTop).to.equal(0);
    });
    describe('collapseAll', () => inTheTaskOf(create, (el) => {
      el.tasks = tasks;
      el.collapseAll();
    }, (el) => { expect(el.shadowRoot!.querySelectorAll('[part="row-header"]').length).to.be.at.most(1); }));
  });

  describe('table', () => {
    const cell = (row: unknown) => (row as { name: string }).name;
    const create = () => make<LyraTable>('lr-table', {
      ariaLabel: 'Rows', rowKey: (row: unknown) => (row as { id: string }).id, rows: rows(2),
      columns: [
        { key: 'name', label: 'Name', cell, editTrigger: 'double-click' },
        { key: 'id', label: 'Id', cell, editTrigger: 'always' },
      ],
    });
    const editor = (el: LyraTable, row: string, column: string) =>
      el.cellElement(row, column)?.querySelector<HTMLInputElement>('[part="cell-editor"]') ?? null;
    describe('editCell opens an editor in a new row', () => inTheTaskOf(create, (el) => {
      el.rows = rows(4);
      el.editCell('r3', 'name');
    }, (el) => waitUntil(() => editor(el, 'r3', 'name') !== null, 'the editor is open')));
    describe('editCell focuses an editor in a new row', () => inTheTaskOf(create, (el) => {
      el.rows = rows(4);
      el.editCell('r3', 'id');
    }, (el) => waitUntil(() => editor(el, 'r3', 'id') !== null && el.shadowRoot!.activeElement === editor(el, 'r3', 'id'), 'the editor has focus')));

    for (const [name, act, focused] of [
      ['an unknown row', (el) => { el.editCell('missing', 'id'); }, true],
      ['a focus move', () => { document.querySelector<HTMLElement>('#elsewhere')!.focus(); }, false],
    ] as [string, (el: LyraTable) => void, boolean][]) {
      it(`${focused ? 'keeps' : 'gives up'} a waiting editor focus after ${name}`, async () => {
        const box = await fixture<HTMLElement>(html`<div><button id="elsewhere">Elsewhere</button></div>`);
        const el = create();
        box.append(el);
        await el.updateComplete;
        el.rows = rows(4);
        el.editCell('r3', 'id');
        act(el);
        await el.updateComplete;
        await nextFrame();
        expect(el.shadowRoot!.activeElement === editor(el, 'r3', 'id')).to.equal(focused);
      });
    }

    for (const reset of ['resetEditors', 'resetCellEditor'] as const) {
      it(`${reset} writes the new value into an edited field`, async () => {
        const el = await fixture<LyraTable>(create());
        el.columns = [{ key: 'name', label: 'Name', cell, editTrigger: 'always' }];
        await el.updateComplete;
        editor(el, 'r1', 'name')!.value = 'typed';
        el.rows = [{ id: 'r0', name: 'A' }, { id: 'r1', name: 'New' }];
        if (reset === 'resetEditors') el.resetEditors();
        else el.resetCellEditor('r1', 'name');
        await el.updateComplete;
        expect(editor(el, 'r1', 'name')!.value).to.equal('New');
      });
    }
  });

  describe('heatmap row and column selection', () => {
    const proposed: unknown[] = [];
    const create = () => {
      proposed.length = 0;
      const el = make<LyraHeatmap>('lr-heatmap', { multiple: true });
      el.addEventListener('lr-selection-change', (event) => {
        proposed.push(event.detail.selectedCells.map((cell) => `${cell.row}:${cell.col}`).join(' '));
        el.selectedCells = event.detail.selectedCells;
      });
      return el;
    };
    inTheTaskOf(create, (el) => {
      el.data = { kind: 'matrix', rowLabels: ['a', 'b'], colLabels: ['x', 'y'], values: [[1, 2], [3, 4]] };
      el.selectedCells = [{ row: 0, col: 0 }, { row: 0, col: 1 }];
      el.toggleRowSelection(0);
      el.toggleColumnSelection(1);
    }, async () => {
      await waitUntil(() => proposed.length === 2, 'both calls propose a selection');
      expect(proposed).to.deep.equal(['', '0:1 1:1']);
    });
  });

  describe('heatmap selection of data that has not rendered', () => {
    const mounted = async () => {
      const el = await fixture<LyraHeatmap>(make<LyraHeatmap>('lr-heatmap', {
        multiple: true, accessibleCells: true, cellInteractive: (_pos: unknown, value: number) => Number.isFinite(value),
        data: { kind: 'matrix', rowLabels: ['r'], colLabels: ['a', 'b', 'c'], values: [[1, 3, undefined as unknown as number]] },
      }));
      const proposed: number[] = [];
      el.addEventListener('lr-selection-change', (event) => { proposed.push(event.detail.selectedCells.length); });
      return { el, proposed };
    };
    for (const change of [{ domain: [0, 10] }, { midpoint: 2 }]) {
      it(`leaves out cells that ${Object.keys(change)[0]} makes inactive`, async () => {
        const { el, proposed } = await mounted();
        Object.assign(el, change);
        el.toggleRowSelection(0);
        await el.updateComplete;
        expect(proposed).to.deep.equal([2]);
      });
    }

    it('reports nothing for other data after a removal', async () => {
      const { el, proposed } = await mounted();
      const { parentElement } = el;
      const data = (count: number): LyraHeatmap['data'] => ({
        kind: 'matrix', rowLabels: ['r'], colLabels: Array.from({ length: count }, String), values: [Array.from({ length: count }, () => 1)],
      });
      el.data = data(4);
      el.toggleRowSelection(0);
      el.remove();
      el.data = data(5);
      parentElement!.append(el);
      await el.updateComplete;
      await nextFrame();
      expect(proposed).to.deep.equal([]);
    });

    it('ignores a call made before multiple is set', async () => {
      const { el, proposed } = await mounted();
      el.multiple = false;
      el.toggleRowSelection(0);
      el.multiple = true;
      await el.updateComplete;
      await nextFrame();
      expect(proposed).to.deep.equal([]);
    });

    it('carries out the calls made while it renders, in their order', async () => {
      const { el } = await mounted();
      const proposed: unknown[] = [];
      el.addEventListener('lr-selection-change', (event) => {
        proposed.push(event.detail.source);
        el.selectedCells = event.detail.selectedCells;
      });
      let pending = true;
      el.addController({ hostUpdate: () => {
        if (!pending) return;
        el.toggleRowSelection(1);
        el.toggleColumnSelection(0);
        pending = false;
      } });
      el.data = { kind: 'matrix', rowLabels: ['r', 's'], colLabels: ['a', 'b'], values: [[1, 2], [3, 4]] };
      await waitUntil(() => proposed.length === 2, 'both calls propose a selection');
      expect(proposed).to.deep.equal(['row', 'column']);
      expect(el.selectedCells.length).to.equal(3);
    });
  });

  describe('org chart fit', () => {
    const nodes = [
      { id: 'root', name: 'Root' },
      ...Array.from({ length: 4 }, (_, a) => ({ id: `a${a}`, name: `A ${a}`, parentId: 'root' })),
      ...Array.from({ length: 24 }, (_, b) => ({ id: `b${b}`, name: `B ${b}`, parentId: `a${b % 4}` })),
    ];
    const view = (el: LyraOrgChart) => [el.zoom, el.shadowRoot!.querySelector('[part="canvas"]')?.getAttribute('style')];
    inTheTaskOf(() => make<LyraOrgChart>('lr-org-chart', { label: 'People' }), (el) => {
      el.defaultExpandedDepth = 1;
      el.nodes = nodes as LyraOrgChart['nodes'];
      el.fit();
    }, async (el) => {
      await nextFrame();
      await nextFrame();
      await el.updateComplete;
      const reached = view(el);
      el.fit();
      await el.updateComplete;
      expect(reached).to.deep.equal(view(el));
    });

    const mountedIn = async (el: LyraOrgChart, width: number) => {
      const box = await fixture<HTMLElement>(html`<div style="inline-size: ${width}px"></div>`);
      box.append(el);
      for (let frame = 0; frame < 3; frame++) await nextFrame();
      await el.updateComplete;
    };
    const wide = () => make<LyraOrgChart>('lr-org-chart', { label: 'People', nodes: nodes as LyraOrgChart['nodes'] });

    it('keeps a zoom set after the call', async () => {
      const el = wide();
      el.fit();
      el.zoom = 1.5;
      await mountedIn(el, 600);
      expect(el.zoom).to.equal(1.5);
    });

    it('waits for the size of the next place while detached', async () => {
      const el = wide();
      await mountedIn(el, 900);
      el.remove();
      el.fit();
      await mountedIn(el, 300);
      const reached = view(el);
      el.fit();
      await el.updateComplete;
      expect(reached).to.deep.equal(view(el));
    });
  });

  describe('flow canvas', () => {
    const nodes = Array.from({ length: 6 }, (_, index) => ({ id: `n${index}`, label: `Node ${index}` }));
    const edges = nodes.slice(1).map((node, index) => ({ id: `e${index}`, source: `n${index}`, target: node.id }));
    for (const method of ['fit', 'focusNode'] as const) {
      describe(method, () => {
        const call = (el: LyraFlowCanvas) => {
          if (method === 'fit') el.fit({ padding: 60 });
          else el.focusNode('n5', { zoom: 1 });
        };
        const create = () => {
          const el = make<LyraFlowCanvas>('lr-flow-canvas', { label: 'Flow', nodes: [{ id: 'old', label: 'Old' }] });
          el.style.blockSize = '300px';
          return el;
        };
        inTheTaskOf(create, (el) => {
          el.nodes = nodes as unknown as LyraFlowCanvas['nodes'];
          el.edges = edges as LyraFlowCanvas['edges'];
          call(el);
        }, async (el) => {
          for (let frame = 0; frame < 4; frame++) await nextFrame();
          await el.updateComplete;
          const reached = el.viewport;
          call(el);
          for (const key of ['x', 'y', 'zoom'] as const) expect(reached[key], key).to.be.closeTo(el.viewport[key], 1);
        });
      });
    }
  });

  describe('flow canvas with a waiting fit', () => {
    const node = (id: string, x: number) => ({ id, label: id, position: { x, y: 0 } });
    const wheel = (deltaY: number) => (el: LyraFlowCanvas) => {
      el.shadowRoot!.querySelector('[part="viewport"]')!
        .dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
    };
    for (const [name, act, zoom, fits] of [
      ['a wheel turn that zooms', wheel(-100), 1, false],
      ['a wheel turn at the largest zoom', wheel(-100), Infinity, true],
      ['focusNode() with an unknown id', (el) => { el.focusNode('missing'); }, 1, true],
    ] as [string, (el: LyraFlowCanvas) => void, number, boolean][]) {
      it(`${fits ? 'keeps' : 'drops'} it after ${name}`, async () => {
        const el = make<LyraFlowCanvas>('lr-flow-canvas', { label: 'Flow', nodes: [node('a', 0)] });
        el.style.blockSize = '300px';
        await fixture(html`${el}`);
        await nextFrame();
        await nextFrame();
        el.setViewport({ x: 0, y: 0, zoom: Math.min(zoom, 1e6) });
        el.nodes = [node('a', 0), node('b', 4000)];
        el.fit();
        act(el);
        const before = el.viewport.zoom;
        await el.updateComplete;
        await nextFrame();
        await nextFrame();
        expect(el.viewport.zoom < before).to.equal(fits);
      });
    }
  });

  it('flow canvas opens at a viewport set right after fit()', async () => {
    const el = make<LyraFlowCanvas>('lr-flow-canvas', { label: 'Flow' });
    el.style.blockSize = '300px';
    await fixture(html`${el}`);
    await nextFrame();
    await nextFrame();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 4000, y: 0 } }];
    el.fit();
    el.setViewport({ x: 10, y: 20, zoom: 1 });
    for (let frame = 0; frame < 6; frame++) await nextFrame();
    expect(el.viewport).to.deep.equal({ x: 10, y: 20, zoom: 1 });
  });

  describe('graph', () => {
    const data = {
      nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
      edges: [{ id: 'ab', source: 'a', target: 'b' }],
    };
    for (const name of ['lr-graph', 'lr-knowledge-graph-explorer'] as const) {
      it(`${name} focuses a node that was just added`, async () => {
        const el = await fixture<LyraGraph | LyraKnowledgeGraphExplorer>(
          make<LyraGraph | LyraKnowledgeGraphExplorer>(name, { label: 'Graph', nodes: [{ id: 'old', label: 'Old' }] }),
        );
        const graph = name === 'lr-graph' ? el as LyraGraph : el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;
        await waitUntil(() => graph.getAttribute('aria-busy') === 'false', 'the graph is ready');
        el.nodes = data.nodes;
        el.edges = data.edges;
        expect(await el.focusNode('b')).to.equal(true);
      });
    }

    for (const name of ['lr-graph', 'lr-knowledge-graph-explorer'] as const) {
      it(`${name} keeps a waiting focusNode() after one with an unknown id`, async () => {
        const box = await fixture<HTMLElement>(html`<div></div>`);
        const el = make<LyraGraph | LyraKnowledgeGraphExplorer>(name, { label: 'Graph', ...data });
        box.append(el);
        const known = el.focusNode('b');
        expect(await el.focusNode('missing')).to.equal(false);
        expect(await known).to.equal(true);
      });
    }

    it('lets a later resetView() of a settled explorer win over focusNode()', async () => {
      const el = await fixture<LyraKnowledgeGraphExplorer>(make('lr-knowledge-graph-explorer', { label: 'Graph', ...data }));
      expect(await el.focusNode('a')).to.equal(true);
      const focused = el.focusNode('b', { zoom: 2 });
      el.resetView();
      expect(await focused).to.equal(false);
    });

    it('lets only the newest explorer call act, also while the explorer mounts', async () => {
      const box = await fixture<HTMLElement>(html`<div></div>`);
      const el = make<LyraKnowledgeGraphExplorer>('lr-knowledge-graph-explorer', { label: 'Graph', ...data });
      box.append(el);
      const first = el.focusNode('a');
      const second = el.focusNode('b');
      expect(await first).to.equal(false);
      expect(await second).to.equal(true);
      const graph = el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;
      const moved = oneEvent(graph, 'lr-viewport-change');
      el.nodes = [...data.nodes, { id: 'c', label: 'C' }];
      el.resetView();
      await Promise.race([moved, aTimeout(3000).then(() => { throw new Error('the camera did not move'); })]); // wait-reason: a bound for a missing event
    });
  });
});
