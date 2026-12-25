import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-card.js';
import '../lr-details.js';
import '../lr-dock-panel.js';
import '../lr-filter-bar.js';
import '../lr-tab-group.js';
import '../lr-tab.js';
import '../lr-tab-panel.js';
import type { LyraDockPanel } from '../lr-dock-panel.js';
import type { LyraFilterBar } from '../lr-filter-bar.js';
import type { LyraTabGroup } from '../lr-tab-group.js';

type Rendered = HTMLElement & { updateComplete: Promise<unknown> };

describe('layout components changed while something in them is open', () => {
  const tabMenu = async (): Promise<{ group: LyraTabGroup; items: () => number }> => {
    const label = 'display:inline-block;inline-size:100px';
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group overflow="menu" label="Sections"
      style="display:block;inline-size:300px;--lr-tab-group-tab-padding:0">
      <lr-tab panel="a"><span style=${label}>A</span></lr-tab><lr-tab panel="b"><span style=${label}>B</span></lr-tab>
      <lr-tab panel="c"><span style=${label}>C</span></lr-tab>
      <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel>
      <lr-tab-panel name="c">Panel C</lr-tab-panel></lr-tab-group>`);
    const more = (): HTMLElement | null => group.shadowRoot!.querySelector('[part="overflow-trigger"]');
    await waitUntil(() => more() && !more()!.hidden);
    more()!.click();
    const items = (): number => group.shadowRoot!.querySelectorAll('[part="overflow-item"]').length;
    await waitUntil(() => items() > 0 && more()!.getAttribute('aria-expanded') === 'true');
    return { group, items };
  };

  it('lr-tab-group closes its overflow menu when the application switches to scrolling tabs', async () => {
    const { group, items } = await tabMenu();
    group.overflow = 'scroll';
    await waitUntil(() => items() === 0);
    expect(group.shadowRoot!.querySelectorAll('[part="tab"]').length).to.equal(3);
  });

  it('lr-tab-group closes its overflow menu when all tabs fit again', async () => {
    const { group, items } = await tabMenu();
    group.style.inlineSize = '900px';
    await waitUntil(() => items() === 0);
    const trigger = group.shadowRoot!.querySelector<HTMLElement>('[part="overflow-trigger"]');
    expect(trigger === null || trigger.hidden || trigger.getClientRects().length === 0).to.equal(true);
  });

  it('lr-filter-bar ignores text typed in the same task in which it is disabled', async () => {
    const bar = await fixture<LyraFilterBar>(html`<lr-filter-bar
      .filters=${[{ filterId: 'name', label: 'Name', type: 'text' }]} .value=${{ name: 'Ada' }}></lr-filter-bar>`);
    const input = bar.shadowRoot!.querySelector('[data-filter-id="name"]')!.shadowRoot!.querySelector('input')!;
    bar.disabled = true;
    input.value = 'Grace';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await bar.updateComplete;
    expect(bar.value['name']).to.equal('Ada');
  });

  it('lr-dock-panel keeps rendering after a move into another page', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size:600px"><iframe title="Other page"></iframe>
      <lr-dock-panel extent="8rem" max-extent="50%">Body</lr-dock-panel></div>`);
    const panel = wrapper.querySelector<LyraDockPanel>('lr-dock-panel')!;
    await panel.updateComplete;
    await nextFrame();
    const page = wrapper.querySelector('iframe')!.contentDocument!;
    page.body.append(panel);
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelectorAll('[part="handle"]').length).to.equal(1);
    expect(panel.getBoundingClientRect().width > 0).to.equal(true);
  });

  for (const markup of [
    '<lr-card href="#a" aria-describedby="note">Body</lr-card>',
    '<lr-details open summary="More" aria-describedby="note">Body</lr-details>',
  ]) {
    it(`${/<([\w-]+)/.exec(markup)![1]!} takes its description from the page it is moved into`, async () => {
      if (!Reflect.has(Element.prototype, 'ariaDescribedByElements')) return;
      const wrapper = await fixture<HTMLElement>(html`<div><iframe title="Other page"></iframe><p id="note">First page</p>
        <section .innerHTML=${markup}></section></div>`);
      const el = wrapper.querySelector('section')!.firstElementChild as Rendered;
      const descriptions = (): string[] => [...el.shadowRoot!.querySelectorAll('*')]
        .flatMap(node => [...node.ariaDescribedByElements ?? []]).map(node => node.textContent!.trim());
      await waitUntil(() => descriptions().includes('First page'));
      const page = wrapper.querySelector('iframe')!.contentDocument!;
      page.body.innerHTML = '<p id="note">Second page</p>';
      page.body.append(el);
      await el.updateComplete;
      await waitUntil(() => descriptions().includes('Second page'));
      expect(descriptions()).not.to.include('First page');
    });
  }
});
