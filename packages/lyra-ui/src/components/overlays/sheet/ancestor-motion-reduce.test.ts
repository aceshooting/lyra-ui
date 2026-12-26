import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { registerDiagramRenderer, unregisterDiagramRenderer } from '../../viewers/diagram-viewer/diagram-renderer.js';
import '../../lr-action-bar.js';
import '../../lr-sheet.js';
import '../../lr-masonry.js';
import '../../lr-comment-thread.js';
import '../../lr-flame-graph.js';
import '../../lr-waterfall-chart.js';
import '../../lr-tree-select.js';
import '../../lr-editable.js';
import '../../lr-diagram-viewer.js';
import '../../lr-log-viewer.js';
import '../../lr-key-value-input.js';
import '../../lr-search-query-input.js';
import type { LyraActionBar } from '../../lr-action-bar.js';
import type { LyraSheet } from '../../lr-sheet.js';
import type { LyraMasonry } from '../../lr-masonry.js';
import type { LyraCommentThread } from '../../lr-comment-thread.js';
import type { LyraFlameGraph } from '../../lr-flame-graph.js';
import type { LyraWaterfallChart } from '../../lr-waterfall-chart.js';
import type { LyraTreeSelect } from '../../lr-tree-select.js';
import type { LyraEditable } from '../../lr-editable.js';
import type { LyraDiagramViewer } from '../../lr-diagram-viewer.js';
import type { LyraLogViewer } from '../../lr-log-viewer.js';
import type { LyraKeyValueInput } from '../../lr-key-value-input.js';
import type { LyraSearchQueryInput } from '../../lr-search-query-input.js';

