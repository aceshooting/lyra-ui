import { elementUpdated, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf } from '../../../../test/geometry.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-dock-panel.js';
import type { LyraDockPanel } from '../../lr-dock-panel.js';

afterEach(() => resetMouse());

const partOf = (panel: LyraDockPanel, name: string): HTMLElement | null =>
  panel.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

async function docked(inner = '', attributes = ''): Promise<LyraDockPanel> {
  const wrapper = await fixture<HTMLDivElement>(`<div style="display: flex; block-size: 20rem; inline-size: 40rem;"><div style="flex: 1">main</div><lr-dock-panel ${attributes}>${inner}</lr-dock-panel></div>`);
  const panel = wrapper.querySelector('lr-dock-panel') as LyraDockPanel;
  await panel.updateComplete;
  return panel;
}

describe('lr-dock-panel placement normalization', () => {
  it('normalizes an unknown placement attribute to the end edge and repairs the attribute', async () => {
    const panel = await docked('', 'placement="bogus"');
    expect(panel.placement).to.equal('end');
    expect(panel.getAttribute('placement')).to.equal('end');
    expect(partOf(panel, 'handle')!.getAttribute('aria-orientation')).to.equal('vertical');
    expect(partOf(panel, 'handle')!.getBoundingClientRect().width).to.be.greaterThan(0);
  });

  it('normalizes an empty attribute and an unknown property write', async () => {
    const panel = await docked('', 'placement=""');
    expect(panel.placement).to.equal('end');
    panel.placement = 'top';
    await panel.updateComplete;
    expect(panel.getAttribute('placement')).to.equal('top');
    (panel as unknown as { placement: string }).placement = 'left';
    await panel.updateComplete;
    expect(panel.placement).to.equal('end');
    expect(panel.getAttribute('placement')).to.equal('end');
    panel.removeAttribute('placement');
    await panel.updateComplete;
    expect(panel.placement).to.equal('end');
  });

  it('still reflects the default edge on first render', async () => {
    const panel = await docked();
    expect(panel.getAttribute('placement')).to.equal('end');
  });
});

describe('lr-dock-panel focus relocation', () => {
  it('keeps focus on the panel when the focused collapse toggle is removed', async () => {
    const panel = await docked('<button id="inside">inside</button>', 'collapsible');
    await focusByKeyboard(partOf(panel, 'collapse-toggle')!);
    panel.collapsible = false;
    await elementUpdated(panel);
    expect(document.activeElement === document.body).to.equal(false, 'focus did not drop to the body');
    expect(panel.matches(':focus-within')).to.equal(true);
  });

  it('lands on a toggle that the same update renders', async () => {
    const panel = await docked('<button id="inside">inside</button>');
    await focusByKeyboard(panel.querySelector<HTMLElement>('#inside')!);
    panel.collapsible = true;
    panel.collapsed = true;
    await elementUpdated(panel);
    expect(panel.shadowRoot!.activeElement === partOf(panel, 'collapse-toggle')).to.equal(true);
  });

  it('does not land on a toggle that the same update removes', async () => {
    const panel = await docked('<button id="inside">inside</button><div slot="rail"><button id="rail">rail</button></div>', 'collapsible');
    await focusByKeyboard(panel.querySelector<HTMLElement>('#inside')!);
    panel.collapsible = false;
    panel.collapsed = true;
    await elementUpdated(panel);
    expect(document.activeElement?.id).to.equal('rail');
  });

  it('focuses a focusable control inside a rail wrapper', async () => {
    const panel = await docked('<button id="inside">inside</button><div slot="rail"><button id="rail">rail</button></div>');
    await focusByKeyboard(panel.querySelector<HTMLElement>('#inside')!);
    panel.collapse();
    await elementUpdated(panel);
    expect(document.activeElement?.id).to.equal('rail');
  });

  it('keeps the host focus lease inside a closed shadow root', async () => {
    const outer = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = outer.attachShadow({ mode: 'closed' });
    root.innerHTML = '<div style="display:flex;block-size:10rem"><lr-dock-panel><button id="inside">inside</button></lr-dock-panel></div>';
    const panel = root.querySelector('lr-dock-panel') as LyraDockPanel;
    await panel.updateComplete;
    await focusByKeyboard(panel.querySelector<HTMLElement>('#inside')!);
    panel.collapse();
    await elementUpdated(panel);
    expect(root.activeElement === panel).to.equal(true, 'the host holds focus');
    expect(panel.getAttribute('tabindex')).to.equal('-1');
  });
});

