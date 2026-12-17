import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import '../../lr-details.js';
import type { LyraAccordion } from '../../lr-accordion.js';
import type { LyraAccordionItem } from '../../lr-accordion-item.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { buttonFor, renderAccordion } from '../../../../test/accordion-fixtures.js';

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

    // The group only moves focus between its own items; these stay in the frame's realm.
    foreignDocument.body.append(accordion);
    accordion.append(first, second);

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
