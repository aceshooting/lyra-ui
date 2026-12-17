import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import '../../lr-details.js';
import type { LyraAccordion } from '../../lr-accordion.js';
import type { LyraAccordionItem } from '../../lr-accordion-item.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { quickMotion, buttonFor, renderAccordion } from '../../../../test/accordion-fixtures.js';

function contentFor(item: LyraAccordionItem): HTMLElement {
  return item.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;
}

describe('<lr-accordion-item> host blur()', () => {
  it('removes focus from the internal trigger', async () => {
    const item = (await fixture(html`<lr-accordion-item label="Item">Body</lr-accordion-item>`)) as LyraAccordionItem;
    item.focus();
    expect(item.shadowRoot!.activeElement === null).to.equal(false);
    item.blur();
    expect(item.shadowRoot!.activeElement === null).to.equal(true);
  });
});

describe('<lr-accordion-item>', () => {
  it('exposes the complete canonical item surface without the Details vocabulary', async () => {
    const item = (await fixture(html`<lr-accordion-item
      label="Canonical label"
      expanded
      heading-level="2"
      icon-placement="start"
      appearance="filled-outlined"
      style=${quickMotion}
    >
      <span slot="icon">+</span>
      Content
    </lr-accordion-item>`)) as LyraAccordionItem;

    expect(item.expanded).to.be.true;
    expect(item.hasAttribute('expanded')).to.be.true;
    for (const removed of ['open', 'summary', 'name', 'size', 'show', 'hide']) {
      expect(removed in item, `${removed} must remain on lr-details only`).to.equal(false);
    }
    expect(item.shadowRoot!.querySelector('[part="accordion-item"]')).to.exist;
    expect(item.shadowRoot!.querySelectorAll('[part~="base"]').length).to.equal(0);
    expect(item.shadowRoot!.querySelector('h2[part~="heading"]')).to.exist;
    for (const part of ['button', 'label', 'icon', 'panel', 'content']) {
      expect(item.shadowRoot!.querySelector(`[part~="${part}"]`), `missing part ${part}`).to.exist;
    }
    expect(item.shadowRoot!.querySelector('[part~="summary"]') === null).to.equal(true);
    expect(getComputedStyle(item.shadowRoot!.querySelector<HTMLElement>('[part~="icon"]')!).order).to.equal('-1');

    item.expanded = false;
    await item.updateComplete;
    expect(item.expanded).to.be.false;
    expect(item.hasAttribute('expanded')).to.be.false;

    item.expanded = true;
    await item.updateComplete;
    expect(item.expanded).to.be.true;

    item.headingLevel = 'none';
    await item.updateComplete;
    expect((item.shadowRoot!.querySelector('[part~="heading"]')) === (null)).to.equal(true);
  });

  it('forwards a host aria-label to the trigger by presence and restores content naming when removed', async () => {
    const item = (await fixture(html`
      <lr-accordion-item label="Fallback item" aria-label="">Content</lr-accordion-item>
    `)) as LyraAccordionItem;
    const button = buttonFor(item);

    expect(button.hasAttribute('aria-label')).to.equal(true);
    expect(button.getAttribute('aria-label')).to.equal('');

    item.setAttribute('aria-label', 'Author item');
    await item.updateComplete;
    expect(button.getAttribute('aria-label')).to.equal('Author item');

    item.removeAttribute('aria-label');
    await item.updateComplete;
    expect(button.hasAttribute('aria-label')).to.equal(false);
    expect(button.textContent).to.contain('Fallback item');
  });

  it('keeps a slotted label decorative while its text names the sole trigger', async () => {
    const item = (await fixture(html`<lr-accordion-item>
      <a id="slotted-label-link" slot="label" href="#account">Account settings</a>
      <input id="slotted-label-input" slot="label" aria-label="Email alerts">
      Content
    </lr-accordion-item>`)) as LyraAccordionItem;
    const link = item.querySelector<HTMLElement>('#slotted-label-link')!;
    const input = item.querySelector<HTMLElement>('#slotted-label-input')!;
    const button = buttonFor(item);
    const visualLabel = button.querySelector<HTMLElement>('[part="label"] > [inert][aria-hidden="true"]')!;

    link.focus();
    expect(item.ownerDocument.activeElement?.id).to.not.equal('slotted-label-link');
    input.focus();
    expect(item.ownerDocument.activeElement?.id).to.not.equal('slotted-label-input');
    expect(visualLabel.hasAttribute('inert')).to.equal(true);
    expect(visualLabel.getAttribute('aria-hidden')).to.equal('true');
    expect(button.hasAttribute('aria-label')).to.equal(false);
    expect(button.getAttribute('aria-labelledby')).to.equal('label');

    let linkActivations = 0;
    link.addEventListener('click', () => linkActivations++);
    const rect = link.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'click',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await item.updateComplete;
      expect(linkActivations).to.equal(0);
      expect(item.expanded).to.equal(true);
    } finally {
      await resetMouse();
    }
    await expect(item).to.be.accessible();
  });

  it('keeps interactive icon content visible but inert beneath the sole trigger', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <button id="before-accordion-icon">Before</button>
      <lr-accordion-item label="Preferences">
        <a id="nested-accordion-icon" slot="icon" href="#nested-icon">+</a>
        Content
      </lr-accordion-item>
    </div>`);
    const item = wrapper.querySelector('lr-accordion-item') as LyraAccordionItem;
    const before = wrapper.querySelector<HTMLButtonElement>('#before-accordion-icon')!;
    const nestedIcon = wrapper.querySelector<HTMLAnchorElement>('#nested-accordion-icon')!;
    const icon = buttonFor(item).querySelector<HTMLElement>('[part~="icon"]')!;

    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.hasAttribute('inert')).to.equal(true);
    expect(nestedIcon.getBoundingClientRect().width).to.be.greaterThan(0);
    before.focus();
    nestedIcon.focus();
    expect(item.ownerDocument.activeElement === before).to.equal(true);
    await expect(item).to.be.accessible();
  });

  it('keeps a slotted trigger name live and lets a present host label win', async () => {
    const item = (await fixture(html`<lr-accordion-item aria-label="Author label">
      <span id="live-slotted-label" slot="label">Initial label</span>
      Content
    </lr-accordion-item>`)) as LyraAccordionItem;
    const label = item.querySelector<HTMLElement>('#live-slotted-label')!;
    const button = buttonFor(item);

    expect(button.getAttribute('aria-label')).to.equal('Author label');
    expect(button.hasAttribute('aria-labelledby')).to.equal(false);
    item.setAttribute('aria-label', '');
    await item.updateComplete;
    expect(button.getAttribute('aria-label')).to.equal('');
    expect(button.hasAttribute('aria-labelledby')).to.equal(false);

    item.removeAttribute('aria-label');
    await item.updateComplete;
    expect(button.hasAttribute('aria-label')).to.equal(false);
    expect(button.getAttribute('aria-labelledby')).to.equal('label');

    label.textContent = 'Updated label';
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(label.textContent).to.equal('Updated label');
    expect(button.getAttribute('aria-labelledby')).to.equal('label');
  });

  it('supports expand(), collapse(), toggle(), focus(), and click()', async () => {
    const item = (await fixture(
      html`<lr-accordion-item label="Methods" style=${quickMotion}>Content</lr-accordion-item>`,
    )) as LyraAccordionItem;

    let settled = item.expand();
    expect(item.expanded).to.be.true;
    await settled;
    settled = item.collapse();
    expect(item.expanded).to.be.false;
    await settled;
    settled = item.toggle();
    expect(item.expanded).to.be.true;
    await settled;

    item.focus();
    expect(item.shadowRoot!.activeElement?.localName).to.equal('button');
    item.click();
    await item.updateComplete;
    expect(item.expanded).to.be.false;
  });

  it('uses owner-scoped coordination without leaking private protocol-shaped events', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-accordion id="protocol-owner" mode="single">
        <lr-accordion-item id="protocol-owned" label="Owned">Owned</lr-accordion-item>
      </lr-accordion>
      <lr-accordion-item id="protocol-standalone" label="Standalone">Standalone</lr-accordion-item>
    </div>`);
    const owner = wrapper.querySelector<LyraAccordion>('#protocol-owner')!;
    const owned = wrapper.querySelector<LyraAccordionItem>('#protocol-owned')!;
    const standalone = wrapper.querySelector<LyraAccordionItem>('#protocol-standalone')!;
    await Promise.all([owner.updateComplete, owned.updateComplete, standalone.updateComplete]);
    const leaked: string[] = [];
    for (const name of ['lr-accordion-item-trigger', 'lr-accordion-item-state-change']) {
      wrapper.addEventListener(name, (event) => {
        leaked.push(event.type);
        event.preventDefault();
      });
    }

    buttonFor(standalone).click();
    await standalone.updateComplete;
    buttonFor(owned).click();
    await owned.updateComplete;
    owned.disabled = true;
    await owned.updateComplete;

    expect(standalone.expanded).to.be.true;
    expect(owned.expanded).to.be.true;
    expect(leaked).to.deep.equal([]);
  });

  it('renders explicit false ARIA state and gates every activation path while disabled', async () => {
    const item = (await fixture(
      html`<lr-accordion-item label="Disabled" disabled>Content</lr-accordion-item>`,
    )) as LyraAccordionItem;
    const button = buttonFor(item);
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(button.getAttribute('aria-disabled')).to.equal('true');
    expect(button.disabled).to.be.true;
    button.click();
    item.click();
    item.expand();
    expect(item.expanded).to.be.false;
  });

  it('keeps a group-vetoed expanded attribute write synchronized', async () => {
    const accordion = (await fixture(html`<lr-accordion>
      <lr-accordion-item label="Vetoed">Content</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const item = accordion.querySelector('lr-accordion-item') as LyraAccordionItem;
    accordion.addEventListener('lr-expand', (event) => event.preventDefault(), { once: true });

    item.setAttribute('expanded', '');
    await item.updateComplete;
    expect(item.expanded).to.be.false;
    expect(item.hasAttribute('expanded')).to.be.false;
  });

  it('keeps a disabled expanded-attribute write synchronized', async () => {
    const item = (await fixture(
      html`<lr-accordion-item label="Disabled alias" disabled>Content</lr-accordion-item>`,
    )) as LyraAccordionItem;

    item.setAttribute('expanded', '');
    await item.updateComplete;

    expect(item.expanded).to.be.false;
    expect(item.hasAttribute('expanded')).to.be.false;
  });

  it('keeps the canonical and upstream spacing hooks live in rendered styles', async () => {
    const item = (await fixture(html`<lr-accordion-item
      label="Spacing"
      style="--lr-accordion-item-spacing: 17px"
    >Content</lr-accordion-item>`)) as LyraAccordionItem;
    const button = buttonFor(item);
    expect(getComputedStyle(button).paddingInlineStart).to.equal('17px');

    item.style.removeProperty('--lr-accordion-item-spacing');
    item.style.setProperty('--spacing', '29px');
    expect(getComputedStyle(button).paddingInlineStart).to.equal('29px');
  });

  it('tunes the trigger and content padding independently via the new per-edge hooks, unset by default', async () => {
    const baseline = (await fixture(
      html`<lr-accordion-item label="More">Content</lr-accordion-item>`,
    )) as LyraAccordionItem;
    const baselineButton = getComputedStyle(buttonFor(baseline));
    const baselineContent = getComputedStyle(contentFor(baseline));

    const buttonBlockOnly = (await fixture(html`<lr-accordion-item
      label="More"
      style="--lr-accordion-item-summary-padding-block: 30px;"
    >Content</lr-accordion-item>`)) as LyraAccordionItem;
    const tunedButton = getComputedStyle(buttonFor(buttonBlockOnly));
    const untouchedContent = getComputedStyle(contentFor(buttonBlockOnly));
    expect(tunedButton.paddingBlockStart).to.equal('30px');
    expect(tunedButton.paddingInlineStart).to.equal(baselineButton.paddingInlineStart);
    expect(untouchedContent.paddingBlockEnd).to.equal(baselineContent.paddingBlockEnd);
    expect(untouchedContent.paddingInlineStart).to.equal(baselineContent.paddingInlineStart);

    const contentInlineOnly = (await fixture(html`<lr-accordion-item
      label="More"
      style="--lr-accordion-item-content-padding-inline: 40px;"
    >Content</lr-accordion-item>`)) as LyraAccordionItem;
    const untouchedButton = getComputedStyle(buttonFor(contentInlineOnly));
    const tunedContent = getComputedStyle(contentFor(contentInlineOnly));
    expect(tunedContent.paddingInlineStart).to.equal('40px');
    expect(tunedContent.paddingBlockEnd).to.equal(baselineContent.paddingBlockEnd);
    expect(untouchedButton.paddingBlockStart).to.equal(baselineButton.paddingBlockStart);
    expect(untouchedButton.paddingInlineStart).to.equal(baselineButton.paddingInlineStart);
  });

  it('still resolves every trigger/content padding edge from --lr-accordion-item-spacing when the new per-edge hooks are unset', async () => {
    const item = (await fixture(html`<lr-accordion-item
      label="More"
      style="--lr-accordion-item-spacing: 18px;"
    >Content</lr-accordion-item>`)) as LyraAccordionItem;
    const button = getComputedStyle(buttonFor(item));
    const content = getComputedStyle(contentFor(item));
    expect(button.paddingBlockStart).to.equal('18px');
    expect(button.paddingInlineStart).to.equal('18px');
    expect(content.paddingBlockEnd).to.equal('18px');
    expect(content.paddingInlineStart).to.equal('18px');
  });

  it('keeps the upstream --spacing hook authoritative over the new per-edge hooks', async () => {
    const item = (await fixture(html`<lr-accordion-item
      label="More"
      style="--spacing: 13px; --lr-accordion-item-summary-padding-block: 30px; --lr-accordion-item-content-padding-inline: 40px;"
    >Content</lr-accordion-item>`)) as LyraAccordionItem;
    const button = getComputedStyle(buttonFor(item));
    const content = getComputedStyle(contentFor(item));
    expect(button.paddingBlockStart).to.equal('13px');
    expect(button.paddingInlineStart).to.equal('13px');
    expect(content.paddingBlockEnd).to.equal('13px');
    expect(content.paddingInlineStart).to.equal('13px');
  });

  it('mirrors the icon rotation in RTL and lets consumer part styles disable it', async () => {
    const wrapper = await fixture(html`<div dir="rtl">
      <style>lr-accordion-item.no-rotation::part(icon) { rotate: none; }</style>
      <lr-accordion-item label="RTL icon" expanded>Content</lr-accordion-item>
      <lr-accordion-item class="no-rotation" label="Static icon" expanded>Content</lr-accordion-item>
    </div>`);
    const items = [...wrapper.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    const rotatingIcon = items[0]!.shadowRoot!.querySelector<HTMLElement>('[part~="icon"]')!;
    const staticIcon = items[1]!.shadowRoot!.querySelector<HTMLElement>('[part~="icon"]')!;

    expect(getComputedStyle(rotatingIcon).rotate).to.equal('-90deg');
    expect(getComputedStyle(staticIcon).rotate).to.equal('none');
  });

  it('settles expand() only after rendered item motion', async () => {
    const item = (await fixture(html`<lr-accordion-item
      label="After timing"
      style="--show-duration: 80ms"
    >Content</lr-accordion-item>`)) as LyraAccordionItem;
    const panel = item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    // Establish the collapsed style in a painted frame so the subsequent state change creates a
    // real transition rather than being coalesced into the initial render.
    void panel.offsetWidth;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const startedAt = performance.now();
    await item.expand();

    expect(performance.now() - startedAt).to.be.at.least(50);
  });

  it('publishes the animating custom state only while a transition is settling', async () => {
    const item = (await fixture(html`<lr-accordion-item
      label="Animation state"
      style="--show-duration: 40ms"
    >Content</lr-accordion-item>`)) as LyraAccordionItem;

    const expansion = item.expand();
    await item.updateComplete;
    expect(item.matches(':state(animating)')).to.be.true;
    await expansion;
    expect(item.matches(':state(animating)')).to.be.false;
  });

  it('contains expanded long labels, content, and actions in an exact 320px RTL accordion', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
        <lr-accordion>
          <lr-accordion-item
            label="عنوانقسممحليطويلجداًبدونأيفرصةللفصلالتلقائي"
            expanded
          >
            <p>محتوىقسممحليطويلجداًبدونأيفرصةللفصلالتلقائي</p>
            <button type="button">إجراءمحليطويلجداًبدونأيفرصةللفصلالتلقائي</button>
          </lr-accordion-item>
          <lr-accordion-item label="عنوانقسمثانطويلجداًبدونأيفرصةللفصلالتلقائي">
            Secondary content
          </lr-accordion-item>
        </lr-accordion>
      </div>
    `);
    const accordion = wrapper.querySelector('lr-accordion') as LyraAccordion;
    const items = [...wrapper.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    await Promise.all([accordion.updateComplete, ...items.map((item) => item.updateComplete)]);
    const groupBase = accordion.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const itemBase = items[0]!.shadowRoot!.querySelector<HTMLElement>('[part~="accordion-item"]')!;
    const button = buttonFor(items[0]!);
    const content = items[0]!.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;

    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    expect(accordion.scrollWidth).to.be.at.most(accordion.clientWidth);
    expect(groupBase.scrollWidth).to.be.at.most(groupBase.clientWidth);
    expect(itemBase.scrollWidth).to.be.at.most(itemBase.clientWidth);
    expect(button.scrollWidth).to.be.at.most(button.clientWidth);
    expect(content.scrollWidth).to.be.at.most(content.clientWidth);
    expect(getComputedStyle(groupBase).direction).to.equal('rtl');
  });

  it('constrains an overwide unbreakable slotted button inside an exact 320px RTL accordion', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
        <lr-accordion>
          <lr-accordion-item label="القسم" expanded>
            <button type="button">${'إجراءمحليطويلجداًبدونأيفرصةللفصلالتلقائي'.repeat(2)}</button>
          </lr-accordion-item>
        </lr-accordion>
      </div>
    `);
    const item = wrapper.querySelector('lr-accordion-item') as LyraAccordionItem;
    const slottedButton = wrapper.querySelector('button') as HTMLButtonElement;
    await item.updateComplete;
    const content = item.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;

    expect(getComputedStyle(slottedButton).maxInlineSize).to.equal('100%');
    expect(slottedButton.getBoundingClientRect().width).to.be.at.most(content.clientWidth);
    expect(content.scrollWidth).to.be.at.most(content.clientWidth);
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  });

  it('renders motion by default and applies the reduced-motion kill switch to panel and icon', async () => {
    const item = (await fixture(
      html`<lr-accordion-item label="Motion">Content</lr-accordion-item>`,
    )) as LyraAccordionItem;
    const panel = item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    const icon = item.shadowRoot!.querySelector<HTMLElement>('[part~="icon"]')!;
    expect(getComputedStyle(panel).transitionDuration).to.not.equal('0s');

    try {
      await setReducedMotion('reduce');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(getComputedStyle(panel).transitionDuration).to.equal('0s');
      expect(getComputedStyle(icon).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('localizes the fallback label and is accessible in its own populated expanded state', async () => {
    const item = (await fixture(html`<lr-accordion-item expanded>
      <p>Populated panel content.</p>
    </lr-accordion-item>`)) as LyraAccordionItem;
    item.strings = { details: 'Localized disclosure' };
    await item.updateComplete;

    expect(buttonFor(item).textContent).to.contain('Localized disclosure');
    await expect(item).to.be.accessible();
  });
});

describe('collecting already-slotted panels without relying on the initial slotchange', () => {
  function slotted(): { el: LyraAccordion; items: LyraAccordionItem[] } {
    const el = document.createElement('lr-accordion') as LyraAccordion;
    el.mode = 'single';
    const items = ['One', 'Two', 'Three'].map((label) => {
      const item = document.createElement('lr-accordion-item') as LyraAccordionItem;
      item.label = label;
      item.style.cssText = quickMotion;
      item.textContent = `${label} content`;
      return item;
    });
    // Two panels declare `expanded` before the accordion ever sees them -- exactly the
    // single-panel-mode reconciliation the initial collection must run exactly once, whether it
    // runs once (interception below) or twice (a real slotchange landing on top of it).
    items[0]!.expanded = true;
    items[1]!.expanded = true;
    el.append(...items);
    return { el, items };
  }

  it('binds already-slotted panels and reconciles single-mode expansion when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding ever sees it.
    const { el, items } = slotted();
    document.body.append(el);
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true }
    );
    try {
      await el.updateComplete;
      await Promise.all(items.map((item) => item.updateComplete));
      await waitUntil(() => intercepted === 1, 'the initial slotchange is intercepted', { timeout: 2000 });
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
      ).to.equal(1);
      expect(
        items[0]!.expanded,
        'firstUpdated() bound the already-slotted panels and kept the first declared-expanded winner'
      ).to.equal(true);
      expect(
        items[1]!.expanded,
        "single mode's reconciliation collapsed the second declared-expanded panel"
      ).to.equal(false);
      expect(items[2]!.expanded).to.equal(false);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not re-collapse or re-emit anything', async () => {
    // No interception here -- both firstUpdated()'s own call and the real, un-suppressed initial
    // slotchange fire for the same batch. The diagnostic listener below proves the second (real)
    // firing actually happened, so this test exercises the double-invocation path it claims to.
    const { el, items } = slotted();
    let collapseEvents = 0;
    el.addEventListener('lr-collapse', () => collapseEvents++);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await el.updateComplete;
      await Promise.all(items.map((item) => item.updateComplete));
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange fires', { timeout: 2000 });
      await el.updateComplete;
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      expect(items[0]!.expanded, 'the same winner as the single-call case').to.equal(true);
      expect(items[1]!.expanded, 'not re-toggled by the redundant second pass').to.equal(false);
      expect(
        collapseEvents,
        'the silent first-pass reconciliation never emits lr-collapse, and the redundant second pass finds nothing left to collapse'
      ).to.equal(0);
    } finally {
      el.remove();
    }
  });
});

describe('accordion events, keys, availability and findability', () => {
  const press = (target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };

  it('reports the proposed state as expanded beside collapsed on lr-toggle-request', async () => {
    const { accordion, items } = await renderAccordion();
    const seen: Array<{ collapsed: boolean; expanded: boolean }> = [];
    accordion.addEventListener('lr-toggle-request', (event) => {
      const { collapsed, expanded } = (event as CustomEvent<{ collapsed: boolean; expanded: boolean }>).detail;
      seen.push({ collapsed, expanded });
    });
    const expanded = oneEvent(accordion, 'lr-after-expand');
    buttonFor(items[0]!).click();
    await expanded;
    const collapsed = oneEvent(accordion, 'lr-after-collapse');
    buttonFor(items[0]!).click();
    await collapsed;
    expect(seen).to.deep.equal([
      { collapsed: false, expanded: true },
      { collapsed: true, expanded: false },
    ]);
  });

  it('leaves Alt, Ctrl, Meta and composition keys to the browser', async () => {
    const { items } = await renderAccordion();
    buttonFor(items[0]!).focus();
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }]) {
      for (const key of ['ArrowDown', 'ArrowRight', 'Home', 'End']) {
        expect(press(buttonFor(items[0]!), key, init).defaultPrevented, `${key} with ${Object.keys(init)[0]}`).to.equal(false);
      }
    }
    expect(document.activeElement?.id).to.equal('one');
  });

  it('reads each composed ancestor style once per availability pass rather than once per item', async () => {
    const root = await fixture<HTMLElement>(html`<div></div>`);
    let parent: HTMLElement = root;
    for (let level = 0; level < 12; level += 1) parent = parent.appendChild(document.createElement('div'));
    const accordion = parent.appendChild(document.createElement('lr-accordion')) as LyraAccordion;
    const items = Array.from({ length: 10 }, (_, index) => {
      const item = accordion.appendChild(document.createElement('lr-accordion-item')) as LyraAccordionItem;
      item.label = `Item ${index}`;
      return item;
    });
    await Promise.all(items.map((item) => item.updateComplete));
    buttonFor(items[0]!).focus();
    const original = window.getComputedStyle;
    let reads = 0;
    window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      reads += 1;
      return original.call(window, element, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      press(buttonFor(items[0]!), 'ArrowDown');
    } finally {
      window.getComputedStyle = original;
    }
    expect(document.activeElement === items[1]).to.equal(true);
    expect(reads).to.be.at.most(200);
  });

  it('ignores ancestor style writes that touch no visibility declaration and reacts to hiding ones', async () => {
    const shell = await fixture<HTMLElement>(html`<div><lr-accordion>
      <lr-accordion-item id="a" label="A"></lr-accordion-item><lr-accordion-item id="b" label="B"></lr-accordion-item>
    </lr-accordion></div>`);
    const items = Array.from(shell.querySelectorAll<LyraAccordionItem>('lr-accordion-item'));
    await Promise.all(items.map((item) => item.updateComplete));
    const original = window.getComputedStyle;
    let reads = 0;
    window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      reads += 1;
      return original.call(window, element, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      shell.style.overflow = 'hidden';
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(reads).to.equal(0);
      shell.style.display = 'none';
      await waitUntil(() => reads > 0, 'a display write re-checks availability');
    } finally {
      window.getComputedStyle = original;
      shell.style.display = '';
    }
  });

  it('moves focus to the trigger when collapsing hides the focused content', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="Q" expanded style=${quickMotion}><button id="inside">Inside</button></lr-accordion-item>`);
    item.querySelector<HTMLButtonElement>('#inside')!.focus();
    await item.collapse();
    expect(item.shadowRoot!.activeElement?.id).to.equal('trigger');
  });

  describe('findable collapsed content', () => {
    const clipOf = (item: LyraAccordionItem): HTMLElement => item.shadowRoot!.querySelector<HTMLElement>('.panel-clip')!;
    const panelOf = (item: LyraAccordionItem): HTMLElement => item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;

    it('keeps settled collapsed content behind hidden=until-found and open content unhidden', async () => {
      const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="Q" style=${quickMotion}><p id="needle">needle</p></lr-accordion-item>`);
      expect(clipOf(item).getAttribute('hidden')).to.equal('until-found');
      expect(getComputedStyle(clipOf(item)).contentVisibility).to.equal('hidden');
      expect(panelOf(item).hasAttribute('inert')).to.equal(false);
      await item.expand();
      expect(clipOf(item).hasAttribute('hidden')).to.equal(false);
      expect(panelOf(item).hasAttribute('inert')).to.equal(false);
      const collapsing = item.collapse();
      await item.updateComplete;
      expect(clipOf(item).hasAttribute('hidden')).to.equal(false);
      expect(panelOf(item).hasAttribute('inert')).to.equal(true);
      await collapsing;
      await item.updateComplete;
      expect(clipOf(item).getAttribute('hidden')).to.equal('until-found');
      expect(panelOf(item).hasAttribute('inert')).to.equal(false);
    });

    it('expands through the group request when the browser finds text inside', async () => {
      const { accordion, items } = await renderAccordion();
      const requests: string[] = [];
      accordion.addEventListener('lr-expand', (event) => requests.push(event.detail.item.id));
      clipOf(items[1]!).dispatchEvent(new Event('beforematch'));
      await waitUntil(() => items[1]!.expanded);
      expect(requests).to.deep.equal(['two']);
    });

    it('keeps a vetoed match collapsed and findable', async () => {
      const { accordion, items } = await renderAccordion();
      accordion.addEventListener('lr-expand', (event) => event.preventDefault());
      const clip = clipOf(items[0]!);
      clip.dispatchEvent(new Event('beforematch'));
      clip.removeAttribute('hidden');
      await new Promise<void>((resolve) => queueMicrotask(resolve));
      expect(items[0]!.expanded).to.equal(false);
      expect(clip.getAttribute('hidden')).to.equal('until-found');
    });
  });

  it('eases the trigger fill on hover and press like its siblings', async () => {
    const { items } = await renderAccordion();
    const style = getComputedStyle(buttonFor(items[0]!));
    expect(style.transitionProperty).to.contain('background-color');
    expect(Number.parseFloat(style.transitionDuration)).to.be.greaterThan(0);
  });
});

describe('accordion item lifecycle, motion and description hardening', () => {
  const closedState = (item: LyraAccordionItem): [string | null, boolean] => [
    item.shadowRoot!.querySelector('.panel-clip')!.getAttribute('hidden'),
    item.shadowRoot!.querySelector('[part~="panel"]')!.hasAttribute('inert'),
  ];

  it('drops expanded-panel and icon motion under reduced motion, custom show duration included', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="Motion" expanded
      style="--lr-accordion-item-show-duration: 400ms">Body</lr-accordion-item>`);
    const panel = item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    const icon = item.shadowRoot!.querySelector<HTMLElement>('[part~="icon"]')!;
    const durations = (element: HTMLElement): string[] => getComputedStyle(element).transitionDuration.split(', ');
    expect(durations(panel)).to.include('0.4s');
    await setReducedMotion('reduce');
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect([...durations(panel), ...durations(icon)].every((duration) => duration === '0s')).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('settles closed content as findable after a pre-render toggle or a detached collapse', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div></div>`);
    const early = document.createElement('lr-accordion-item') as LyraAccordionItem;
    early.label = 'Early';
    early.expanded = true;
    early.expanded = false;
    parent.append(early);
    await early.updateComplete;
    expect(closedState(early), 'toggled before the first render').to.deep.equal(['until-found', false]);

    const item = document.createElement('lr-accordion-item') as LyraAccordionItem;
    item.label = 'Detached';
    item.setAttribute('style', quickMotion);
    item.expanded = true;
    parent.append(item);
    await item.updateComplete;
    item.remove();
    await item.collapse();
    parent.append(item);
    await item.updateComplete;
    expect(closedState(item), 'collapsed while detached').to.deep.equal(['until-found', false]);
  });

  it('describes the trigger by an id that appears after render', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-accordion-item label="L" aria-describedby="late-accordion-note">B</lr-accordion-item></div>`);
    const item = wrapper.querySelector<LyraAccordionItem>('lr-accordion-item')!;
    await item.updateComplete;
    const note = document.createElement('p');
    note.id = 'late-accordion-note';
    note.textContent = 'Help';
    wrapper.append(note);
    await waitUntil(() => (buttonFor(item).ariaDescribedByElements ?? []).includes(note), 'the late id describes the trigger');
  });

  it('settles a transition while a consumer runs an infinite animation on a part', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <style>
        @keyframes accordion-test-pulse { to { opacity: 0.5; } }
        .pulsing::part(icon) { animation: accordion-test-pulse 1s linear infinite; }
      </style>
      <lr-accordion-item class="pulsing" label="Pulse" style=${quickMotion}>Body</lr-accordion-item>
    </div>`);
    const item = wrapper.querySelector<LyraAccordionItem>('lr-accordion-item')!;
    await item.updateComplete;
    const outcome = await Promise.race([
      item.expand().then(() => 'settled'),
      // wait-reason: a deadline that reports a hung expand instead of timing the file out.
      new Promise<string>((resolve) => setTimeout(() => resolve('hung'), 1500)),
    ]);
    expect(outcome).to.equal('settled');
    expect(item.expanded).to.equal(true);
  });

  it('falls back to the outlined surface for an unknown appearance', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="Surface" appearance="bogus"
      style="--lr-accordion-item-outlined-bg: rgb(1, 2, 3)">Body</lr-accordion-item>`);
    const base = item.shadowRoot!.querySelector<HTMLElement>('[part~="accordion-item"]')!;
    expect(getComputedStyle(base).backgroundColor).to.equal('rgb(1, 2, 3)');
    item.appearance = 'plain';
    await item.updateComplete;
    expect(getComputedStyle(base).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });
});