describe('lr-dock-panel collapsed toggle geometry', () => {
  for (const placement of ['start', 'end', 'top', 'bottom'] as const) {
    it(`keeps the collapsed toggle unclipped inside the ${placement} rail`, async () => {
      const panel = await docked('<p>content</p>', `placement="${placement}" collapsible collapsed`);
      const toggle = partOf(panel, 'collapse-toggle')!.getBoundingClientRect();
      const host = panel.getBoundingClientRect();
      const base = partOf(panel, 'base')!;
      const clips = getComputedStyle(base).overflowX !== 'visible' || getComputedStyle(base).overflowY !== 'visible';
      const outer = base.getBoundingClientRect();
      const clip = clips
        ? { left: outer.left + base.clientLeft, top: outer.top + base.clientTop, right: outer.left + base.clientLeft + base.clientWidth, bottom: outer.top + base.clientTop + base.clientHeight }
        : { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
      const within = (box: { left: number; top: number; right: number; bottom: number }) =>
        toggle.left >= box.left - 0.5 && toggle.top >= box.top - 0.5 && toggle.right <= box.right + 0.5 && toggle.bottom <= box.bottom + 0.5;
      expect(within(clip)).to.equal(true, 'the toggle is not clipped');
      expect(within(host)).to.equal(true, 'the toggle stays inside the host');
    });
  }
});

describe('lr-dock-panel template whitespace', () => {
  it('renders no template whitespace under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(`<div style="white-space: pre-wrap; display: flex; block-size: 10rem"><lr-dock-panel collapsible><span>content</span></lr-dock-panel></div>`);
    const panel = wrapper.querySelector('lr-dock-panel') as LyraDockPanel;
    await panel.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
    panel.collapsed = true;
    await panel.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
  });
});

describe('lr-dock-panel collapse toggle focus ring', () => {
  for (const state of ['', 'collapsed']) {
    it(`draws the ring inside the ${state || 'expanded'} toggle`, async () => {
      const panel = await docked('<p>content</p>', `collapsible ${state}`);
      panel.style.setProperty('--lr-focus-ring-width', '4px');
      const toggle = partOf(panel, 'collapse-toggle')!;
      await focusByKeyboard(toggle);
      const style = getComputedStyle(toggle);
      expect(style.outlineStyle).to.not.equal('none');
      expect(parseFloat(style.outlineWidth)).to.equal(4);
      expect(parseFloat(style.outlineOffset) <= -parseFloat(style.outlineWidth)).to.equal(true, `offset ${style.outlineOffset}`);
    });
  }
});

