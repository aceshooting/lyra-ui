import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import '../../lr-details.js';
import type { LyraAccordion } from '../../lr-accordion.js';
import type { LyraAccordionItem } from '../../lr-accordion-item.js';
import type { LyraDetails } from '../../lr-details.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';

const quickMotion = '--show-duration: 1ms; --hide-duration: 1ms;';

function buttonFor(item: LyraAccordionItem): HTMLButtonElement {
  return item.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;
}

function contentFor(item: LyraAccordionItem): HTMLElement {
  return item.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;
}

async function renderAccordion(
  attributes = '',
): Promise<{ accordion: LyraAccordion; items: LyraAccordionItem[] }> {
  const wrapper = await fixture(html`<div>
    <lr-accordion data-attributes=${attributes}>
      <lr-accordion-item id="one" label="One" style=${quickMotion}>First</lr-accordion-item>
      <lr-accordion-item id="two" label="Two" style=${quickMotion}>Second</lr-accordion-item>
      <lr-accordion-item id="three" label="Three" style=${quickMotion}>Third</lr-accordion-item>
    </lr-accordion>
  </div>`);
  const accordion = wrapper.querySelector('lr-accordion') as LyraAccordion;
  if (attributes) {
    for (const [name, value] of Array.from(attributes.matchAll(/([\w-]+)(?:="([^"]*)")?/g)).map(
      (match): [string, string] => [match[1]!, match[2] ?? ''],
    )) {
      accordion.setAttribute(name, value);
    }
    await accordion.updateComplete;
  }
  const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
  await Promise.all(items.map((item) => item.updateComplete));
  return { accordion, items };
}

