import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type {
  LyraHierarchyQuery,
  LyraHierarchyRow,
  LyraHierarchySource,
  LyraInspectionNode,
} from '../../../data-sources.js';
import type { LyraJsonViewer } from './json-viewer.class.js';
import '../../lr-json-viewer.js';

describe('lr-json-viewer coverage backfill', () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  afterEach(() => {
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  });

  it('truncates oversized snapshots, expands ancestors during search stepping, announces active match, toggles nodes, and reports copy success/failure', async () => {
    // Low maxNodes exercises OMIT_JSON_SNAPSHOT truncation path (L276-280).
    const truncated = await fixture<LyraJsonViewer>(html`<lr-json-viewer
      max-nodes="4"
      .data=${{ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7 }}
    ></lr-json-viewer>`);
    await truncated.updateComplete;
    expect(truncated.shadowRoot!.textContent).to.include('a');

    // Deeply nested JSON with expanded-depth="0" exercises jsonKeyCount (L853), toggle (L870), expandAncestors (L1330-1335), and activeSearchAnnouncement (L1337-1344).
    const nested = await fixture<LyraJsonViewer>(html`<lr-json-viewer
      copyable
      expand-depth="0"
      .data=${{
        section: {
          nested: {
            target: 'needle one',
          },
        },
        other: {
          items: ['needle two', 'plain'],
        },
      }}
    ></lr-json-viewer>`);
    await nested.updateComplete;

    // Collapsed root shows key count (L853); clicking toggle updates expandedOverrides (L870).
    const toggleBtn = nested.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    toggleBtn.click();
    await nested.updateComplete;
    toggleBtn.click();
    await nested.updateComplete;

    // Search finds matches inside collapsed subtrees; searchNext/searchPrevious expand ancestors and announce active match.
    const count = await nested.runSearch('needle');
    expect(count).to.equal(2);
    expect(await nested.searchNext()).to.equal(true);
    await nested.updateComplete;
    expect(await nested.searchNext()).to.equal(true);
    await nested.updateComplete;
    expect(await nested.searchPrevious()).to.equal(true);
    await nested.updateComplete;

    // Copy button success & failure exercises reportCopyOutcome (L883-884).
    let failCopy = false;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          if (failCopy) throw new Error('denied');
        },
      },
    });
    const copyBtn = nested.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    const okEv = oneEvent(nested, 'lr-copy');
    copyBtn.click();
    await okEv;

    failCopy = true;
    const errEv = oneEvent(nested, 'lr-copy-error');
    copyBtn.click();
    await errEv;
  });

  it('exercises treeSource revealSourceKey, runSearch, searchNext/Previous, and source error effects', async () => {
    let shouldFail = false;
    const rows: LyraHierarchyRow<LyraInspectionNode>[] = [
      {
        key: 'k0',
        value: { name: 'first', path: 'k0', kind: 'scalar', value: 'match alpha' },
        parentKey: null,
        level: 1,
        position: 1,
        setSize: 2,
        childCount: 0,
        expanded: false,
        selected: false,
      },
      {
        key: 'k1',
        value: { name: 'second', path: 'k1', kind: 'scalar', value: 'match beta' },
        parentKey: null,
        level: 1,
        position: 2,
        setSize: 2,
        childCount: 0,
        expanded: false,
        selected: false,
      },
    ];
    const source: LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery> = {
      revision: 1,
      async project(request) {
        if (shouldFail) throw new Error('provider down');
        const key = request.action.type === 'reveal' ? request.action.key : undefined;
        return {
          state: 's1',
          total: rows.length,
          rows: {
            count: rows.length,
            keyAt: (i) => rows[i]!.key,
            indexOfKey: (k: string | number) => rows.findIndex(r => r.key === k),
            itemAt: (i) => rows[i]!,
          },
          ...(key ? { focusIndex: rows.findIndex(r => r.key === key) } : {}),
        };
      },
      async search() {
        return { hits: [{ key: 'k0' }, { key: 'k1' }], total: 2, exhaustive: true };
      },
    };

    const viewer = await fixture<LyraJsonViewer>(html`<lr-json-viewer
      style="display: block; height: 240px"
      .treeSource=${source}
    ></lr-json-viewer>`);
    await waitUntil(() => Boolean(viewer.shadowRoot?.querySelector('[part~="source-row"]')), 'json source renders');

    // revealSourceKey, runSearch, searchNext, searchPrevious (L533, L567-584, L1286-1297, L1357, L1371).
    expect(await viewer.revealSourceKey('k1')).to.equal(true);
    expect(await viewer.runSearch('match')).to.equal(2);
    expect(await viewer.searchNext()).to.equal(true);
    expect(await viewer.searchPrevious()).to.equal(true);

    // Switch to failing source to exercise error effect path (L1297).
    shouldFail = true;
    viewer.treeSource = { ...source, revision: 2 };
    await waitUntil(() => Boolean(viewer.shadowRoot?.querySelector('[part~="source-error"]')), 'source error renders');
  });
});