describe('ancestor data-lr-motion="reduce" propagation', () => {
  it('disables CSS transitions and animations from an ancestor scope across all twelve components', async () => {
    registerDiagramRenderer(
      'mermaid',
      async () => '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40"/></svg>',
    );
    try {
      const host = await fixture<HTMLDivElement>(html`
        <div data-lr-motion="reduce">
          <lr-action-bar open count="2"><button type="button">Archive</button></lr-action-bar>
          <lr-sheet label="Motion sheet"><p>Body</p></lr-sheet>
          <lr-masonry columns="2"><div>Card A</div><div>Card B</div></lr-masonry>
          <lr-comment-thread .comments=${[{ id: '1', author: 'Ada', body: 'Hello' }]}></lr-comment-thread>
          <lr-flame-graph .data=${{ id: 'root', name: 'main', value: 100 }}></lr-flame-graph>
          <lr-waterfall-chart .steps=${[{ id: 'a', label: 'Start', value: 10 }]}></lr-waterfall-chart>
          <lr-tree-select label="Tree" .nodes=${[{ id: 'n1', label: 'Node 1' }]}></lr-tree-select>
          <lr-editable value="Editable value"></lr-editable>
          <lr-diagram-viewer format="mermaid" .code=${'graph TD; A-->B;'}></lr-diagram-viewer>
          <lr-log-viewer
            .entries=${[{ id: 'e1', message: 'Started', level: 'info', fields: { pid: 1 } }]}
          ></lr-log-viewer>
          <lr-key-value-input .value=${[{ key: 'HOST', value: 'localhost' }]}></lr-key-value-input>
          <lr-search-query-input
            value="status:open"
            .facets=${[{ key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }] }]}
          ></lr-search-query-input>
        </div>
      `);

      const actionBar = host.querySelector<LyraActionBar>('lr-action-bar')!;
      const sheet = host.querySelector<LyraSheet>('lr-sheet')!;
      const masonry = host.querySelector<LyraMasonry>('lr-masonry')!;
      const thread = host.querySelector<LyraCommentThread>('lr-comment-thread')!;
      const flame = host.querySelector<LyraFlameGraph>('lr-flame-graph')!;
      const waterfall = host.querySelector<LyraWaterfallChart>('lr-waterfall-chart')!;
      const treeSelect = host.querySelector<LyraTreeSelect>('lr-tree-select')!;
      const editable = host.querySelector<LyraEditable>('lr-editable')!;
      const diagram = host.querySelector<LyraDiagramViewer>('lr-diagram-viewer')!;
      const logViewer = host.querySelector<LyraLogViewer>('lr-log-viewer')!;
      const kvInput = host.querySelector<LyraKeyValueInput>('lr-key-value-input')!;
      const searchQuery = host.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;

      await Promise.all([
        actionBar.updateComplete,
        sheet.updateComplete,
        masonry.updateComplete,
        thread.updateComplete,
        flame.updateComplete,
        waterfall.updateComplete,
        treeSelect.updateComplete,
        editable.updateComplete,
        diagram.updateComplete,
        logViewer.updateComplete,
        kvInput.updateComplete,
        searchQuery.updateComplete,
      ]);
      await waitUntil(() => diagram.shadowRoot!.querySelector('[part="svg"]') !== null);

      try {
        await sheet.show();
        await sheet.updateComplete;

        // Force data-ready + data-animated on masonry base to test the CSS rule directly under ancestor reduce.
        const masonryBase = masonry.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
        masonry.relayout();
        masonryBase.setAttribute('data-animated', '');
        const masonryCard = masonry.children[0] as HTMLElement;

        const toolbar = actionBar.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
        const clearBtn = actionBar.shadowRoot!.querySelector<HTMLElement>('[part="clear-button"]')!;
        const panel = sheet.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
        const backdrop = sheet.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!;
        const submit = thread.shadowRoot!.querySelector<HTMLElement>('[part="submit-button"]')!;
        const flameToggle = flame.shadowRoot!.querySelector<HTMLElement>('[part="table-toggle"]')!;
        const wfToggle = waterfall.shadowRoot!.querySelector<HTMLElement>('[part="table-toggle"]')!;
        const trigger = treeSelect.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
        const expandIcon = treeSelect.shadowRoot!.querySelector<HTMLElement>('[part="expand-icon"]')!;
        const popup = treeSelect.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
        const preview = editable.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;
        const diagramSvg = diagram.shadowRoot!.querySelector<HTMLElement>('[part="svg"]')!;
        const logExpandIcon = logViewer.shadowRoot!.querySelector<HTMLElement>('[part="expand-icon"]')!;
        const kvBase = kvInput.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
        const searchSubmit = searchQuery.shadowRoot!.querySelector<HTMLElement>('[part="submit-button"]')!;
        const searchListbox = searchQuery.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

        expect(getComputedStyle(actionBar).minInlineSize).to.equal('0px');
        expect(getComputedStyle(toolbar).animationName).to.equal('none');
        expect(getComputedStyle(clearBtn).transitionProperty).to.equal('none');
        expect(getComputedStyle(panel).transitionProperty).to.equal('none');
        expect(getComputedStyle(backdrop).transitionProperty).to.equal('none');
        expect(getComputedStyle(masonryCard).transitionProperty).to.equal('none');
        expect(getComputedStyle(submit).transitionProperty).to.equal('none');
        expect(getComputedStyle(flameToggle).transitionProperty).to.equal('none');
        expect(getComputedStyle(wfToggle).transitionProperty).to.equal('none');
        expect(getComputedStyle(trigger).transitionProperty).to.equal('none');
        expect(getComputedStyle(expandIcon).transitionProperty).to.equal('none');
        expect(getComputedStyle(popup).transitionProperty).to.equal('none');
        expect(getComputedStyle(preview).transitionProperty).to.equal('none');
        expect(getComputedStyle(diagramSvg).transitionProperty).to.equal('none');
        expect(getComputedStyle(logExpandIcon).transitionProperty).to.equal('none');
        expect(getComputedStyle(kvBase).transitionProperty).to.equal('none');
        expect(getComputedStyle(searchSubmit).transitionProperty).to.equal('none');
        expect(getComputedStyle(searchListbox).transitionProperty).to.equal('none');

        // Clearing data-lr-motion on the ancestor restores motion tokens live.
        host.removeAttribute('data-lr-motion');
        expect(getComputedStyle(toolbar).animationName).to.equal('lr-action-bar-enter');
        expect(getComputedStyle(panel).transitionProperty).to.not.equal('none');
        expect(getComputedStyle(masonryCard).transitionProperty).to.include('transform');
        expect(getComputedStyle(expandIcon).transitionProperty).to.not.equal('none');
        expect(getComputedStyle(preview).transitionProperty).to.not.equal('none');
        expect(getComputedStyle(diagramSvg).transitionProperty).to.include('transform');
        expect(getComputedStyle(logExpandIcon).transitionProperty).to.include('transform');
        expect(getComputedStyle(kvBase).transitionProperty).to.not.equal('none');
        expect(getComputedStyle(searchSubmit).transitionProperty).to.not.equal('none');
      } finally {
        await sheet.hide();
      }
    } finally {
      unregisterDiagramRenderer('mermaid');
    }
  });
});