describe('<lr-accordion>', () => {
  it('inherits independent group/item appearance and item pointer-state paint', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="
        --lr-accordion-outlined-bg: rgb(1, 2, 3);
        --lr-accordion-outlined-border-color: rgb(4, 5, 6);
        --lr-accordion-filled-bg: rgb(7, 8, 9);
        --lr-accordion-filled-border-color: rgb(10, 11, 12);
        --lr-accordion-filled-outlined-bg: rgb(13, 14, 15);
        --lr-accordion-filled-outlined-border-color: rgb(16, 17, 18);
        --lr-accordion-item-outlined-bg: rgb(19, 20, 21);
        --lr-accordion-item-filled-bg: rgb(22, 23, 24);
        --lr-accordion-item-filled-outlined-bg: rgb(25, 26, 27);
        --lr-accordion-item-button-hover-bg: rgb(28, 29, 30);
        --lr-accordion-item-button-active-bg: rgb(31, 32, 33);
      ">
        <lr-accordion appearance="outlined"><lr-accordion-item label="Outlined">A</lr-accordion-item></lr-accordion>
        <lr-accordion appearance="filled"><lr-accordion-item label="Filled">B</lr-accordion-item></lr-accordion>
        <lr-accordion appearance="filled-outlined"><lr-accordion-item label="Filled outlined">C</lr-accordion-item></lr-accordion>
      </div>
    `);
    const accordions = [...wrapper.querySelectorAll('lr-accordion')] as LyraAccordion[];
    const items = [...wrapper.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    await Promise.all([...accordions, ...items].map((element) => element.updateComplete));
    const bases = accordions.map((accordion) =>
      accordion.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!,
    );
    const itemBases = items.map((item) =>
      item.shadowRoot!.querySelector<HTMLElement>('[part~="accordion-item"]')!,
    );

    expect(getComputedStyle(bases[0]!).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(bases[0]!).borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(bases[1]!).backgroundColor).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(bases[1]!).borderTopColor).to.equal('rgb(10, 11, 12)');
    expect(getComputedStyle(bases[2]!).backgroundColor).to.equal('rgb(13, 14, 15)');
    expect(getComputedStyle(bases[2]!).borderTopColor).to.equal('rgb(16, 17, 18)');
    expect(getComputedStyle(itemBases[0]!).backgroundColor).to.equal('rgb(19, 20, 21)');
    expect(getComputedStyle(itemBases[1]!).backgroundColor).to.equal('rgb(22, 23, 24)');
    expect(getComputedStyle(itemBases[2]!).backgroundColor).to.equal('rgb(25, 26, 27)');

    const button = buttonFor(items[0]!);
    try {
      await hoverUntilMatched(button, 'the accordion-item trigger never reported :hover');
      await waitUntil(
        () => getComputedStyle(button).backgroundColor === 'rgb(28, 29, 30)',
        'button background color never reached its hover value',
      );
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(31, 32, 33)', 'button background color never reached rgb(31, 32, 33)');
    } finally {
      await resetMouse();
    }
  });

  it('defaults to the Web Awesome-compatible multiple mode and propagates presentation', async () => {
    const { accordion, items } = await renderAccordion();

    expect(accordion.mode).to.equal('multiple');
    expect(accordion.getAttribute('mode')).to.equal('multiple');
    expect(accordion.iconPlacement).to.equal('end');
    expect(accordion.headingLevel).to.equal('3');
    expect(accordion.appearance).to.equal('outlined');

    accordion.iconPlacement = 'start';
    accordion.headingLevel = '2';
    accordion.appearance = 'filled';
    await accordion.updateComplete;
    await Promise.all(items.map((item) => item.updateComplete));

    // Group presentation is an owner context, not a destructive write to the child's authored
    // public state. This lets remove/reparent restore the item exactly.
    expect(items.map((item) => item.iconPlacement)).to.deep.equal(['end', 'end', 'end']);
    expect(items.map((item) => item.headingLevel)).to.deep.equal(['3', '3', '3']);
    expect(items.map((item) => item.appearance)).to.deep.equal(['outlined', 'outlined', 'outlined']);
    expect(items.map((item) =>
      item.shadowRoot!.querySelector('[part~="accordion-item"]')?.getAttribute('data-icon-placement'),
    )).to.deep.equal(['start', 'start', 'start']);
    expect(items.map((item) =>
      item.shadowRoot!.querySelector('[part~="accordion-item"]')?.getAttribute('data-appearance'),
    )).to.deep.equal(['filled', 'filled', 'filled']);
    expect(items.map((item) => item.shadowRoot!.querySelector('h2')?.localName)).to.deep.equal([
      'h2',
      'h2',
      'h2',
    ]);

    accordion.headingLevel = 'outside-range';
    await accordion.updateComplete;
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.map((item) => item.shadowRoot!.querySelector('h3')?.localName)).to.deep.equal([
      'h3',
      'h3',
      'h3',
    ]);
  });

  it('uses mode as the sole expansion-policy authority', async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    let accordion: LyraAccordion;
    try {
      accordion = (await fixture(html`<lr-accordion mode="single" multiple="false">
        <lr-accordion-item label="One">One</lr-accordion-item>
      </lr-accordion>`)) as LyraAccordion;
    } finally {
      console.warn = originalWarn;
    }
    await accordion.updateComplete;
    expect(accordion.mode).to.equal('single');
    expect('multiple' in accordion).to.equal(false);
    expect(accordion.getAttribute('multiple')).to.equal('false');

    accordion.mode = 'single-collapsible';
    await accordion.updateComplete;
    expect(accordion.mode).to.equal('single-collapsible');
    expect(accordion.getAttribute('mode')).to.equal('single-collapsible');
  });

  it('allows multiple expanded items in the default mode', async () => {
    const { accordion, items } = await renderAccordion();
    const firstAfter = oneEvent(accordion, 'lr-after-expand');
    buttonFor(items[0]!).click();
    await firstAfter;
    const secondAfter = oneEvent(accordion, 'lr-after-expand');
    buttonFor(items[1]!).click();
    await secondAfter;

    expect(items.map((item) => item.expanded)).to.deep.equal([true, true, false]);
  });

  it('enforces single and single-collapsible interaction semantics', async () => {
    const single = (await fixture(html`<lr-accordion mode="single">
      <lr-accordion-item id="single-one" label="One" expanded style=${quickMotion}>One</lr-accordion-item>
      <lr-accordion-item id="single-two" label="Two" style=${quickMotion}>Two</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const singleItems = [...single.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    buttonFor(singleItems[0]!).click();
    await singleItems[0]!.updateComplete;
    expect(singleItems[0]!.expanded).to.be.true;

    const expanded = oneEvent(single, 'lr-after-expand');
    buttonFor(singleItems[1]!).click();
    await expanded;
    expect(singleItems.map((item) => item.expanded)).to.deep.equal([false, true]);

    const collapsible = (await fixture(html`<lr-accordion mode="single-collapsible">
      <lr-accordion-item label="One" expanded style=${quickMotion}>One</lr-accordion-item>
      <lr-accordion-item label="Two" style=${quickMotion}>Two</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const collapsibleItem = collapsible.querySelector('lr-accordion-item') as LyraAccordionItem;
    const collapsed = oneEvent(collapsible, 'lr-after-collapse');
    buttonFor(collapsibleItem).click();
    await collapsed;
    expect(collapsibleItem.expanded).to.be.false;
  });

  it('runs and honors collapse lifecycle events before replacing the expanded single item', async () => {
    const accordion = (await fixture(html`<lr-accordion mode="single">
      <lr-accordion-item id="locked" label="Locked" expanded style=${quickMotion}>Locked</lr-accordion-item>
      <lr-accordion-item id="next" label="Next" style=${quickMotion}>Next</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    const lifecycle: string[] = [];
    accordion.addEventListener('lr-expand', (event) => lifecycle.push(`${event.type}:${event.detail.item.id}`));
    accordion.addEventListener('lr-collapse', (event) => {
      lifecycle.push(`${event.type}:${event.detail.item.id}`);
      if (event.detail.item.id === 'locked') event.preventDefault();
    });
    accordion.addEventListener('lr-after-expand', (event) =>
      lifecycle.push(`${event.type}:${event.detail.item.id}`),
    );

    buttonFor(items[1]!).click();
    await Promise.all(items.map((item) => item.updateComplete));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(items.map((item) => item.expanded)).to.deep.equal([true, false]);
    expect(lifecycle).to.deep.equal(['lr-expand:next', 'lr-collapse:locked']);
  });

  it('emits matching group lifecycle events for item and group methods', async () => {
    const accordion = (await fixture(html`<lr-accordion>
      <lr-accordion-item id="method-item" label="Method item" style=${quickMotion}>Content</lr-accordion-item>
      <lr-accordion-item id="disabled-open" label="Disabled open" disabled expanded style=${quickMotion}>
        Content
      </lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];

    const itemExpanded = oneEvent(accordion, 'lr-after-expand');
    items[0]!.expand();
    const expandEvent = (await itemExpanded) as CustomEvent<{ item: LyraAccordionItem }>;
    expect(expandEvent.detail.item.id).to.equal('method-item');
    expect(expandEvent.detail.item === items[0]).to.equal(true);
    expect(Object.isFrozen(expandEvent.detail)).to.equal(true);

    const collapsedIds: string[] = [];
    accordion.addEventListener('lr-after-collapse', (event) => collapsedIds.push(event.detail.item.id));
    accordion.collapseAll();
    await new Promise<void>((resolve) => {
      const done = (): void => {
        if (collapsedIds.length === 2) resolve();
      };
      accordion.addEventListener('lr-after-collapse', done);
    });

    expect(items.map((item) => item.expanded)).to.deep.equal([false, false]);
    expect(collapsedIds.sort()).to.deep.equal(['disabled-open', 'method-item']);
  });

  it('keeps Details lifecycle events off the narrowed accordion-item surface', async () => {
    const { accordion, items } = await renderAccordion();
    const ancestor = accordion.parentElement!;
    const leaked: string[] = [];
    for (const type of ['lr-show', 'lr-hide', 'lr-after-show', 'lr-after-hide']) {
      ancestor.addEventListener(type, () => leaked.push(type));
    }
    const wrapperLifecycle: string[] = [];
    for (const type of ['lr-expand', 'lr-after-expand', 'lr-collapse', 'lr-after-collapse']) {
      accordion.addEventListener(type, () => wrapperLifecycle.push(type));
    }

    const afterExpand = oneEvent(accordion, 'lr-after-expand');
    buttonFor(items[0]!).click();
    await afterExpand;

    const afterCollapse = oneEvent(accordion, 'lr-after-collapse');
    buttonFor(items[0]!).click();
    await afterCollapse;

    expect(leaked).to.deep.equal([]);
    expect(wrapperLifecycle).to.deep.equal([
      'lr-expand',
      'lr-after-expand',
      'lr-collapse',
      'lr-after-collapse',
    ]);
  });

  it('reconciles excess initially expanded items when entering a single mode', async () => {
    const accordion = (await fixture(html`<lr-accordion mode="single-collapsible">
      <lr-accordion-item label="One" expanded>One</lr-accordion-item>
      <lr-accordion-item label="Two" expanded>Two</lr-accordion-item>
      <lr-accordion-item label="Three" expanded>Three</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.map((item) => item.expanded)).to.deep.equal([true, false, false]);
  });

  it('emits cancelable before events and non-cancelable after events with the direct item', async () => {
    const { accordion, items } = await renderAccordion();
    const order: string[] = [];
    accordion.addEventListener('lr-expand', (event) => {
      order.push(event.type);
      expect(event.cancelable).to.be.true;
      expect(event.detail.item.id).to.equal('one');
    });
    accordion.addEventListener('lr-after-expand', (event) => {
      order.push(event.type);
      expect(event.cancelable).to.be.false;
      expect(event.detail.item.id).to.equal('one');
    });

    const after = oneEvent(accordion, 'lr-after-expand');
    buttonFor(items[0]!).click();
    await after;
    expect(order).to.deep.equal(['lr-expand', 'lr-after-expand']);

    accordion.addEventListener('lr-collapse', (event) => event.preventDefault(), { once: true });
    buttonFor(items[0]!).click();
    await items[0]!.updateComplete;
    expect(items[0]!.expanded).to.be.true;
  });

  it('does not emit an after event when the matching before event is vetoed', async () => {
    const { accordion, items } = await renderAccordion();
    let afterCount = 0;
    accordion.addEventListener('lr-expand', (event) => event.preventDefault());
    accordion.addEventListener('lr-after-expand', () => afterCount++);

    buttonFor(items[0]!).click();
    await items[0]!.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(items[0]!.expanded).to.be.false;
    expect(afterCount).to.equal(0);
  });

  describe('lr-toggle-request (unified veto event, additive alongside lr-expand/lr-collapse)', () => {
    it('fires lr-toggle-request(collapsed: false) alongside lr-expand on expand, each exactly once', async () => {
      const { accordion, items } = await renderAccordion();
      let expandCount = 0;
      let toggleCount = 0;
      let toggleDetail: { collapsed: boolean; item: LyraAccordionItem } | undefined;
      accordion.addEventListener('lr-expand', () => expandCount++);
      accordion.addEventListener('lr-toggle-request', (event) => {
        toggleCount++;
        toggleDetail = (event as CustomEvent<{ collapsed: boolean; item: LyraAccordionItem }>).detail;
      });

      const after = oneEvent(accordion, 'lr-after-expand');
      buttonFor(items[0]!).click();
      await after;

      expect(expandCount).to.equal(1);
      expect(toggleCount).to.equal(1);
      expect(toggleDetail?.collapsed).to.equal(false);
      expect(toggleDetail?.item.id).to.equal('one');
    });

    it('fires lr-toggle-request(collapsed: true) alongside lr-collapse on collapse, each exactly once', async () => {
      const collapsible = (await fixture(html`<lr-accordion mode="single-collapsible">
        <lr-accordion-item label="One" expanded style=${quickMotion}>One</lr-accordion-item>
      </lr-accordion>`)) as LyraAccordion;
      const item = collapsible.querySelector('lr-accordion-item') as LyraAccordionItem;
      let collapseCount = 0;
      let toggleCount = 0;
      let toggleDetail: { collapsed: boolean; item: LyraAccordionItem } | undefined;
      collapsible.addEventListener('lr-collapse', () => collapseCount++);
      collapsible.addEventListener('lr-toggle-request', (event) => {
        toggleCount++;
        toggleDetail = (event as CustomEvent<{ collapsed: boolean; item: LyraAccordionItem }>).detail;
      });

      const after = oneEvent(collapsible, 'lr-after-collapse');
      buttonFor(item).click();
      await after;

      expect(collapseCount).to.equal(1);
      expect(toggleCount).to.equal(1);
      expect(toggleDetail?.collapsed).to.equal(true);
      // Compared as a boolean identity projection, never as the node itself: a chai failure that
      // carries a live DOM node as `actual`/`expected` hangs the whole file on structuredClone.
      expect(toggleDetail?.item === item).to.equal(true);
    });

    it('vetoes the toggle when only lr-toggle-request calls preventDefault (lr-expand does not)', async () => {
      const { accordion, items } = await renderAccordion();
      let expandCount = 0;
      accordion.addEventListener('lr-expand', () => expandCount++);
      accordion.addEventListener('lr-toggle-request', (event) => event.preventDefault());

      buttonFor(items[0]!).click();
      await items[0]!.updateComplete;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      expect(items[0]!.expanded, 'a veto via lr-toggle-request alone must still stop the expand').to.be.false;
      expect(expandCount, 'lr-expand still fires even though it did not itself veto').to.equal(1);
    });

    it('vetoes the toggle when only lr-expand calls preventDefault (lr-toggle-request does not)', async () => {
      const { accordion, items } = await renderAccordion();
      let toggleCount = 0;
      accordion.addEventListener('lr-expand', (event) => event.preventDefault());
      accordion.addEventListener('lr-toggle-request', () => toggleCount++);

      buttonFor(items[0]!).click();
      await items[0]!.updateComplete;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      expect(items[0]!.expanded, 'a veto via lr-expand alone must still stop the expand').to.be.false;
      expect(toggleCount, 'lr-toggle-request still fires even though it did not itself veto').to.equal(1);
    });

    it('expands normally when neither lr-expand nor lr-toggle-request is defaulted (regression)', async () => {
      const { accordion, items } = await renderAccordion();
      accordion.addEventListener('lr-expand', () => {});
      accordion.addEventListener('lr-toggle-request', () => {});

      const after = oneEvent(accordion, 'lr-after-expand');
      buttonFor(items[0]!).click();
      await after;

      expect(items[0]!.expanded).to.be.true;
    });

    it('also fires for a sibling auto-collapsed by single-mode policy', async () => {
      const accordion = (await fixture(html`<lr-accordion mode="single">
        <lr-accordion-item id="locked" label="Locked" expanded style=${quickMotion}>Locked</lr-accordion-item>
        <lr-accordion-item id="next" label="Next" style=${quickMotion}>Next</lr-accordion-item>
      </lr-accordion>`)) as LyraAccordion;
      const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
      const toggleIds: string[] = [];
      accordion.addEventListener('lr-toggle-request', (event) => {
        const detail = (event as CustomEvent<{ collapsed: boolean; item: LyraAccordionItem }>).detail;
        toggleIds.push(`${detail.item.id}:${detail.collapsed}`);
      });

      const after = oneEvent(accordion, 'lr-after-collapse');
      buttonFor(items[1]!).click();
      await after;

      expect(toggleIds).to.deep.equal(['next:false', 'locked:true']);
    });
  });

  it('coalesces same-tick item disabled notifications on multiple owned items into one roving-focus reconciliation', async () => {
    const wrapper = await fixture(html`<div>
      <lr-accordion>
        <lr-accordion-item id="one" label="One" style=${quickMotion}>First</lr-accordion-item>
        <lr-accordion-item id="two" label="Two" style=${quickMotion}>Second</lr-accordion-item>
        <lr-accordion-item id="three" label="Three" style=${quickMotion}>Third</lr-accordion-item>
        <lr-accordion-item id="four" label="Four" style=${quickMotion}>Fourth</lr-accordion-item>
        <lr-accordion-item id="five" label="Five" style=${quickMotion}>Fifth</lr-accordion-item>
        <lr-accordion-item id="six" label="Six" style=${quickMotion}>Sixth</lr-accordion-item>
      </lr-accordion>
    </div>`);
    const accordion = wrapper.querySelector('lr-accordion') as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    await Promise.all(items.map((item) => item.updateComplete));

    let writes = 0;
    for (const item of items) {
      const descriptor = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(item) as object,
        'isTabbable',
      )!;
      Object.defineProperty(item, 'isTabbable', {
        configurable: true,
        get(): boolean {
          return descriptor.get!.call(item) as boolean;
        },
        set(value: boolean) {
          writes++;
          descriptor.set!.call(item, value);
        },
      });
    }

    for (const item of items) item.disabled = true;
    await Promise.all(items.map((item) => item.updateComplete));
    await accordion.updateComplete;
    // Flush a macrotask boundary so any coalesced microtask work has definitely settled.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    // Every #syncRovingTabIndex() pass writes `isTabbable` on every panel. An unfixed listener
    // queues one non-deduplicated reconciliation microtask per item, so N same-tick changes cost
    // N passes x N panels = O(N^2) writes; a single coalesced pass costs only O(N).
    expect(writes).to.be.lessThan(items.length * items.length);
  });

  it('expands and collapses direct enabled children through group methods', async () => {
    const { accordion, items } = await renderAccordion();
    items[1]!.disabled = true;
    await items[1]!.updateComplete;

    accordion.expandAll();
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.map((item) => item.expanded)).to.deep.equal([true, false, true]);

    accordion.collapseAll();
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.map((item) => item.expanded)).to.deep.equal([false, false, false]);

    accordion.mode = 'single';
    accordion.expandAll();
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.some((item) => item.expanded)).to.be.false;
  });

  // 9.0.0 removed direct <lr-details> panel support. An accordion coordinates
  // <lr-accordion-item> children only; a slotted <lr-details> is now ordinary content that owns its
  // own disclosure lifecycle, and the group neither enforces its single-panel invariant over it nor
  // translates its Details events into group events.
  it('no longer coordinates direct lr-details children', async () => {
    const accordion = (await fixture(html`<lr-accordion mode="single-collapsible">
      <lr-details id="legacy-one" summary="One" open>One</lr-details>
      <lr-details id="legacy-two" summary="Two">Two</lr-details>
    </lr-accordion>`)) as LyraAccordion;
    const details = [...accordion.querySelectorAll('lr-details')] as LyraDetails[];
    let groupEvents = 0;
    for (const name of ['lr-expand', 'lr-after-expand', 'lr-collapse', 'lr-after-collapse']) {
      accordion.addEventListener(name, () => {
        groupEvents += 1;
      });
    }

    await details[1]!.show();
    await Promise.all(details.map((item) => item.updateComplete));
    expect(details.map((item) => item.open)).to.deep.equal([true, true]);
    expect(groupEvents).to.equal(0);

    accordion.collapseAll();
    await Promise.all(details.map((item) => item.updateComplete));
    expect(details.map((item) => item.open)).to.deep.equal([true, true]);
  });

  // The v9 migration for the removal above is explicit across both tag and member vocabulary.
  it('coordinates the migrated lr-accordion-item markup with the full group lifecycle', async () => {
    const accordion = (await fixture(html`<lr-accordion mode="single-collapsible">
      <lr-accordion-item id="migrated-one" label="One" expanded style=${quickMotion}>One</lr-accordion-item>
      <lr-accordion-item id="migrated-two" label="Two" style=${quickMotion}>Two</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    const afterExpand = oneEvent(accordion, 'lr-after-expand');
    void items[1]!.expand();
    const event = (await afterExpand) as CustomEvent<{ item: HTMLElement }>;

    expect(event.detail.item.id).to.equal('migrated-two');
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.map((item) => item.expanded)).to.deep.equal([false, true]);
  });

  it('uses one roving tab stop, skips disabled items, and supports Home/End', async () => {
    const { items } = await renderAccordion();
    items[1]!.disabled = true;
    await items[1]!.updateComplete;
    buttonFor(items[0]!).focus();
    buttonFor(items[0]!).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }),
    );
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('three');

    buttonFor(items[2]!).dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('one');

    buttonFor(items[0]!).dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('three');
    expect(buttonFor(items[1]!).tabIndex).to.equal(-1);
  });

  it('leaves composite keys from controls inside an expanded panel to that control', async () => {
    const accordion = (await fixture(html`<lr-accordion>
      <lr-accordion-item id="panel-owner" label="Owner" expanded>
        <input id="panel-editor" aria-label="Panel editor" />
      </lr-accordion-item>
      <lr-accordion-item id="panel-next" label="Next">Next</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const input = accordion.querySelector<HTMLInputElement>('#panel-editor')!;
    const next = accordion.querySelector<LyraAccordionItem>('#panel-next')!;
    await Promise.all([
      accordion.updateComplete,
      ...[...accordion.querySelectorAll('lr-accordion-item')].map((item) => item.updateComplete),
    ]);
    input.focus();

    for (const key of ['ArrowDown', 'ArrowRight', 'Home', 'End']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented, `${key} should retain native editor behavior`).to.be.false;
      expect(accordion.ownerDocument.activeElement?.id).to.equal('panel-editor');
      expect(buttonFor(next).tabIndex).to.equal(-1);
    }
  });

  it('runs lifecycle events for live policy closes and rejects a vetoed mode change', async () => {
    const accordion = (await fixture(html`<lr-accordion mode="multiple">
      <lr-accordion-item id="policy-first" label="First" expanded style=${quickMotion}>First</lr-accordion-item>
      <lr-accordion-item id="policy-second" label="Second" expanded style=${quickMotion}>Second</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const second = accordion.querySelector<LyraAccordionItem>('#policy-second')!;
    await Promise.all([accordion.updateComplete, second.updateComplete]);
    const order: string[] = [];
    accordion.addEventListener('lr-collapse', (event) => order.push(`${event.type}:${event.detail.item.id}`));
    accordion.addEventListener('lr-after-collapse', (event) => order.push(`${event.type}:${event.detail.item.id}`));

    const settled = oneEvent(accordion, 'lr-after-collapse');
    accordion.mode = 'single';
    await settled;
    expect(second.expanded).to.be.false;
    expect(order).to.deep.equal([
      'lr-collapse:policy-second',
      'lr-after-collapse:policy-second',
    ]);

    accordion.mode = 'multiple';
    await accordion.updateComplete;
    await second.expand();
    accordion.addEventListener('lr-collapse', (event) => event.preventDefault(), { once: true });
    accordion.mode = 'single';
    await accordion.updateComplete;
    expect(accordion.mode).to.equal('multiple');
    expect(accordion.getAttribute('mode')).to.equal('multiple');
    expect(second.expanded).to.be.true;
  });

  it('keeps item-authored presentation intact across live writes, removal, and reparenting', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-accordion id="presentation-a" appearance="filled" heading-level="2" icon-placement="start">
        <lr-accordion-item
          id="presentation-item"
          appearance="outlined"
          heading-level="4"
          icon-placement="end"
          label="Presentation"
        >Content</lr-accordion-item>
      </lr-accordion>
      <lr-accordion id="presentation-b" appearance="filled-outlined" heading-level="5"></lr-accordion>
    </div>`);
    const first = wrapper.querySelector<LyraAccordion>('#presentation-a')!;
    const second = wrapper.querySelector<LyraAccordion>('#presentation-b')!;
    const item = wrapper.querySelector<LyraAccordionItem>('#presentation-item')!;
    const base = () => item.shadowRoot!.querySelector<HTMLElement>('[part~="accordion-item"]')!;
    await Promise.all([first.updateComplete, second.updateComplete, item.updateComplete]);
    expect([item.appearance, item.headingLevel, item.iconPlacement]).to.deep.equal([
      'outlined', '4', 'end',
    ]);
    expect(base().dataset['appearance']).to.equal('filled');
    expect(item.shadowRoot!.querySelector('h2')).to.exist;

    item.appearance = 'plain';
    item.headingLevel = '6';
    item.iconPlacement = 'start';
    await item.updateComplete;
    expect(base().dataset['appearance']).to.equal('filled');
    expect(item.shadowRoot!.querySelector('h2')).to.exist;

    item.remove();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await item.updateComplete;
    expect(base().dataset['appearance']).to.equal('plain');
    expect(item.shadowRoot!.querySelector('h6')).to.exist;

    second.append(item);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await item.updateComplete;
    expect(base().dataset['appearance']).to.equal('filled-outlined');
    expect(item.shadowRoot!.querySelector('h5')).to.exist;
    expect([item.appearance, item.headingLevel, item.iconPlacement]).to.deep.equal([
      'plain', '6', 'start',
    ]);
  });

  it('skips inert direct items while assigning and moving the roving stop', async () => {
    const accordion = (await fixture(html`<lr-accordion>
      <lr-accordion-item id="inert-one" label="One" inert>One</lr-accordion-item>
      <lr-accordion-item id="inert-two" label="Two">Two</lr-accordion-item>
      <lr-accordion-item id="inert-three" label="Three" inert>Three</lr-accordion-item>
      <lr-accordion-item id="inert-four" label="Four">Four</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    await Promise.all(items.map((item) => item.updateComplete));

    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, 0, -1, -1]);

    buttonFor(items[1]!).focus();
    buttonFor(items[1]!).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }),
    );
    await Promise.all(items.map((item) => item.updateComplete));

    expect((document.activeElement as HTMLElement | null)?.id).to.equal('inert-four');
    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1, -1, 0]);
  });

  it('skips hidden and aria-hidden direct items while moving the roving stop', async () => {
    const accordion = (await fixture(html`<lr-accordion>
      <lr-accordion-item id="available-one" label="One">One</lr-accordion-item>
      <lr-accordion-item id="hidden-two" label="Two" hidden>Two</lr-accordion-item>
      <lr-accordion-item id="aria-hidden-three" label="Three" aria-hidden="true">Three</lr-accordion-item>
      <lr-accordion-item id="available-four" label="Four">Four</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    await Promise.all(items.map((item) => item.updateComplete));

    buttonFor(items[0]!).focus();
    buttonFor(items[0]!).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }),
    );
    await Promise.all(items.map((item) => item.updateComplete));

    expect((document.activeElement as HTMLElement | null)?.id).to.equal('available-four');
    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1, -1, 0]);
  });

  it('rehomes focus after a focused direct item becomes inert', async () => {
    const { items } = await renderAccordion();
    buttonFor(items[1]!).focus();
    items[1]!.inert = true;
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(items.map((item) => item.updateComplete));

    expect((document.activeElement as HTMLElement | null)?.id).to.equal('three');
    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1, 0]);

    buttonFor(items[2]!).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }),
    );
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('one');
  });

  it('rehomes focus after a focused direct item becomes disabled', async () => {
    const { items } = await renderAccordion();
    buttonFor(items[1]!).focus();
    items[1]!.disabled = true;
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(items.map((item) => item.updateComplete));

    expect((document.activeElement as HTMLElement | null)?.id).to.equal('three');
    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1, 0]);
  });

  it('does not reclaim foreign focus while a previous roving item becomes unavailable', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-accordion>
        <lr-accordion-item id="external-one" label="One">One</lr-accordion-item>
        <lr-accordion-item id="external-two" label="Two">Two</lr-accordion-item>
        <lr-accordion-item id="external-three" label="Three">Three</lr-accordion-item>
      </lr-accordion>
      <button id="accordion-external-focus">Outside</button>
    </div>`);
    const accordion = wrapper.querySelector('lr-accordion') as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    const outside = wrapper.querySelector<HTMLButtonElement>('#accordion-external-focus')!;
    await Promise.all(items.map((item) => item.updateComplete));

    buttonFor(items[1]!).focus();
    outside.focus();
    items[1]!.inert = true;
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(items.map((item) => item.updateComplete));

    expect((document.activeElement as HTMLElement | null)?.id).to.equal('accordion-external-focus');
    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1, 0]);
  });

  it('does not reclaim focus from interactive content in an unavailable direct item', async () => {
    const accordion = (await fixture(html`<lr-accordion>
      <lr-accordion-item id="content-one" label="One" expanded>
        <button id="accordion-content-focus">Nested control</button>
      </lr-accordion-item>
      <lr-accordion-item id="content-two" label="Two">Two</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    const nested = accordion.querySelector<HTMLButtonElement>('#accordion-content-focus')!;
    await Promise.all(items.map((item) => item.updateComplete));

    nested.focus();
    items[0]!.disabled = true;
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(items.map((item) => item.updateComplete));

    expect((document.activeElement as HTMLElement | null)?.id).to.equal('accordion-content-focus');
    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, 0]);
  });

  it('removes roving stops under a composed inert ancestor and restores the prior stop', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div id="accordion-inert-ancestor"><div id="accordion-shadow-host"></div></div>`);
    const host = wrapper.querySelector<HTMLElement>('#accordion-shadow-host')!;
    const shadow = host.attachShadow({ mode: 'open' });
    const accordion = document.createElement('lr-accordion') as LyraAccordion;
    const items = ['one', 'two', 'three'].map((name) => {
      const item = document.createElement('lr-accordion-item') as LyraAccordionItem;
      item.id = `ancestor-${name}`;
      item.label = name;
      item.isTabbable = name === 'one';
      item.textContent = name;
      return item;
    });
    accordion.append(...items);
    shadow.append(accordion);
    await accordion.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(items.map((item) => item.updateComplete));

    buttonFor(items[1]!).focus();
    wrapper.inert = true;
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(items.map((item) => item.updateComplete));

    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1, -1]);

    wrapper.inert = false;
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(items.map((item) => item.updateComplete));

    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, 0, -1]);
  });

  it('rearms availability observation after document adoption', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-accordion>
        <lr-accordion-item label="One">One</lr-accordion-item>
        <lr-accordion-item label="Two">Two</lr-accordion-item>
      </lr-accordion>
    </div>`);
    const accordion = wrapper.querySelector('lr-accordion') as LyraAccordion;
    const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const foreignDocument = iframe.contentDocument!;
      const foreignAncestor = foreignDocument.createElement('div');
      foreignDocument.body.append(foreignAncestor);
      foreignAncestor.append(accordion);
      await new Promise<void>((resolve) => setTimeout(resolve));
      await Promise.all(items.map((item) => item.updateComplete));

      foreignAncestor.inert = true;
      await new Promise<void>((resolve) => setTimeout(resolve));
      await Promise.all(items.map((item) => item.updateComplete));
      expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1]);

      foreignAncestor.inert = false;
      await new Promise<void>((resolve) => setTimeout(resolve));
      await Promise.all(items.map((item) => item.updateComplete));
      expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([0, -1]);

      wrapper.append(accordion);
      await new Promise<void>((resolve) => setTimeout(resolve));
      wrapper.inert = true;
      await new Promise<void>((resolve) => setTimeout(resolve));
      await Promise.all(items.map((item) => item.updateComplete));
      expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1]);
    } finally {
      wrapper.inert = false;
      if (accordion.ownerDocument !== document) wrapper.append(accordion);
      iframe.remove();
    }
  });

  it('swaps horizontal previous/next keys in RTL', async () => {
    const wrapper = await fixture(html`<div dir="rtl">
      <lr-accordion>
        <lr-accordion-item id="rtl-one" label="One">One</lr-accordion-item>
        <lr-accordion-item id="rtl-two" label="Two">Two</lr-accordion-item>
        <lr-accordion-item id="rtl-three" label="Three">Three</lr-accordion-item>
      </lr-accordion>
    </div>`);
    const items = [...wrapper.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    buttonFor(items[1]!).focus();
    buttonFor(items[1]!).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }),
    );
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('rtl-one');

    buttonFor(items[0]!).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }),
    );
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('rtl-two');
  });

  it('keeps keyboard movement and lifecycle ownership inside nested accordions', async () => {
    const outer = (await fixture(html`<lr-accordion mode="single">
      <lr-accordion-item id="outer-one" label="Outer one" expanded>
        <lr-accordion>
          <lr-accordion-item id="inner-one" label="Inner one">Inner one</lr-accordion-item>
          <lr-accordion-item id="inner-two" label="Inner two">Inner two</lr-accordion-item>
        </lr-accordion>
      </lr-accordion-item>
      <lr-accordion-item id="outer-two" label="Outer two">Outer two</lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const innerOne = outer.querySelector('#inner-one') as LyraAccordionItem;
    const innerTwo = outer.querySelector('#inner-two') as LyraAccordionItem;
    const outerOne = outer.querySelector('#outer-one') as LyraAccordionItem;
    const outerTwo = outer.querySelector('#outer-two') as LyraAccordionItem;
    const innerAccordion = innerOne.closest('lr-accordion') as LyraAccordion;
    await Promise.all([outer, outerOne, outerTwo, innerAccordion, innerOne, innerTwo].map(
      (element) => element.updateComplete,
    ));
    await new Promise<void>((resolve) => setTimeout(resolve));
    let outerOwnExpands = 0;
    outer.addEventListener('lr-expand', (event) => {
      if (event.target === outer) outerOwnExpands++;
    });

    buttonFor(outerOne).focus();
    buttonFor(outerOne).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }),
    );
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('outer-two');
    await Promise.all([outerOne, outerTwo].map((item) => item.updateComplete));
    buttonFor(innerOne).focus();
    expect([buttonFor(outerOne).tabIndex, buttonFor(outerTwo).tabIndex]).to.deep.equal([-1, 0]);

    buttonFor(innerOne).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }),
    );
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('inner-two');

    const after = oneEvent(innerAccordion, 'lr-after-expand');
    buttonFor(innerOne).click();
    await after;
    expect(outerOwnExpands).to.equal(0);
    expect((outer.querySelector('#outer-one') as LyraAccordionItem).expanded).to.be.true;
  });

  it('lets a nested group reach an outer listener, separated only by event.target', async () => {
    const outer = (await fixture(html`<lr-accordion id="outer-group">
      <lr-accordion-item id="outer-item" label="Outer" style=${quickMotion} expanded>
        <lr-accordion id="inner-group">
          <lr-accordion-item id="inner-item" label="Inner" style=${quickMotion}
            >Inner content.</lr-accordion-item
          >
        </lr-accordion>
      </lr-accordion-item>
    </lr-accordion>`)) as LyraAccordion;
    const innerGroup = outer.querySelector('#inner-group') as LyraAccordion;
    const innerItem = outer.querySelector('#inner-item') as LyraAccordionItem;
    const outerItem = outer.querySelector('#outer-item') as LyraAccordionItem;
    await Promise.all(
      [outer, outerItem, innerGroup, innerItem].map((element) => element.updateComplete),
    );

    // Exactly the guard the class JSDoc hands consumers: an accordion event is scoped by comparing
    // target with currentTarget, never by trusting the event name or detail.item to be this group.
    const seen: Array<{ id: string; type: string; itemId: string; scoped: boolean }> = [];
    const record = (event: Event): void => {
      const transition = event as CustomEvent<{ item: LyraAccordionItem }>;
      seen.push({
        id: (transition.target as Element).id,
        type: transition.type,
        itemId: transition.detail.item.id,
        scoped: transition.target === transition.currentTarget,
      });
    };
    for (const type of ['lr-expand', 'lr-toggle-request', 'lr-after-expand']) {
      outer.addEventListener(type, record);
    }

    const settled = oneEvent(innerGroup, 'lr-after-expand');
    await innerItem.expand();
    await settled;

    expect(
      seen.map((entry) => `${entry.type}:${entry.id}`),
      'every nested group event bubbles through the outer accordion'
    ).to.deep.equal([
      'lr-expand:inner-group',
      'lr-toggle-request:inner-group',
      'lr-after-expand:inner-group',
    ]);
    expect(
      seen.filter((entry) => entry.scoped).map((entry) => entry.type),
      'the documented event.target === event.currentTarget guard drops every inner-group event'
    ).to.deep.equal([]);
    expect(
      [...new Set(seen.map((entry) => entry.itemId))],
      'detail.item belongs to the inner group, so an unguarded outer handler acts on a foreign item'
    ).to.deep.equal(['inner-item']);
    expect(outerItem.expanded, 'the outer item kept its own state').to.be.true;
  });

  it('restores one valid roving stop after children shrink and after reconnect', async () => {
    const wrapper = await fixture(html`<div>
      <lr-accordion appearance="outlined">
        <lr-accordion-item id="shrink-one" label="One">One</lr-accordion-item>
        <lr-accordion-item id="shrink-two" label="Two">Two</lr-accordion-item>
        <lr-accordion-item id="shrink-three" label="Three">Three</lr-accordion-item>
      </lr-accordion>
    </div>`);
    const accordion = wrapper.querySelector('lr-accordion') as LyraAccordion;
    const second = accordion.querySelector('#shrink-two') as LyraAccordionItem;
    buttonFor(second).focus();
    second.remove();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    let remaining = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    await Promise.all(remaining.map((item) => item.updateComplete));
    // The removed item held focus, so focus and the one roving stop pass to its next neighbour.
    expect(remaining.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, 0]);

    accordion.remove();
    accordion.appearance = 'filled';
    wrapper.append(accordion);
    await accordion.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    remaining = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
    await Promise.all(remaining.map((item) => item.updateComplete));

    expect(remaining.map((item) => item.appearance)).to.deep.equal(['outlined', 'outlined']);
    expect(remaining.map((item) =>
      item.shadowRoot!.querySelector('[part~="accordion-item"]')?.getAttribute('data-appearance'),
    )).to.deep.equal(['filled', 'filled']);
    // Reconnecting keeps the one roving stop where focus last left it.
    expect(remaining.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, 0]);

    buttonFor(remaining[0]!).focus();
    remaining[0]!.inert = true;
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(remaining.map((item) => item.updateComplete));

    expect((document.activeElement as HTMLElement | null)?.id).to.equal('shrink-three');
    expect(remaining.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, 0]);
    const expanded = oneEvent(accordion, 'lr-after-expand');
    buttonFor(remaining[1]!).click();
    await expanded;
    expect(remaining[1]!.expanded).to.be.true;
  });

  it('is accessible with populated and expanded content', async () => {
    const accordion = await fixture(html`<lr-accordion>
      <lr-accordion-item label="Shipping" expanded>
        <p>Ships in two business days.</p>
      </lr-accordion-item>
      <lr-accordion-item disabled>
        <strong slot="label">Unavailable</strong>
        Not currently offered.
      </lr-accordion-item>
    </lr-accordion>`);
    await expect(accordion).to.be.accessible();
  });
});

it('normalizes mixed-case aria-hidden and observes excluded accordion ancestors', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div aria-hidden=" TRUE ">
      <lr-accordion>
        <lr-accordion-item id="case-one" label="One">One</lr-accordion-item>
        <lr-accordion-item id="case-two" label="Two" aria-hidden=" TrUe ">Two</lr-accordion-item>
      </lr-accordion>
    </div>
  `);
  const accordion = wrapper.querySelector('lr-accordion') as LyraAccordion;
  const items = [...accordion.querySelectorAll('lr-accordion-item')] as LyraAccordionItem[];
  await Promise.all([accordion.updateComplete, ...items.map((item) => item.updateComplete)]);
  expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, -1]);

  wrapper.removeAttribute('aria-hidden');
  await new Promise<void>((resolve) => setTimeout(resolve));
  await Promise.all(items.map((item) => item.updateComplete));
  expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([0, -1]);
});

