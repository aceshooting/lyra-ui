import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { render } from 'lit';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import type { LyraTabGroup } from './tab-group.class.js';
import type { LyraTab } from './tab.class.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';

const focusedPart = (el: LyraTabGroup): string => {
  const active = el.shadowRoot!.activeElement;
  if (!active) return document.activeElement === document.body ? 'body' : 'outside';
  return `${active.getAttribute('part') ?? active.localName}:${active.getAttribute('data-slot') ?? ''}`;
};
const tabButton = (el: LyraTabGroup, slot: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="tab"][data-slot="${slot}"]`)!;
const more = (el: LyraTabGroup): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="overflow-trigger"]')!;
const menuItems = (el: LyraTabGroup): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="overflow-item"]')];

/** Three fixed-width tabs in a 300px menu strip: only the third fits nowhere but More. */
async function menuGroup(extra?: { disabledLast?: boolean }) {
  const el = await fixture<LyraTabGroup>(html`<lr-tab-group overflow="menu" label="Sections"
    style="display: block; inline-size: 300px; --lr-tab-group-tab-padding: 0">
    <lr-tab panel="a"><span style="display: inline-block; inline-size: 100px">A</span></lr-tab>
    <lr-tab panel="b"><span style="display: inline-block; inline-size: 100px">B</span></lr-tab>
    <lr-tab panel="c" ?disabled=${extra?.disabledLast}><span style="display: inline-block; inline-size: 100px">C</span></lr-tab>
    <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel><lr-tab-panel name="c">Panel C</lr-tab-panel>
  </lr-tab-group>`);
  await el.updateComplete;
  await twoFrames();
  await waitUntil(() => !more(el).hidden, 'the third tab collapses into More');
  return el;
}

async function openMenu(el: LyraTabGroup): Promise<void> {
  more(el).click();
  await waitUntil(() => menuItems(el).length > 0 && el.shadowRoot!.querySelector('[part="overflow-menu"]')!.contains(el.shadowRoot!.activeElement),
    'menu opens and takes focus');
}

describe('lr-tab-group selection repair', () => {
  for (const activation of ['auto', 'manual']) {
    it(`keeps keyboard focus on a tab moved to the start in ${activation} mode`, async () => {
      const el = await fixture<LyraTabGroup>(html`<lr-tab-group activation=${activation}>
        <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab><lr-tab panel="c">C</lr-tab>
        <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel><lr-tab-panel name="c">Panel C</lr-tab-panel>
      </lr-tab-group>`);
      await el.updateComplete;
      await focusByKeyboard(tabButton(el, 'a'));
      await sendKeys({ press: 'End' });
      expect(focusedPart(el)).to.equal('tab:c');
      const events: string[] = [];
      el.addEventListener('lr-tab-show', event => events.push(event.detail.name));
      el.prepend(el.querySelector('lr-tab[panel="c"]')!);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="tab"]') === tabButton(el, 'c'));
      await el.updateComplete;
      await twoFrames();
      expect(el.active).to.equal(activation === 'manual' ? 'a' : 'c');
      expect(events).to.deep.equal([]);
      expect(focusedPart(el)).to.equal('tab:c');
      await sendKeys({ press: 'ArrowRight' });
      expect(focusedPart(el)).to.equal('tab:a');
    });
  }

  it('leaves focus with an outside control when a link tab moves', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-tab-group activation="manual">
        <lr-tab panel="a">A</lr-tab><lr-tab panel="b" href="#b">B</lr-tab>
        <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel>
      </lr-tab-group>
      <button>Outside</button>
    </div>`);
    const el = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
    const outside = wrapper.querySelector('button')!;
    await el.updateComplete;
    await focusByKeyboard(tabButton(el, 'a'));
    await sendKeys({ press: 'End' });
    expect(focusedPart(el)).to.equal('tab:b');
    await focusByKeyboard(outside);
    el.prepend(el.querySelector('lr-tab[panel="b"]')!);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="tab"]') === tabButton(el, 'b'));
    await el.updateComplete;
    await twoFrames();
    expect(document.activeElement === outside).to.equal(true);
    expect(el.active).to.equal('a');
  });

  it('selects a new tab when every tab is replaced in one update', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab>
      <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel>
    </lr-tab-group>`);
    await el.updateComplete;
    expect(el.active).to.equal('a');
    const events: string[] = [];
    el.addEventListener('lr-tab-hide', (event) => events.push(`hide:${event.detail.name}`));
    el.addEventListener('lr-tab-show', (event) => events.push(`show:${event.detail.name}`));
    const fresh = document.createElement('template');
    fresh.innerHTML = '<lr-tab panel="c">C</lr-tab><lr-tab panel="d">D</lr-tab><lr-tab-panel name="c">Panel C</lr-tab-panel><lr-tab-panel name="d">Panel D</lr-tab-panel>';
    el.replaceChildren(fresh.content);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="tab"]').length === 2 && !!tabButton(el, 'c'));
    await el.updateComplete;
    expect(el.active).to.equal('c');
    const shown = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="panel"]')].filter((panel) => !panel.hidden);
    expect(shown.map((panel) => panel.querySelector('slot')!.assignedElements()[0]?.getAttribute('name'))).to.deep.equal(['c']);
    expect(events).to.deep.equal(['hide:a', 'show:c']);
  });

  it('leaves keyboard focus on a surviving manual-mode tab when the active tab leaves', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group activation="manual">
      <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab><lr-tab panel="c">C</lr-tab>
      <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel><lr-tab-panel name="c">Panel C</lr-tab-panel>
    </lr-tab-group>`);
    await el.updateComplete;
    await focusByKeyboard(tabButton(el, 'a'));
    await sendKeys({ press: 'End' });
    expect(focusedPart(el)).to.equal('tab:c');
    expect(el.active).to.equal('a');
    el.querySelector('lr-tab[panel="a"]')!.remove();
    await waitUntil(() => !tabButton(el, 'a'));
    await el.updateComplete;
    await twoFrames();
    expect(el.active).to.equal('b');
    expect(focusedPart(el)).to.equal('tab:c');
  });
});

