import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from './tab-group.class.js';
import type { LyraTab } from './tab.class.js';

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
});