describe('lr-dock-panel resize, disconnected bounds, and toggle re-entrancy', () => {
  it('cancels an active pointer drag when its container resizes mid-gesture', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div style="display: flex; block-size: 20rem; inline-size: 640px">
        <div style="flex: 1">main</div>
        <lr-dock-panel extent="220px">body</lr-dock-panel>
      </div>`,
    );
    const panel = wrapper.querySelector<LyraDockPanel>('lr-dock-panel')!;
    await panel.updateComplete;
    const handle = partOf(panel, 'handle')!;
    const [cx, cy] = roundedCenterOf(handle);
    const changes: string[] = [];
    panel.addEventListener('lr-resize-change', (event) => changes.push(event.detail.extent));

    await sendMouse({ type: 'move', position: [cx, cy] });
    await sendMouse({ type: 'down' });
    // Resizing the flex container invalidates the drag snapshot via the container ResizeObserver.
    wrapper.style.inlineSize = '480px';
    await nextFrame();
    await nextFrame();
    await waitUntil(() => Math.abs(wrapper.getBoundingClientRect().width - 480) <= 1);
    await sendMouse({ type: 'move', position: [cx - 40, cy] });
    await sendMouse({ type: 'up' });
    await panel.updateComplete;
    expect(changes).to.deep.equal([]);
  });

  it('leaves external focus intact when a collapse listener moves focus outside the panel', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div style="display: flex; block-size: 20rem; inline-size: 40rem">
        <button id="outside">Outside</button>
        <lr-dock-panel collapsible><button id="inside">Inside</button></lr-dock-panel>
      </div>`,
    );
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    const panel = wrapper.querySelector<LyraDockPanel>('lr-dock-panel')!;
    await panel.updateComplete;
    await focusByKeyboard(panel.querySelector<HTMLElement>('#inside')!);
    panel.collapsed = true;
    outside.focus();
    await elementUpdated(panel);
    expect(document.activeElement === outside).to.equal(true);
  });

  it('resolves disconnected block/inline bounds and ignores pointer drags in a viewless document', async () => {
    const panel = await docked('<p>content</p>', 'placement="top" max-extent="50%"');
    const viewless = document.implementation.createHTMLDocument('viewless');
    // Adoption clears cached renderBounds so disconnected renders resolve fresh viewport bounds.
    viewless.adoptNode(panel);
    panel.extent = '140px';
    await panel.updateComplete;
    expect(partOf(panel, 'handle')!.getAttribute('aria-valuemax')).to.equal('0');

    panel.placement = 'end';
    await panel.updateComplete;
    expect(partOf(panel, 'handle')!.getAttribute('aria-valuemax')).to.equal('0');

    const handle = partOf(panel, 'handle')!;
    let resizes = 0;
    panel.addEventListener('lr-resize', () => { resizes += 1; });
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, isPrimary: true, button: 0, pointerId: 1 }));
    expect(resizes).to.equal(0);

    // Adopting back to the window-backed document (still detached) resolves bounds from innerHeight/innerWidth.
    document.adoptNode(panel);
    panel.placement = 'top';
    await panel.updateComplete;
    expect(partOf(panel, 'handle')!.getAttribute('aria-valuemax')).to.equal(
      String(Math.round(window.innerHeight * 0.5)),
    );
    panel.placement = 'end';
    await panel.updateComplete;
    expect(partOf(panel, 'handle')!.getAttribute('aria-valuemax')).to.equal(
      String(Math.round(window.innerWidth * 0.5)),
    );
  });

  it('guards re-entrant toggle clicks and honors direct collapsed writes inside lr-toggle-request', async () => {
    const panel = await docked('<p>content</p>', 'collapsible');
    const toggle = partOf(panel, 'collapse-toggle')!;
    let requests = 0;
    let toggles = 0;
    panel.addEventListener('lr-toggle-request', () => {
      requests += 1;
      if (requests === 1) {
        // Re-entrant click on the built-in toggle during an active request must be ignored.
        toggle.click();
        // Direct state mutation commits without triggering a duplicate lr-toggle event.
        panel.collapsed = true;
      }
    });
    panel.addEventListener('lr-toggle', () => { toggles += 1; });

    panel.collapse();
    await panel.updateComplete;
    expect(requests).to.equal(1);
    expect(panel.collapsed).to.equal(true);
    expect(toggles).to.equal(0);

    // A prevented request that also writes the target state keeps the direct write without emitting lr-toggle.
    panel.addEventListener('lr-toggle-request', (event) => {
      event.preventDefault();
      panel.collapsed = false;
    }, { once: true });
    panel.expand();
    await panel.updateComplete;
    expect(panel.collapsed).to.equal(false);
    expect(toggles).to.equal(0);
  });
});