describe('lr-tab-group panel slot names', () => {
  it('keeps a panel named like another tab\'s projection slot out of that tab button', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="foo">Foo</lr-tab><lr-tab panel="foo-tab">Foo tab</lr-tab>
      <lr-tab-panel name="foo">Panel foo</lr-tab-panel><lr-tab-panel name="foo-tab">Panel foo-tab</lr-tab-panel>
    </lr-tab-group>`);
    await el.updateComplete;
    await twoFrames();
    const panel = el.querySelector('lr-tab-panel[name="foo-tab"]')!;
    expect(panel.assignedSlot?.closest('[part="panel"]')?.id === tabButton(el, 'foo-tab').getAttribute('aria-controls')).to.equal(true);
    expect(tabButton(el, 'foo').textContent!.includes('Panel')).to.equal(false);
    expect(tabButton(el, 'foo').querySelector('slot')!.assignedElements().map((node) => node.localName)).to.deep.equal(['lr-tab']);
    el.show('foo-tab');
    await el.updateComplete;
    expect(panel.getClientRects().length > 0).to.equal(true);
  });

  it('keeps the active panel visible while an unpaired panel that renames its slot comes and goes', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="foo-tab">Foo tab</lr-tab><lr-tab-panel name="foo-tab">Panel foo-tab</lr-tab-panel>
    </lr-tab-group>`);
    await el.updateComplete;
    const panel = el.querySelector<HTMLElement>('lr-tab-panel[name="foo-tab"]')!;
    const visible = (): boolean => panel.getClientRects().length > 0 && panel.assignedSlot?.closest('[part="panel"]') != null;
    expect(visible(), 'initially').to.equal(true);
    const before = panel.slot;
    const unpaired = document.createElement('lr-tab-panel');
    unpaired.setAttribute('name', 'foo');
    el.append(unpaired);
    await waitUntil(() => panel.slot !== before, 'the unpaired name moves the panel to another slot');
    await el.updateComplete;
    expect(visible(), 'after the unpaired panel arrives').to.equal(true);
    unpaired.remove();
    await waitUntil(() => panel.slot === before, 'the panel returns to its first slot');
    await el.updateComplete;
    expect(visible(), 'after the unpaired panel leaves').to.equal(true);
  });
});