it('recognizes foreign-realm accordion items in focus and keyboard event paths', async () => {
  const accordion = (await fixture(html`<lr-accordion></lr-accordion>`)) as LyraAccordion;
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const foreignDocument = iframe.contentDocument!;
    const first = foreignDocument.createElement('lr-accordion-item') as unknown as LyraAccordionItem;
    const second = foreignDocument.createElement('lr-accordion-item') as unknown as LyraAccordionItem;
    Object.assign(first, { disabled: false, isTabbable: false });
    Object.assign(second, { disabled: false, isTabbable: false });
    const firstShadow = (first as unknown as HTMLElement).attachShadow({ mode: 'open' });
    const foreignTrigger = foreignDocument.createElement('button');
    foreignTrigger.setAttribute('part', 'button');
    firstShadow.append(foreignTrigger);
    let focused = false;
    Object.defineProperty(second, 'focus', { configurable: true, value: () => { focused = true; } });

    const access = accordion as unknown as {
      panels: Set<LyraAccordionItem>;
      handleFocusIn(event: FocusEvent): void;
      handleKeyDown(event: KeyboardEvent): void;
    };
    access.panels.add(first);
    access.panels.add(second);
    access.handleFocusIn({ composedPath: () => [first] } as unknown as FocusEvent);
    expect(first.isTabbable).to.equal(true);

    let prevented = false;
    access.handleKeyDown({
      key: 'ArrowDown',
      composedPath: () => [foreignTrigger, firstShadow, first],
      preventDefault: () => { prevented = true; },
      stopPropagation: () => undefined,
    } as unknown as KeyboardEvent);
    expect(prevented).to.equal(true);
    expect(second.isTabbable).to.equal(true);
    expect(focused).to.equal(true);
  } finally {
    iframe.remove();
  }
});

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

    const reducedRule = item.shadowRoot!.adoptedStyleSheets
      .flatMap((sheet) => [...sheet.cssRules])
      .find(
        (rule): rule is CSSMediaRule =>
          rule instanceof CSSMediaRule &&
          rule.conditionText === '(prefers-reduced-motion: reduce)' &&
          [...rule.cssRules].some(
            (nested) =>
              nested instanceof CSSStyleRule &&
              nested.selectorText.includes('panel') &&
              nested.selectorText.includes('icon'),
          ),
      );
    expect(reducedRule?.conditionText).to.equal('(prefers-reduced-motion: reduce)');
    const originalCondition = reducedRule!.media.mediaText;
    try {
      reducedRule!.media.mediaText = 'all';
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(getComputedStyle(panel).transitionDuration).to.equal('0s');
      expect(getComputedStyle(icon).transitionDuration).to.equal('0s');
    } finally {
      reducedRule!.media.mediaText = originalCondition;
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


it('does not reacquire item ownership after removal before its first update', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-accordion') as LyraAccordion;
  el.innerHTML = '<lr-accordion-item label="First">First</lr-accordion-item>';
  parent.append(el);
  el.remove();
  await el.updateComplete;
  await Promise.resolve();
  expect((el as any).panels.size, 'detached initial collection must leave item ownership released').to.equal(0);
  el.innerHTML = '<lr-accordion-item label="Latest">Latest</lr-accordion-item><lr-accordion-item label="Second">Second</lr-accordion-item>';
  parent.append(el);
  await el.updateComplete;
  await waitUntil(() => (el as any).panels.size === 2);
  expect([...((el as any).panels as Set<LyraAccordionItem>)].map(item => item.label)).to.deep.equal(['Latest', 'Second']);
});

