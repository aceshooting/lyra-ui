import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import type {
  LyraOrgChart,
  LyraOrgChartDottedLink,
  LyraOrgChartNode,
  LyraOrgChartOrientation,
  LyraOrgChartSearchDetail,
  LyraOrgChartSelectDetail,
  LyraOrgChartToggleDetail,
  LyraOrgChartZoomDetail,
} from './org-chart.class.js';
import { computeOrgChartLayout, DEFAULT_LAYOUT_METRICS } from './org-chart-layout.js';
import {
  deriveInitials,
  normalizeOrgChartModel,
  resolveOrgChartTreeKey,
} from './org-chart-model.js';
import '../../lr-org-chart.js';

const SAMPLE_NODES: readonly LyraOrgChartNode[] = [
  {
    id: 'ceo',
    name: 'Ava Chen',
    title: 'Chief Executive Officer',
    department: 'Executive',
    status: 'active',
    badge: 'HQ',
    children: [
      {
        id: 'cos',
        name: 'Sam Rivera',
        title: 'Chief of Staff',
        department: 'Executive',
        role: 'assistant',
        status: 'away',
      },
      {
        id: 'ea',
        name: 'Jules Kim',
        title: 'Executive Assistant',
        role: 'assistant',
        status: 'busy',
      },
      {
        id: 'vp-eng',
        name: 'Nadia Okafor',
        title: 'VP Engineering',
        department: 'Engineering',
        status: 'active',
        children: [
          {
            id: 'em-core',
            name: 'Liam Patel',
            title: 'Engineering Manager',
            department: 'Platform',
            status: 'offline',
            children: [
              { id: 'ic-1', name: 'Mina Park', title: 'Staff Engineer', department: 'Platform' },
            ],
          },
          {
            id: 'em-ui',
            name: 'Chloe Moreau',
            title: 'Design Systems Lead',
            department: 'UI',
            status: 'open',
            secondaryManagerIds: ['vp-design'],
          },
        ],
      },
      {
        id: 'vp-design',
        name: 'Devon Brooks',
        title: 'VP Design',
        department: 'Design',
        statusLabel: 'On leave',
        children: [
          { id: 'des-1', name: 'Farah Mansour', title: 'Principal Designer', department: 'Design' },
        ],
      },
    ],
  },
];

const SAMPLE_DOTTED_LINKS: readonly LyraOrgChartDottedLink[] = [
  { from: 'vp-eng', to: 'des-1', label: 'Architecture review' },
  { from: 'des-1', to: 'em-ui', label: 'Cross-team sync' },
];

function readPoliteAnnouncements(): string[] {
  const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
  if (!sink) return [];
  return Array.from(sink.children, (child) => child.textContent ?? '');
}

function getCard(el: LyraOrgChart, id: string): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>(`[role="treeitem"][data-node-id="${id}"]`);
}

function getCards(el: LyraOrgChart): HTMLElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"][data-node-id]'));
}

function keyOnTree(el: LyraOrgChart, key: string, options: KeyboardEventInit = {}): void {
  const tree = el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!;
  tree.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...options }));
}

function flushSyncUpdate(el: LyraOrgChart): void {
  (el as unknown as { performUpdate(): void }).performUpdate();
}