describe('lr-tab-group overflow focus repair', () => {
  it('keeps focus in the group when the only collapsed tab is removed from the open menu', async () => {
    const el = await menuGroup();
    await focusByKeyboard(tabButton(el, 'a'));
    await openMenu(el);
    el.querySelector('lr-tab[panel="c"]')!.remove();
    await waitUntil(() => more(el).hidden, 'More hides with no collapsed tab');
    await el.updateComplete;
    await twoFrames();
    expect(focusedPart(el)).to.equal('tab:a');
  });

  it('moves focus from More to the drawer trigger when overflow switches to drawer', async () => {
    await import('../../lr-drawer.js');
    const el = await menuGroup();
    el.mobileBreakpoint = '400px';
    await focusByKeyboard(more(el));
    el.overflow = 'drawer';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[data-drawer-trigger]'), 'drawer mode renders');
    await el.updateComplete;
    await twoFrames();
    expect(el.shadowRoot!.activeElement?.hasAttribute('data-drawer-trigger')).to.equal(true);
  });

  it('does not pull focus back to More when a selection listener moved it elsewhere', async () => {
    const el = await menuGroup();
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    el.after(outside);
    try {
      el.addEventListener('lr-tab-show', () => outside.focus(), { once: true });
      await openMenu(el);
      const item = menuItems(el).find((candidate) => candidate.dataset['slot'] === 'c')!;
      item.click();
      await el.updateComplete;
      await twoFrames();
      expect(el.active).to.equal('c');
      expect(document.activeElement === outside).to.equal(true);
    } finally {
      outside.remove();
    }
  });

  it('blurs More when the collapsed tab it stands for is blurred', async () => {
    const el = await menuGroup();
    const collapsed = el.querySelector<LyraTab>('lr-tab[panel="c"]')!;
    el.activation = 'manual';
    await el.updateComplete;
    collapsed.focus();
    expect(focusedPart(el)).to.equal('overflow-trigger:');
    collapsed.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('rehomes focus from a close action whose tab is removed', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a" closable>A</lr-tab><lr-tab panel="b" closable>B</lr-tab><lr-tab panel="c" closable>C</lr-tab>
      <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel><lr-tab-panel name="c">Panel C</lr-tab-panel>
    </lr-tab-group>`);
    await el.updateComplete;
    await twoFrames();
    const closeFor = (label: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-close-tab]')]
      .find((button) => button.getAttribute('aria-label')!.endsWith(` ${label}`));
    closeFor('B')!.focus();
    el.querySelector('lr-tab[panel="b"]')!.remove();
    await waitUntil(() => !tabButton(el, 'b'));
    await el.updateComplete;
    expect(focusedPart(el)).to.equal('tab:a');
    closeFor('C')!.focus();
    el.querySelector('lr-tab[panel="c"]')!.remove();
    await waitUntil(() => !tabButton(el, 'c'));
    await el.updateComplete;
    expect(focusedPart(el)).to.equal('tab:a');
  });
});

describe('lr-tab-group drawer events', () => {
  it('keeps the internal drawer lifecycle events inside the group but lets tab close requests through', async () => {
    await import('../../lr-drawer.js');
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group overflow="drawer" mobile-breakpoint="400px" label="Sections"
      style="display: block; inline-size: 320px">
      <lr-tab panel="a" closable>A</lr-tab><lr-tab panel="b">B</lr-tab>
      <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel>
    </lr-tab-group>`);
    const types = ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-request-close', 'lr-close-request', 'lr-close', 'lr-initial-focus'];
    const leaked: string[] = [];
    const closed: string[] = [];
    for (const type of types) {
      el.addEventListener(type, (event) => {
        if (event.target === el) leaked.push(type);
        else if (type === 'lr-close') closed.push((event.target as Element).getAttribute('panel') ?? '');
      });
    }
    const drawer = () => el.shadowRoot!.querySelector<HTMLElement & { open: boolean; hide(): Promise<void> }>('[part="overflow-drawer"]');
    const trigger = () => el.shadowRoot!.querySelector<HTMLElement>('[data-drawer-trigger]');
    await waitUntil(() => !!trigger() && typeof (drawer() as { show?: unknown } | null)?.show === 'function', 'drawer mode');
    trigger()!.click();
    await waitUntil(() => drawer()!.open, 'drawer opens');
    el.querySelector<LyraTab>('lr-tab[panel="a"]')!.requestCloseFromOwner();
    await drawer()!.hide();
    await waitUntil(() => !drawer()!.open && trigger()!.getAttribute('aria-expanded') === 'false', 'drawer closes');
    await twoFrames();
    expect(leaked).to.deep.equal([]);
    expect(closed).to.deep.equal(['a']);
  });
});

