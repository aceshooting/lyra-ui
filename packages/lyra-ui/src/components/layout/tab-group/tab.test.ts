import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';
import type { LyraTab } from '../../lr-tab.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { resolvedColorIn } from '../../../../test/shadow-style.js';

/** Renders a group synchronously, so neither it nor its tabs have updated yet. */
async function mountUnrendered(): Promise<{ group: LyraTabGroup; tab: LyraTab }> {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  render(html`<lr-tab-group>
    <lr-tab panel="a">A</lr-tab>
    <lr-tab panel="b">B</lr-tab>
    <lr-tab-panel name="a">One</lr-tab-panel>
    <lr-tab-panel name="b">Two</lr-tab-panel>
  </lr-tab-group>`, host);
  const group = host.querySelector<LyraTabGroup>('lr-tab-group')!;
  return { group, tab: group.querySelector<LyraTab>('[panel="b"]')! };
}

async function settle(group: LyraTabGroup, tab: LyraTab): Promise<void> {
  await tab.updateComplete;
  await group.updateComplete;
  await waitUntil(() => group.shadowRoot!.querySelectorAll('[part="tab"]').length === 2, 'the tab buttons render');
  await Promise.resolve();
}

const focusedSlot = (group: LyraTabGroup): string | null =>
  (group.shadowRoot!.activeElement as HTMLElement | null)?.dataset['slot'] ?? null;

describe('lr-tab focus requested before its group renders', () => {
  it('drops a queued focus that blur() cancelled, and later focuses synchronously', async () => {
    const { group, tab } = await mountUnrendered();
    tab.focus();
    tab.blur();
    await settle(group, tab);
    expect(focusedSlot(group)).to.equal(null);
    tab.focus();
    expect(focusedSlot(group)).to.equal('b');
  });

});

describe('lr-tab close affordance', () => {
  afterEach(async () => { await resetMouse(); });

  it('shows no pointer affordance on a disabled tab', async () => {
    const tab = await fixture<LyraTab>(html`<lr-tab panel="a" closable disabled>A</lr-tab>`);
    const close = tab.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
    expect(getComputedStyle(close).cursor).to.equal('not-allowed');
    tab.disabled = false;
    await tab.updateComplete;
    expect(getComputedStyle(close).cursor).to.equal('pointer');
  });

  it('paints a system highlight under the pointer in forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const group = await fixture<LyraTabGroup>(html`<lr-tab-group data-lr-theme-scope style="--lr-transition-fast: 0ms">
        <lr-tab panel="a" closable>A</lr-tab>
        <lr-tab-panel name="a">One</lr-tab-panel>
      </lr-tab-group>`);
      const tab = group.querySelector<LyraTab>('lr-tab')!;
      await tab.updateComplete;
      await group.updateComplete;
      const close = tab.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
      // The active tab is filled with Highlight itself, so its close button takes the reverse.
      const highlight = resolvedColorIn(tab.shadowRoot!, 'HighlightText');
      await hoverUntilMatched(close, 'the pointer reaches the close affordance');
      await waitUntil(() => getComputedStyle(close).backgroundColor === highlight, 'hover paints the system highlight');
    } finally {
      await setForcedColors('none');
    }
  });
});
