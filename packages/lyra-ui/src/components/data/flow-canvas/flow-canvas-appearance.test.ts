import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-empty.js';
import '../../lr-flow-controls.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowNode } from '../../lr-flow-canvas.js';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf as centreOf } from '../../../../test/geometry.js';
import { nodes, edges } from '../../../../test/flow-canvas-fixtures.js';

describe('edge interaction target', () => {
  it('adds a transparent shared-size hit path that forwards edge activation', async () => {
    const el = (await fixture(html`<lr-flow-canvas .nodes=${nodes} .edges=${edges}></lr-flow-canvas>`)) as LyraFlowCanvas;
    await el.updateComplete;
    const hitArea = el.shadowRoot!.querySelector('[part="edge-hit-area"]') as SVGPathElement;
    expect((hitArea) != null).to.equal(true);
    expect(Number.parseFloat(getComputedStyle(hitArea).strokeWidth)).to.be.at.least(36);
    let detail: { edgeId: string } | undefined;
    el.addEventListener('lr-edge-activate', (event) => {
      detail = (event as CustomEvent).detail;
    });
    hitArea.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail?.edgeId).to.equal('a-b');
  });
});

describe('--lr-flow-canvas-node-selected-outline-color', () => {
  const currentFixture = async (): Promise<LyraFlowCanvas> => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    return el;
  };

  it('retints the selected node outline via the cssprop', async () => {
    const el = await currentFixture();
    el.style.setProperty('--lr-flow-canvas-node-selected-outline-color', 'rgb(10, 20, 30)');
    const node = el.shadowRoot!.querySelector('[part="node"][data-selected]') as HTMLElement;
    expect((node) != null).to.equal(true);
    expect(getComputedStyle(node).outlineColor).to.equal('rgb(10, 20, 30)');
  });

  it('renders byte-identically to the brand token default when unset', async () => {
    const el = await currentFixture();
    const node = el.shadowRoot!.querySelector('[part="node"][data-selected]') as HTMLElement;
    const unset = getComputedStyle(node).outlineColor;
    el.style.setProperty('--lr-flow-canvas-node-selected-outline-color', 'var(--lr-color-brand)');
    expect(getComputedStyle(node).outlineColor).to.equal(unset);
  });
});

describe('--lr-flow-canvas-node-hover-outline-color', () => {
  // Was a stylesheet-text regex pinning the :hover rule's `outline` declaration. The rendered form
  // below proves the same fallback chain AND that the rule actually wins its cascade under a real
  // pointer -- which a text match cannot see at all -- and it no longer breaks when that rule's
  // selector list is legitimately extended.
  it('falls back to --lr-color-border-strong when the cssprop is unset, under a real hover', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="inline-size: 600px; block-size: 300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    try {
      // A node card lays itself out after the canvas's own updateComplete, so a rect measured once
      // and dispatched once can miss it entirely; hoverUntilMatched re-reads the rect and
      // re-dispatches until :hover really matches.
      await hoverUntilMatched(node, 'the node never reported :hover under the real pointer');
      await waitUntil(
        () => getComputedStyle(node).outlineStyle !== 'none',
        'the hovered node drew no outline, so there is nothing to read the fallback off',
      );
      const unset = getComputedStyle(node).outlineColor;
      el.style.setProperty(
        '--lr-flow-canvas-node-hover-outline-color',
        'var(--lr-color-border-strong)',
      );
      expect(getComputedStyle(node).outlineColor).to.equal(unset);
      // ...and the property really is the knob, so the comparison above is not two no-ops agreeing.
      el.style.setProperty('--lr-flow-canvas-node-hover-outline-color', 'rgb(77, 66, 55)');
      expect(getComputedStyle(node).outlineColor).to.equal('rgb(77, 66, 55)');
    } finally {
      await resetMouse();
    }
  });

  it('cascades the cssprop onto [part="node"]', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.style.setProperty('--lr-flow-canvas-node-hover-outline-color', 'rgb(77, 66, 55)');
    const node = el.shadowRoot!.querySelector('[part="node"]') as HTMLElement;
    expect(getComputedStyle(node).getPropertyValue('--lr-flow-canvas-node-hover-outline-color').trim()).to.equal(
      'rgb(77, 66, 55)',
    );
  });
});