describe('lr-tab-group inactive and disabled overflow controls', () => {
  it('shows disabled collapsed items as unavailable', async () => {
    const el = await menuGroup({ disabledLast: true });
    await openMenu(el);
    expect(getComputedStyle(menuItems(el)[0]!).cursor).to.equal('not-allowed');
  });

  it('gives an exhausted fixed scroll control no pressed state or pointer cursor', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group fixed-scroll-controls style="display: block; inline-size: 240px">
      ${['a', 'b', 'c', 'd', 'e', 'f'].map((name) => html`<lr-tab panel=${name}>Tab ${name} with a long label</lr-tab>`)}
    </lr-tab-group>`);
    await el.updateComplete;
    await twoFrames();
    const start = el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-button-start"]')!;
    await waitUntil(() => start.getClientRects().length > 0 && start.hasAttribute('data-inactive'), 'start control is shown inactive');
    expect(getComputedStyle(start).cursor).to.equal('not-allowed');
    start.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, isPrimary: true }));
    expect(start.hasAttribute('data-pressed')).to.equal(false);
  });
});

describe('lr-tab-group external label references', () => {
  it('renames the tab when the alt text inside its aria-labelledby target changes', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <span id="hardening-label"><img alt="Old name" src="data:,"></span>
      <lr-tab-group><lr-tab panel="a" aria-labelledby="hardening-label">A</lr-tab><lr-tab-panel name="a">Panel</lr-tab-panel></lr-tab-group>
    </div>`);
    const el = wrap.querySelector<LyraTabGroup>('lr-tab-group')!;
    await el.updateComplete;
    await waitUntil(() => tabButton(el, 'a')?.getAttribute('aria-label') === 'Old name', 'initial name');
    wrap.querySelector('img')!.alt = 'New name';
    await waitUntil(() => tabButton(el, 'a').getAttribute('aria-label') === 'New name', 'the name follows the alt change', { timeout: 1000 });
  });

  it('renames the tab when only the text that its label refers to in turn changes', async () => {
    for (const inside of ['label', 'tab'] as const) {
      const image = html`<img alt="Fallback" aria-labelledby="hardening-nested" src="data:,">`;
      const wrap = await fixture<HTMLElement>(html`<div>
        <span id="hardening-nested">Sales</span><span id="hardening-outer">${inside === 'label' ? image : null}</span>
        <lr-tab-group><lr-tab panel="a" aria-labelledby=${inside === 'label' ? 'hardening-outer' : ''}>${inside === 'tab' ? image : null}</lr-tab><lr-tab-panel name="a">Panel</lr-tab-panel></lr-tab-group>
      </div>`);
      const el = wrap.querySelector<LyraTabGroup>('lr-tab-group')!;
      const name = () => tabButton(el, 'a')?.getAttribute('aria-label') ?? tabButton(el, 'a')?.textContent?.trim();
      await waitUntil(() => name() === 'Sales', `initial name from the ${inside}`);
      wrap.querySelector('#hardening-nested')!.firstChild!.nodeValue = 'Returns';
      await waitUntil(() => name() === 'Returns', `the name follows the reference in the ${inside}`, { timeout: 1000 });
      wrap.remove();
    }
  });
});

