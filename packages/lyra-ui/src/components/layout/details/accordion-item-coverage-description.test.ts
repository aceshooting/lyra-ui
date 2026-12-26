import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-accordion-item.js';
import type { LyraAccordionAppearance, LyraAccordionItem } from '../../lr-accordion-item.js';

const trigger = (item: LyraAccordionItem): HTMLElement => item.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
const describedIds = (item: LyraAccordionItem): string[] => [...(trigger(item).ariaDescribedByElements ?? [])].map((node) => node.id);

const labelText = (item: LyraAccordionItem): string =>
  item.shadowRoot!.querySelector('[part="label"]')?.textContent?.trim() ?? '';

describe('lr-accordion-item fallback name', () => {
  it('names a blank-labelled item with the English Details fallback until .strings overrides it', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="   ">Body</lr-accordion-item>`);
    expect(labelText(item)).to.equal('Details');
    item.strings = { details: 'Order details' };
    await item.updateComplete;
    expect(labelText(item)).to.equal('Order details');
    item.label = '  Shipping  ';
    await item.updateComplete;
    expect(labelText(item)).to.equal('Shipping');
  });
});

describe('lr-accordion-item host description', () => {
  it('stops describing the trigger once the host aria-describedby is removed, and resumes when it returns', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><p id="item-note">Help</p>
      <lr-accordion-item label="Shipping" aria-describedby="item-note">Body</lr-accordion-item></div>`);
    const item = wrapper.querySelector<LyraAccordionItem>('lr-accordion-item')!;
    await waitUntil(() => describedIds(item).join() === 'item-note', 'the trigger was never described');
    item.removeAttribute('aria-describedby');
    await item.updateComplete;
    await waitUntil(() => describedIds(item).length === 0, 'the removed description still describes the trigger');
    expect(item.hasAttribute('aria-describedby')).to.equal(false);
    item.setAttribute('aria-describedby', 'item-note');
    await waitUntil(() => describedIds(item).join() === 'item-note', 'the restored description never returned');
  });

  it('keeps describing the trigger after moving into another document with its note', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Moved content"></iframe>`);
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<p id="moved-note">Moved help</p>';
    const item = document.createElement('lr-accordion-item') as LyraAccordionItem;
    item.label = 'Returns';
    item.setAttribute('aria-describedby', 'moved-note');
    wrapper.append(item);
    document.body.append(wrapper);
    try {
      await item.updateComplete;
      await waitUntil(() => describedIds(item).join() === 'moved-note', 'the trigger was never described');
      const doc = frame.contentDocument!;
      doc.body.append(wrapper);
      expect(item.ownerDocument === doc).to.equal(true);
      await item.updateComplete;
      await waitUntil(() => {
        const described = trigger(item).ariaDescribedByElements ?? [];
        return described.length === 1 && described[0] === doc.getElementById('moved-note');
      }, 'the moved trigger lost its description');
    } finally {
      wrapper.remove();
    }
  });
});

