import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { moveMouseTo } from '../../../../test/tab-group-fixtures.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from './tab-group.class.js';
import type { LyraTab } from './tab.class.js';
import type { LyraTabPanel } from './tab-panel.class.js';

for (const outside of [false, true]) {
  it(`repairs removal of a manually focused unselected tab with outside focus=${outside}`, async () => {
    const root = await fixture<HTMLElement>(html`<div><button id="outside">Outside</button>
      <lr-tab-group activation="manual">
        <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab><lr-tab panel="c">C</lr-tab>
        <lr-tab-panel name="a">A panel</lr-tab-panel><lr-tab-panel name="b">B panel</lr-tab-panel><lr-tab-panel name="c">C panel</lr-tab-panel>
      </lr-tab-group></div>`);
    const group = root.querySelector<LyraTabGroup>('lr-tab-group')!;
    const first = group.shadowRoot!.querySelector<HTMLElement>('[part="tab"][data-slot="a"]')!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
    expect(group.shadowRoot!.activeElement?.getAttribute('data-slot')).to.equal('b');
    expect(group.active).to.equal('a');
    let changes = 0;
    group.addEventListener('lr-tab-show', () => changes++);
    group.addEventListener('lr-tab-hide', () => changes++);
    if (outside) root.querySelector<HTMLElement>('#outside')!.focus();
    group.querySelector('lr-tab[panel="b"]')!.remove();
    await waitUntil(() => group.shadowRoot!.querySelectorAll('[part="tab"]').length === 2);
    expect(group.active).to.equal('a');
    expect(changes).to.equal(0);
    if (outside) expect(document.activeElement?.id).to.equal('outside');
    else {
      expect(group.shadowRoot!.activeElement?.getAttribute('part')).to.equal('tab');
      expect(group.shadowRoot!.activeElement?.getAttribute('tabindex')).to.equal('0');
    }
  });
}

