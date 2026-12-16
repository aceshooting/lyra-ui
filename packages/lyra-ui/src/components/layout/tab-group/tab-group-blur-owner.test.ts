import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTab } from './tab.class.js';
import type { LyraTabGroup } from './tab-group.class.js';
import '../../lr-tab.js';
import '../../lr-tab-group.js';

const tab = (el: LyraTabGroup, panel: string): LyraTab => el.querySelector<LyraTab>(`lr-tab[panel="${panel}"]`)!;
const active = (el: LyraTabGroup): HTMLElement | null => el.shadowRoot!.activeElement as HTMLElement | null;

describe('lr-tab.blur() inside a group', () => {
  it('blurs only the button that stands for that tab', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab>
    </lr-tab-group>`);
    await el.updateComplete;
    tab(el, 'a').blur();
    expect(active(el) === null).to.equal(true);
    expect(el.focusTab('a')).to.equal(true);
    tab(el, 'b').blur();
    expect(active(el)?.textContent).to.contain('A');
    tab(el, 'a').blur();
    expect(active(el) === null).to.equal(true);
  });

  it('blurs the overflow control, then the menu item, that stands for a folded tab', async () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f'];
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group overflow="menu" style="display: block; inline-size: 260px">
      ${names.map((name) => html`<lr-tab panel=${name}>Tab ${name} with a long label</lr-tab>`)}
    </lr-tab-group>`);
    await el.updateComplete;
    const more = (): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('[part="overflow-trigger"]');
    await waitUntil(() => more() !== null && more()!.getClientRects().length > 0);
    await focusByKeyboard(more()!);
    tab(el, 'a').blur();
    expect(active(el) === more()).to.equal(true);
    tab(el, 'f').blur();
    expect(active(el) === null).to.equal(true);

    more()!.click();
    const folded = (): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('[part="overflow-item"][data-slot="f"]');
    await waitUntil(() => active(el)?.getAttribute('part') === 'overflow-item');
    folded()!.focus();
    tab(el, 'e').blur();
    expect(active(el) === folded()).to.equal(true);
    tab(el, 'f').blur();
    expect(active(el) === null).to.equal(true);
  });
});