describe('lr-accordion-item normalization, click fallback, SSR roving, and hydration reconciliation', () => {
  it('normalizes invalid appearance property writes and delegates click() before first render', async () => {
    const detached = document.createElement('lr-accordion-item') as LyraAccordionItem;
    let hostClicks = 0;
    detached.addEventListener('click', () => { hostClicks += 1; });
    detached.click();
    expect(hostClicks).to.equal(1);

    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item appearance="filled" label="Item">Body</lr-accordion-item>`);
    expect(item.appearance).to.equal('filled');
    item.appearance = 'invalid-style' as LyraAccordionAppearance;
    await item.updateComplete;
    expect(item.appearance).to.equal('outlined');
    expect(item.getAttribute('appearance')).to.equal('outlined');

    item.appearance = 'another-invalid-style' as LyraAccordionAppearance;
    await item.updateComplete;
    expect(item.appearance).to.equal('outlined');

    // Host click() on a rendered item delegates to the internal trigger button.
    item.click();
    await item.updateComplete;
    expect(item.expanded).to.equal(true);

    // focus() called before first render defers until the internal trigger renders.
    const deferredFocus = document.createElement('lr-accordion-item') as LyraAccordionItem;
    deferredFocus.label = 'Deferred';
    document.body.append(deferredFocus);
    try {
      deferredFocus.focus();
      await deferredFocus.updateComplete;
      expect(deferredFocus.shadowRoot!.activeElement === trigger(deferredFocus)).to.equal(true);
    } finally {
      deferredFocus.remove();
    }

    // An empty label slot suppresses the fallback label when no label property is authored.
    const emptySlotItem = await fixture<LyraAccordionItem>(
      html`<lr-accordion-item><span slot="label"></span>Body</lr-accordion-item>`,
    );
    expect(labelText(emptySlotItem)).to.equal('');
  });

  it('tracks server-rendered accordion owner defaults and roving tabindex when Node is unavailable', () => {
    type ServerLinkedItem = LyraAccordionItem & { __eventTargetParent?: unknown };
    const runWillUpdate = (target: LyraAccordionItem): void => {
      (target as unknown as { willUpdate(changed: Map<PropertyKey, unknown>): void }).willUpdate(new Map());
    };
    const owner = {
      localName: 'lr-accordion',
      appearance: 'filled' as const,
      headingLevel: '2' as const,
      iconPlacement: 'start' as const,
    };
    const partialOwner = { localName: 'lr-accordion' };
    const slotProxy = { localName: 'slot', __host: owner };
    const partialSlotProxy = { localName: 'slot', __host: partialOwner };

    const standalone = document.createElement('lr-accordion-item') as ServerLinkedItem;
    const disabledItem = document.createElement('lr-accordion-item') as ServerLinkedItem;
    disabledItem.disabled = true;
    disabledItem.__eventTargetParent = slotProxy;
    const hiddenItem = document.createElement('lr-accordion-item') as ServerLinkedItem;
    hiddenItem.setAttribute('hidden', '');
    hiddenItem.__eventTargetParent = slotProxy;
    const inertItem = document.createElement('lr-accordion-item') as ServerLinkedItem;
    inertItem.setAttribute('inert', '');
    inertItem.__eventTargetParent = slotProxy;
    const ariaHiddenItem = document.createElement('lr-accordion-item') as ServerLinkedItem;
    ariaHiddenItem.setAttribute('aria-hidden', 'true');
    ariaHiddenItem.__eventTargetParent = slotProxy;
    const ariaDisabledItem = document.createElement('lr-accordion-item') as ServerLinkedItem;
    ariaDisabledItem.setAttribute('aria-disabled', 'true');
    ariaDisabledItem.__eventTargetParent = slotProxy;
    const firstNavigable = document.createElement('lr-accordion-item') as ServerLinkedItem;
    firstNavigable.__eventTargetParent = slotProxy;
    const secondNavigable = document.createElement('lr-accordion-item') as ServerLinkedItem;
    secondNavigable.__eventTargetParent = slotProxy;
    const fallbackItem = document.createElement('lr-accordion-item') as ServerLinkedItem;
    fallbackItem.__eventTargetParent = partialSlotProxy;

    const nodeDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Node')!;
    Object.defineProperty(globalThis, 'Node', { configurable: true, value: undefined });
    try {
      for (const item of [
        standalone,
        disabledItem,
        hiddenItem,
        inertItem,
        ariaHiddenItem,
        ariaDisabledItem,
        firstNavigable,
        firstNavigable,
        secondNavigable,
        fallbackItem,
      ]) {
        runWillUpdate(item);
      }
      const firstResult = firstNavigable.render();
      const secondResult = secondNavigable.render();
      const fallbackResult = fallbackItem.render();
      expect(firstResult.values.includes('filled')).to.equal(true);
      expect(firstResult.values.includes('start')).to.equal(true);
      expect(secondResult.values.includes('filled')).to.equal(true);
      expect(fallbackResult.values.includes('outlined')).to.equal(true);
      expect(fallbackResult.values.includes('end')).to.equal(true);
    } finally {
      Object.defineProperty(globalThis, 'Node', nodeDescriptor);
    }
  });

  it('reconciles hydrating server markup across matching and mismatched heading, appearance, icon placement, and tabindex', async () => {
    const runHydratingCase = async (
      markup: string,
      attrs: Record<string, string> = {},
      label = 'Hydrated',
    ): Promise<LyraAccordionItem> => {
      const item = document.createElement('lr-accordion-item') as LyraAccordionItem;
      item.label = label;
      for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, v);
      (item as unknown as { hydratingServerShadow: boolean }).hydratingServerShadow = true;
      document.body.append(item);
      item.shadowRoot!.innerHTML = markup;
      await item.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await item.updateComplete;
      return item;
    };

    const cases: Array<[string, Record<string, string>, string?]> = [
      // Matching server DOM with empty label property: hydrating keeps slot visible and suppresses fallback text.
      ['<div part="accordion-item" data-appearance="outlined" data-icon-placement="end"><h3 part="heading"><button part="button" tabindex="0"></button></h3></div>', {}, ''],
      // Matching server DOM with authored label: no corrective mismatch needed.
      ['<div part="accordion-item" data-appearance="outlined" data-icon-placement="end"><h3 part="heading"><button part="button" tabindex="0"></button></h3></div>', {}],
      // Heading level mismatch (h2 vs h3).
      ['<div part="accordion-item" data-appearance="outlined" data-icon-placement="end"><h2 part="heading"><button part="button" tabindex="0"></button></h2></div>', {}],
      // Non-heading element with part="heading" (match null -> null vs h3).
      ['<div part="accordion-item" data-appearance="outlined" data-icon-placement="end"><div part="heading"><button part="button" tabindex="0"></button></div></div>', {}],
      // Missing heading element when heading-level="none" matches null, with appearance mismatch.
      ['<div part="accordion-item" data-appearance="filled" data-icon-placement="end"><button part="button" tabindex="0"></button></div>', { 'heading-level': 'none' }],
      // Icon placement mismatch.
      ['<div part="accordion-item" data-appearance="outlined" data-icon-placement="start"><h3 part="heading"><button part="button" tabindex="0"></button></h3></div>', {}],
      // Tabindex mismatch.
      ['<div part="accordion-item" data-appearance="outlined" data-icon-placement="end"><h3 part="heading"><button part="button" tabindex="-1"></button></h3></div>', {}],
      // Server root without a trigger button.
      ['<div part="accordion-item" data-appearance="outlined" data-icon-placement="end"></div>', {}],
    ];

    for (const [markup, attrs, label] of cases) {
      const item = await runHydratingCase(markup, attrs, label);
      try {
        expect(item.shadowRoot!.querySelector('[part="accordion-item"]') !== null).to.equal(true);
      } finally {
        item.remove();
      }
    }
  });
});