it('renames the tab when text inside the shadow root of its label changes', async () => {
  for (const inside of ['label', 'tab'] as const) {
    const label = html`<div id="hardening-shadow"></div>`;
    const wrap = await fixture<HTMLElement>(html`<div></div>`);
    render(html`${inside === 'label' ? label : null}
      <lr-tab-group><lr-tab panel="a" aria-labelledby=${inside === 'label' ? 'hardening-shadow' : ''}>${inside === 'tab' ? label : null}</lr-tab><lr-tab-panel name="a">Panel</lr-tab-panel></lr-tab-group>`, wrap);
    const span = document.createElement('span');
    span.textContent = 'Sales';
    wrap.querySelector('#hardening-shadow')!.attachShadow({ mode: 'open' }).append(span);
    const el = wrap.querySelector<LyraTabGroup>('lr-tab-group')!;
    await waitUntil(() => tabButton(el, 'a')?.getAttribute('aria-label') === 'Sales', `initial name from the ${inside}`);
    span.firstChild!.nodeValue = 'Returns';
    await waitUntil(() => tabButton(el, 'a').getAttribute('aria-label') === 'Returns', `the name follows the ${inside}`, { timeout: 1000 });
    wrap.remove();
  }
});

describe('lr-tab-group and lr-tab normalization', () => {
  it('restores empty defaults for removed string attributes', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group active="a"><lr-tab panel="a" href="#a">A</lr-tab></lr-tab-group>`);
    const tab = el.querySelector<LyraTab>('lr-tab')!;
    el.removeAttribute('active');
    tab.removeAttribute('href');
    tab.removeAttribute('panel');
    expect([el.active, tab.href, tab.panel]).to.deep.equal(['', '', '']);
  });

  it('normalizes unsupported script writes of closed-set properties', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group><lr-tab panel="a">A</lr-tab></lr-tab-group>`);
    el.placement = 'sideways' as never;
    el.activation = 'eventually' as never;
    el.overflow = 'spill' as never;
    await el.updateComplete;
    expect([el.placement, el.activation, el.overflow]).to.deep.equal(['top', 'auto', 'scroll']);
    expect(el.getAttribute('placement')).to.equal('top');
  });
});

describe('lr-tab-group template whitespace', () => {
  it('renders no template whitespace in panels, close actions or the open menu', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-tab-group overflow="menu" label="Sections"
      style="display: block; inline-size: 300px; --lr-tab-group-tab-padding: 0"
      ><lr-tab panel="a" closable><span style="display: inline-block; inline-size: 100px">A</span></lr-tab
      ><lr-tab panel="b"><span style="display: inline-block; inline-size: 100px">B</span></lr-tab
      ><lr-tab panel="c"><span style="display: inline-block; inline-size: 100px">C</span></lr-tab
      ><lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel
      ><lr-tab-panel name="c">Panel C</lr-tab-panel></lr-tab-group></div>`);
    const el = wrap.querySelector<LyraTabGroup>('lr-tab-group')!;
    await el.updateComplete;
    await twoFrames();
    await waitUntil(() => !more(el).hidden);
    await openMenu(el);
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  });
});

describe('lr-tab-group closed-set accessors', () => {
  it('repairs unsupported markup, reads back defaults at once and reflects them initially', async () => {
    const bare = await fixture<LyraTabGroup>(html`<lr-tab-group></lr-tab-group>`);
    const names = ['placement', 'activation', 'overflow'] as const;
    const defaults = ['top', 'auto', 'scroll'];
    expect(names.map((name) => bare.getAttribute(name))).to.deep.equal(defaults);
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group placement="sideways" activation="eventually" overflow="spill"></lr-tab-group>`);
    expect(names.map((name) => el.getAttribute(name))).to.deep.equal(defaults);
    for (const name of names) {
      (el as unknown as Record<string, unknown>)[name] = 'bogus';
      expect(el[name], `${name} reads back`).to.equal(defaults[names.indexOf(name)]);
    }
    el.placement = 'end';
    await el.updateComplete;
    expect(el.getAttribute('placement')).to.equal('end');
    el.removeAttribute('placement');
    expect(el.placement).to.equal('top');
  });
});

it('can move to another document before its first render', () => {
  const group = document.createElement('lr-tab-group');
  document.implementation.createHTMLDocument('').adoptNode(group);
  document.adoptNode(group);
  expect(group.isConnected).to.equal(false);
});

