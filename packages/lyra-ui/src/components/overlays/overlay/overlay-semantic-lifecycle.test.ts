import { sendKeys } from '@web/test-runner-commands';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';
import type { LyraDropdown } from './dropdown.class.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import '../../lr-dropdown.js';
import '../../lr-button.js';
import '../../lr-icon-button.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { composedPopoverTriggerTag } from '../../../../test/overlay-fixtures.js';

if (!customElements.get(composedPopoverTriggerTag)) {
  customElements.define(
    composedPopoverTriggerTag,
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML = '<button type="button">Open</button>';
      }
    },
  );
}

describe('effective arrow layout', () => {
  const popup = (el: Element): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

  it('keeps a default popover arrow visible while moving scrolling to its content', async () => {
    const el = await fixture<LyraPopover>(html`
      <lr-popover open
        ><button slot="trigger">Open</button>
        <p>Details</p></lr-popover
      >
    `);
    const surface = popup(el);
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;

    expect(surface.querySelectorAll('[part~="arrow"]').length).to.equal(1);
    expect(getComputedStyle(surface).overflow).to.equal('visible');
    expect(getComputedStyle(content).overflow).to.equal('auto');
  });

  it('keeps non-arrow popovers scrollable and delegates dropdown scrolling to the menu list', async () => {
    const popover = await fixture<LyraPopover>(html`
      <lr-popover open without-arrow
        ><button slot="trigger">Open</button>
        <p>Details</p></lr-popover
      >
    `);
    const dropdown = await fixture<LyraDropdown>(html`
      <lr-dropdown open without-arrow><button slot="trigger">Open</button><button>Action</button></lr-dropdown>
    `);

    expect(popup(popover).querySelectorAll('[part~="arrow"]').length).to.equal(0);
    expect(getComputedStyle(popup(popover)).overflow).to.equal('hidden');
    const popoverContent = popover.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;
    expect(getComputedStyle(popoverContent).overflow).to.equal('auto');
    expect(popup(dropdown).querySelectorAll('[part~="arrow"]').length).to.equal(0);
    expect(getComputedStyle(popup(dropdown)).overflow).to.equal('visible');
    const menu = dropdown.getMenu()!;
    await menu.updateComplete;
    const list = menu.shadowRoot!.querySelector<HTMLElement>('[part="list"]')!;
    expect(getComputedStyle(list).overflowY).to.equal('auto');
  });

  it('uses the effective tooltip arrow state for overflow', async () => {
    const withArrow = await fixture<LyraTooltip>(html`
      <lr-tooltip open><button slot="trigger">Help</button>Explanation</lr-tooltip>
    `);
    const withoutArrow = await fixture<LyraTooltip>(html`
      <lr-tooltip open without-arrow><button slot="trigger">Help</button>Explanation</lr-tooltip>
    `);

    expect(popup(withArrow).querySelectorAll('[part~="arrow"]').length).to.equal(1);
    expect(getComputedStyle(popup(withArrow)).overflow).to.equal('visible');
    expect(popup(withoutArrow).querySelectorAll('[part~="arrow"]').length).to.equal(0);
    expect(getComputedStyle(popup(withoutArrow)).overflowY).to.equal('clip');
    const triggerEl = withoutArrow.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    // An inline-flex trigger, blockified as the item of its flex host.
    expect(getComputedStyle(triggerEl).display).to.equal('flex');
    expect(getComputedStyle(triggerEl).alignItems).to.equal('center');
  });

  it('waits for pending async slotted custom-element updates before showAt() reveals near a viewport edge', async () => {
    const asyncCardTag = 'lr-test-async-popover-card';
    if (!customElements.get(asyncCardTag)) {
      customElements.define(
        asyncCardTag,
        class extends HTMLElement {
          isUpdatePending = true;
          readonly updateComplete: Promise<boolean>;
          constructor() {
            super();
            const shadow = this.attachShadow({ mode: 'open' });
            this.updateComplete = new Promise<boolean>((resolve) => {
              setTimeout(() => {
                const box = document.createElement('div');
                box.style.cssText = 'inline-size: 180px; block-size: 140px;';
                box.textContent = 'Async popover content';
                shadow.append(box);
                this.isUpdatePending = false;
                resolve(true);
              }, 20);
            });
          }
        },
      );
    }
    const el = await fixture<LyraPopover>(html`
      <lr-popover placement="bottom" without-arrow style="--show-duration: 0ms; --hide-duration: 0ms"></lr-popover>
    `);
    const card = document.createElement(asyncCardTag);
    el.append(card);
    el.showAt({ x: 80, y: window.innerHeight - 16, width: 10, height: 10 });
    await waitUntil(() => !popup(el).hasAttribute('data-hidden'), 'async showAt popup never revealed');
    const rect = popup(el).getBoundingClientRect();
    expect(rect.height, 'popup measured the rendered async custom element').to.be.at.least(140);
    expect(rect.bottom, 'flipped above the bottom viewport edge before reveal').to.be.at.most(window.innerHeight);
    await el.hide({ focusTrigger: false });
  });

  it('stretches tooltip trigger height with full-height-trigger and respects --lr-tooltip-line-height', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 96px; align-items: stretch">
        <lr-tooltip id="plain" content="Tip"><button slot="trigger">A</button></lr-tooltip>
        <lr-tooltip data-lr-theme-scope id="tall" full-height-trigger open content="Tip" style="--lr-tooltip-line-height: 2; --lr-duration-fast: 0ms; --lr-transition-fast: 0ms">
          <button slot="trigger">B</button>
        </lr-tooltip>
      </div>
    `);
    const plain = wrapper.querySelector<LyraTooltip>('#plain')!;
    const tall = wrapper.querySelector<LyraTooltip>('#tall')!;
    await Promise.all([plain.updateComplete, tall.updateComplete]);
    expect(plain.fullHeightTrigger).to.equal(false);
    expect(tall.fullHeightTrigger).to.equal(true);
    expect(Math.round(tall.querySelector('button')!.getBoundingClientRect().height)).to.equal(96);
    const surface = popup(tall);
    const fontSize = parseFloat(getComputedStyle(surface).fontSize);
    expect(Math.round(parseFloat(getComputedStyle(surface).lineHeight))).to.equal(Math.round(fontSize * 2));
    await tall.hide();
  });

  it('exposes --lr-overlay-color on popover and --lr-dropdown-padding + converters on dropdown', async () => {
    const pop = await fixture<LyraPopover>(html`
      <lr-popover open style="--lr-overlay-color: rgb(12, 34, 56); --show-duration: 0ms">
        <button slot="trigger">Open</button><p>Body</p>
      </lr-popover>
    `);
    expect(getComputedStyle(popup(pop)).color).to.equal('rgb(12, 34, 56)');
    await pop.hide({ focusTrigger: false });

    const dd = await fixture<LyraDropdown>(html`
      <lr-dropdown open size="s" sync="width" style="--lr-dropdown-padding: 14px; --show-duration: 0ms">
        <button slot="trigger">Menu</button><button>Item</button>
      </lr-dropdown>
    `);
    const content = dd.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;
    expect(getComputedStyle(content).paddingTop).to.equal('14px');
    dd.removeAttribute('size');
    dd.removeAttribute('sync');
    await dd.updateComplete;
    expect(dd.size).to.equal('m');
    expect(dd.sync).to.equal(undefined);
    dd.setAttribute('size', 'invalid');
    dd.setAttribute('sync', 'bogus');
    await dd.updateComplete;
    expect(dd.size).to.equal('m');
    expect(dd.sync).to.equal(undefined);
    await dd.hide({ focusTrigger: false });
  });
});

describe('popover peer and transition lifecycle', () => {
  const popover = (id: string) => html`
    <lr-popover id=${id} style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">${id}</button>
      <p>${id} content</p>
    </lr-popover>
  `;

  it('does not read the popover render root before hydration establishes it', () => {
    const tagName = 'test-popover-deferred-render-root';
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends LyraPopover {
          override requestUpdate(): void {}
          override createRenderRoot(): HTMLElement | DocumentFragment {
            return undefined as unknown as DocumentFragment;
          }
        },
      );
    }
    const el = document.createElement(tagName) as LyraPopover;

    expect(() => el.connectedCallback()).not.to.throw();
    el.disconnectedCallback();
  });

  it('coalesces same-target show/hide reentry onto one lifecycle promise', async () => {
    const el = await fixture<LyraPopover>(popover('reentrant'));
    let showCount = 0;
    let nestedShow: Promise<void> | undefined;
    el.addEventListener('lr-show', () => {
      showCount += 1;
      if (showCount === 1) nestedShow = el.show();
    });

    const showing = el.show();
    expect(nestedShow).to.equal(showing);
    await showing;
    expect(showCount).to.equal(1);
    expect(el.open).to.equal(true);

    let hideCount = 0;
    let nestedHide: Promise<void> | undefined;
    el.addEventListener('lr-hide', () => {
      hideCount += 1;
      if (hideCount === 1) nestedHide = el.hide();
    });
    const hiding = el.hide();
    expect(nestedHide).to.equal(hiding);
    await hiding;
    expect(hideCount).to.equal(1);
    expect(el.open).to.equal(false);
  });

  it('keeps at most one DOM-anchored popover open in the same root', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>${popover('first')}${popover('second')}</div>`);
    const first = wrapper.querySelector<LyraPopover>('#first')!;
    const second = wrapper.querySelector<LyraPopover>('#second')!;

    await first.show();
    await second.show();

    expect(first.open).to.equal(false);
    expect(second.open).to.equal(true);
  });

  it('coordinates keyboard openings across shadow roots and respects a mixed group peer veto', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-popover group="toolbar"><button slot="trigger">Filters</button>Filters</lr-popover>
      <div></div>
    </div>`);
    const first = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const root = wrapper.querySelector('div')!.attachShadow({ mode: 'open' });
    const dropdown = document.createElement('lr-dropdown') as LyraDropdown;
    dropdown.group = 'toolbar';
    dropdown.innerHTML = '<button slot="trigger">Columns</button><lr-dropdown-item>Title</lr-dropdown-item>';
    root.append(dropdown);
    await dropdown.updateComplete;
    await first.show();
    const veto = (event: Event): void => event.preventDefault();
    first.addEventListener('lr-hide', veto);
    await dropdown.show();
    expect([first.open, dropdown.open]).to.deep.equal([true, false]);
    first.removeEventListener('lr-hide', veto);
    const trigger = dropdown.querySelector('button')!;
    await focusByKeyboard(trigger);
    let restored = false;
    first.querySelector('button')!.addEventListener('focus', () => { restored = true; });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => dropdown.open && !first.open);
    expect(restored).to.equal(false);
  });

  it('retains grouped ancestors and separates renamed, detached and ungrouped peers', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-popover group="left"><button slot="trigger">Parent</button>
        <lr-popover group="left"><button slot="trigger">Child</button>Child</lr-popover>
      </lr-popover>
      <lr-popover><button slot="trigger">Independent</button>Standalone</lr-popover>
      <lr-popover group="right"><button slot="trigger">Other</button>Other</lr-popover>
    </div>`);
    const [parent, child, independent, other] = Array.from(wrapper.querySelectorAll<LyraPopover>('lr-popover'));
    await parent!.show();
    await child!.show();
    await independent!.show();
    await other!.show();
    expect([parent!.open, child!.open, independent!.open, other!.open]).to.deep.equal([true, true, true, true]);
    parent!.remove();
    other!.group = 'left';
    await other!.hide();
    await other!.show();
    expect([parent!.open, child!.open, other!.open]).to.deep.equal([true, true, true]);
    wrapper.append(parent!);
    expect(other!.open).to.equal(false);
    expect(independent!.open).to.equal(true);
  });

  it('moves group membership between owner documents on adoption', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-popover group="toolbar"><button slot="trigger">First</button>First</lr-popover>
      <lr-popover group="toolbar"><button slot="trigger">Second</button>Second</lr-popover>
      <iframe></iframe>
    </div>`);
    const first = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const second = wrapper.querySelectorAll<LyraPopover>('lr-popover')[1]!;
    const frameDocument = wrapper.querySelector('iframe')!.contentDocument!;
    await first.show();
    frameDocument.body.append(frameDocument.adoptNode(first));
    await second.show();
    expect([first.open, second.open]).to.deep.equal([true, true]);
    wrapper.append(document.adoptNode(first));
    await first.updateComplete;
    expect([first.open, second.open]).to.deep.equal([true, false]);
  });

  it('silently reconciles initially open grouped popovers and dropdowns across shadow roots', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><div></div></div>`);
    const root = wrapper.querySelector('div')!.attachShadow({ mode: 'open' });
    const staging = document.createElement('div');
    staging.innerHTML = `
      <lr-popover open group="initial-group">
        <button slot="trigger">Filters</button>Filters
      </lr-popover>
      <lr-dropdown open group="initial-group">
        <button slot="trigger">Actions</button><lr-dropdown-item>Copy</lr-dropdown-item>
      </lr-dropdown>`;
    const popover = staging.querySelector<LyraPopover>('lr-popover')!;
    const dropdown = staging.querySelector<LyraDropdown>('lr-dropdown')!;
    const events: string[] = [];
    for (const element of [popover, dropdown]) {
      for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
        element.addEventListener(type, () => { events.push(type); });
      }
    }
    wrapper.append(popover);
    await popover.updateComplete;
    expect(popover.open).to.equal(true);
    root.append(dropdown);
    await waitUntil(() => !popover.open && dropdown.open, 'the later grouped peer owns the initial open state');
    await Promise.all([popover.updateComplete, dropdown.updateComplete]);
    expect([popover.hasAttribute('open'), dropdown.hasAttribute('open')]).to.deep.equal([false, true]);
    expect(events).to.deep.equal([]);
  });

  it('keeps initially open ungrouped markup and a previously open grouped popover independent', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-popover group="initial-group"><button slot="trigger">Filters</button>Filters</lr-popover>
    </div>`);
    const grouped = wrapper.querySelector<LyraPopover>('lr-popover')!;
    await grouped.show();
    const ordinary = document.createElement('lr-popover') as LyraPopover;
    ordinary.innerHTML = '<button slot="trigger">Details</button><p>Details</p>';
    ordinary.open = true;
    wrapper.append(ordinary);
    await ordinary.updateComplete;
    expect([grouped.open, ordinary.open]).to.deep.equal([true, true]);

    await ordinary.hide({ focusTrigger: false });
    await ordinary.show();
    expect([grouped.open, ordinary.open]).to.deep.equal([true, true]);
  });

  it('silently reconciles initially open same-root markup to the later-connected popover', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const staging = document.createElement('div');
    staging.innerHTML = `
      <lr-popover id="initial-first" open>
        <button slot="trigger">First</button><p>First content</p>
      </lr-popover>
      <lr-popover id="initial-second" open>
        <button slot="trigger">Second</button><p>Second content</p>
      </lr-popover>`;
    const first = staging.querySelector<LyraPopover>('#initial-first')!;
    const second = staging.querySelector<LyraPopover>('#initial-second')!;
    const lifecycle: string[] = [];
    for (const el of [first, second]) {
      for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
        el.addEventListener(name, () => lifecycle.push(`${el.id}:${name}`));
      }
    }
    first.addEventListener('lr-hide', (event) => event.preventDefault());

    wrapper.append(first, second);
    await waitUntil(() => !first.open && second.open);
    await Promise.all([first.updateComplete, second.updateComplete]);

    expect([first.open, second.open]).to.deep.equal([false, true]);
    expect([first.hasAttribute('open'), second.hasAttribute('open')]).to.deep.equal([false, true]);
    expect(lifecycle).to.deep.equal([]);
  });

  it('reconciles open assigned just after connection as silent initial state', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const first = document.createElement('lr-popover') as LyraPopover;
    first.innerHTML = '<button slot="trigger">First</button><p>First content</p>';
    first.open = true;
    wrapper.append(first);
    await first.updateComplete;

    const second = document.createElement('lr-popover') as LyraPopover;
    second.innerHTML = '<button slot="trigger">Second</button><p>Second content</p>';
    const lifecycle: string[] = [];
    for (const el of [first, second]) {
      for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
        el.addEventListener(name, () => lifecycle.push(`${el === first ? 'first' : 'second'}:${name}`));
      }
    }
    first.addEventListener('lr-hide', (event) => event.preventDefault());

    wrapper.append(second);
    second.open = true;
    await waitUntil(() => !first.open && second.open);
    await Promise.all([first.updateComplete, second.updateComplete]);

    expect([first.hasAttribute('open'), second.hasAttribute('open')]).to.deep.equal([false, true]);
    expect(lifecycle).to.deep.equal([]);
  });

  it('preserves initial popover identity through hydration before silent reconciliation', async () => {
    const container = (await fixture(html`<div></div>`)) as HTMLDivElement & {
      setHTMLUnsafe(value: string): void;
    };
    container.setHTMLUnsafe(`
      <lr-popover id="hydrated-first" open>
        <template shadowrootmode="open"></template>
        <button slot="trigger">First</button><p>First content</p>
      </lr-popover>
      <lr-popover id="hydrated-second" open>
        <template shadowrootmode="open"></template>
        <button slot="trigger">Second</button><p>Second content</p>
      </lr-popover>`);
    const first = container.querySelector<LyraPopover>('#hydrated-first')!;
    const second = container.querySelector<LyraPopover>('#hydrated-second')!;
    const lifecycle: string[] = [];
    for (const el of [first, second]) {
      for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
        el.addEventListener(name, () => lifecycle.push(`${el.id}:${name}`));
      }
    }

    await Promise.all([first.updateComplete, second.updateComplete]);
    expect([first.open, second.open], 'the server-equivalent first render keeps both states').to.deep.equal([
      true,
      true,
    ]);

    await waitUntil(() => !first.open && second.open);
    await Promise.all([first.updateComplete, second.updateComplete]);
    expect([first.open, second.open]).to.deep.equal([false, true]);
    expect([first.hasAttribute('open'), second.hasAttribute('open')]).to.deep.equal([false, true]);
    expect(lifecycle).to.deep.equal([]);
  });

  it('keeps an open peer untouched when the newcomer vetoes its own show', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>${popover('keeper')}${popover('newcomer')}</div>`);
    const keeper = wrapper.querySelector<LyraPopover>('#keeper')!;
    const newcomer = wrapper.querySelector<LyraPopover>('#newcomer')!;
    await keeper.show();
    let hideRequests = 0;
    keeper.addEventListener('lr-hide', () => { hideRequests += 1; });
    newcomer.addEventListener('lr-show', (event) => event.preventDefault());

    newcomer.setAttribute('open', '');
    await newcomer.updateComplete;

    expect(hideRequests).to.equal(0);
    expect(keeper.open).to.equal(true);
    expect(keeper.hasAttribute('open')).to.equal(true);
    expect(newcomer.open).to.equal(false);
    expect(newcomer.hasAttribute('open')).to.equal(false);
  });

  it('aborts a newcomer when the current root peer vetoes its close', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>${popover('keeper')}${popover('newcomer')}</div>`);
    const keeper = wrapper.querySelector<LyraPopover>('#keeper')!;
    const newcomer = wrapper.querySelector<LyraPopover>('#newcomer')!;
    await keeper.show();
    keeper.addEventListener('lr-hide', (event) => event.preventDefault());

    await newcomer.show();

    expect(keeper.open).to.equal(true);
    expect(keeper.hasAttribute('open')).to.equal(true);
    expect(newcomer.open).to.equal(false);
    expect(newcomer.hasAttribute('open')).to.equal(false);
  });

  it('allows initially open DOM-anchored popovers in separate shadow roots to coexist', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const firstRoot = host.attachShadow({ mode: 'open' });
    const secondHost = document.createElement('div');
    host.append(secondHost);
    const secondRoot = secondHost.attachShadow({ mode: 'open' });
    const first = document.createElement('lr-popover') as LyraPopover;
    const second = document.createElement('lr-popover') as LyraPopover;
    first.innerHTML = '<button slot="trigger">First</button><p>First content</p>';
    second.innerHTML = '<button slot="trigger">Second</button><p>Second content</p>';
    first.open = true;
    second.open = true;
    first.style.setProperty('--show-duration', '0ms');
    second.style.setProperty('--show-duration', '0ms');
    firstRoot.append(first);
    secondRoot.append(second);
    await Promise.all([first.updateComplete, second.updateComplete]);

    expect([first.open, second.open]).to.deep.equal([true, true]);
  });

  it('allows a same-root virtual surface and initially open DOM popover to coexist', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const virtual = document.createElement('lr-popover') as LyraPopover;
    virtual.innerHTML = '<p>Virtual content</p>';
    wrapper.append(virtual);
    await virtual.updateComplete;
    virtual.showAt({ x: 20, y: 20 });
    await virtual.updateComplete;

    const ordinary = document.createElement('lr-popover') as LyraPopover;
    ordinary.innerHTML = '<button slot="trigger">Ordinary</button><p>Ordinary content</p>';
    ordinary.open = true;
    wrapper.append(ordinary);
    await ordinary.updateComplete;

    expect(virtual.open, 'a virtual surface is outside DOM-popover peer ownership').to.equal(true);
    expect(ordinary.open).to.equal(true);

    wrapper.append(virtual);
    await virtual.updateComplete;
    expect([virtual.open, ordinary.open], 'reconnecting the virtual peer remains excluded').to.deep.equal([
      true,
      true,
    ]);
  });

  it('allows an initially open dropdown and public popover in the same root to coexist', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const dropdown = document.createElement('lr-dropdown') as LyraDropdown;
    dropdown.innerHTML = '<button slot="trigger">Actions</button><button>Action</button>';
    dropdown.open = true;
    const ordinary = document.createElement('lr-popover') as LyraPopover;
    ordinary.innerHTML = '<button slot="trigger">Ordinary</button><p>Ordinary content</p>';
    ordinary.open = true;
    wrapper.append(dropdown, ordinary);
    await Promise.all([dropdown.updateComplete, ordinary.updateComplete]);

    expect(dropdown.open).to.equal(true);
    expect(ordinary.open).to.equal(true);
  });
});

describe('overlay semantic and lifecycle regressions', () => {
  it('promotes actionable content inside an assigned custom element open shadow root', async () => {
    const tagName = 'lr-test-tooltip-shadow-action';
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends HTMLElement {
          constructor() {
            super();
            const root = this.attachShadow({ mode: 'open' });
            const button = document.createElement('button');
            button.textContent = 'Shadow action';
            root.append(button);
          }
        },
      );
    }

    const el = (await fixture(html`
      <lr-tooltip show-delay="0">
        <button slot="trigger">Help</button>
        <lr-test-tooltip-shadow-action></lr-test-tooltip-shadow-action>
      </lr-tooltip>
    `)) as LyraTooltip;
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await el.updateComplete;

    const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    const trigger = el.querySelector('[slot="trigger"]') as HTMLButtonElement;
    const customContent = el.querySelector(tagName)!;
    const action = customContent.shadowRoot!.querySelector('button') as HTMLButtonElement;
    await focusByKeyboard(trigger);
    await el.updateComplete;
    expect(popup.getAttribute('role')).to.equal('dialog');
    action.focus();
    await el.updateComplete;
    expect(el.open, 'focus moving into an actionable open shadow root must keep the tooltip open').to.be.true;
  });

  it('promotes actionable open-shadow content attached after the tooltip is already open', async () => {
    const tagName = 'lr-test-tooltip-late-shadow-action';
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends HTMLElement {
          attachAction(): HTMLButtonElement {
            const root = this.attachShadow({ mode: 'open' });
            const button = document.createElement('button');
            button.textContent = 'Late shadow action';
            root.append(button);
            return button;
          }
        },
      );
    }

    const el = (await fixture(html`
      <lr-tooltip show-delay="0">
        <button slot="trigger">Help</button>
        <lr-test-tooltip-late-shadow-action></lr-test-tooltip-late-shadow-action>
      </lr-tooltip>
    `)) as LyraTooltip;
    const trigger = el.querySelector('[slot="trigger"]') as HTMLButtonElement;
    await focusByKeyboard(trigger);
    await el.updateComplete;
    expect(el.open).to.be.true;
    expect(el.shadowRoot!.querySelector('[part~="popup"]')?.getAttribute('role')).to.equal('tooltip');

    const content = el.querySelector(tagName) as HTMLElement & { attachAction(): HTMLButtonElement };
    const action = content.attachAction();
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part~="popup"]')?.getAttribute('role') === 'dialog',
      'the bounded shadow-content scan did not discover the late action',
    );
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part~="popup"]')?.getAttribute('role')).to.equal('dialog');
    action.focus();
    await el.updateComplete;
    expect(el.open, 'late actionable content must remain reachable by keyboard focus').to.be.true;
  });

  it('stops probing a permanently rootless custom element after a bounded grace period', async () => {
    const tagName = 'lr-test-tooltip-rootless-content';
    if (!customElements.get(tagName)) customElements.define(tagName, class extends HTMLElement {});

    const el = (await fixture(html`
      <lr-tooltip open manual>
        <button slot="trigger">Help</button>
        <lr-test-tooltip-rootless-content></lr-test-tooltip-rootless-content>
      </lr-tooltip>
    `)) as LyraTooltip;

    for (let frame = 0; frame < 10; frame++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }

    expect(
      (el as unknown as { shadowContentScanFrame?: number }).shadowContentScanFrame,
      'a legitimate custom element without a shadow root must not cause perpetual frame work',
    ).to.equal(undefined);
  });

  it('lets Escape from interactive tooltip content dismiss and restore trigger focus', async () => {
    const el = (await fixture(html`
      <lr-tooltip show-delay="0">
        <button slot="trigger">Help</button>
        <button id="action">Action</button>
      </lr-tooltip>
    `)) as LyraTooltip;
    const trigger = el.querySelector('[slot="trigger"]') as HTMLButtonElement;
    const action = el.querySelector('#action') as HTMLButtonElement;
    await focusByKeyboard(trigger);
    await el.updateComplete;
    action.focus();

    action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect((document.activeElement) === (trigger)).to.equal(true);

    trigger.blur();
    await focusByKeyboard(trigger);
    await el.updateComplete;
    expect(el.open, 'only the synchronous focus-return event is suppressed').to.be.true;
  });

  it('light-dismisses only the topmost sibling popover', async () => {
    const wrapper = await fixture(html`
      <div>
        <lr-popover><button slot="trigger">One</button><button id="one">One action</button></lr-popover>
        <lr-popover><button slot="trigger">Two</button><button id="two">Two action</button></lr-popover>
      </div>
    `);
    const [underlying, top] = [...wrapper.querySelectorAll<LyraPopover>('lr-popover')];
    if (!underlying || !top) throw new Error('expected two sibling popovers');
    underlying.showAt({ x: 10, y: 10 });
    top.showAt({ x: 50, y: 50 });
    await underlying.updateComplete;
    await top.updateComplete;

    top.querySelector('#two')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await underlying.updateComplete;
    await top.updateComplete;
    expect(underlying.open, 'interacting in the top layer must not dismiss a sibling underneath').to.be.true;
    expect(top.open).to.be.true;

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await underlying.updateComplete;
    await top.updateComplete;
    expect(top.open, 'an outside pointer must dismiss the topmost layer').to.be.false;
    expect(underlying.open, 'the same pointer must not cascade into the underlying layer').to.be.true;
  });

  it('updates trigger aria-haspopup when popupRole changes live', async () => {
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    const trigger = el.querySelector('button') as HTMLButtonElement;

    el.popupRole = 'menu';
    await el.updateComplete;

    expect(trigger.getAttribute('aria-haspopup')).to.equal('menu');
    expect(el.shadowRoot!.querySelector('[part~="popup"]')?.getAttribute('role')).to.equal('menu');
  });

  it('normalizes invalid popup roles before projecting them into ARIA', async () => {
    const el = (await fixture(html`
      <lr-popover popup-role="bogus" open style="--show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger">Open</button>
        <p>Details</p>
      </lr-popover>
    `)) as LyraPopover;
    await el.updateComplete;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    const surface = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;

    expect({
      property: el.popupRole,
      trigger: trigger.getAttribute('aria-haspopup'),
      surface: surface.getAttribute('role'),
    }).to.deep.equal({ property: 'dialog', trigger: 'dialog', surface: 'dialog' });

    el.popupRole = 'menu';
    await el.updateComplete;
    (el as unknown as { popupRole: string }).popupRole = 'tooltip';
    await el.updateComplete;

    expect({
      property: el.popupRole,
      trigger: trigger.getAttribute('aria-haspopup'),
      surface: surface.getAttribute('role'),
    }).to.deep.equal({ property: 'dialog', trigger: 'dialog', surface: 'dialog' });
    await expect(el).to.be.accessible();
  });

  it('renders no popup role or generated name under popup-role="none"', async () => {
    const el = (await fixture(
      html`<lr-popover popup-role="none"><button slot="trigger">Products</button>
        <nav><ul><li><a href="#a">Alpha</a></li><li><a href="#b">Beta</a></li></ul></nav>
      </lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    const surface = el.shadowRoot!.querySelector('[part~="popup"]')!;

    expect(surface.hasAttribute('role'), 'the author owns the semantics').to.be.false;
    expect(
      surface.hasAttribute('aria-label'),
      'a generated name would rename the author nav',
    ).to.be.false;
  });

  it('keeps the disclosure wiring but drops aria-haspopup under popup-role="none"', async () => {
    const el = (await fixture(
      html`<lr-popover popup-role="none"><button slot="trigger">Products</button>
        <nav><ul><li><a href="#a">Alpha</a></li></ul></nav>
      </lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    const trigger = el.querySelector('button') as HTMLButtonElement;

    expect(trigger.hasAttribute('aria-haspopup'), 'a disclosure owns no popup').to.be.false;
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');
    expect(trigger.getAttribute('aria-controls'), 'still points at the surface').to.be.a('string');

    el.open = true;
    await el.updateComplete;
    expect(trigger.getAttribute('aria-expanded')).to.equal('true');
  });

  it('restores aria-haspopup when popup-role leaves none at runtime', async () => {
    const el = (await fixture(
      html`<lr-popover popup-role="none"><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    expect(trigger.hasAttribute('aria-haspopup')).to.be.false;

    el.popupRole = 'dialog';
    await el.updateComplete;

    expect(trigger.getAttribute('aria-haspopup'), 'the lease releases rather than strands').to.equal(
      'dialog',
    );
    expect(el.shadowRoot!.querySelector('[part~="popup"]')!.getAttribute('role')).to.equal('dialog');
  });

  it('still light-dismisses and returns focus under popup-role="none"', async () => {
    const el = (await fixture(
      html`<lr-popover popup-role="none" style="--show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger">Products</button>
        <nav><ul><li><a href="#a">Alpha</a></li></ul></nav>
      </lr-popover>`,
    )) as LyraPopover;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await waitUntil(() => el.open);

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await waitUntil(() => !el.open, 'an outside pointer still dismisses');
    expect(document.activeElement === trigger, 'focus returned to the trigger').to.be.true;
  });

  it('is accessible as a disclosure navigation', async () => {
    const el = (await fixture(
      html`<lr-popover popup-role="none" open style="--show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger">Products</button>
        <nav aria-label="Products">
          <ul><li><a href="#a">Alpha</a></li><li><a href="#b">Beta</a></li></ul>
        </nav>
      </lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('treats non-finite showAt coordinates as a no-op', async () => {
    const popover = (await fixture(html`<lr-popover><p>Details</p></lr-popover>`)) as LyraPopover;
    popover.showAt({ x: Number.NaN, y: 10 });
    await popover.updateComplete;
    expect(popover.open).to.be.false;

    const tooltip = (await fixture(html`<lr-tooltip>Details</lr-tooltip>`)) as LyraTooltip;
    tooltip.showAt({ x: 10, y: Number.POSITIVE_INFINITY });
    await tooltip.updateComplete;
    expect(tooltip.open).to.be.false;
  });

  it('does not activate a detached popover until it reconnects', async () => {
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    const parent = el.parentElement!;
    el.remove();
    el.open = true;
    await el.updateComplete;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(el.open, 'a detached open property must not register global Escape ownership').to.be.true;

    parent.append(el);
    await el.updateComplete;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(el.open, 'reconnecting an open popover must activate it').to.be.false;
  });

  it('closes trigger-anchored overlays when their trigger is removed', async () => {
    const popover = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    popover.querySelector('[slot="trigger"]')!.remove();
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await popover.updateComplete;
    expect(popover.open).to.be.false;

    const tooltip = (await fixture(
      html`<lr-tooltip open manual><button slot="trigger">Help</button>Details</lr-tooltip>`,
    )) as LyraTooltip;
    tooltip.querySelector('[slot="trigger"]')!.remove();
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await tooltip.updateComplete;
    expect(tooltip.open).to.be.false;
  });

  it('listens for popover light dismiss in ownerDocument after adoption', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameDocument = iframe.contentDocument!;
      const el = (await fixture(
        html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
      )) as LyraPopover;
      frameDocument.body.append(el);
      await el.updateComplete;

      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.open, 'the former document must no longer own light dismiss').to.be.true;

      frameDocument.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.open, 'the adopted owner document must own light dismiss').to.be.false;
    } finally {
      iframe.remove();
    }
  });

  it('recreates popover host and trigger observers in the adopted owner realm', async () => {
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    const trigger = el.querySelector('button')!;
    el.remove();
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument;
    const frameWindow = iframe.contentWindow as (Window & { MutationObserver: typeof MutationObserver }) | null;
    if (!frameDocument || !frameWindow) {
      iframe.remove();
      throw new Error('The iframe realm was unavailable.');
    }
    const originalMutationObserver = frameWindow.MutationObserver;
    let hostObservations = 0;
    let triggerObservations = 0;
    let relevantDisconnects = 0;
    class OwnerMutationObserver implements MutationObserver {
      private relevant = false;
      constructor(_callback: MutationCallback) {}
      observe(target: Node, options?: MutationObserverInit): void {
        if (target === el && options?.attributeFilter?.includes('id')) {
          this.relevant = true;
          hostObservations += 1;
        }
        if (target === trigger && options?.attributeFilter?.includes('aria-expanded')) {
          this.relevant = true;
          triggerObservations += 1;
        }
      }
      takeRecords(): MutationRecord[] { return []; }
      disconnect(): void { if (this.relevant) relevantDisconnects += 1; }
    }
    frameWindow.MutationObserver = OwnerMutationObserver;

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      expect(hostObservations, 'only the shared aria-controls target observer watches host id; popover uses observedAttributes').to.equal(1);
      expect(triggerObservations, 'the destination window observes trigger ARIA changes').to.equal(1);
      el.id = 'adopted-popover-id';
      expect(trigger.getAttribute('aria-controls')?.split(/\s+/)).to.include('adopted-popover-id');
      el.removeAttribute('id');
      expect(el.id.length).to.be.greaterThan(0);
      expect(trigger.getAttribute('aria-controls')?.split(/\s+/)).to.include(el.id);
      document.adoptNode(el);
      expect(relevantDisconnects, 'adoption disconnects the owner observers').to.be.at.least(2);
    } finally {
      frameWindow.MutationObserver = originalMutationObserver;
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
      iframe.remove();
    }
  });

  it('keeps the generated host id and trigger controls synchronized after live id edits', async () => {
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    const generatedId = el.id;

    el.id = 'consumer-popover-id';
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(trigger.getAttribute('aria-controls')?.split(/\s+/)).to.include('consumer-popover-id');

    el.removeAttribute('id');
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(el.id).to.equal(generatedId);
    expect(trigger.getAttribute('aria-controls')?.split(/\s+/)).to.include(generatedId);
    expect(trigger.getAttribute('aria-controls')?.split(/\s+/)).to.not.include('consumer-popover-id');
  });
});