describe('<lr-org-chart>', () => {
  it('renders an accessible empty state with built-in copy and custom empty slot', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart></lr-org-chart>`);
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    expect(empty !== null).to.equal(true);
    expect(empty!.textContent?.trim()).to.equal('No organization data');
    expect(el.matchCount).to.equal(0);
    expect(el.dataTruncated).to.equal(false);
    // Calling fit on an empty chart is a safe no-op.
    el.fit();
    await expect(el).to.be.accessible();

    const slotted = await fixture<LyraOrgChart>(html`
      <lr-org-chart><span slot="empty">No team members yet</span></lr-org-chart>
    `);
    const slot = slotted.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="empty"]');
    expect(slot !== null).to.equal(true);
    expect(slot!.assignedElements()[0]?.textContent?.trim()).to.equal('No team members yet');
    await expect(slotted).to.be.accessible();
  });

  it('renders vertical and horizontal layouts with orthogonal connectors, assistant shoulders, and dotted links', async () => {
    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart
        label="Company hierarchy"
        .nodes=${SAMPLE_NODES}
        .dottedLinks=${SAMPLE_DOTTED_LINKS}
      ></lr-org-chart>
    `);
    await el.updateComplete;

    expect(getCards(el).length).to.equal(9);
    expect(el.orientation).to.equal('vertical');
    expect(el.getAttribute('orientation')).to.equal('vertical');

    // Assistant nodes carry role=assistant styling and orthogonal shoulder connectors.
    const cos = getCard(el, 'cos')!;
    const ea = getCard(el, 'ea')!;
    const ceo = getCard(el, 'ceo')!;
    const vpEng = getCard(el, 'vp-eng')!;
    expect(cos.dataset['role']).to.equal('assistant');
    expect(ea.dataset['role']).to.equal('assistant');
    expect(cos.getAttribute('part')).to.include('card-assistant');

    // In vertical layout: assistant shoulders sit below CEO and above regular direct reports, offset on the shoulder.
    const ceoTop = parseFloat(ceo.style.insetBlockStart);
    const cosTop = parseFloat(cos.style.insetBlockStart);
    const vpTop = parseFloat(vpEng.style.insetBlockStart);
    expect(cosTop > ceoTop).to.equal(true);
    expect(vpTop > cosTop).to.equal(true);

    // Connectors include hierarchy, assistant, and dotted-line paths.
    const connectors = Array.from(el.shadowRoot!.querySelectorAll<SVGPathElement>('[part~="connector"]'));
    expect(connectors.some((p) => p.dataset['kind'] === 'hierarchy')).to.equal(true);
    expect(connectors.some((p) => p.dataset['kind'] === 'assistant')).to.equal(true);
    const dotted = connectors.filter((p) => p.dataset['kind'] === 'dotted');
    // secondaryManagerIds (`vp-design -> em-ui`) + SAMPLE_DOTTED_LINKS (`vp-eng -> des-1`, `des-1 -> em-ui`).
    expect(dotted.length).to.equal(3);
    expect(dotted[0]!.getAttribute('part')).to.include('connector-dotted');
    expect(getCard(el, 'em-ui')!.textContent).to.include('Dotted-line report to Devon Brooks');

    // Accessible same-instance check on populated vertical chart.
    await expect(el).to.be.accessible();

    // Switch to horizontal orientation and verify reflected attribute normalization.
    el.orientation = 'horizontal';
    await el.updateComplete;
    expect(el.getAttribute('orientation')).to.equal('horizontal');
    const ceoStartH = parseFloat(getCard(el, 'ceo')!.style.insetInlineStart);
    const cosStartH = parseFloat(getCard(el, 'cos')!.style.insetInlineStart);
    const vpStartH = parseFloat(getCard(el, 'vp-eng')!.style.insetInlineStart);
    expect(cosStartH > ceoStartH).to.equal(true);
    expect(vpStartH > cosStartH).to.equal(true);
    await expect(el).to.be.accessible();

    // Invalid reflected closed-set attribute repairs back to default ('vertical') via LyraElement.finalize().
    el.setAttribute('orientation', 'diagonal');
    await el.updateComplete;
    expect(el.orientation).to.equal('vertical');
    expect(el.getAttribute('orientation')).to.equal('vertical');

    el.orientation = 'bogus' as LyraOrgChartOrientation;
    await el.updateComplete;
    expect(el.orientation).to.equal('vertical');
    expect(el.getAttribute('orientation')).to.equal('vertical');
  });

  it('supports collapsible branches, localized descendant counts, collapsedKeys, defaultExpandedDepth, expandAll/collapseAll/expandTo', async () => {
    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart default-expanded-depth="1" .nodes=${SAMPLE_NODES}></lr-org-chart>
    `);
    await el.updateComplete;

    // Depth 0 (ceo) is expanded; depth 1 parents (vp-eng, vp-design) start collapsed.
    expect(getCard(el, 'vp-eng')!.getAttribute('aria-expanded')).to.equal('false');
    expect(getCard(el, 'em-core') === null).to.equal(true);
    expect(getCard(el, 'des-1') === null).to.equal(true);

    // Descendant counts on toggle buttons use pluralized localized copy (one vs other).
    const ceoCount = getCard(el, 'ceo')!.querySelector('[part="descendant-count"]')?.textContent?.trim();
    const designCount = getCard(el, 'vp-design')!.querySelector('[part="descendant-count"]')?.textContent?.trim();
    expect(ceoCount).to.equal('8 reports');
    expect(designCount).to.equal('1 report');

    // Clicking toggle button expands branch, emits lr-toggle with caller's original node, and announces.
    const toggles: LyraOrgChartToggleDetail[] = [];
    el.addEventListener('lr-toggle', (event) => toggles.push(event.detail));
    const beforeAnnounce = readPoliteAnnouncements().length;

    const vpEngToggle = getCard(el, 'vp-eng')!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    vpEngToggle.click();
    await el.updateComplete;
    expect(toggles.length).to.equal(1);
    expect(toggles[0]!.key).to.equal('vp-eng');
    expect(toggles[0]!.expanded).to.equal(true);
    expect(toggles[0]!.node.id).to.equal('vp-eng');
    expect(Object.isFrozen(toggles[0])).to.equal(true);
    expect(getCard(el, 'em-core') !== null).to.equal(true);
    expect(readPoliteAnnouncements().slice(beforeAnnounce).some((t) => t.includes('Expanded Nadia Okafor'))).to.equal(true);

    // Click toggle again to collapse.
    getCard(el, 'vp-eng')!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
    await el.updateComplete;
    expect(toggles[1]!.expanded).to.equal(false);
    expect(getCard(el, 'em-core') === null).to.equal(true);

    // expandTo reveals a deep descendant; missing key returns false.
    expect(el.expandTo('missing')).to.equal(false);
    expect(el.expandTo('ic-1')).to.equal(true);
    await el.updateComplete;
    expect(getCard(el, 'ic-1') !== null).to.equal(true);

    // collapseAll / expandAll.
    el.collapseAll();
    await el.updateComplete;
    expect(getCards(el).length).to.equal(1);
    el.expandAll();
    await el.updateComplete;
    expect(getCards(el).length).to.equal(9);
    // Calling expandAll when already expanded is a safe no-op.
    el.expandAll();
    await el.updateComplete;
    expect(getCards(el).length).to.equal(9);

    // Explicit collapsedKeys assignment controls collapsed state.
    el.collapsedKeys = ['vp-design', '  '];
    await el.updateComplete;
    expect(el.collapsedKeys).to.deep.equal(['vp-design']);
    expect(getCard(el, 'des-1') === null).to.equal(true);
  });

  it('supports selection, custom renderNode hook, avatars with fallback, and frame="plain"', async () => {
    const customCalls: string[] = [];
    const nodes: LyraOrgChartNode[] = [
      {
        id: 'root',
        name: 'Ada Lovelace',
        title: 'Founder',
        avatar: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
        children: [
          {
            id: 'unsafe',
            name: 'Grace',
            avatar: 'javascript:alert(1)',
            initials: 'gh',
          },
          {
            id: 'broken',
            name: 'Alan Turing',
            avatar: 'https://invalid.example.invalid/avatar.png',
          },
          {
            id: 'disabled-node',
            name: 'Inactive Seat',
            disabled: true,
          },
        ],
      },
    ];

    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart frame="plain" selected-key="root" .nodes=${nodes}></lr-org-chart>
    `);
    await el.updateComplete;
    expect(el.getAttribute('frame')).to.equal('plain');
    expect(getCard(el, 'root')!.getAttribute('aria-selected')).to.equal('true');
    expect(getCard(el, 'root')!.getAttribute('part')).to.include('card-selected');

    // Valid avatar renders <img>; unsafe javascript: URL falls back to initials.
    const rootImg = getCard(el, 'root')!.querySelector<HTMLImageElement>('[part="avatar"] img');
    expect(rootImg !== null).to.equal(true);
    const unsafeImg = getCard(el, 'unsafe')!.querySelector('img');
    expect(unsafeImg === null).to.equal(true);
    expect(getCard(el, 'unsafe')!.querySelector('[part="avatar"]')?.textContent?.trim()).to.equal('GH');

    // Broken image error falls back to derived initials.
    const brokenImg = getCard(el, 'broken')!.querySelector<HTMLImageElement>('[part="avatar"] img');
    if (brokenImg) {
      brokenImg.dispatchEvent(new Event('error'));
      // Duplicate error dispatch is idempotent.
      brokenImg.dispatchEvent(new Event('error'));
      await el.updateComplete;
    }
    expect(getCard(el, 'broken')!.querySelector('[part="avatar"]')?.textContent?.trim()).to.equal('AT');

    // Clicking a card selects it, reflects selected-key, emits lr-select, and announces.
    const selects: LyraOrgChartSelectDetail[] = [];
    el.addEventListener('lr-select', (event) => selects.push(event.detail));
    getCard(el, 'unsafe')!.click();
    await el.updateComplete;
    expect(el.selectedKey).to.equal('unsafe');
    expect(el.getAttribute('selected-key')).to.equal('unsafe');
    expect(selects.length).to.equal(1);
    expect(selects[0]!.key).to.equal('unsafe');
    expect(selects[0]!.node).to.equal(nodes[0]!.children![0]);

    // Clicking disabled card does nothing.
    getCard(el, 'disabled-node')!.click();
    await el.updateComplete;
    expect(el.selectedKey).to.equal('unsafe');

    // Custom renderNode replaces built-in card body and context.select/toggle work.
    el.renderNode = (node, ctx) => {
      customCalls.push(`${node.id}:${ctx.depth}:${ctx.selected}`);
      return html`<div class="custom-card" data-custom=${node.id}>${node.name} (${ctx.descendantCount})</div>`;
    };
    await el.updateComplete;
    expect(customCalls.length > 0).to.equal(true);
    const customRoot = getCard(el, 'root')!.querySelector('[data-custom="root"]');
    expect(customRoot !== null).to.equal(true);
    expect(customRoot!.textContent).to.include('Ada Lovelace (3)');
    await expect(el).to.be.accessible();
  });

  it('supports search filtering, auto-revealing collapsed matches, matchCount announcements, clear, and focusNode', async () => {
    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart default-expanded-depth="1" .nodes=${SAMPLE_NODES}></lr-org-chart>
    `);
    await el.updateComplete;
    expect(getCard(el, 'ic-1') === null).to.equal(true);

    const searches: LyraOrgChartSearchDetail[] = [];
    el.addEventListener('lr-search-change', (event) => searches.push(event.detail));

    // Type into built-in search input -> finds collapsed Mina Park and temporarily reveals her branch.
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    input.value = 'Mina';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    expect(el.query).to.equal('Mina');
    expect(el.matchCount).to.equal(1);
    expect(searches.length).to.equal(1);
    expect(searches[0]).to.deep.equal({ query: 'Mina', matchCount: 1 });
    expect(getCard(el, 'ic-1') !== null).to.equal(true);
    expect(getCard(el, 'ic-1')!.getAttribute('part')).to.include('card-match');
    expect(getCard(el, 'ceo')!.getAttribute('part')).to.include('card-dimmed');
    expect(el.shadowRoot!.querySelector('[part="match-count"]')?.textContent?.trim()).to.equal('1 match');
    expect(readPoliteAnnouncements().some((t) => t.includes('1 match'))).to.equal(true);

    // Search with zero matches announces No matches.
    input.value = 'NonexistentPerson';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.matchCount).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="match-count"]')?.textContent?.trim()).to.equal('No matches');
    expect(readPoliteAnnouncements().some((t) => t.includes('No matches'))).to.equal(true);

    // Click clear button resets query and restores original collapsed state.
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    clearBtn.click();
    await el.updateComplete;
    expect(el.query).to.equal('');
    expect(el.matchCount).to.equal(0);
    expect(getCard(el, 'ic-1') === null).to.equal(true);

    // focusNode expands ancestors, centers, and focuses target; missing or disabled returns false.
    expect(el.focusNode('does-not-exist')).to.equal(false);
    expect(el.focusNode('ic-1')).to.equal(true);
    await el.updateComplete;
    expect(getCard(el, 'ic-1') !== null).to.equal(true);
    expect(getCard(el, 'ic-1')!.getAttribute('tabindex')).to.equal('0');
    // Calling focusNode on an already-rendered node focuses synchronously.
    expect(el.focusNode('ceo')).to.equal(true);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('ceo');

    // without-search hides search UI while keeping programmatic query working.
    el.withoutSearch = true;
    el.query = 'Design';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="search-input"]') === null).to.equal(true);
    expect(el.matchCount).to.equal(3);
  });

  it('supports bounded pan, zoom controls, wheel zoom/pan, fit, and click-to-pan minimap', async () => {
    const el = await fixture<LyraOrgChart>(html`
      <div style="inline-size: 720px">
        <lr-org-chart
          with-minimap
          min-zoom="0.5"
          max-zoom="2"
          zoom-step="0.25"
          .nodes=${SAMPLE_NODES}
        ></lr-org-chart>
      </div>
    `);
    const chart = el.querySelector<LyraOrgChart>('lr-org-chart')!;
    await chart.updateComplete;

    const zooms: LyraOrgChartZoomDetail[] = [];
    chart.addEventListener('lr-zoom-change', (event) => zooms.push(event.detail));

    // Zoom in / out / reset / fit via buttons and methods.
    chart.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in"]')!.click();
    await chart.updateComplete;
    expect(chart.zoom).to.equal(1.25);
    expect(zooms.at(-1)?.zoom).to.equal(1.25);

    chart.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-out"]')!.click();
    await chart.updateComplete;
    expect(chart.zoom).to.equal(1);

    // Clamp at minZoom and maxZoom.
    chart.zoom = 10;
    await chart.updateComplete;
    expect(chart.zoom).to.equal(2);
    chart.zoomIn();
    await chart.updateComplete;
    expect(chart.zoom).to.equal(2);

    chart.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-reset"]')!.click();
    await chart.updateComplete;
    expect(chart.zoom).to.equal(1);

    chart.shadowRoot!.querySelector<HTMLButtonElement>('[part="fit-button"]')!.click();
    await chart.updateComplete;
    expect(chart.zoom >= 0.5 && chart.zoom <= 1).to.equal(true);

    // Pointer drag pans viewport and suppresses trailing card click; pointercancel cleans up.
    const viewport = chart.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    const canvas = chart.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!;
    const initialTransform = canvas.style.transform;

    viewport.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, clientX: 100, clientY: 100, bubbles: true }));
    viewport.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 140, clientY: 120, bubbles: true }));
    await chart.updateComplete;
    expect(viewport.hasAttribute('data-panning')).to.equal(true);
    expect(canvas.style.transform).to.not.equal(initialTransform);
    viewport.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 140, clientY: 120, bubbles: true }));
    expect(viewport.hasAttribute('data-panning')).to.equal(false);

    // Suppressed click after drag does not select a card.
    const selectedBefore = chart.selectedKey;
    getCard(chart, 'ceo')!.click();
    await chart.updateComplete;
    expect(chart.selectedKey).to.equal(selectedBefore);

    // Pointer cancel restores non-panning state cleanly.
    viewport.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 2, clientX: 50, clientY: 50, bubbles: true }));
    viewport.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientX: 70, clientY: 60, bubbles: true }));
    viewport.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 2, bubbles: true }));
    expect(viewport.hasAttribute('data-panning')).to.equal(false);

    // Wheel pan and Ctrl+wheel zoom.
    const beforeWheelTransform = canvas.style.transform;
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaX: 20, deltaY: 30, bubbles: true, cancelable: true }));
    await chart.updateComplete;
    expect(canvas.style.transform).to.not.equal(beforeWheelTransform);

    const beforeWheelZoom = chart.zoom;
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, clientX: 200, clientY: 150, bubbles: true, cancelable: true }));
    await chart.updateComplete;
    expect(chart.zoom > beforeWheelZoom).to.equal(true);

    // Minimap renders nodes + viewport rect and supports click-to-pan.
    const minimapSvg = chart.shadowRoot!.querySelector<SVGSVGElement>('[part="minimap-svg"]');
    expect(minimapSvg !== null).to.equal(true);
    expect(chart.shadowRoot!.querySelectorAll('[part="minimap-node"]').length).to.equal(9);
    const minimapRect = minimapSvg!.getBoundingClientRect();
    const beforeMinimapTransform = canvas.style.transform;
    minimapSvg!.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: minimapRect.left + minimapRect.width * 0.85,
        clientY: minimapRect.top + minimapRect.height * 0.85,
      }),
    );
    await chart.updateComplete;
    expect(canvas.style.transform).to.not.equal(beforeMinimapTransform);

    // Toolbar expand/collapse buttons and without-controls toggle.
    chart.shadowRoot!.querySelector<HTMLButtonElement>('[part="collapse-all"]')!.click();
    await chart.updateComplete;
    expect(getCards(chart).length).to.equal(1);
    chart.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-all"]')!.click();
    await chart.updateComplete;
    expect(getCards(chart).length).to.equal(9);

    chart.withoutControls = true;
    await chart.updateComplete;
    expect(chart.shadowRoot!.querySelector('[part="controls"]') === null).to.equal(true);
  });

  it('implements full RTL-aware WAI-ARIA tree keyboard navigation in vertical and horizontal modes', async () => {
    const nodes: LyraOrgChartNode[] = [
      {
        id: 'root',
        name: 'CEO',
        children: [
          {
            id: 'a',
            name: 'VP A',
            collapsed: true,
            children: [{ id: 'a1', name: 'Lead A1' }],
          },
          { id: 'disabled-mid', name: 'Frozen Seat', disabled: true },
          {
            id: 'b',
            name: 'VP B',
            collapsed: true,
            children: [{ id: 'b1', name: 'Lead B1' }],
          },
        ],
      },
    ];

    const el = await fixture<LyraOrgChart>(html`<lr-org-chart .nodes=${nodes}></lr-org-chart>`);
    await el.updateComplete;

    // Host focus/click/blur forward cleanly to the active roving treeitem.
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('root');

    // Vertical LTR: ArrowDown moves to first child ('a').
    keyOnTree(el, 'ArrowDown');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');

    // ArrowRight moves to next navigable sibling ('b'), skipping 'disabled-mid'.
    keyOnTree(el, 'ArrowRight');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('b');

    // ArrowLeft returns to previous navigable sibling ('a').
    keyOnTree(el, 'ArrowLeft');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');

    // '*' expands all collapsed siblings ('a' and 'b').
    keyOnTree(el, '*');
    await el.updateComplete;
    expect(getCard(el, 'a1') !== null).to.equal(true);
    expect(getCard(el, 'b1') !== null).to.equal(true);

    // ArrowDown enters first child 'a1', ArrowUp returns to 'a', Backspace collapses 'a'.
    keyOnTree(el, 'ArrowDown');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a1');
    keyOnTree(el, 'ArrowUp');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');
    keyOnTree(el, 'Backspace');
    await el.updateComplete;
    expect(getCard(el, 'a1') === null).to.equal(true);

    // End jumps to last visible navigable node ('b1'); Home jumps to root; Enter/Space select.
    keyOnTree(el, 'End');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('b1');
    keyOnTree(el, 'Enter');
    await el.updateComplete;
    expect(el.selectedKey).to.equal('b1');
    keyOnTree(el, 'Home');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('root');
    keyOnTree(el, ' ');
    await el.updateComplete;
    expect(el.selectedKey).to.equal('root');

    // Keyboard zoom shortcuts '+', '-', '0'.
    keyOnTree(el, '+');
    await el.updateComplete;
    expect(el.zoom).to.equal(1.2);
    keyOnTree(el, '-');
    await el.updateComplete;
    expect(el.zoom).to.equal(1);
    keyOnTree(el, '+');
    await el.updateComplete;
    keyOnTree(el, '0');
    await el.updateComplete;
    expect(el.zoom).to.equal(1);

    // Horizontal LTR: ArrowRight enters child, ArrowDown/Up move between siblings, ArrowLeft collapses/returns.
    el.orientation = 'horizontal';
    await el.updateComplete;
    keyOnTree(el, 'ArrowRight');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');
    // 'a' is collapsed -> ArrowRight expands it first, next ArrowRight enters 'a1'.
    keyOnTree(el, 'ArrowRight');
    await el.updateComplete;
    expect(getCard(el, 'a1') !== null).to.equal(true);
    keyOnTree(el, 'ArrowRight');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a1');
    // Leaf ArrowLeft returns to parent 'a'.
    keyOnTree(el, 'ArrowLeft');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');
    // ArrowDown moves to sibling 'b', ArrowUp moves back to 'a'.
    keyOnTree(el, 'ArrowDown');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('b');
    keyOnTree(el, 'ArrowUp');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');

    // Host click and blur forward cleanly.
    el.click();
    await el.updateComplete;
    expect(el.selectedKey).to.equal('a');
    el.blur();

    // RTL mirroring: verify vertical sibling arrows AND horizontal parent/child arrows swap cleanly!
    const rtlWrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-org-chart with-minimap .nodes=${nodes}></lr-org-chart>
      </div>
    `);
    const rtlChart = rtlWrap.querySelector<LyraOrgChart>('lr-org-chart')!;
    await rtlChart.updateComplete;
    rtlChart.expandAll();
    await rtlChart.updateComplete;

    // SVG connectors are mirrored via scaleX(-1) in RTL.
    const connectorsTransform = getComputedStyle(rtlChart.shadowRoot!.querySelector('[part="connectors"]')!).transform;
    expect(connectorsTransform).to.include('-1');

    // Vertical RTL: ArrowDown -> 'a', ArrowLeft -> next sibling 'b', ArrowRight -> previous sibling 'a'.
    rtlChart.focus();
    keyOnTree(rtlChart, 'ArrowDown');
    await rtlChart.updateComplete;
    expect(rtlChart.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');
    keyOnTree(rtlChart, 'ArrowLeft');
    await rtlChart.updateComplete;
    expect(rtlChart.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('b');
    keyOnTree(rtlChart, 'ArrowRight');
    await rtlChart.updateComplete;
    expect(rtlChart.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');

    // Horizontal RTL: ArrowLeft enters child 'a1', ArrowRight returns to parent 'a'.
    rtlChart.orientation = 'horizontal';
    await rtlChart.updateComplete;
    keyOnTree(rtlChart, 'ArrowLeft');
    await rtlChart.updateComplete;
    expect(rtlChart.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a1');
    keyOnTree(rtlChart, 'ArrowRight');
    await rtlChart.updateComplete;
    expect(rtlChart.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('a');

    // RTL minimap click-to-pan and RTL wheel/pointer pan work without error.
    const rtlSvg = rtlChart.shadowRoot!.querySelector<SVGSVGElement>('[part="minimap-svg"]')!;
    const rtlRect = rtlSvg.getBoundingClientRect();
    rtlSvg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rtlRect.left + 10, clientY: rtlRect.top + 10 }));
    const rtlViewport = rtlChart.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    rtlViewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, clientX: 50, clientY: 50, bubbles: true, cancelable: true }));
    await rtlChart.updateComplete;
    await expect(rtlChart).to.be.accessible();
  });

  it('honors .strings overrides, locale-formatted numbers, forced colors, reduced motion, and 320px narrow layout', async () => {
    registerLyraLocale('de-CH', {
      ...LYRA_DEFAULT_STRINGS,
      orgChartLabel: 'Organigramm (DE)',
    });
    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart
        locale="de-CH"
        .strings=${{
          orgChartLabel: 'Organigramm',
          orgChartExpandAll: 'Alle öffnen',
          orgChartCollapseAll: 'Alle schließen',
          orgChartDescendantCount: { one: '{count} Person', other: '{count} Personen' },
        }}
        .nodes=${SAMPLE_NODES}
      ></lr-org-chart>
    `);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[role="tree"]')?.getAttribute('aria-label')).to.equal('Organigramm');
    expect(el.shadowRoot!.querySelector('[part="expand-all"]')?.textContent?.trim()).to.equal('Alle öffnen');
    expect(el.shadowRoot!.querySelector('[part="collapse-all"]')?.textContent?.trim()).to.equal('Alle schließen');
    expect(getCard(el, 'ceo')!.querySelector('[part="descendant-count"]')?.textContent?.trim()).to.equal('8 Personen');
    expect(getCard(el, 'vp-design')!.querySelector('[part="descendant-count"]')?.textContent?.trim()).to.equal('1 Person');

    // Narrow 320px allocation and shrink-to-fit grid parent keep usable dimensions without overflow.
    const narrowWrap = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px">
        <lr-org-chart with-minimap .nodes=${SAMPLE_NODES}></lr-org-chart>
      </div>
    `);
    const narrow = narrowWrap.querySelector<LyraOrgChart>('lr-org-chart')!;
    await narrow.updateComplete;
    expect(narrow.getBoundingClientRect().width <= 320.5).to.equal(true);
    expect(narrow.getBoundingClientRect().width >= 300).to.equal(true);

    const shrinkWrap = await fixture<HTMLDivElement>(html`
      <div style="display: grid; place-items: center; inline-size: 500px">
        <lr-org-chart .nodes=${SAMPLE_NODES}></lr-org-chart>
      </div>
    `);
    const shrinkChart = shrinkWrap.querySelector<LyraOrgChart>('lr-org-chart')!;
    await shrinkChart.updateComplete;
    expect(shrinkChart.getBoundingClientRect().width >= 200).to.equal(true);

    // Reduced motion collapses transition duration on cards.
    await setReducedMotion('reduce');
    try {
      await el.updateComplete;
      const card = getCard(el, 'ceo')!;
      expect(getComputedStyle(card).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }

    // Forced colors preserves borders and highlight on selected cards.
    if (await enterForcedColors()) {
      try {
        el.selectedKey = 'ceo';
        await el.updateComplete;
        const selectedCard = getCard(el, 'ceo')!;
        expect(getComputedStyle(selectedCard).borderTopWidth).to.not.equal('0px');
      } finally {
        await setForcedColors('none');
      }
    }
  });

  it('handles hostile data, flat parentId input, multi-root forests, cycles, duplicates, limits, and lifecycle reconnect', async () => {
    // Circular JS object graph + flat parentId cycle + duplicate id + self-parent + malformed entries.
    const circularChild: { id: string; name: string; children?: unknown[] } = {
      id: 'loop-obj',
      name: 'Circular Object',
    };
    circularChild.children = [circularChild];

    const hostile = [
      null,
      'invalid',
      { id: '   ', name: 'Blank Id' },
      { id: 'r1', name: 'Root One', parentId: 'r1' },
      { id: 'r1', name: 'Duplicate Root One' },
      { id: 'c1', name: 'Cycle A', parentId: 'c2' },
      { id: 'c2', name: 'Cycle B', parentId: 'c1' },
      { id: 'orphan', name: 'Orphan Flat', parentId: 'missing-parent' },
      { id: 'flat-child', name: 'Flat Child', parentId: 'r1' },
      circularChild,
    ] as unknown as LyraOrgChartNode[];

    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart
        max-nodes="5"
        max-depth="2"
        .nodes=${hostile}
        .dottedLinks=${[
          null as unknown as LyraOrgChartDottedLink,
          { from: 'r1', to: 'r1' },
          { from: 'r1', to: 'c1' },
          { from: 'r1', to: 'c1' },
        ]}
      ></lr-org-chart>
    `);
    await el.updateComplete;
    expect(el.dataTruncated).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
    expect(getCards(el).length).to.equal(5);

    // Depth truncation test.
    const deep: LyraOrgChartNode[] = [
      {
        id: 'd0',
        name: 'Level 0',
        children: [
          {
            id: 'd1',
            name: 'Level 1',
            children: [{ id: 'd2', name: 'Level 2' }],
          },
        ],
      },
    ];
    el.maxNodes = 100;
    el.maxDepth = 2;
    el.nodes = deep;
    await el.updateComplete;
    expect(el.dataTruncated).to.equal(true);
    expect(getCard(el, 'd1') !== null).to.equal(true);
    expect(getCard(el, 'd2') === null).to.equal(true);
    const limit = el.shadowRoot!.querySelector('[part="limit"]')!;
    expect(limit?.textContent?.trim()).to.equal('Showing the first 2 of 3 nodes.');
    const tree = el.shadowRoot!.querySelector('[role="tree"]')!;
    expect(tree.getAttribute('aria-describedby')).to.equal(limit.id);
    el.strings = { orgChartLimit: '{count}/{total}' };
    await el.updateComplete;
    expect(limit.textContent?.trim()).to.equal('2/3');
    el.maxDepth = 3;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
    expect(tree.hasAttribute('aria-describedby')).to.equal(false);

    // Blank / non-finite numeric attributes preserve defaults safely.
    el.setAttribute('zoom', '');
    el.setAttribute('min-zoom', '   ');
    el.setAttribute('max-zoom', 'NaN');
    el.setAttribute('default-expanded-depth', '');
    await el.updateComplete;
    expect(Number.isFinite(el.zoom)).to.equal(true);

    // Disconnect and reconnect cleanly without errors.
    const parent = el.parentElement!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    expect(getCard(el, 'd0') !== null).to.equal(true);
  });

  it('covers pure model and layout engine edge branches directly', () => {
    expect(deriveInitials('')).to.equal('?');
    expect(deriveInitials('Ada')).to.equal('AD');
    expect(deriveInitials('Ada Byron Lovelace')).to.equal('AL');
    expect(deriveInitials('Ada', '  xyz  ')).to.equal('XYZ');
    expect(['\u{20bb7}田 太郎', '👩‍💻 Platform', '👩‍💻👨‍🚀x'].map((name) => deriveInitials(name))).to.deep.equal(['\u{20bb7}太', '👩‍💻P', '👩‍💻👨‍🚀']);

    // Empty / non-array input.
    const emptyModel = normalizeOrgChartModel(null, null, 100, 32);
    expect(emptyModel.roots.length).to.equal(0);
    expect(computeOrgChartLayout(emptyModel, new Set(), 'vertical').nodes.length).to.equal(0);

    // Multi-root forest + contour tucking + horizontal lateral dotted links.
    const forestModel = normalizeOrgChartModel(
      [
        {
          id: 'r1',
          name: 'Root 1',
          children: [
            { id: 'r1-a', name: 'Assistant 1', role: 'assistant', children: [{ id: 'r1-a1', name: 'Sub Asst' }] },
            { id: 'r1-c1', name: 'Child 1', children: [{ id: 'r1-g1', name: 'Grand 1' }] },
            { id: 'r1-c2', name: 'Child 2' },
          ],
        },
        {
          id: 'r2',
          name: 'Root 2',
          children: [{ id: 'r2-c1', name: 'R2 Child 1' }],
        },
      ],
      [
        { from: 'r2-c1', to: 'r1-c1', label: 'Reverse link' },
        { from: 'r1-c2', to: 'r1-c1', label: 'Lateral link' },
      ],
      100,
      32,
    );

    const vLayout = computeOrgChartLayout(forestModel, new Set(), 'vertical', DEFAULT_LAYOUT_METRICS);
    expect(vLayout.nodes.length).to.equal(8);
    expect(vLayout.connectors.filter((c) => c.kind === 'dotted').length).to.equal(2);

    const hLayout = computeOrgChartLayout(forestModel, new Set(), 'horizontal', DEFAULT_LAYOUT_METRICS);
    expect(hLayout.nodes.length).to.equal(8);
    expect(hLayout.connectors.filter((c) => c.kind === 'dotted').length).to.equal(2);

    // Keyboard resolver returns null cleanly for unknown ids, unrelated keys, or disabled-only sets.
    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowDown',
        currentId: 'unknown',
        orientation: 'vertical',
        isRtl: false,
        model: forestModel,
        collapsed: new Set(),
        visible: forestModel.ordered,
        isNavigable: () => true,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'Escape',
        currentId: 'r1',
        orientation: 'vertical',
        isRtl: false,
        model: forestModel,
        collapsed: new Set(),
        visible: forestModel.ordered,
        isNavigable: () => true,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'Home',
        currentId: 'r1',
        orientation: 'vertical',
        isRtl: false,
        model: forestModel,
        collapsed: new Set(),
        visible: forestModel.ordered,
        isNavigable: () => false,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowDown',
        currentId: 'r1-g1',
        orientation: 'vertical',
        isRtl: false,
        model: forestModel,
        collapsed: new Set(),
        visible: forestModel.ordered,
        isNavigable: () => true,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'Backspace',
        currentId: 'r1-g1',
        orientation: 'vertical',
        isRtl: false,
        model: forestModel,
        collapsed: new Set(),
        visible: forestModel.ordered,
        isNavigable: () => true,
      }),
    ).to.deep.equal({ type: 'focus', id: 'r1-c1' });

    // Cover remaining pure model, layout, and keyboard edge branches.
    // All-invalid array returns empty model with truncated=true.
    const onlyInvalid = normalizeOrgChartModel([null, { id: '  ', name: '' }], null, 10, 10);
    expect(onlyInvalid.roots.length).to.equal(0);
    expect(onlyInvalid.truncated).to.equal(true);
    expect(onlyInvalid.limitReached).to.equal(false);

    // Scan ceiling, circular object reference, blank name falling back to id, and blank secondaryManagerIds.
    const selfLoopObj: { id: string; name?: string; secondaryManagerIds?: string[]; children?: unknown[] } = {
      id: 'self-loop',
      name: '   ',
      secondaryManagerIds: ['  ', 'missing', 'self-loop'],
    };
    selfLoopObj.children = [selfLoopObj];
    const loopModel = normalizeOrgChartModel([selfLoopObj], [{ from: '', to: 'self-loop' }], 10, 10);
    expect(loopModel.byId.get('self-loop')?.name).to.equal('self-loop');
    expect(loopModel.truncated).to.equal(true);

    const scanCapped = normalizeOrgChartModel(
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
      null,
      10,
      10,
      2,
    );
    expect(scanCapped.ordered.length).to.equal(2);
    expect(scanCapped.truncated).to.equal(true);
    expect(scanCapped.limitReached).to.equal(true);
    expect(scanCapped.sourceCount).to.equal(3);

    // Dotted link on a depth-truncated candidate is safely skipped.
    const depthSkipped = normalizeOrgChartModel(
      [{ id: 'p', name: 'P', children: [{ id: 'c', name: 'C', secondaryManagerIds: ['p'] }] }],
      null,
      10,
      1,
    );
    expect(depthSkipped.dottedEdges.length).to.equal(0);

    // Forward/same-row and same-column lateral dotted links in both orientations.
    const lateralModel = normalizeOrgChartModel(
      [
        {
          id: 'top',
          name: 'Top',
          children: [
            { id: 'left', name: 'Left' },
            { id: 'right', name: 'Right' },
          ],
        },
      ],
      [
        { from: 'left', to: 'right' },
        { from: 'right', to: 'left' },
      ],
      10,
      10,
    );
    expect(computeOrgChartLayout(lateralModel, new Set(), 'vertical').connectors.length).to.equal(4);
    expect(computeOrgChartLayout(lateralModel, new Set(), 'horizontal').connectors.length).to.equal(4);

    // Keyboard edge cases: End/Enter/Star/ArrowDown/ArrowUp/Backspace/Horizontal arrows with disabled nodes.
    const deepNavModel = normalizeOrgChartModel(
      [
        {
          id: 'root',
          name: 'Root',
          children: [
            {
              id: 'mid-disabled',
              name: 'Mid Disabled',
              disabled: true,
              children: [{ id: 'leaf-ok', name: 'Leaf Ok' }],
            },
            { id: 'leaf-only', name: 'Leaf Only' },
          ],
        },
      ],
      null,
      10,
      10,
    );
    const navFn = (id: string) => id !== 'mid-disabled';

    // Traverses through disabled intermediate child to navigable grandchild and back up to navigable ancestor.
    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowDown',
        currentId: 'root',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.deep.equal({ type: 'focus', id: 'leaf-ok' });

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowUp',
        currentId: 'leaf-ok',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.deep.equal({ type: 'focus', id: 'root' });

    // ArrowUp / Backspace at root (no parent) and ArrowDown on collapsed parent in vertical mode.
    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowUp',
        currentId: 'root',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(['root']),
        visible: [deepNavModel.roots[0]!],
        isNavigable: navFn,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'Backspace',
        currentId: 'root',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(['root']),
        visible: [deepNavModel.roots[0]!],
        isNavigable: navFn,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowDown',
        currentId: 'root',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(['root']),
        visible: [deepNavModel.roots[0]!],
        isNavigable: navFn,
      }),
    ).to.deep.equal({ type: 'expand', id: 'root' });

    // All-disabled descendants, End/Enter/Star/Siblings returning null, and horizontal collapse/leaf/escape.
    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowDown',
        currentId: 'root',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(['mid-disabled']),
        visible: deepNavModel.ordered,
        isNavigable: (id) => id === 'root',
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'End',
        currentId: 'root',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: () => false,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'Enter',
        currentId: 'mid-disabled',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: '*',
        currentId: 'root',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowRight',
        currentId: 'leaf-only',
        orientation: 'vertical',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowRight',
        currentId: 'leaf-only',
        orientation: 'horizontal',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowRight',
        currentId: 'root',
        orientation: 'horizontal',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: (id) => id === 'root',
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowLeft',
        currentId: 'root',
        orientation: 'horizontal',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.deep.equal({ type: 'collapse', id: 'root' });

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowLeft',
        currentId: 'root',
        orientation: 'horizontal',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(['root']),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'ArrowUp',
        currentId: 'root',
        orientation: 'horizontal',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.equal(null);

    expect(
      resolveOrgChartTreeKey({
        key: 'Tab',
        currentId: 'root',
        orientation: 'horizontal',
        isRtl: false,
        model: deepNavModel,
        collapsed: new Set(),
        visible: deepNavModel.ordered,
        isNavigable: navFn,
      }),
    ).to.equal(null);
  });

  it('exercises remaining host interaction, lifecycle, focus repair, and renderNode callback paths', async () => {
    // Pre-render deferred focus + empty host blur/click.
    const emptyEl = document.createElement('lr-org-chart') as LyraOrgChart;
    document.body.appendChild(emptyEl);
    emptyEl.focus();
    await emptyEl.updateComplete;
    emptyEl.blur();
    emptyEl.click();
    emptyEl.adoptedCallback();
    emptyEl.remove();

    const initialNodes: LyraOrgChartNode[] = [
      {
        id: 'p1',
        name: 'Lead One',
        accessibleLabel: 'Lead One, executive chair',
        avatar: 'https://invalid.example.invalid/p1.png',
        children: [
          { id: 'c1', name: 'Child One' },
          { id: 'c2', name: 'Disabled Child', disabled: true },
        ],
      },
    ];

    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart with-minimap .nodes=${initialNodes}></lr-org-chart>
    `);
    await el.updateComplete;
    expect(getCard(el, 'p1')!.getAttribute('aria-label')).to.equal('Lead One, executive chair');

    // Trigger broken avatar, then reassign nodes with a new collapsed branch while uncontrolled.
    getCard(el, 'p1')!.querySelector('img')?.dispatchEvent(new Event('error'));
    await el.updateComplete;
    el.collapseAll();
    await el.updateComplete;
    el.nodes = [
      ...initialNodes,
      {
        id: 'p2',
        name: 'Lead Two',
        collapsed: true,
        children: [{ id: 'c3', name: 'Hidden Child' }],
      },
    ];
    await el.updateComplete;
    expect(getCard(el, 'p2')!.getAttribute('aria-expanded')).to.equal('false');
    // Search matching root p1 while p2 stays collapsed exercises !revealed.has(key) and query dedupe.
    el.query = 'Lead One';
    await el.updateComplete;
    el.query = 'Lead One';
    await el.updateComplete;
    expect(getCard(el, 'c3') === null).to.equal(true);
    el.query = '';
    await el.updateComplete;

    // Non-array collapsedKeys resets cleanly.
    el.collapsedKeys = null as unknown as string[];
    await el.updateComplete;
    expect(el.collapsedKeys.length).to.equal(0);
    const revoked = Proxy.revocable(['p1'], {});
    revoked.revoke();
    el.collapsedKeys = revoked.proxy;
    await el.updateComplete;
    expect(el.collapsedKeys.length).to.equal(0);

    // focusNode on disabled returns false; focusNode on newly expanded node then immediately superseded tests generation guard.
    expect(el.focusNode('c2')).to.equal(false);
    el.collapsedKeys = ['p2'];
    await el.updateComplete;
    expect(el.focusNode('c3')).to.equal(true);
    expect(el.focusNode('p1')).to.equal(true);
    await el.updateComplete;

    // Exercise focus repair when removing focused toolbar button.
    const zoomIn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in"]')!;
    zoomIn.focus();
    el.withoutControls = true;
    await el.updateComplete;
    el.withoutControls = false;
    await el.updateComplete;

    // Exercise renderNode context.toggle() and context.select() directly (including leaf/disabled guards).
    const captured = new Map<string, { toggle: () => void; select: () => void }>();
    el.renderNode = (node, ctx) => {
      captured.set(node.id, { toggle: ctx.toggle, select: ctx.select });
      return html`<span>${node.name}</span>`;
    };
    await el.updateComplete;
    captured.get('c1')!.toggle();
    captured.get('c2')!.select();
    captured.get('p1')!.toggle();
    captured.get('p1')!.select();
    await el.updateComplete;
    expect(el.selectedKey).to.equal('p1');

    // Guarded pointer, wheel, and keyboard no-op branches.
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    // Secondary mouse button ignored; minimap click ignored by pan; tiny move under threshold ignored; wrong pointerId ignored.
    viewport.dispatchEvent(new PointerEvent('pointerdown', { button: 2, pointerId: 9, clientX: 10, clientY: 10, bubbles: true }));
    const minimapEl = el.shadowRoot!.querySelector<HTMLElement>('[part="minimap"]')!;
    minimapEl.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 10, clientX: 10, clientY: 10, bubbles: true }));
    viewport.dispatchEvent(new PointerEvent('pointermove', { pointerId: 99, clientX: 30, clientY: 30, bubbles: true }));
    viewport.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99, bubbles: true }));
    viewport.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 11, clientX: 10, clientY: 10, bubbles: true }));
    viewport.dispatchEvent(new PointerEvent('pointermove', { pointerId: 11, clientX: 11, clientY: 11, bubbles: true }));
    viewport.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, clientX: 11, clientY: 11, bubbles: true }));
    expect(viewport.hasAttribute('data-panning')).to.equal(false);

    // Assistant-only manager (no regular reports) exercises rootCenterB fallback branch.
    const assistantOnlyModel = normalizeOrgChartModel(
      [
        {
          id: 'dir',
          name: 'Director',
          children: [{ id: 'ea', name: 'Executive Assistant', role: 'assistant' }],
        },
      ],
      null,
      10,
      10,
    );
    expect(computeOrgChartLayout(assistantOnlyModel, new Set(), 'vertical').nodes.length).to.equal(2);

    // Zero-delta wheels and ignored keyboard events.
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: 0, ctrlKey: true, bubbles: true, cancelable: true }));
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaX: 0, deltaY: 0, bubbles: true, cancelable: true }));
    keyOnTree(el, 'ArrowDown', { ctrlKey: true });
    keyOnTree(el, 'Escape');
    getCard(el, 'c2')?.dispatchEvent(new FocusEvent('focus'));

    // Blank / non-string focusNode & expandTo inputs.
    expect(el.focusNode('')).to.equal(false);
    expect(el.focusNode('   ')).to.equal(false);
    expect(el.focusNode(null as unknown as string)).to.equal(false);
    expect(el.expandTo('')).to.equal(false);
    expect(el.expandTo(undefined as unknown as string)).to.equal(false);

    // Dynamic node addition at depth >= defaultExpandedDepth while uncontrolled.
    const depthEl = await fixture<LyraOrgChart>(html`
      <lr-org-chart
        with-minimap
        default-expanded-depth="1"
        .nodes=${[{ id: 'r', name: 'Root', children: [{ id: 'a', name: 'A' }] }]}
      ></lr-org-chart>
    `);
    await depthEl.updateComplete;
    depthEl.nodes = [
      {
        id: 'r',
        name: 'Root',
        children: [
          { id: 'a', name: 'A' },
          { id: 'b', name: 'B', children: [{ id: 'b1', name: 'B1' }] },
        ],
      },
    ];
    await depthEl.updateComplete;
    expect(getCard(depthEl, 'b')!.getAttribute('aria-expanded')).to.equal('false');

    // Duplicate trimmed search query token triggers dedupe return in announceSearchCount.
    depthEl.query = 'Root';
    await depthEl.updateComplete;
    depthEl.query = ' Root ';
    await depthEl.updateComplete;
    depthEl.query = '';
    await depthEl.updateComplete;

    // Schedule pending focus on collapsed branch, flush synchronously via performUpdate() so
    // scheduleAfterUpdate queues its microtask, then supersede focusGeneration AND clear nodes before microtask.
    depthEl.focusNode('b1');
    flushSyncUpdate(depthEl);
    depthEl.focusNode('r');
    await depthEl.updateComplete;
    await nextFrame();
    depthEl.collapseAll();
    await depthEl.updateComplete;
    depthEl.focusNode('b1');
    flushSyncUpdate(depthEl);
    depthEl.nodes = [];
    await depthEl.updateComplete;
    await nextFrame();

    // Minimap click when viewport/minimap has zero rect, plus ResizeObserver notification with minimap.
    const resizeHost = await fixture<HTMLDivElement>(html`
      <div style="width: 480px; height: 320px;">
        <lr-org-chart with-minimap .nodes=${initialNodes}></lr-org-chart>
      </div>
    `);
    const resizeEl = resizeHost.querySelector('lr-org-chart') as LyraOrgChart;
    await resizeEl.updateComplete;
    resizeHost.style.width = '560px';
    await nextFrame();
    await nextFrame();
    // Blank localized orgChartLabel omits aria-label on the tree.
    resizeEl.strings = { orgChartLabel: '' };
    await resizeEl.updateComplete;
    expect(resizeEl.shadowRoot!.querySelector('[role="tree"]')?.hasAttribute('aria-label')).to.equal(false);
    // Zero-dimension minimap click exits cleanly.
    resizeHost.style.display = 'none';
    const hiddenMinimapSvg = resizeEl.shadowRoot!.querySelector<SVGSVGElement>('[part="minimap-svg"]')!;
    hiddenMinimapSvg.dispatchEvent(new MouseEvent('click', { clientX: 10, clientY: 10, bubbles: true }));
    resizeHost.style.display = '';

    // All-disabled chart has no activeKey so keydown exits safely.
    const disabledOnly = await fixture<LyraOrgChart>(html`
      <lr-org-chart .nodes=${[{ id: 'd1', name: 'Only Disabled', disabled: true }]}></lr-org-chart>
    `);
    await disabledOnly.updateComplete;
    keyOnTree(disabledOnly, 'ArrowDown');

    // RTL pointer drag + RTL wheel pan/zoom + RTL minimap click.
    const rtlWrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="width: 520px; height: 340px;">
        <lr-org-chart with-minimap .nodes=${SAMPLE_NODES}></lr-org-chart>
      </div>
    `);
    const rtlEl = rtlWrap.querySelector('lr-org-chart') as LyraOrgChart;
    await rtlEl.updateComplete;
    const rtlVp = rtlEl.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    rtlVp.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 21, clientX: 200, clientY: 120, bubbles: true }));
    rtlVp.dispatchEvent(new PointerEvent('pointermove', { pointerId: 21, clientX: 150, clientY: 90, bubbles: true }));
    rtlVp.dispatchEvent(new PointerEvent('pointerup', { pointerId: 21, clientX: 150, clientY: 90, bubbles: true }));
    rtlVp.dispatchEvent(new WheelEvent('wheel', { deltaX: 24, deltaY: 16, bubbles: true, cancelable: true }));
    rtlVp.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, ctrlKey: true, clientX: 260, clientY: 160, bubbles: true, cancelable: true }));
    const rtlMinimap = rtlEl.shadowRoot!.querySelector<SVGSVGElement>('[part="minimap-svg"]')!;
    rtlMinimap.dispatchEvent(new MouseEvent('click', { clientX: 20, clientY: 20, bubbles: true }));
    await rtlEl.updateComplete;
    expect(rtlEl.zoom).to.be.greaterThan(1);
  });
});

describe('<lr-org-chart> pointer, search and placement', () => {
  const people = (count: number): LyraOrgChartNode[] => [
    { id: 'root', name: 'Root', children: Array.from({ length: count }, (_, i) => ({ id: `r${i}`, name: `Report ${i}` })) },
  ];
  const centre = (el: Element): [number, number] => {
    const rect = el.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
  };
  const viewportOf = (el: LyraOrgChart): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  const canvasTransform = (el: LyraOrgChart): string =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!.style.transform;

  afterEach(async () => {
    await resetMouse();
  });

  it('selects a card and activates its link and button content with a real mouse', async () => {
    const seen: string[] = [];
    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart
        .nodes=${people(1)}
        .renderNode=${(node: LyraOrgChartNode) => html`
          <span class="name">${node.name}</span>
          <a href="#org-chart-target" @click=${(event: Event) => { event.preventDefault(); seen.push(`link:${node.id}`); }}>Profile</a>
          <button type="button" @click=${() => seen.push(`button:${node.id}`)}>Call</button>
        `}
      ></lr-org-chart>
    `);
    await nextFrame();
    const selected: string[] = [];
    el.addEventListener('lr-select', (event) => selected.push((event as CustomEvent<LyraOrgChartSelectDetail>).detail.key));

    await sendMouse({ type: 'click', position: centre(getCard(el, 'root')!.querySelector('.name')!) });
    await waitUntil(() => selected.length > 0, 'the card click never selected');
    expect(selected).to.deep.equal(['root']);
    expect(el.selectedKey).to.equal('root');

    await sendMouse({ type: 'click', position: centre(getCard(el, 'r0')!.querySelector('a')!) });
    await waitUntil(() => seen.includes('link:r0'), 'the link never received its click');
    await sendMouse({ type: 'click', position: centre(getCard(el, 'r0')!.querySelector('button')!) });
    await waitUntil(() => seen.includes('button:r0'), 'the button never received its click');
  });

  it('pans with a real drag over a link without activating it, then accepts the next click', async () => {
    let links = 0;
    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart
        .nodes=${people(1)}
        .renderNode=${(node: LyraOrgChartNode) => html`
          <a href="#org-chart-target" draggable="false" @click=${(event: Event) => { event.preventDefault(); links += 1; }}>${node.name}</a>
        `}
      ></lr-org-chart>
    `);
    await nextFrame();
    const before = canvasTransform(el);
    const [x, y] = centre(getCard(el, 'root')!.querySelector('a')!);
    await sendMouse({ type: 'move', position: [x, y] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [x + 20, y + 20] });
    await waitUntil(() => viewportOf(el).hasAttribute('data-panning'), 'the drag never panned');
    await sendMouse({ type: 'up' });
    await waitUntil(() => !viewportOf(el).hasAttribute('data-panning'), 'the drag never ended');
    await settlePointer();
    expect(canvasTransform(el)).to.not.equal(before);
    expect(links).to.equal(0);
    expect(el.selectedKey).to.equal('');

    getCard(el, 'root')!.click();
    expect(el.selectedKey).to.equal('root');
  });

  it('does not pan on hover after a press released outside the viewport', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart .nodes=${people(1)}></lr-org-chart>`);
    await nextFrame();
    const rect = viewportOf(el).getBoundingClientRect();
    await sendMouse({ type: 'move', position: [rect.left + 40, rect.top + 2] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [rect.left + 40, rect.top - 1] });
    await sendMouse({ type: 'up' });
    await settlePointer();
    const before = canvasTransform(el);
    await sendMouse({ type: 'move', position: [rect.left + 60, rect.top + 60] });
    await settlePointer();
    expect(canvasTransform(el)).to.equal(before);
    expect(viewportOf(el).hasAttribute('data-panning')).to.equal(false);
  });

  it('closes a branch that search opened and reveals it again for the next query', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart .nodes=${SAMPLE_NODES}></lr-org-chart>`);
    el.collapsedKeys = ['vp-eng'];
    el.query = 'Liam';
    await el.updateComplete;
    const toggle = (): HTMLButtonElement => getCard(el, 'vp-eng')!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    expect(getCard(el, 'em-core') !== null).to.equal(true);
    const details: LyraOrgChartToggleDetail[] = [];
    el.addEventListener('lr-toggle', (event) => details.push((event as CustomEvent<LyraOrgChartToggleDetail>).detail));

    toggle().click();
    await el.updateComplete;
    expect(details.map((detail) => detail.expanded)).to.deep.equal([false]);
    expect(getCard(el, 'vp-eng')!.getAttribute('aria-expanded')).to.equal('false');
    expect(getCard(el, 'em-core') === null).to.equal(true);
    expect(el.collapsedKeys.includes('vp-eng')).to.equal(true);

    toggle().click();
    await el.updateComplete;
    expect(details.map((detail) => detail.expanded)).to.deep.equal([false, true]);
    expect(getCard(el, 'em-core') !== null).to.equal(true);

    toggle().click();
    el.query = 'Liam P';
    await el.updateComplete;
    expect(getCard(el, 'em-core') !== null).to.equal(true);
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`pans to the card clicked in a minimap with empty bands (${direction})`, async () => {
      const el = await fixture<LyraOrgChart>(html`
        <lr-org-chart dir=${direction} with-minimap .nodes=${people(10)}></lr-org-chart>
      `);
      await nextFrame();
      const svgEl = el.shadowRoot!.querySelector<SVGSVGElement>('[part="minimap-svg"]')!;
      const node = svgEl.querySelectorAll('[part="minimap-node"]')[5]!;
      const [clientX, clientY] = centre(node);
      svgEl.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX, clientY }));
      await el.updateComplete;
      const [cardX, cardY] = centre(getCards(el)[5]!);
      const [viewX, viewY] = centre(viewportOf(el));
      expect(cardX).to.be.closeTo(viewX, 12);
      expect(cardY).to.be.closeTo(viewY, 12);
    });
  }

  for (const orientation of ['vertical', 'horizontal'] as const) {
    it(`opens a large ${orientation} chart with its root in view and keeps a later pan`, async () => {
      const el = await fixture<LyraOrgChart>(html`
        <lr-org-chart orientation=${orientation} .nodes=${people(12)}></lr-org-chart>
      `);
      await nextFrame();
      await el.updateComplete;
      const view = viewportOf(el).getBoundingClientRect();
      const card = getCard(el, 'root')!.getBoundingClientRect();
      expect(card.left >= view.left && card.right <= view.right).to.equal(true);
      expect(card.top >= view.top && card.bottom <= view.bottom).to.equal(true);

      el.resetZoom();
      await el.updateComplete;
      const origin = canvasTransform(el);
      el.nodes = people(14);
      await el.updateComplete;
      await nextFrame();
      expect(canvasTransform(el)).to.equal(origin);
    });
  }

  it('keeps a small chart at the start edge', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart .nodes=${people(1)}></lr-org-chart>`);
    await nextFrame();
    await el.updateComplete;
    expect(canvasTransform(el)).to.match(/translate\(0px(?:, 0px)?\)/);
  });

  it('draws and announces the label of a dotted link', async () => {
    const el = await fixture<LyraOrgChart>(html`
      <lr-org-chart .nodes=${SAMPLE_NODES} .dottedLinks=${SAMPLE_DOTTED_LINKS}></lr-org-chart>
    `);
    const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="connector-label"]'), (label) => label.textContent?.trim());
    expect(labels).to.deep.equal(['Architecture review', 'Cross-team sync']);
    expect(getCard(el, 'em-ui')!.textContent).to.include('Cross-team sync');
    const box = el.shadowRoot!.querySelector('[part="connector-label"]')!.getBoundingClientRect();
    expect(box.width > 0 && box.height > 0).to.equal(true);
  });
});