describe('lr-tab-group static-fallback hydration and un-upgraded tabs', () => {
  it('adopts a focused served tab link and transfers focus to the upgraded tab button', async () => {
    const holder = await fixture<HTMLDivElement & { setHTMLUnsafe(value: string): void }>(html`<div></div>`);
    holder.setHTMLUnsafe(
      '<lr-tab-group static-fallback>' +
      '<template shadowrootmode="open"></template>' +
      '<lr-tab panel="a"><a href="#sf-a">A</a></lr-tab>' +
      '<lr-tab panel="b"><a href="#sf-b" id="sf-link-b">B</a></lr-tab>' +
      '<lr-tab-panel id="sf-a" name="a">Panel A</lr-tab-panel>' +
      '<lr-tab-panel id="sf-b" name="b">Panel B</lr-tab-panel>' +
      '</lr-tab-group>',
    );
    const el = holder.firstElementChild as LyraTabGroup;
    const tabs = [...el.querySelectorAll<LyraTab>('lr-tab')];
    // Wait for the hydrating first render so `<slot name="nav">` projects the served link before
    // the post-hydration drain runs `syncTabs()`.
    await Promise.all([el.updateComplete, ...tabs.map((tab) => tab.updateComplete)]);
    const linkB = el.querySelector<HTMLAnchorElement>('#sf-link-b')!;
    linkB.focus();
    expect(document.activeElement === linkB).to.equal(true);
    await waitUntil(() => el.active === 'b' && !!tabButton(el, 'b') && focusedPart(el) === 'tab:b',
      'hydrates with focused tab active and transfers focus');
    await el.updateComplete;
    expect(el.active).to.equal('b');
    expect(focusedPart(el)).to.equal('tab:b');
  });

  it('activates the :target panel on static-fallback hydration when no served link holds focus', async () => {
    const originalUrl = location.href;
    try {
      const holder = await fixture<HTMLDivElement>(html`<div></div>`);
      render(html`<lr-tab-group static-fallback>
        <lr-tab panel="a">A</lr-tab>
        <lr-tab panel="b">B</lr-tab>
        <lr-tab-panel id="sf-target-a" name="a">Panel A</lr-tab-panel>
        <lr-tab-panel id="sf-target-b" name="b">Panel B</lr-tab-panel>
      </lr-tab-group>`, holder);
      const el = holder.firstElementChild as LyraTabGroup;
      // Set the fragment after the panel is in the document so `:target` matches before projection settles.
      location.hash = '#sf-target-b';
      await waitUntil(() => el.active === 'b' && !!tabButton(el, 'b'), 'activates the :target panel');
      await el.updateComplete;
      expect(el.active).to.equal('b');
    } finally {
      history.replaceState(null, '', originalUrl);
    }
  });

  it('strips static link attributes from un-upgraded lr-tab children and reads unpaneled descriptors', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Unregistered tabs" srcdoc="<!doctype html><body></body>"></iframe>`);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc');
    const doc = frame.contentDocument! as Document & { body: HTMLElement & { setHTMLUnsafe(value: string): void } };
    const staging = doc.createElement('div') as HTMLDivElement & { setHTMLUnsafe(value: string): void };
    // lr-tab is not registered in the iframe's customElements registry, so its declarative shadow
    // link stays un-upgraded while an upgraded lr-tab-group from the main window takes over.
    staging.setHTMLUnsafe(
      '<lr-tab slot="nav"><template shadowrootmode="open"><a href="#one" role="link" aria-disabled="false" aria-current="page">Unpaneled</a></template>Unpaneled</lr-tab>' +
      '<lr-tab slot="nav" panel="second"><template shadowrootmode="open"><a href="#two" role="link" aria-disabled="false" aria-current="false">Second</a></template>Second</lr-tab>' +
      '<lr-tab-panel name="second">Panel Second</lr-tab-panel>',
    );
    const [unpaneled, secondTab, secondPanel] = [...staging.children];
    const templateHolder = document.createElement('div') as HTMLDivElement & { setHTMLUnsafe(value: string): void };
    templateHolder.setHTMLUnsafe(
      '<lr-tab-group static-fallback><template shadowrootmode="open"></template></lr-tab-group>',
    );
    const group = templateHolder.firstElementChild as LyraTabGroup;
    try {
      doc.adoptNode(group);
      group.append(unpaneled!, secondTab!, secondPanel!);
      doc.body.append(group);
      await waitUntil(() => group.shadowRoot!.querySelectorAll('[part="tab"]').length === 2, 'upgraded group projects un-upgraded tabs');
      await group.updateComplete;
      const firstLink = unpaneled!.shadowRoot!.querySelector('a')!;
      for (const attr of ['href', 'role', 'aria-disabled', 'aria-current']) {
        expect(firstLink.hasAttribute(attr), `stripped ${attr}`).to.equal(false);
      }
      expect(!!tabButton(group, 'second')).to.equal(true);
    } finally {
      group.remove();
    }
  });
});