describe('connect-gesture and drop-active outline cssprop indirection', () => {
  it('retints the connect-invalid node outline via --lr-flow-canvas-node-connect-invalid-outline-color', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.style.setProperty('--lr-flow-canvas-node-connect-invalid-outline-color', 'rgb(11, 22, 33)');
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    node.setAttribute('data-connect-invalid', '');
    expect(getComputedStyle(node).outlineColor).to.equal('rgb(11, 22, 33)');
  });

  it('retints the connect-target node outline via --lr-flow-canvas-node-connect-target-outline-color', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.style.setProperty('--lr-flow-canvas-node-connect-target-outline-color', 'rgb(44, 55, 66)');
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    node.setAttribute('data-connect-target', '');
    expect(getComputedStyle(node).outlineColor).to.equal('rgb(44, 55, 66)');
  });

  it('retints the drop-active viewport outline via --lr-flow-canvas-drop-active-outline-color', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.style.setProperty('--lr-flow-canvas-drop-active-outline-color', 'rgb(77, 88, 99)');
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    viewportEl.setAttribute('data-drop-active', '');
    expect(getComputedStyle(viewportEl).outlineColor).to.equal('rgb(77, 88, 99)');
  });
});

describe('pointer feedback on nodes and edges', () => {
  // These assertions used to match the stylesheet TEXT with a regex, on the stated premise that
  // ':hover cannot be synthesized in this test runner'. That premise is wrong -- test/wtr-mouse.ts
  // drives a real pointer over Web Test Runner's own command channel, and several suites in this
  // repo already use it -- and the shortcut costs exactly the thing that matters here: a selector
  // being PRESENT in the sheet says nothing about whether it wins its cascade, which is the entire
  // failure mode this component's :hover/:active/[aria-pressed] rules keep running into. A regex
  // pinning a selector list is also broken by every legitimate edit to that list; this one was,
  // twice in one day. Everything below reads getComputedStyle on the real element under a real
  // pointer instead.

  // Two nodes spaced far enough apart that the drawn edge between them is a long horizontal run
  // with no node card over it -- the only way a pointer can land on the 1.5/2.5px stroke itself
  // rather than on the wide transparent [part='edge-hit-area'] twin painted immediately before it.
  const spacedNodes: FlowNode[] = [
    { id: 'a', position: { x: 0, y: 0 }, data: { label: 'Fetch' } },
    { id: 'b', position: { x: 600, y: 0 }, data: { label: 'Summarize' } },
  ];

  // A node card is a nested custom element (lr-flow-node) that lays itself out after the canvas's
  // own updateComplete resolves, so every rect measured straight off updateComplete is stale --
  // by pointer-press time the node had already moved 129px, which silently turned a "the press
  // changed the outline" assertion into "the pointer fell off the node". Two frames is the settle.
  async function settleLayout(): Promise<void> {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  }

  async function spacedFixture(selectEdge: boolean): Promise<LyraFlowCanvas> {
    const el = (await fixture(
      html`<lr-flow-canvas style="inline-size: 900px; block-size: 300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = spacedNodes;
    el.edges = edges;
    if (selectEdge) el.selectedEdgeIds = ['a-b'];
    await el.updateComplete;
    await settleLayout();
    return el;
  }

  it('gives an unselected node a rendered hover outline, and a heavier one while it is held', async () => {
    const el = await spacedFixture(false);
    el.style.setProperty('--lr-flow-canvas-node-hover-outline-color', 'rgb(1, 2, 3)');
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(
      getComputedStyle(node).outlineStyle,
      'sanity: a resting unselected node draws no outline at all',
    ).to.equal('none');
    try {
      await hoverUntilMatched(node, 'the unselected node never reported :hover');
      await waitUntil(
        () => getComputedStyle(node).outlineStyle !== 'none',
        'a hovered node drew no outline',
      );
      expect(getComputedStyle(node).outlineColor).to.equal('rgb(1, 2, 3)');
      const hoveredWidth = getComputedStyle(node).outlineWidth;

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(node).outlineWidth !== hoveredWidth,
        'a held node kept its hover outline weight',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  // [part='node'][data-selected], [part='node']:hover and [part='node']:active are all (0,2,0), so
  // source order alone settles them; the selected ring is declared first precisely so the pointer
  // states still read on top of it. Two literal paint hooks make that provable by colour rather
  // than by reading the sheet.
  it('layers hover and press feedback over an ALREADY-SELECTED node instead of freezing on its ring', async () => {
    const el = await spacedFixture(false);
    el.style.setProperty('--lr-flow-canvas-node-selected-outline-color', 'rgb(9, 9, 9)');
    el.style.setProperty('--lr-flow-canvas-node-hover-outline-color', 'rgb(1, 2, 3)');
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    await settleLayout();
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(
      getComputedStyle(node).outlineColor,
      'sanity: the selected paint hook must apply while resting',
    ).to.equal('rgb(9, 9, 9)');
    const restingWidth = getComputedStyle(node).outlineWidth;
    try {
      await hoverUntilMatched(node, 'the selected node never reported :hover');
      await waitUntil(
        () => getComputedStyle(node).outlineColor === 'rgb(1, 2, 3)',
        'a hovered selected node kept its static selected ring',
      );
      expect(getComputedStyle(node).outlineWidth).to.not.equal(restingWidth);

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(node).outlineWidth === restingWidth,
        'a held selected node never stepped its outline weight back up',
      );
      expect(getComputedStyle(node).outlineColor).to.equal('rgb(1, 2, 3)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('thickens an edge on hover, both on its own stroke and through its wide hit area', async () => {
    const el = await spacedFixture(false);
    const edge = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    const hitArea = el.shadowRoot!.querySelector('[part="edge-hit-area"]') as SVGPathElement;
    const resting = getComputedStyle(edge).strokeWidth;
    // A straight horizontal path has a zero-height geometry box, so its vertical centre IS the
    // drawn line -- no rounding slack to miss the stroke by.
    const [cx, cy] = centreOf(edge);
    expect(
      (el.shadowRoot!.elementFromPoint(cx, cy) as Element | null)?.getAttribute('part'),
      'sanity: the stroke centre must be the edge itself',
    ).to.equal('edge');
    // 8px off the stroke, recomputed from the edge's live rect so a settle cannot stale it.
    const hitAreaPoint = (): [number, number] => {
      const [x, y] = centreOf(edge);
      return [x, y - 8];
    };
    try {
      await hoverUntilMatched(edge, 'the edge never reported :hover on its own stroke');
      await waitUntil(
        () => getComputedStyle(edge).strokeWidth !== resting,
        'a hovered edge kept its resting stroke weight',
      );
      const hovered = getComputedStyle(edge).strokeWidth;

      // 8px off the stroke is the transparent 40px-wide hit-area twin, whose whole purpose is to
      // make the edge reachable; the sibling-combinator arm carries the same feedback there.
      expect(
        (el.shadowRoot!.elementFromPoint(cx, cy - 8) as Element | null)?.getAttribute('part'),
        'sanity: 8px off the stroke must be the hit area',
      ).to.equal('edge-hit-area');
      await hoverUntilMatched(
        hitArea,
        'the wide hit area never reported :hover',
        hitAreaPoint,
      );
      await waitUntil(
        () => getComputedStyle(edge).strokeWidth === hovered,
        'hovering the wide hit area gave its edge no feedback',
      );
    } finally {
      await resetMouse();
    }
  });

  // Regression: [part='edge'][aria-pressed='true'] was declared AFTER [part='edge']:active. Both
  // are (0,2,0) and both declare stroke-width, so the selected edge's static 2.5 clamped the
  // press's 3.5 straight back down and pressing an already-selected edge was a visual no-op --
  // the exact thing the :active rule's own comment says the 3.5 exists to clear. Stroke weight is
  // the only channel an edge has, so nothing else was covering for it.
  it('thickens an ALREADY-SELECTED edge while it is held on its own stroke', async () => {
    const el = await spacedFixture(true);
    const edge = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    expect(edge.getAttribute('aria-pressed'), 'sanity: the edge must be the selected one').to.equal(
      'true',
    );
    const resting = getComputedStyle(edge).strokeWidth;
    const [cx, cy] = centreOf(edge);
    expect(
      (el.shadowRoot!.elementFromPoint(cx, cy) as Element | null)?.getAttribute('part'),
      'sanity: the press must land on the edge itself, not a node card or the hit area',
    ).to.equal('edge');
    try {
      // A single move can be lost under a busy multi-page run; re-dispatch until :hover matches
      // instead of polling a landing that may never be retried.
      await hoverUntilMatched(edge, 'the edge never reported itself hovered');
      // Hover on a selected edge is deliberately inert: :hover and [aria-pressed='true'] declare
      // the same 2.5, so nothing is visible and nothing is being masked. A must-not-change read
      // cannot poll, so give the browser two frames -- otherwise "the hover has not repainted yet"
      // and "the hover is correctly inert" are indistinguishable.
      await settlePointer();
      expect(getComputedStyle(edge).strokeWidth).to.equal(resting);

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(edge).strokeWidth !== resting,
        'a held selected edge kept its selected stroke weight -- the press produced no feedback',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  // The sibling-combinator arm reaches the same 3.5 through a HIGHER specificity
  // ([part='edge-hit-area']:active + [part='edge'] is (0,3,0): three compound parts), so it already
  // out-ranked [aria-pressed='true']. Pinning it keeps the fix for the (0,2,0) arm from being
  // mistaken for the only working path, and guards the wide-target affordance itself.
  it('thickens an already-selected edge held through its wide transparent hit area', async () => {
    const el = await spacedFixture(true);
    const edge = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    const hitArea = el.shadowRoot!.querySelector('[part="edge-hit-area"]') as SVGPathElement;
    const resting = getComputedStyle(edge).strokeWidth;
    const [cx, cy] = centreOf(edge);
    expect(
      (el.shadowRoot!.elementFromPoint(cx, cy - 8) as Element | null)?.getAttribute('part'),
      'sanity: 8px off the stroke must be the hit area, not the edge',
    ).to.equal('edge-hit-area');
    try {
      // The press must be confirmed to land ON the hit area: a lost move would put the `down`
      // somewhere else entirely and the poll below would then time out for the wrong reason.
      await hoverUntilMatched(
        hitArea,
        'the wide hit area never reported :hover before the press',
        () => {
          const [x, y] = centreOf(edge);
          return [x, y - 8];
        },
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(edge).strokeWidth !== resting,
        'a selected edge held through its hit area kept its selected stroke weight',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
});

// Cards are authored before their nodes on purpose; the warning itself is asserted in flow-canvas.test.ts.
before(() => expectDevWarning('lyra-flow-canvas-unmatched-authored-card'));

describe('focused node z-index lift (perf-virtualized-row-focus-within-zindex)', () => {
  it('raises z-index on a node once focus lands inside it, via :focus-within', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="width:400px;height:300px" .nodes=${nodes}>
        <button node-id="a">focus me</button>
      </lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(getComputedStyle(wrapperA).zIndex).to.equal('auto');
    const button = el.querySelector('button[node-id="a"]') as HTMLButtonElement;
    button.focus();
    await el.updateComplete;
    expect(getComputedStyle(wrapperA).zIndex).to.not.equal('auto');
  });
});

it('floors a consumer-authored node card to the WCAG 2.5.8 tap-target minimum', async () => {
  // [part='node'] carries @click/@pointerdown directly, but its rendered size comes entirely from
  // whatever card the consumer slots in -- the component's own JSDoc invites arbitrary authored
  // cards. The only element that used to carry a floor, [part='node-control'], renders sr-only, so
  // it is a keyboard proxy that no pointer can reach. A small authored card therefore produced a
  // real, unfloored pointer target that shrank further under zoom-out.
  const el = (await fixture(html`
    <lr-flow-canvas
      .nodes=${[{ id: 'tiny', position: { x: 0, y: 0 }, data: { label: 'Tiny' } }]}
    >
      <div node-id="tiny" style="inline-size: 8px; block-size: 8px">.</div>
    </lr-flow-canvas>
  `)) as LyraFlowCanvas;
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));

  const node = el.shadowRoot!.querySelector('[part~="node"]') as HTMLElement;
  expect(node, 'node rendered').to.exist;
  const box = node.getBoundingClientRect();
  // 24px is WCAG 2.5.8's floor, exposed as --lr-size-1-5rem; an ordinary composite card takes that
  // rather than the 40px --lr-icon-button-size floor reserved for compact icon controls.
  expect(box.width, 'node inline hit area').to.be.at.least(24);
  expect(box.height, 'node block hit area').to.be.at.least(24);
});

// Same cascade shape as lr-dashboard-grid's [part="cell"][data-collision], and settled the same
// way: [part='viewport'][data-drop-active] and [part='viewport']:focus-visible are both (0,2,0)
// and both declare `outline`, with drop-active written later. The drop target outline keeping the
// outline channel is right -- it is the only channel that state has -- but the keyboard user who
// focused the canvas must not be left with no focus indicator at all while an external drag is
// over it, so focus moves to a box-shadow ring.
describe('drop-active must not erase the viewport focus indicator', () => {
  async function focusedViewport(): Promise<{ el: LyraFlowCanvas; viewport: HTMLElement }> {
    const wrapper = (await fixture(html`
      <div style="--lr-flow-canvas-drop-active-outline-color: rgb(9, 9, 9)">
        <button type="button">before</button>
        <lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    (wrapper.querySelector('button') as HTMLElement).focus();
    let guard = 0;
    while (guard++ < 8 && el.shadowRoot!.activeElement !== viewport) {
      await sendKeys({ press: 'Tab' });
    }
    expect(el.shadowRoot!.activeElement === viewport, 'Tab must reach the viewport').to.equal(true);
    return { el, viewport };
  }

  it('hands the outline channel to the drop-target treatment, and the focus ring to box-shadow', async () => {
    const { viewport } = await focusedViewport();
    const focusRing = getComputedStyle(viewport).outlineColor;
    expect(focusRing, 'sanity: a focused viewport draws a ring').to.not.equal('rgb(9, 9, 9)');
    expect(
      getComputedStyle(viewport).boxShadow,
      'sanity: a plain focused viewport needs no second channel',
    ).to.equal('none');

    viewport.setAttribute('data-drop-active', '');
    expect(
      getComputedStyle(viewport).outlineStyle,
      'the drop-target outline keeps the outline channel',
    ).to.equal('dashed');
    expect(getComputedStyle(viewport).outlineColor).to.equal('rgb(9, 9, 9)');
    const shadow = getComputedStyle(viewport).boxShadow;
    expect(shadow, 'a focused drop-active viewport must still say it is focused').to.not.equal(
      'none',
    );
    expect(
      shadow.includes(focusRing),
      `expected the focus ring colour ${focusRing} in ${shadow}`,
    ).to.equal(true);
  });

  it('draws that ring for focus only, not for the drop state itself', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    viewport.setAttribute('data-drop-active', '');
    expect(getComputedStyle(viewport).boxShadow).to.equal('none');
  });
});

describe('node overlays escape the canvas', () => {
  async function canvasWithNodeMenu(options: { style?: string; items?: number } = {}) {
    await import('../../lr-dropdown.js');
    await import('../../lr-dropdown-item.js');
    const count = options.items ?? 2;
    const el = (await fixture(html`
      <lr-flow-canvas nodes-draggable style="width:320px;height:120px;${options.style ?? ''}">
        <div node-id="a" style="padding:12px">
          <lr-dropdown data-lr-theme-scope style="--lr-transition-fast:0ms">
            <button slot="trigger" type="button">Menu</button>
            ${Array.from({ length: count }, (_, i) => html`<lr-dropdown-item value=${`i${i}`}>Item ${i}</lr-dropdown-item>`)}
          </lr-dropdown>
        </div>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 10, y: 40 } }];
    await el.updateComplete;
    const dropdown = el.querySelector('lr-dropdown') as HTMLElement & {
      show(): Promise<void>;
      hide(o?: { focusTrigger?: boolean }): Promise<void>;
      shadowRoot: ShadowRoot;
    };
    const popup = dropdown.shadowRoot.querySelector<HTMLElement>('[part~="popup"]')!;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    return { el, dropdown, popup, wrapper };
  }

  it('resolves fixed for a node overlay by default, below an ancestor value and a ::part(node) override', async () => {
    const strategyWith = async (style: string, partOverride = false): Promise<string> => {
      const { el, dropdown, popup } = await canvasWithNodeMenu({ style });
      const sheet = document.createElement('style');
      sheet.textContent = '.part-override::part(node) { --lr-positioning-strategy: absolute; }';
      if (partOverride) {
        document.head.append(sheet);
        el.classList.add('part-override');
      }
      try {
        await dropdown.show();
        await waitUntil(() => popup.style.position !== '');
        const strategy = popup.style.position;
        await dropdown.hide({ focusTrigger: false });
        return strategy;
      } finally {
        sheet.remove();
      }
    };
    expect(await strategyWith(''), 'nodes default their overlays to fixed').to.equal('fixed');
    expect(await strategyWith('--lr-positioning-strategy: absolute'), 'an ancestor value wins').to.equal('absolute');
    expect(await strategyWith('', true), 'a ::part(node) value wins').to.equal('absolute');
  });

  it('opens a slotted node dropdown outside the clipped canvas at zoom 1.5', async () => {
    const { el, dropdown, popup } = await canvasWithNodeMenu({ items: 6, style: 'position:fixed;top:8px;left:8px' });
    el.setViewport({ x: 0, y: 0, zoom: 1.5 });
    await el.updateComplete;
    await dropdown.show();
    await waitUntil(() => popup.style.left !== '' && popup.matches(':popover-open'));
    const items = [...el.querySelectorAll<HTMLElement>('lr-dropdown-item')];
    expect(items.length).to.equal(6);
    await waitUntil(() => [popup, ...items].every(item => {
      const rect = item.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }));
    const canvasRect = el.getBoundingClientRect();
    const outside = items.filter((item) => {
      const rect = item.getBoundingClientRect();
      const y = rect.top + rect.height / 2;
      return y > canvasRect.bottom || y < canvasRect.top;
    });
    expect(outside.length, 'part of the menu lies outside the clipped canvas').to.be.greaterThan(0);
    for (const item of items) {
      const rect = item.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      expect(hit?.closest('lr-dropdown-item')?.getAttribute('value')).to.equal(item.getAttribute('value'));
    }
    await dropdown.hide({ focusTrigger: false });
  });

  it('lets a wheel over a promoted node menu scroll the menu instead of zooming the canvas', async () => {
    const { el, dropdown, popup } = await canvasWithNodeMenu({ items: 40 });
    await dropdown.show();
    await waitUntil(() => popup.style.left !== '' && popup.matches(':popover-open'));
    const before = el.viewport.zoom;
    const item = el.querySelector('lr-dropdown-item') as HTMLElement;
    const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, composed: true, cancelable: true });
    item.dispatchEvent(wheel);
    expect(el.viewport.zoom).to.equal(before);
    expect(wheel.defaultPrevented, 'the canvas leaves the menu wheel alone').to.equal(false);
    const scroller = [popup, ...popup.querySelectorAll<HTMLElement>('*')].find(
      (node) => node.scrollHeight > node.clientHeight + 1,
    ) ?? (dropdown.shadowRoot.querySelector('[part~="menu"]') as HTMLElement | null)?.shadowRoot?.querySelector<HTMLElement>('[role="menu"]');
    expect(scroller, 'the long menu has its own scroller').to.exist;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const background = new WheelEvent('wheel', { deltaY: -100, clientX: 5, clientY: 5, bubbles: true, cancelable: true });
    viewportEl.dispatchEvent(background);
    expect(el.viewport.zoom, 'a wheel on the canvas background still zooms').to.be.greaterThan(before);
    await dropdown.hide({ focusTrigger: false });
  });

  it('does not drag the node from a press on the promoted menu chrome', async () => {
    const { el, dropdown, popup, wrapper } = await canvasWithNodeMenu();
    await dropdown.show();
    await waitUntil(() => popup.style.left !== '' && popup.matches(':popover-open'));
    let captured = false;
    wrapper.setPointerCapture = () => {
      captured = true;
    };
    const before = wrapper.style.transform;
    popup.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: 0, clientY: 0, bubbles: true, composed: true, button: 0 }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 40, clientY: 30 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, clientX: 40, clientY: 30 }));
    expect(wrapper.style.transform).to.equal(before);
    expect(captured).to.equal(false);
    await dropdown.hide({ focusTrigger: false });

    const card = el.querySelector('[node-id="a"]') as HTMLElement;
    card.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, clientX: 0, clientY: 0, bubbles: true, composed: true, button: 0 }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 40, clientY: 30 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, clientX: 40, clientY: 30 }));
    expect(captured, 'the node body still starts a drag').to.equal(true);
  });
});

it('renders nodes and the grid background without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraFlowCanvas;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .nodes=${[{ id: 'a', position: { x: 12, y: 34 } }]}></lr-flow-canvas>`);
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const node = el.shadowRoot!.querySelector<HTMLElement>('[part="node"]')!;
  expect(node.style.transform).to.match(/^translate\(-?[\d.]+px, -?[\d.]+px\)$/);
  const background = el.shadowRoot!.querySelector<HTMLElement>('[part="background"]')!;
  expect(background.style.getPropertyValue('--_lr-flow-canvas-grid-size')).to.match(/^\d+px$/);
});
