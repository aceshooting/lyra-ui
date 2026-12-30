import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type {
  LyraHierarchyQuery,
  LyraHierarchyRow,
  LyraHierarchySource,
  LyraInspectionNode,
} from '../../../data-sources.js';
import type { LyraXmlViewer } from './xml-viewer.class.js';
import { flattenXmlRowsIfLarge, patchXmlFlatProjection } from './xml-legacy-rows.js';
import '../../lr-xml-viewer.js';

describe('lr-xml-viewer coverage backfill', () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  afterEach(() => {
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  });

  it('parses comments/CDATA/PI/self-closing tags, searches text matches with forceExpand, steps next/prev, highlights, copies, and adopts', async () => {
    const xml = `<?xml version="1.0"?>
<?target instruction?>
<root>
  <!-- a comment -->
  <item id="a" role="primary"><child>needle inside text</child><empty/></item>
  <item id="b"><child>second needle text</child><raw><![CDATA[cdata section]]></raw></item>
</root>`;
    const viewer = await fixture<LyraXmlViewer>(html`<lr-xml-viewer
      style="display: block; height: 260px"
      copyable
      expand-depth="0"
      .xml=${xml}
    ></lr-xml-viewer>`);
    await viewer.updateComplete;

    // Search text matches forces expansion of matching element + ancestors (L1122), then next/prev/clear (L1308-1324).
    const count = await viewer.search('needle');
    expect(count).to.be.greaterThan(1);
    expect(await viewer.searchNext()).to.equal(true);
    expect(await viewer.searchPrevious()).to.equal(true);
    viewer.clearSearch();
    await viewer.updateComplete;
    expect(await viewer.searchNext()).to.equal(false);
    expect(await viewer.searchPrevious()).to.equal(false);

    // Node-path anchors: attribute path sets activeAttr, bare element path clears activeAttr (L1178, L1184).
    expect(await viewer.scrollToAnchor({ kind: 'node-path', path: [0, '@id'] })).to.equal(true);
    expect(await viewer.scrollToAnchor({ kind: 'node-path', path: [0] })).to.equal(true);

    // Highlights with valid node-path, invalid node-path, duplicate id, and non-node-path kind (L1233-1239).
    viewer.highlights = [
      { id: 'h1', anchor: { kind: 'node-path', path: [0] }, label: 'First item', tone: 'accent' },
      { id: 'h1', anchor: { kind: 'node-path', path: [1] }, label: 'Dup id' },
      { id: 'h-bad', anchor: { kind: 'node-path', path: [999] }, label: 'Missing' },
      { id: 'h-other', anchor: { kind: 'page', page: 1 }, label: 'Other kind' },
    ];
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelectorAll('[part~="node"][data-highlight]').length).to.equal(1);

    // Copy serialized XML: success emits lr-copy, rejection emits lr-copy-error (L530, L1414-1418).
    let shouldFail = false;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          if (shouldFail) throw new Error('clipboard denied');
        },
      },
    });
    const copyBtn = viewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    const okEvent = oneEvent(viewer, 'lr-copy');
    copyBtn.click();
    await okEvent;

    shouldFail = true;
    const failEvent = oneEvent(viewer, 'lr-copy-error');
    copyBtn.click();
    await failEvent;

    // Adopt into an iframe document to exercise adoptedCallback (L966).
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="adopt-xml" style="width: 300px; height: 200px"></iframe>`);
    await waitUntil(() => Boolean(frame.contentDocument?.body));
    frame.contentDocument!.body.append(viewer);
    await viewer.updateComplete;
    viewer.remove();
  });

  it('exercises treeSource revealSourceKey, node-path anchor, searchNext/searchPrevious, and source copy button', async () => {
    const items: LyraHierarchyRow<LyraInspectionNode>[] = [
      {
        key: '[0]',
        value: { name: 'alpha', path: '[0]', kind: 'element', value: 'hit' },
        parentKey: null,
        level: 1,
        position: 1,
        setSize: 2,
        childCount: 0,
        expanded: false,
        selected: false,
      },
      {
        key: '[1]',
        value: { name: 'beta', path: '[1]', kind: 'scalar', value: 'hit two' },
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
        const key = request.action.type === 'reveal' ? request.action.key : undefined;
        return {
          state: 's1',
          total: items.length,
          rows: {
            count: items.length,
            keyAt: (i) => items[i]!.key,
            indexOfKey: (k: string | number) => items.findIndex(r => r.key === k),
            itemAt: (i) => items[i]!,
          },
          ...(key ? { focusIndex: items.findIndex(r => r.key === key) } : {}),
        };
      },
      async search() {
        return { hits: [{ key: '[0]' }, { key: '[1]' }], total: 2, exhaustive: true };
      },
      async copy(request) {
        return `<node key="${request.key ?? 'document'}"/>`;
      },
    };

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    });

    const viewer = await fixture<LyraXmlViewer>(html`<lr-xml-viewer
      style="display: block; height: 240px"
      copyable
      .treeSource=${source}
    ></lr-xml-viewer>`);
    await waitUntil(() => Boolean(viewer.shadowRoot?.querySelector('[part~="source-row"]')), 'xml source rows render');

    // revealSourceKey & node-path anchor in treeSource mode (L565-583, L1167).
    expect(await viewer.revealSourceKey('[1]')).to.equal(true);
    expect(await viewer.scrollToAnchor({ kind: 'node-path', path: [0] })).to.equal(true);

    // Search + searchNext + searchPrevious in treeSource mode (L1274, L1308, L1320).
    expect(await viewer.search('hit')).to.equal(2);
    expect(await viewer.searchNext()).to.equal(true);
    expect(await viewer.searchPrevious()).to.equal(true);

    // Click copy button in treeSource mode (L624).
    const copyBtn = viewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]');
    if (copyBtn) {
      const copied = oneEvent(viewer, 'lr-copy');
      copyBtn.click();
      await copied;
    }

    // Over-limit search after an active search transitions sourceQuery back to '' and emits matchCountExact: false (L874).
    const changes: Array<{ matchCount: number; matchCountExact: boolean }> = [];
    viewer.addEventListener('lr-search-change', (event) => {
      const detail = (event as CustomEvent<{ matchCount: number; matchCountExact: boolean }>).detail;
      changes.push({ matchCount: detail.matchCount, matchCountExact: detail.matchCountExact });
    });
    expect(await viewer.search('a'.repeat(4_100))).to.equal(0);
    viewer.clearSearch();
    await viewer.updateComplete;
    expect(changes.some((entry) => entry.matchCount === 0 && entry.matchCountExact === false)).to.equal(true);
  });

  it('reveals attributes past MAX_RENDERED_ATTRIBUTES, handles clearSearch inside searchNext, and coalesces same-tick toggles', async () => {
    const attrs = Array.from({ length: 260 }, (_, i) => `a${i}="v${i}"`).join(' ');
    const xml = `<root><wide ${attrs}/><branchA><leaf>needle one</leaf></branchA><branchB><leaf>needle two</leaf></branchB></root>`;
    const viewer = await fixture<LyraXmlViewer>(html`<lr-xml-viewer
      style="display: block; height: 220px"
      .xml=${xml}
    ></lr-xml-viewer>`);
    await viewer.updateComplete;

    // Attribute past MAX_RENDERED_ATTRIBUTES (256) sets extraAttr and reveals it.
    expect(await viewer.scrollToAnchor({ kind: 'node-path', path: [0, '@a258'] })).to.equal(true);
    expect(viewer.shadowRoot!.textContent).to.include('a258');

    // Clearing search inside lr-search-change during searchNext causes scrollActiveMatchIntoView to bail cleanly.
    expect(await viewer.search('needle')).to.be.greaterThan(1);
    let cleared = false;
    viewer.addEventListener('lr-search-change', () => {
      if (!cleared) {
        cleared = true;
        viewer.clearSearch();
      }
    });
    expect(await viewer.searchNext()).to.equal(true);
    expect(cleared).to.equal(true);

    // Two synchronous sibling toggle clicks in the same tick clear pendingSingleToggle (toggles[1]=branchA, toggles[3]=branchB).
    const toggles = [...viewer.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="toggle"]')];
    expect(toggles.length).to.be.greaterThan(3);
    toggles[1]!.click();
    toggles[3]!.click();
    await viewer.updateComplete;
    expect(toggles[1]!.getAttribute('aria-expanded')).to.equal('false');
    expect(toggles[3]!.getAttribute('aria-expanded')).to.equal('false');
  });

  it('handles patchXmlFlatProjection boundaries, sibling leaves, nested expansions, and budget overflows', () => {
    const parser = new DOMParser();
    const items = Array.from({ length: 210 }, (_, i) => `<item id="${i}"/>`).join('');
    const doc = parser.parseFromString(
      `<root><branch><inner><g1/><g2/></inner>branch-text</branch><!-- sibling-comment --><empty/>${items}</root>`,
      'application/xml',
    );
    const root = doc.documentElement;
    const childCounts = new WeakMap<Node, number>();
    const countNodes = (el: Element): void => {
      let count = 0;
      for (let node = el.firstChild; node; node = node.nextSibling) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          count += 1;
          countNodes(node as Element);
        } else if (node.nodeType === Node.COMMENT_NODE || (node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) {
          count += 1;
        }
      }
      childCounts.set(el, count);
    };
    countNodes(root);

    const allExpanded = () => true;
    const full = flattenXmlRowsIfLarge(root, 500, childCounts, allExpanded)!;
    expect(full).to.not.equal(null);

    // Guard returns: truncated previous, low maxRows, missing pathKey, 0-child element, unchanged expanded state.
    const truncated = flattenXmlRowsIfLarge(root, 205, childCounts, allExpanded)!;
    expect(truncated.truncated).to.equal(true);
    expect(patchXmlFlatProjection(truncated, '[0]', false, 500, childCounts, allExpanded) === undefined).to.equal(true);
    expect(patchXmlFlatProjection(full, '[0]', false, 200, childCounts, allExpanded) === undefined).to.equal(true);
    expect(patchXmlFlatProjection(full, '[999]', false, 500, childCounts, allExpanded) === undefined).to.equal(true);
    expect(patchXmlFlatProjection(full, '[1]', false, 500, childCounts, allExpanded) === undefined).to.equal(true);
    expect(patchXmlFlatProjection(full, '[0]', true, 500, childCounts, allExpanded) === undefined).to.equal(true);

    // Collapse <branch> (followed immediately by root's sibling comment leaf at shallower depth):
    // skips branch's own text leaf and stops at <!-- sibling-comment --> without removing it.
    const collapsed = patchXmlFlatProjection(full, '[0]', false, 500, childCounts, allExpanded)!;
    expect(collapsed).to.not.equal(undefined);
    expect(collapsed).to.not.equal(null);
    expect(collapsed.rows.some((row) => row.kind === 'comment')).to.equal(true);
    expect(collapsed.rows.some((row) => row.kind === 'text')).to.equal(false);

    // Expand <branch> when initial direct children exceed remaining rows (initial.truncated -> undefined).
    expect(patchXmlFlatProjection(collapsed, '[0]', true, collapsed.rows.length + 1, childCounts, allExpanded) === undefined).to.equal(true);

    // Expand <branch> when direct children fit (remaining = 2 for <inner> + text), <inner> is expanded,
    // and <inner>'s grandchildren exceed remaining (collected.truncated -> undefined).
    expect(patchXmlFlatProjection(collapsed, '[0]', true, collapsed.rows.length + 2, childCounts, allExpanded) === undefined).to.equal(true);

    // Expand <branch> when remaining = 3: <inner> takes 1 (rem=2), its 2 grandchildren fit in collectXmlChildren (rem=2 -> 1 -> 0),
    // leaving sibling 'branch-text' on stack when remaining hits 0 (L218 -> undefined).
    expect(patchXmlFlatProjection(collapsed, '[0]', true, collapsed.rows.length + 3, childCounts, allExpanded) === undefined).to.equal(true);

    // Expand <branch> with ample room and already-expanded <inner> succeeds and restores all 4 rows.
    const expandedAgain = patchXmlFlatProjection(collapsed, '[0]', true, 500, childCounts, allExpanded)!;
    expect(expandedAgain).to.not.equal(undefined);
    expect(expandedAgain.rows.length).to.equal(full.rows.length);

    // Nested element absent from childCounts falls back to 0 children cleanly.
    const sparseCounts = new WeakMap<Node, number>();
    sparseCounts.set(root, childCounts.get(root)!);
    sparseCounts.set(root.children[0]!, childCounts.get(root.children[0]!)!);
    const expandedSparse = patchXmlFlatProjection(collapsed, '[0]', true, 500, sparseCounts, allExpanded)!;
    expect(expandedSparse).to.not.equal(undefined);
    expect(expandedSparse.rows.length).to.equal(collapsed.rows.length + 2);
  });
});
