import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import '../../lr-details.js';
import type { LyraAccordion } from '../../lr-accordion.js';
import type { LyraAccordionItem } from '../../lr-accordion-item.js';
import type { LyraDetails } from '../../lr-details.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { quickMotion, buttonFor, renderAccordion } from '../../../../test/accordion-fixtures.js';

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

it('hands focus to the item before a removed last item', async () => {
  const { items } = await renderAccordion();
  items.at(-1)!.focus();
  items.at(-1)!.remove();
  await waitUntil(() => document.activeElement === items.at(-2));
});
