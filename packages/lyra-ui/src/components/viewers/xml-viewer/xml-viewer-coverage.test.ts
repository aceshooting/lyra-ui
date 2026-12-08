import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type {
  LyraHierarchyQuery,
  LyraHierarchyRow,
  LyraHierarchySource,
  LyraInspectionNode,
} from '../../../data-sources.js';
import type { LyraXmlViewer } from './xml-viewer.class.js';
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
  });
});