it('ignores mutations inside item content while still reconciling an item that becomes unavailable', async () => {
  const el = await fixture<LyraAccordion>(html`<lr-accordion>
    <lr-accordion-item label="A"><div class="content">A body</div></lr-accordion-item>
    <lr-accordion-item label="B">B body</lr-accordion-item>
  </lr-accordion>`);
  const [first] = [...el.querySelectorAll<LyraAccordionItem>('lr-accordion-item')];
  const accessor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(first!), 'isTabbable')
    ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Object.getPrototypeOf(first!)), 'isTabbable')!;
  let writes = 0;
  Object.defineProperty(first!, 'isTabbable', {
    configurable: true,
    get() { return accessor.get!.call(this); },
    set(value: boolean) { writes++; accessor.set!.call(this, value); },
  });
  try {
    const content = first!.querySelector('.content')!;
    for (let index = 0; index < 5; index++) content.classList.toggle('busy');
    content.setAttribute('hidden', '');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(writes).to.equal(0);
    first!.setAttribute('disabled', '');
    await waitUntil(() => writes > 0);
  } finally {
    Reflect.deleteProperty(first!, 'isTabbable');
  }
});

it('coalesces re-entry from expand and group collapse requests and rechecks item availability', async () => {
  const { accordion, items } = await renderAccordion();
  const panel = items[0]!;
  let nested: Promise<void> | undefined;
  let expandRequests = 0;
  accordion.addEventListener('lr-expand', () => {
    expandRequests += 1;
    if (expandRequests === 1) nested = panel.expand();
  });

  const opening = panel.expand();
  expect(nested === opening).to.equal(true);
  await opening;
  expect(expandRequests).to.equal(1);
  expect(panel.expanded).to.equal(true);

  let collapseRequests = 0;
  accordion.addEventListener('lr-collapse', () => {
    collapseRequests += 1;
    if (collapseRequests === 1) nested = panel.collapse();
  });
  accordion.collapseAll();
  await nested;
  expect(collapseRequests).to.equal(1);
  expect(panel.expanded).to.equal(false);

  accordion.addEventListener('lr-expand', () => { panel.disabled = true; }, { once: true });
  await panel.expand();
  expect(panel.expanded).to.equal(false);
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

describe('accordion roving and ownership hardening', () => {
  const settle = async (items: readonly LyraAccordionItem[]): Promise<void> => {
    await new Promise<void>((resolve) => setTimeout(resolve));
    await Promise.all(items.map((item) => item.updateComplete));
  };

  it('makes an item released from its accordion tabbable on its own', async () => {
    const { accordion, items } = await renderAccordion();
    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([0, -1, -1]);
    accordion.parentElement!.append(items[1]!);
    await waitUntil(() => buttonFor(items[1]!).tabIndex === 0, 'a standalone item is a tab stop');
    accordion.append(items[1]!);
    await settle(items);
    expect(items.map((item) => buttonFor(item).tabIndex), 're-adopted items share one stop').to.deep.equal([0, -1, -1]);
  });

  it('does not pull focus back after the user moved it out of the accordion', async () => {
    const { items } = await renderAccordion();
    await focusByKeyboard(buttonFor(items[0]!));
    buttonFor(items[0]!).blur();
    expect(document.activeElement === document.body).to.equal(true);
    items[0]!.disabled = true;
    await settle(items);
    expect(document.activeElement === document.body, 'focus stays where the user left it').to.equal(true);
    expect(items.map((item) => buttonFor(item).tabIndex)).to.deep.equal([-1, 0, -1]);
  });

  it('recovers roving focus when a forwarded item becomes hidden', async () => {
    const name = 'accordion-forwarding-test-host';
    if (!customElements.get(name)) {
      customElements.define(name, class extends HTMLElement {
        constructor() {
          super();
          const accordion = document.createElement('lr-accordion');
          accordion.append(document.createElement('slot'));
          this.attachShadow({ mode: 'open' }).append(accordion);
        }
      });
    }
    const host = await fixture<HTMLElement>(html`<accordion-forwarding-test-host>
      <lr-accordion-item label="One">First</lr-accordion-item>
      <lr-accordion-item label="Two">Second</lr-accordion-item>
    </accordion-forwarding-test-host>`);
    const items = [...host.querySelectorAll<LyraAccordionItem>('lr-accordion-item')];
    await settle(items);
    await waitUntil(() => items.map((item) => buttonFor(item).tabIndex).join() === '0,-1', 'the forwarded items are owned');
    await focusByKeyboard(buttonFor(items[0]!));
    items[0]!.hidden = true;
    await waitUntil(() => items[1]!.shadowRoot!.activeElement === buttonFor(items[1]!), 'focus moves to the next item');
  });

  it('repairs an invalid mode attribute and stops expandAll once a listener leaves multiple mode', async () => {
    const { accordion, items } = await renderAccordion();
    accordion.setAttribute('mode', 'bogus');
    await accordion.updateComplete;
    expect([accordion.mode, accordion.getAttribute('mode')]).to.deep.equal(['multiple', 'multiple']);
    accordion.addEventListener('lr-expand', () => { accordion.mode = 'single'; }, { once: true });
    accordion.expandAll();
    await settle(items);
    expect(items.map((item) => item.expanded)).to.deep.equal([true, false, false]);
  });
});
