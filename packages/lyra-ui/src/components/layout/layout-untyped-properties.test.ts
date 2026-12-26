import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-section-nav.js';
import '../lr-split-panel.js';
import '../lr-stepper.js';
import '../lr-step.js';
import '../lr-responsive-panel.js';
import '../lr-details.js';
import '../lr-dock-panel.js';
import '../lr-menu.js';
import type { LyraSectionNav } from '../lr-section-nav.js';
import type { LyraSplitPanel } from '../lr-split-panel.js';
import type { LyraStep } from '../lr-step.js';
import type { LyraResponsivePanel } from '../lr-responsive-panel.js';
import type { LyraDetails } from '../lr-details.js';
import type { LyraDockPanel } from '../lr-dock-panel.js';
import type { LyraMenuItem } from '../lr-menu-item.js';

/** Writes a value the property type forbids, as an untyped page or a framework binding can. */
async function write(el: HTMLElement & { updateComplete: Promise<unknown> }, name: string, value: unknown): Promise<void> {
  (el as unknown as Record<string, unknown>)[name] = value;
  await el.updateComplete;
}

describe('layout components given a value of the wrong type', () => {
  it('lr-section-nav lists no sections for a missing selector and recovers with a real one', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-section-nav for="article" selector="h2"></lr-section-nav>
      <div id="article"><h2>One</h2><h2>Two</h2></div></div>`);
    const nav = root.querySelector<LyraSectionNav>('lr-section-nav')!;
    const links = (): number => nav.shadowRoot!.querySelectorAll('a').length;
    await waitUntil(() => links() === 2);
    await write(nav, 'selector', null);
    await waitUntil(() => links() === 0);
    await write(nav, 'selector', 'h2');
    await waitUntil(() => links() === 2);
  });

  it('lr-split-panel without snap points moves freely', async () => {
    const el = await fixture<LyraSplitPanel>(html`<lr-split-panel snap="50%" snap-threshold="400" style="inline-size:400px;block-size:100px"><div slot="start">A</div><div slot="end">B</div></lr-split-panel>`);
    await write(el, 'snap', null);
    const divider = el.shadowRoot!.querySelector<HTMLElement>('[part~="divider"]')!;
    const before = el.position;
    divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.position > before && el.position < 60).to.equal(true);
  });

  it('lr-step publishes no author states for a missing list', async () => {
    const el = await fixture<LyraStep>(html`<lr-step name="a" custom-states="urgent">A</lr-step>`);
    expect(el.matches(':state(urgent)')).to.equal(true);
    await write(el, 'customStates', null);
    expect(el.matches(':state(urgent)')).to.equal(false);
  });

  it('lr-responsive-panel reads a numeric breakpoint as pixels', async () => {
    const root = await fixture<HTMLElement>(html`<div style="inline-size:500px"><lr-responsive-panel label="Filters" .overlayBreakpoint=${700 as unknown as string}>Body</lr-responsive-panel></div>`);
    const el = root.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    await waitUntil(() => el.effectiveMode === 'overlay');
    await write(el, 'overlayBreakpoint', 200);
    await waitUntil(() => el.effectiveMode === 'inline');
  });

  it('lr-details names its scrolling content generically without a summary', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Notes" open style="block-size:80px"><div style="block-size:400px">Body</div></lr-details>`);
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    await waitUntil(() => content.getAttribute('aria-label') === 'Notes', 'the scroll region is named');
    await write(el, 'summary', null);
    await waitUntil(() => content.getAttribute('aria-label') === 'Details', 'the generic name replaces it');
  });

  it('lr-dock-panel ignores a minimum it cannot read and finds its container through a slot', async () => {
    const host = await fixture<HTMLElement>(html`<div style="inline-size:400px;block-size:200px"></div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<div style="inline-size:400px;block-size:200px;display:flex"><slot></slot></div>';
    host.innerHTML = '<lr-dock-panel aria-label="Files" extent="120px" min-extent="nonsense">Body</lr-dock-panel>';
    const el = host.querySelector<LyraDockPanel>('lr-dock-panel')!;
    await el.updateComplete;
    await waitUntil(() => Math.round(el.getBoundingClientRect().width) === 120);
  });

  it('lr-menu-item without a submenu ignores openSubmenu() and closeSubmenu()', async () => {
    const menu = await fixture<HTMLElement>(html`<lr-menu label="File"><lr-menu-item value="new">New</lr-menu-item></lr-menu>`);
    const item = menu.querySelector<LyraMenuItem>('lr-menu-item')!;
    await item.openSubmenu();
    await item.closeSubmenu();
    expect(item.hasAttribute('aria-expanded')).to.equal(false);
  });
});
