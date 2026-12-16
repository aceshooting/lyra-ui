import { elementUpdated, expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-dock-panel.js';
import type { LyraDockPanel } from '../../lr-dock-panel.js';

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
