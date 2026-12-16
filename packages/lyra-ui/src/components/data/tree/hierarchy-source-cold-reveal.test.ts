import { expect } from '@open-wc/testing';
import type { LyraHierarchyRow } from '../../../data-sources.js';
import { __resetHierarchySourceRuntimeForTesting } from '../../../internal/lazy-hierarchy-source.js';
import '../../lr-tree.js';
import '../../lr-file-tree.js';
import '../../lr-json-viewer.js';
import '../../lr-xml-viewer.js';
import '../../lr-mind-map.js';
import '../../lr-trace-tree.js';
import '../../lr-span-waterfall.js';
import '../../lr-task-list.js';

type Host = HTMLElement & { updateComplete: Promise<unknown>; treeSource: unknown; revealSourceKey(key: string): Promise<boolean> };
const span = { id: 'a', name: 'A', kind: 'tool', status: 'success', startMs: 100, endMs: 125 };
const inspection = { name: 'A', path: 'a', kind: 'scalar', value: 'one' };
const values: Record<string, object> = {
  'lr-tree': { id: 'a', label: 'A' },
  'lr-file-tree': { path: 'a', name: 'A', kind: 'file' },
  'lr-json-viewer': inspection,
  'lr-xml-viewer': inspection,
  'lr-mind-map': { id: 'a', label: 'A' },
  'lr-trace-tree': span,
  'lr-span-waterfall': span,
  'lr-task-list': { id: 'a', label: 'A', status: 'success' },
};

const UNLABELLED = new Set(['lr-json-viewer', 'lr-xml-viewer', 'lr-task-list']);

function source(value: object): { provider: unknown; actions: string[] } {
  const row: LyraHierarchyRow<unknown> = {
    key: 'a', value, parentKey: null, level: 1, position: 1, setSize: 1, childCount: 0, expanded: false, selected: false,
  };
  const actions: string[] = [];
  return { actions, provider: {
    revision: 1,
    async project(request: { action: { type: string } }) {
      actions.push(request.action.type);
      return {
        state: 'one', total: 1, summary: { startMs: 100, endMs: 200, total: 1, completed: 1 },
        rows: { count: 1, keyAt: () => 'a', itemAt: () => row, indexOfKey: () => 0 },
        ...(request.action.type === 'reveal' ? { focusIndex: 0 } : {}),
      };
    },
  } };
}

for (const [name, value] of Object.entries(values)) {
  for (const runtime of ['not loaded', 'loaded by another element'] as const) {
    for (const host of ['new', 'already rendered'] as const) {
      it(`reveals a provider key at once on a host whose runtime is bound late: ${name}, ${runtime}, ${host}`, async () => {
        if (runtime === 'not loaded') __resetHierarchySourceRuntimeForTesting();
        const el = document.createElement(name) as Host;
        if (!UNLABELLED.has(name)) el.setAttribute('label', 'Records');
        const { provider, actions } = source(value);
        if (host === 'new') el.treeSource = provider;
        document.body.append(el);
        try {
          if (host === 'already rendered') {
            await el.updateComplete;
            el.treeSource = provider;
          }
          expect(await el.revealSourceKey('a')).to.equal(true);
          expect(actions).to.include('reveal');
          el.treeSource = undefined;
          expect(await el.revealSourceKey('a')).to.equal(false);
        } finally {
          el.remove();
        }
      });
    }
  }
}

for (const [name, value] of Object.entries(values)) {
  it(`reveals a provider key while the first render is still held for its token styles: ${name}`, async () => {
    const el = document.createElement(name) as Host;
    if (!UNLABELLED.has(name)) el.setAttribute('label', 'Records');
    // What a page without a token stylesheet does: the first update waits for the fallback layer.
    const seam = el as unknown as { scheduleUpdate(): unknown };
    const schedule = seam.scheduleUpdate.bind(el);
    let held = true;
    seam.scheduleUpdate = () => {
      if (!held) return schedule();
      held = false;
      return new Promise((resolve) => setTimeout(resolve, 60)).then(schedule);
    };
    const { provider, actions } = source(value);
    el.treeSource = provider;
    document.body.append(el);
    try {
      expect(await el.revealSourceKey('a')).to.equal(true);
      expect(actions).to.include('reveal');
    } finally {
      el.remove();
    }
  });
}

type SearchHost = Host & { updateComplete: Promise<unknown>; search?(query: string): Promise<number>; runSearch?(query: string): Promise<number>; clearSearch(): void };
function searchable(value: object): { provider: unknown; actions: string[] } {
  const made = source(value);
  (made.provider as { search: unknown }).search = async () => ({ hits: [{ key: 'a' }], total: 1, exhaustive: true });
  return made;
}

for (const name of ['lr-json-viewer', 'lr-xml-viewer']) {
  for (const route of ['replaced', 'restored', 'search cleared'] as const) {
    it(`keeps a reveal requested with a search-host update pending: ${name}, ${route}`, async () => {
      const el = document.createElement(name) as SearchHost;
      const first = searchable(values[name]!);
      const second = searchable(values[name]!);
      el.treeSource = first.provider;
      document.body.append(el);
      try {
        expect(await el.revealSourceKey('a'), 'before').to.equal(true);
        if (route === 'search cleared') {
          expect(await (el.search ?? el.runSearch)!.call(el, 'A'), 'search').to.equal(1);
          el.clearSearch();
        } else {
          if (route === 'restored') {
            el.treeSource = undefined;
            await el.updateComplete;
          }
          el.treeSource = second.provider;
        }
        expect(await el.revealSourceKey('a'), 'after').to.equal(true);
      } finally {
        el.remove();
      }
    });
  }
}