describe('lr-tab-group close focus repair, drawer blur, and all-collapsed manual activation', () => {
  it('rehomes focus when a focused close button loses closable or becomes disabled, and keeps it on unrelated updates', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a" closable>A</lr-tab>
      <lr-tab panel="b" closable>B</lr-tab>
      <lr-tab panel="c" closable>C</lr-tab>
      <lr-tab-panel name="a">Panel A</lr-tab-panel>
      <lr-tab-panel name="b">Panel B</lr-tab-panel>
      <lr-tab-panel name="c">Panel C</lr-tab-panel>
    </lr-tab-group>`);
    await el.updateComplete;
    await twoFrames();
    const closeFor = (label: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-close-tab]')]
      .find((button) => button.getAttribute('aria-label')!.endsWith(` ${label}`));

    const tabB = el.querySelector<LyraTab>('lr-tab[panel="b"]')!;
    const tabC = el.querySelector<LyraTab>('lr-tab[panel="c"]')!;

    // Staying closable and navigable during an unrelated update leaves close focus untouched.
    closeFor('C')!.focus();
    el.active = 'b';
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === closeFor('C')).to.equal(true);

    // Turning closable off removes the focused close button and rehomes focus.
    closeFor('B')!.focus();
    tabB.closable = false;
    await waitUntil(() => !closeFor('B'));
    await el.updateComplete;
    expect(focusedPart(el)).to.equal('tab:b');

    // Disabling the tab makes the focused close button non-navigable and rehomes focus.
    closeFor('C')!.focus();
    tabC.disabled = true;
    await waitUntil(() => !closeFor('C'));
    await el.updateComplete;
    expect(focusedPart(el)).to.equal('tab:b');
  });

  it('blurs the closed drawer trigger when a tab it represents is blurred', async () => {
    await import('../../lr-drawer.js');
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group overflow="drawer" mobile-breakpoint="400px" label="Sections"
      style="display: block; inline-size: 320px">
      <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab>
      <lr-tab-panel name="a">Panel A</lr-tab-panel><lr-tab-panel name="b">Panel B</lr-tab-panel>
    </lr-tab-group>`);
    const trigger = () => el.shadowRoot!.querySelector<HTMLElement>('[data-drawer-trigger]');
    await waitUntil(() => !!trigger(), 'drawer mode renders');
    await el.updateComplete;
    const tabA = el.querySelector<LyraTab>('lr-tab[panel="a"]')!;
    tabA.focus();
    expect(el.shadowRoot!.activeElement === trigger()).to.equal(true);
    tabA.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('ignores manual Enter/Space on the tablist container when every tab is collapsed into More', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group activation="manual" overflow="menu" label="Sections"
      style="display: block; inline-size: 80px; --lr-tab-group-tab-padding: 0">
      <lr-tab panel="a"><span style="display: inline-block; inline-size: 160px">Alpha</span></lr-tab>
      <lr-tab panel="b"><span style="display: inline-block; inline-size: 160px">Beta</span></lr-tab>
      <lr-tab-panel name="a">Panel A</lr-tab-panel>
      <lr-tab-panel name="b">Panel B</lr-tab-panel>
    </lr-tab-group>`);
    await el.updateComplete;
    await twoFrames();
    await waitUntil(() => !more(el).hidden && el.shadowRoot!.querySelectorAll('[part="tab"][data-measure-only]').length === 2,
      'all tabs collapsed into More');
    const tablist = el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true });
    tablist.dispatchEvent(enter);
    expect(enter.defaultPrevented).to.equal(false);
    expect(el.active).to.equal('a');
  });
});