describe('selection corrected after the active tab becomes unavailable', () => {
  const mount = (active = 'b') => fixture<LyraTabGroup>(html`
    <lr-tab-group active=${active}>
      <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab><lr-tab panel="c">C</lr-tab>
      <lr-tab-panel name="a">A panel</lr-tab-panel><lr-tab-panel name="b">B panel</lr-tab-panel><lr-tab-panel name="c">C panel</lr-tab-panel>
    </lr-tab-group>`);
  const record = (group: LyraTabGroup): string[] => {
    const log: string[] = [];
    for (const type of ['hide', 'show'] as const) {
      group.addEventListener(`lr-tab-${type}`, (event) => log.push(`${type}:${(event as CustomEvent<{ name: string }>).detail.name}`));
    }
    return log;
  };

  it('reports hide then show and moves to the following tab when the active tab is removed', async () => {
    const group = await mount();
    const log = record(group);
    group.querySelector('lr-tab[panel="b"]')!.remove();
    await waitUntil(() => group.active === 'c');
    expect(log).to.deep.equal(['hide:b', 'show:c']);
  });

  it('moves to the preceding tab when the removed active tab was the last', async () => {
    const group = await mount('c');
    const log = record(group);
    group.querySelector('lr-tab[panel="c"]')!.remove();
    await waitUntil(() => group.active === 'b');
    expect(log).to.deep.equal(['hide:c', 'show:b']);
  });

  it('reports the same correction when the active tab becomes disabled', async () => {
    const group = await mount();
    const log = record(group);
    group.querySelector('lr-tab[panel="b"]')!.setAttribute('disabled', '');
    await waitUntil(() => group.active === 'c');
    expect(log).to.deep.equal(['hide:b', 'show:c']);
  });

  it('reports only the hide when no tab remains to select', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group><lr-tab panel="a">A</lr-tab><lr-tab-panel name="a">A panel</lr-tab-panel></lr-tab-group>`);
    const log = record(group);
    group.querySelector('lr-tab')!.remove();
    await waitUntil(() => group.active === '');
    expect(log).to.deep.equal(['hide:a']);
  });

  it('stays silent for the initial default and for an invalid active assignment', async () => {
    const group = await mount('missing');
    const log = record(group);
    expect(group.active).to.equal('a');
    group.active = 'unknown';
    await group.updateComplete;
    expect(group.active).to.equal('a');
    expect(log).to.deep.equal([]);
  });
});

describe('keyboard chords', () => {
  it('leaves Alt, Ctrl, Meta and composition keys to the browser', async () => {
    const group = await fixture<LyraTabGroup>(html`
      <lr-tab-group>
        <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab>
        <lr-tab-panel name="a">A panel</lr-tab-panel><lr-tab-panel name="b">B panel</lr-tab-panel>
      </lr-tab-group>`);
    const first = group.shadowRoot!.querySelector<HTMLElement>('[part="tab"]')!;
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }]) {
      for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
        first.dispatchEvent(event);
        expect(event.defaultPrevented, `${key} with ${Object.keys(init)[0]}`).to.equal(false);
      }
    }
    expect(group.active).to.equal('a');
  });
});

describe('lr-tab-group active assigned before its tabs load', () => {
  const appendTabs = (group: LyraTabGroup, names: string[]): void => {
    for (const name of names) {
      const tab = document.createElement('lr-tab');
      tab.setAttribute('panel', name);
      tab.textContent = name;
      const panel = document.createElement('lr-tab-panel');
      panel.setAttribute('name', name);
      panel.textContent = `${name} panel`;
      group.append(tab, panel);
    }
  };

  it('keeps an active name assigned while the group has no tabs and selects it once they arrive', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group label="Account"></lr-tab-group>`);
    group.active = 'settings';
    await group.updateComplete;
    expect(group.active).to.equal('settings');
    appendTabs(group, ['general', 'settings']);
    await waitUntil(() => group.shadowRoot!.querySelectorAll('[part="tab"]').length === 2, 'tabs render');
    await group.updateComplete;
    expect(group.active).to.equal('settings');
    expect(group.shadowRoot!.querySelector('[part="tab"][aria-selected="true"]')?.getAttribute('data-slot')).to.equal('settings');
  });

  it('still falls back to the first tab when the pending name never arrives (unset regression)', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group label="Account"></lr-tab-group>`);
    group.active = 'missing';
    await group.updateComplete;
    appendTabs(group, ['general', 'settings']);
    await waitUntil(() => group.shadowRoot!.querySelectorAll('[part="tab"]').length === 2, 'tabs render');
    await group.updateComplete;
    expect(group.active).to.equal('general');
  });
});

describe('lr-tab-group descriptor state and presentation', () => {
  const pair = html`<lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab>
    <lr-tab-panel name="a">A panel</lr-tab-panel><lr-tab-panel name="b">B panel</lr-tab-panel>`;

  it('adds and removes the Delete shortcut and named close action when closable toggles', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group>${pair}</lr-tab-group>`);
    const root = group.shadowRoot!;
    const shortcut = () => root.querySelector('[part="tab"][data-slot="b"]')?.getAttribute('aria-keyshortcuts') ?? null;
    const actions = () => root.querySelectorAll('[data-close-tab]').length;
    const tab = group.querySelector<LyraTab>('lr-tab[panel="b"]')!;
    tab.closable = true;
    await waitUntil(() => shortcut() === 'Delete' && actions() === 1, 'closable tab gains its shortcut and close action');
    tab.closable = false;
    await waitUntil(() => shortcut() === null && actions() === 0, 'tab loses both once no longer closable');
  });

  it('reports show and activate for a user switch to an unregistered descriptor', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const frame = document.createElement('iframe');
    const groupModule = new URL('../../lr-tab-group.ts', import.meta.url).href;
    frame.srcdoc = `<lr-tab-group aria-label="Sections"><lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab>
      <lr-tab-panel name="a">A panel</lr-tab-panel><lr-tab-panel name="b">B panel</lr-tab-panel></lr-tab-group>
      <script type="module">await import(${JSON.stringify(groupModule)});</script>`;
    wrapper.append(frame);
    try {
      await waitUntil(() => !!frame.contentWindow?.customElements.get('lr-tab-group'), undefined, { timeout: 5000 });
      const group = frame.contentDocument!.querySelector('lr-tab-group') as LyraTabGroup;
      await waitUntil(() => group.shadowRoot?.querySelectorAll('[part="tab"]').length === 2, 'tabs render');
      expect(frame.contentWindow!.customElements.get('lr-tab')).to.equal(undefined);
      const log: string[] = [];
      for (const type of ['lr-tab-hide', 'lr-tab-show', 'lr-activate'] as const) {
        group.addEventListener(type, (event) => {
          const detail = (event as CustomEvent<{ name?: string; value?: string }>).detail;
          log.push(`${type}:${detail.name ?? detail.value ?? ''}`);
        });
      }
      group.shadowRoot!.querySelector<HTMLElement>('[part="tab"][data-slot="b"]')!.click();
      expect(group.active).to.equal('b');
      expect(log).to.deep.equal(['lr-tab-hide:a', 'lr-tab-show:b', 'lr-activate:b']);
    } finally {
      frame.remove();
    }
  });

  /** Block-axis length of the selected indicator left visible inside the clipping tablist. */
  const visibleIndicator = (group: LyraTabGroup): number => {
    const list = group.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    const indicator = group.shadowRoot!.querySelector('[part="tab"] [part="active-tab-indicator"]')!;
    const box = list.getBoundingClientRect();
    const style = getComputedStyle(list);
    const rect = indicator.getBoundingClientRect();
    return Math.min(rect.bottom, box.bottom - parseFloat(style.borderBottomWidth)) -
      Math.max(rect.top, box.top + parseFloat(style.borderTopWidth));
  };

  for (const placement of ['top', 'bottom'] as const) {
    it(`keeps the selected indicator visible on a ${placement} strip`, async () => {
      const group = await fixture<LyraTabGroup>(html`<lr-tab-group placement=${placement}>${pair}</lr-tab-group>`);
      expect(visibleIndicator(group)).to.be.greaterThan(0);
    });
  }

  it('restores closed-set defaults for removed or unsupported attribute values', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group activation="manual" overflow="menu" placement="bottom">${pair}</lr-tab-group>`);
    group.removeAttribute('activation');
    group.removeAttribute('overflow');
    group.setAttribute('placement', 'sideways');
    expect([group.activation, group.overflow, group.placement]).to.deep.equal(['auto', 'scroll', 'top']);
  });

  it('keeps drawer mode while a display:none ancestor leaves the allocation unmeasurable', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px">
      <lr-tab-group overflow="drawer" mobile-breakpoint="400px" aria-label="Sections">${pair}</lr-tab-group></div>`);
    const group = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
    const trigger = () => group.shadowRoot!.querySelector('[data-drawer-trigger]') !== null;
    await waitUntil(trigger, 'a narrow allocation enters drawer mode');
    wrapper.style.display = 'none';
    for (let frame = 0; frame < 3; frame++) await nextFrame();
    await group.updateComplete;
    expect(trigger(), 'hidden group keeps its drawer presentation').to.equal(true);
    wrapper.style.display = '';
    wrapper.style.inlineSize = '600px';
    await waitUntil(() => !trigger(), 'a real wide allocation leaves drawer mode');
  });

  it('continues the configured track rule under the scroll controls', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group
      style="--track-color: rgb(4, 5, 6); --track-width: 7px">${pair}</lr-tab-group>`);
    const control = group.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-button-end"]')!;
    const style = getComputedStyle(control);
    expect([style.borderBlockEndWidth, style.borderBlockEndColor]).to.deep.equal(['7px', 'rgb(4, 5, 6)']);
  });

  it('presents a keyboard-focused close action as a tokenized icon control', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group data-lr-theme-scope
      style="--lr-icon-button-size: 40px; --lr-focus-ring-color: rgb(1, 2, 3)">
      <lr-tab panel="a" closable>A</lr-tab><lr-tab-panel name="a">A panel</lr-tab-panel></lr-tab-group>`);
    const action = group.shadowRoot!.querySelector<HTMLButtonElement>('[data-close-tab]')!;
    await focusByKeyboard(action);
    const style = getComputedStyle(action);
    expect([style.backgroundColor, style.borderTopStyle, style.minInlineSize, style.minBlockSize,
      style.outlineStyle, style.outlineColor])
      .to.deep.equal(['rgba(0, 0, 0, 0)', 'none', '40px', '40px', 'solid', 'rgb(1, 2, 3)']);
  });

  it('keeps [part="overflow-item"] on border-box sizing', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 160px">
      <lr-tab-group overflow="menu" label="Sections">
        <lr-tab panel="a">First section</lr-tab>
        <lr-tab panel="b">Second section</lr-tab>
        <lr-tab panel="c">Third section</lr-tab>
        <lr-tab-panel name="a">A</lr-tab-panel>
        <lr-tab-panel name="b">B</lr-tab-panel>
        <lr-tab-panel name="c">C</lr-tab-panel>
      </lr-tab-group>
    </div>`);
    const group = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
    const trigger = (): HTMLButtonElement | null => group.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-trigger"]');
    await waitUntil(() => trigger() !== null && !trigger()!.hidden, 'overflow trigger appears');
    trigger()!.click();
    await waitUntil(() => group.shadowRoot!.querySelector('[part="overflow-item"]') !== null, 'overflow menu opens');
    const item = group.shadowRoot!.querySelector<HTMLElement>('[part="overflow-item"]')!;
    expect(getComputedStyle(item).boxSizing).to.equal('border-box');
  });

  it('releases old-document label observation when adopted into another document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <span id="adopted-tab-label">Initial</span>
      <lr-tab-group>
        <lr-tab panel="a" aria-labelledby="adopted-tab-label"></lr-tab>
        <lr-tab-panel name="a">A panel</lr-tab-panel>
      </lr-tab-group>
    </div>`);
    const group = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
    const label = wrapper.querySelector<HTMLSpanElement>('#adopted-tab-label')!;
    await waitUntil(() => group.shadowRoot!.querySelector('[part="tab"][data-slot="a"]')?.getAttribute('aria-label') === 'Initial');
    let updates = 0;
    const original = group.requestUpdate.bind(group);
    try {
      group.adoptedCallback();
      group.requestUpdate = ((...args: Parameters<LyraTabGroup['requestUpdate']>) => {
        updates += 1;
        return original(...args);
      }) as LyraTabGroup['requestUpdate'];
      label.textContent = 'Mutated in old doc';
      await nextFrame();
      expect(updates, 'adoptedCallback releases old-document label observation').to.equal(0);
      frame.contentDocument!.body.append(group);
      await group.updateComplete;
    } finally {
      group.requestUpdate = original;
      group.remove();
      frame.remove();
    }
  });

  it('forwards .strings onto the composed overflow drawer close button', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px">
      <lr-tab-group
        overflow="drawer"
        mobile-breakpoint="100rem"
        .strings=${{ close: 'Fermer le tiroir', navigation: 'Sections' }}
      >
        <lr-tab panel="a">Alpha</lr-tab>
        <lr-tab panel="b">Beta</lr-tab>
        <lr-tab-panel name="a">Alpha panel</lr-tab-panel>
        <lr-tab-panel name="b">Beta panel</lr-tab-panel>
      </lr-tab-group>
    </div>`);
    const group = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
    const trigger = (): HTMLButtonElement | null =>
      group.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-trigger"][data-drawer-trigger]');
    await waitUntil(() => trigger() !== null, 'drawer trigger appears');
    trigger()!.click();
    const drawer = group.shadowRoot!.querySelector<HTMLElement & { open?: boolean; updateComplete: Promise<unknown> }>(
      '[part="overflow-drawer"]',
    )!;
    await waitUntil(() => drawer.open === true, 'overflow drawer opens');
    await drawer.updateComplete;
    const closeBtn = drawer.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
    expect(closeBtn.getAttribute('aria-label')).to.equal('Fermer le tiroir');
  });

  it('measures menu overflow and active tab reveal in layout pixels under ancestor CSS scale', async () => {
    const scaledMenu = await fixture<HTMLDivElement>(html`<div style="inline-size: 400px; transform: scale(2); transform-origin: top left;">
      <lr-tab-group overflow="menu" label="Scaled">
        <lr-tab panel="a">One</lr-tab>
        <lr-tab panel="b">Two</lr-tab>
        <lr-tab panel="c">Three</lr-tab>
        <lr-tab-panel name="a">A</lr-tab-panel>
        <lr-tab-panel name="b">B</lr-tab-panel>
        <lr-tab-panel name="c">C</lr-tab-panel>
      </lr-tab-group>
    </div>`);
    const menuGroup = scaledMenu.querySelector<LyraTabGroup>('lr-tab-group')!;
    await menuGroup.updateComplete;
    await nextFrame();
    await nextFrame();
    const trigger = menuGroup.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-trigger"]')!;
    expect(trigger.hidden, 'fitting tabs under scale(2) do not falsely collapse').to.equal(true);

    const scaledScroll = await fixture<HTMLDivElement>(html`<div style="inline-size: 200px; transform: scale(0.5); transform-origin: top left;">
      <lr-tab-group without-scroll-controls label="Scaled scroll">
        ${Array.from({ length: 10 }, (_, idx) => html`<lr-tab panel=${`p${idx}`}>Tab Item ${idx}</lr-tab>`)}
        ${Array.from({ length: 10 }, (_, idx) => html`<lr-tab-panel name=${`p${idx}`}>Panel ${idx}</lr-tab-panel>`)}
      </lr-tab-group>
    </div>`);
    const scrollGroup = scaledScroll.querySelector<LyraTabGroup>('lr-tab-group')!;
    await scrollGroup.updateComplete;
    await nextFrame();
    scrollGroup.show('p9');
    await scrollGroup.updateComplete;
    await nextFrame();
    const list = scrollGroup.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    const lastTab = scrollGroup.shadowRoot!.querySelector<HTMLElement>('[part="tab"][data-slot="p9"]')!;
    expect(lastTab.getBoundingClientRect().right).to.be.at.most(list.getBoundingClientRect().right + 1);
  });

  it('re-evaluates rem mobile-breakpoint drawer mode when root font-size changes without host resize', async () => {
    const previousRootFont = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = '16px';
    try {
      const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 800px">
        <lr-tab-group overflow="drawer" mobile-breakpoint="48rem" label="Responsive">
          <lr-tab panel="a">One</lr-tab>
          <lr-tab panel="b">Two</lr-tab>
          <lr-tab-panel name="a">One body</lr-tab-panel>
          <lr-tab-panel name="b">Two body</lr-tab-panel>
        </lr-tab-group>
      </div>`);
      const group = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
      await group.updateComplete;
      await nextFrame();
      await nextFrame();
      expect(group.shadowRoot!.querySelector('[part="overflow-drawer"]') === null).to.equal(true);

      document.documentElement.style.fontSize = '20px';
      await waitUntil(
        () => group.shadowRoot!.querySelector('[part="overflow-drawer"]') !== null,
        'increasing root font-size switches 48rem breakpoint into drawer mode',
      );
    } finally {
      document.documentElement.style.fontSize = previousRootFont;
    }
  });

  it('supports overflow="wrap", scrollable/fill panels inside fill-body, nav/panel tokens, and transparent panel hover outline opt-out', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 200px; block-size: 220px;">
      <lr-tab-group
        overflow="wrap"
        fill-body
        style="
          block-size: 220px;
          --lr-tab-group-panel-padding: 10px 14px;
          --lr-tab-group-nav-border-block-end: 2px solid rgb(10, 20, 30);
          --lr-tab-group-nav-justify: space-between;
          --lr-tab-group-panel-hover-outline-color: transparent;
        "
      >
        <lr-tab panel="scroll">Scrollable Panel</lr-tab>
        <lr-tab panel="flex">Flex Fill Panel</lr-tab>
        <lr-tab panel="extra">Extra Wrapped Tab</lr-tab>
        <lr-tab-panel name="scroll"><div style="block-size: 400px;">Tall content</div></lr-tab-panel>
        <lr-tab-panel name="flex" fill><div style="flex: 1 1 auto;">Fill content</div></lr-tab-panel>
        <lr-tab-panel name="extra">Extra content</lr-tab-panel>
      </lr-tab-group>
    </div>`);
    const group = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
    await group.updateComplete;

    const nav = group.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!;
    const tablist = group.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    const panelWrap = group.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    expect(getComputedStyle(tablist).flexWrap).to.equal('wrap');
    expect(group.shadowRoot!.querySelectorAll('[part~="scroll-button"]').length).to.equal(0);
    expect(getComputedStyle(nav).justifyContent).to.equal('space-between');
    expect(getComputedStyle(nav).borderBlockEndWidth).to.equal('2px');
    expect(getComputedStyle(nav).borderBlockEndColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(panelWrap).paddingTop).to.equal('10px');
    expect(getComputedStyle(panelWrap).paddingLeft).to.equal('14px');

    const scrollPanel = group.querySelector<LyraTabPanel>('lr-tab-panel[name="scroll"]')!;
    const scrollBase = scrollPanel.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(scrollBase).overflowY).to.equal('auto');

    group.show('flex');
    await group.updateComplete;
    const flexPanel = group.querySelector<LyraTabPanel>('lr-tab-panel[name="flex"]')!;
    const flexBase = flexPanel.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(flexPanel.fill).to.equal(true);
    expect(flexPanel.hasAttribute('fill')).to.equal(true);
    expect(getComputedStyle(flexPanel).display).to.equal('flex');
    expect(getComputedStyle(flexBase).display).to.equal('flex');
    expect(getComputedStyle(scrollPanel).display).to.equal('none');

    try {
      await resetMouse();
      const activePanel = group.shadowRoot!.querySelector<HTMLElement>('[part="panel"]:not([hidden])')!;
      await moveMouseTo(activePanel);
      await nextFrame();
      expect(getComputedStyle(activePanel).outlineColor).to.equal('rgba(0, 0, 0, 0)');
    } finally {
      await resetMouse();
    }
  });

  it('paints contrasting inset focus ring and GrayText disabled color under forced-colors', async () => {
    const root = await fixture<HTMLDivElement>(html`<div>
      <span id="hl-probe" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText;"></span>
      <span id="gray-probe" style="forced-color-adjust: none; color: GrayText;"></span>
      <lr-tab-group aria-label="Contrast" data-lr-theme-scope style="--lr-transition-fast: 0ms">
        <lr-tab panel="a">Active</lr-tab>
        <lr-tab panel="b" disabled>Disabled</lr-tab>
        <lr-tab-panel name="a">A</lr-tab-panel>
        <lr-tab-panel name="b">B</lr-tab-panel>
      </lr-tab-group>
    </div>`);
    const group = root.querySelector<LyraTabGroup>('lr-tab-group')!;
    await group.updateComplete;
    if (!(await enterForcedColors())) return;
    try {
      const hlProbe = getComputedStyle(root.querySelector('#hl-probe')!);
      const grayProbe = getComputedStyle(root.querySelector('#gray-probe')!);
      const activeTab = group.shadowRoot!.querySelector<HTMLElement>('[part="tab"][data-slot="a"]')!;
      const disabledTab = group.shadowRoot!.querySelector<HTMLElement>('[part="tab"][data-slot="b"]')!;
      await focusByKeyboard(activeTab);
      const activeStyle = getComputedStyle(activeTab);
      expect(activeStyle.backgroundColor).to.equal(hlProbe.backgroundColor);
      expect(activeStyle.outlineColor).to.equal(hlProbe.color);
      expect(activeStyle.outlineColor).to.not.equal(activeStyle.backgroundColor);
      expect(getComputedStyle(disabledTab).color).to.equal(grayProbe.color);
      expect(getComputedStyle(disabledTab).opacity).to.equal('1');
    } finally {
      await setForcedColors('none');
    }
  });

  it('keeps vertical tab boxes and overflow menu items stable by 0px across selection toggles', async () => {
    for (const placement of ['start', 'end'] as const) {
      const group = await fixture<LyraTabGroup>(html`<lr-tab-group placement=${placement} label="Sections">
        <lr-tab panel="a">Overview</lr-tab>
        <lr-tab panel="b">Settings</lr-tab>
        <lr-tab-panel name="a">A</lr-tab-panel>
        <lr-tab-panel name="b">B</lr-tab-panel>
      </lr-tab-group>`);
      await group.updateComplete;
      const tabA = group.shadowRoot!.querySelector<HTMLElement>('[part="tab"][data-slot="a"]')!;
      const tabB = group.shadowRoot!.querySelector<HTMLElement>('[part="tab"][data-slot="b"]')!;
      const labelA = tabA.querySelector<HTMLElement>('[data-tab-label]')!;
      const labelB = tabB.querySelector<HTMLElement>('[data-tab-label]')!;
      const before = [tabA, tabB, labelA, labelB].map((node) => node.getBoundingClientRect());

      group.show('b');
      await group.updateComplete;
      const after = [tabA, tabB, labelA, labelB].map((node) => node.getBoundingClientRect());

      for (let i = 0; i < before.length; i += 1) {
        expect(Math.abs(after[i]!.left - before[i]!.left), `${placement} left[${i}]`).to.be.at.most(0.1);
        expect(Math.abs(after[i]!.width - before[i]!.width), `${placement} width[${i}]`).to.be.at.most(0.1);
        expect(Math.abs(after[i]!.height - before[i]!.height), `${placement} height[${i}]`).to.be.at.most(0.1);
      }
    }

    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 160px">
      <lr-tab-group overflow="menu" label="Sections">
        <lr-tab panel="a">First section</lr-tab>
        <lr-tab panel="b">Second section</lr-tab>
        <lr-tab panel="c">Third section</lr-tab>
        <lr-tab-panel name="a">A</lr-tab-panel>
        <lr-tab-panel name="b">B</lr-tab-panel>
        <lr-tab-panel name="c">C</lr-tab-panel>
      </lr-tab-group>
    </div>`);
    const overflowGroup = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
    const trigger = (): HTMLButtonElement | null => overflowGroup.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-trigger"]');
    await waitUntil(() => trigger() !== null && !trigger()!.hidden, 'overflow trigger appears');
    trigger()!.click();
    await waitUntil(() => overflowGroup.shadowRoot!.querySelectorAll('[part="overflow-item"]').length >= 1, 'overflow items render');
    const menu = overflowGroup.shadowRoot!.querySelector<HTMLElement>('[part="overflow-menu"]')!;
    // Wide fonts also fold the active first tab at this width, so pick an item that is not selected yet.
    const item = overflowGroup.shadowRoot!.querySelector<HTMLElement>('[part="overflow-item"]:not([data-slot="a"])')!;
    const slotName = item.getAttribute('data-slot')!;
    expect(item.textContent).to.equal(slotName === 'b' ? 'Second section' : 'Third section');
    const beforeMenu = menu.getBoundingClientRect();
    const beforeItem = item.getBoundingClientRect();

    overflowGroup.show(slotName);
    await overflowGroup.updateComplete;
    const afterMenu = menu.getBoundingClientRect();
    const afterItem = item.getBoundingClientRect();
    expect(Math.abs(afterMenu.width - beforeMenu.width), 'overflow menu width').to.be.at.most(0.1);
    expect(Math.abs(afterItem.width - beforeItem.width), 'overflow item width').to.be.at.most(0.1);
    expect(Math.abs(afterItem.height - beforeItem.height), 'overflow item height').to.be.at.most(0.1);
  });
});
