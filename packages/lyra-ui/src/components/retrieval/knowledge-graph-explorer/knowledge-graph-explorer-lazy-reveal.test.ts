import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-popover.js';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraKnowledgeGraphExplorer } from './knowledge-graph-explorer.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

// Its own file: lr-button registers once per page, and must start undefined here while lr-popover is already defined.
describe('lr-knowledge-graph-explorer deferred detail popover reveal', () => {
  it('waits to open the detail popover until its deferred lr-button child is defined', async function () {
    oncePerPage(this);
    let releaseButton!: () => void;
    let buttonRequests = 0;
    const heldButton = new Promise<void>((resolve) => { releaseButton = resolve; });
    defineLazyChildren('knowledge-graph-explorer', {
      chip: () => import('../../lr-chip.js'),
      button: () => {
        buttonRequests += 1;
        return heldButton.then(() => import('../../lr-button.js'));
      },
    });
    expect(customElements.get('lr-popover') !== undefined, 'lr-popover is already defined').to.equal(true);
    expect(customElements.get('lr-button') === undefined, 'lr-button starts undefined').to.equal(true);

    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]}
      .edges=${[{ id: 'e1', source: 'a', target: 'b' }]}
    ></lr-knowledge-graph-explorer>`);
    // Gate detail-card loading on the same deferred promise so lr-entity-card's own loader
    // does not register lr-button before the test releases it.
    const seam = el as unknown as { loadOptionalDetails(): Promise<void> };
    const originalLoadDetails = seam.loadOptionalDetails;
    seam.loadOptionalDetails = async () => {
      await heldButton;
      await originalLoadDetails.call(el);
    };
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="graph"]')!.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      'graph nodes rendered',
      { timeout: 5000 },
    );

    const popover = (): LyraPopover => el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!;
    const nodes = [...el.shadowRoot!.querySelector('[part="graph"]')!.shadowRoot!.querySelectorAll<SVGGElement>('[part="node"]')];
    nodes[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 40, clientY: 40 }));

    await waitUntil(() => buttonRequests === 1, 'button import requested');
    // wait-reason: confirm the detail popover does not open with an undefined lr-button while loading.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(popover().open, 'detail popover stays closed while lr-button is pending').to.equal(false);

    // Activating another node while pending supersedes the first; releasing opens only the newer selection.
    nodes[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 60, clientY: 60 }));
    expect(popover().open, 'detail popover stays closed while superseded activation still waits').to.equal(false);

    releaseButton();
    await waitUntil(() => popover().open === true, 'detail popover opens once lr-button is defined', { timeout: 5000 });
    expect(el.selectedNodeId, 'newer selection wins').to.equal('b');
    expect(popover().accessibleLabel, 'popover opens for the newer node').to.equal('Beta');
    const pinButton = el.shadowRoot!.querySelector('[part="detail-popover"] lr-button');
    expect(pinButton !== null && pinButton.matches(':defined'), 'lr-button inside detail popover is defined').to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="detail-card"]')?.matches(':defined'), 'detail card is defined').to.equal(true);
  });
});
