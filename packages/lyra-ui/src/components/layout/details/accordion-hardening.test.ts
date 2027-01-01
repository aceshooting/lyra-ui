import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import type { LyraAccordion } from '../../lr-accordion.js';
import type { LyraAccordionItem } from '../../lr-accordion-item.js';

const buttonFor = (item: LyraAccordionItem): HTMLButtonElement =>
  item.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;

async function threeItems(): Promise<{ accordion: LyraAccordion; items: LyraAccordionItem[] }> {
  const accordion = await fixture<LyraAccordion>(html`<lr-accordion>
    <lr-accordion-item id="one" label="One">One</lr-accordion-item>
    <lr-accordion-item id="two" label="Two">Two</lr-accordion-item>
    <lr-accordion-item id="three" label="Three">Three</lr-accordion-item>
  </lr-accordion>`);
  const items = [...accordion.querySelectorAll<LyraAccordionItem>('lr-accordion-item')];
  await Promise.all(items.map((item) => item.updateComplete));
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { accordion, items };
}

describe('lr-accordion focus and membership', () => {
  it('moves focus to the next item when the focused item is removed', async () => {
    const { items } = await threeItems();
    await focusByKeyboard(buttonFor(items[1]!));
    items[1]!.remove();
    await waitUntil(() => deepActiveElementIn(document) === buttonFor(items[2]!), 'focus lands on the next item');
    expect(buttonFor(items[2]!).tabIndex).to.equal(0);
  });

  it('keeps focus on a heading reordered in the same accordion and follows the new order', async () => {
    const { accordion, items } = await threeItems();
    await focusByKeyboard(buttonFor(items[1]!));
    accordion.append(items[1]!);
    await aTimeout(0);
    expect(document.activeElement?.id).to.equal('two');
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => document.activeElement?.id === 'one', 'Down wraps after the move');
  });

  it('respects an explicit blur before a heading moves', async () => {
    const { accordion, items } = await threeItems();
    await focusByKeyboard(buttonFor(items[1]!));
    items[1]!.blur();
    accordion.append(items[1]!);
    await aTimeout(0);
    expect(document.activeElement === document.body).to.equal(true);
  });

  it('hands focus to the next heading when the focused item moves to another accordion', async () => {
    const { items } = await threeItems();
    const destination = await fixture<LyraAccordion>(html`<lr-accordion></lr-accordion>`);
    await focusByKeyboard(buttonFor(items[1]!));
    destination.append(items[1]!);
    await aTimeout(0);
    expect(document.activeElement?.id).to.equal('three');
  });

  it('leaves one tab stop in an accordion that receives items while reordering its own', async () => {
    const { items } = await threeItems();
    const destination = await fixture<LyraAccordion>(html`<lr-accordion>
      <lr-accordion-item label="A">A</lr-accordion-item>
      <lr-accordion-item label="B">B</lr-accordion-item>
    </lr-accordion>`);
    destination.prepend(destination.lastElementChild!);
    destination.append(items[1]!);
    await aTimeout(0);
    const stops = [...destination.querySelectorAll<LyraAccordionItem>('lr-accordion-item')].map(item => buttonFor(item).tabIndex);
    expect(stops).to.deep.equal([-1, 0, -1]);
  });

  it('skips an item whose aria-disabled is true in any letter case', async () => {
    const { items } = await threeItems();
    items[1]!.setAttribute('aria-disabled', 'TRUE');
    await new Promise((resolve) => setTimeout(resolve, 0));
    buttonFor(items[0]!).focus();
    buttonFor(items[0]!).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    expect(deepActiveElementIn(document) === buttonFor(items[2]!)).to.equal(true);
  });

  it('does not expand an item an lr-expand listener removed during expandAll()', async () => {
    const { accordion, items } = await threeItems();
    accordion.addEventListener('lr-expand', (event) => {
      if ((event as CustomEvent<{ item: LyraAccordionItem }>).detail.item === items[0]) items[1]!.remove();
    }, { once: true });
    accordion.expandAll();
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items[1]!.expanded).to.equal(false);
    expect(items[2]!.expanded).to.equal(true);
  });
});

describe('lr-accordion reflected attributes', () => {
  it('restores defaults when attributes are removed and normalizes closed sets', async () => {
    const accordion = await fixture<LyraAccordion>(html`<lr-accordion icon-placement="start" heading-level="2" appearance="filled">
      <lr-accordion-item label="One">One</lr-accordion-item>
    </lr-accordion>`);
    accordion.removeAttribute('icon-placement');
    accordion.removeAttribute('heading-level');
    accordion.removeAttribute('appearance');
    await accordion.updateComplete;
    expect(accordion.iconPlacement).to.equal('end');
    expect(accordion.headingLevel).to.equal('3');
    expect(accordion.appearance).to.equal('outlined');
    accordion.iconPlacement = 'middle' as never;
    accordion.appearance = 'glossy' as never;
    await accordion.updateComplete;
    expect(accordion.iconPlacement).to.equal('end');
    expect(accordion.appearance).to.equal('outlined');
  });

  it('never renders a null icon placement on a standalone item', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item icon-placement="start" heading-level="2" label="L">B</lr-accordion-item>`);
    item.removeAttribute('icon-placement');
    item.removeAttribute('heading-level');
    item.removeAttribute('label');
    await item.updateComplete;
    expect(item.iconPlacement).to.equal('end');
    expect(item.headingLevel).to.equal('3');
    expect(item.label).to.equal('');
    expect(item.shadowRoot!.querySelector('[part~="accordion-item"]')!.getAttribute('data-icon-placement')).to.equal('end');
    item.iconPlacement = 'start';
    await item.updateComplete;
    item.iconPlacement = 'middle' as never;
    await item.updateComplete;
    expect(item.iconPlacement).to.equal('end');
    expect(item.getAttribute('icon-placement')).to.equal('end');
  });
});

describe('lr-accordion forced colors and fills', () => {
  it('keeps a filled accordion frame visible in forced colors', async () => {
    const accordion = await fixture<LyraAccordion>(html`<lr-accordion appearance="filled"><lr-accordion-item label="A">A</lr-accordion-item></lr-accordion>`);
    if (!(await enterForcedColors())) return;
    try {
      const base = accordion.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(getComputedStyle(base).borderTopColor).not.to.equal('rgba(0, 0, 0, 0)');
    } finally {
      await setForcedColors('none');
    }
  });

  it('outlines a hovered trigger in forced colors', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="A">A</lr-accordion-item>`);
    if (!(await enterForcedColors())) return;
    const button = buttonFor(item);
    try {
      await hoverUntilMatched(button, 'the trigger never matched :hover');
      await waitUntil(() => getComputedStyle(button).outlineStyle === 'solid', 'hovered trigger is outlined');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('mixes the pressed trigger fill from the hover fill token', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item
      label="A" style="--lr-accordion-item-button-hover-bg: rgb(200, 0, 0); --lr-transition-interactive: none"
    >A</lr-accordion-item>`);
    const button = buttonFor(item);
    try {
      await hoverUntilMatched(button, 'the trigger never matched :hover');
      await sendMouse({ type: 'down' });
      await waitUntil(() => button.matches(':active'), 'the trigger never matched :active');
      await new Promise((resolve) => setTimeout(resolve, 50));
      const red = getComputedStyle(button).backgroundColor;
      item.style.setProperty('--lr-accordion-item-button-hover-bg', 'rgb(0, 0, 200)');
      await waitUntil(() => getComputedStyle(button).backgroundColor !== red, 'the pressed fill follows the hover token');
    } finally {
      await resetMouse();
    }
  });
});

describe('lr-accordion-item template whitespace', () => {
  it('renders no template whitespace under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"><lr-accordion
      ><lr-accordion-item label="A" expanded>Body</lr-accordion-item></lr-accordion
    ></div>`);
    const item = wrapper.querySelector<LyraAccordionItem>('lr-accordion-item')!;
    const accordion = wrapper.querySelector<LyraAccordion>('lr-accordion')!;
    await item.updateComplete;
    expect(renderedTemplateWhitespace(item.shadowRoot!)).to.deep.equal([]);
    expect(renderedTemplateWhitespace(accordion.shadowRoot!)).to.deep.equal([]);
  });
});

describe('lr-accordion navigation over a synchronously removed item', () => {
  for (const [key, from, to] of [['ArrowDown', 0, 2], ['ArrowUp', 2, 0]] as const) {
    it(`${key} skips it`, async () => {
      const { items } = await threeItems();
      await focusByKeyboard(buttonFor(items[from]!));
      items[1]!.remove();
      buttonFor(items[from]!).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }));
      expect(deepActiveElementIn(document) === buttonFor(items[to]!)).to.equal(true);
    });
  }

  it('skips an item moved elsewhere in the document', async () => {
    const { accordion, items } = await threeItems();
    await focusByKeyboard(buttonFor(items[0]!));
    accordion.parentElement!.append(items[1]!);
    buttonFor(items[0]!).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    expect(deepActiveElementIn(document) === buttonFor(items[2]!)).to.equal(true);
    items[1]!.remove();
  });
});

describe('lr-accordion-item standalone appearance', () => {
  it('normalizes markup, removal and script writes', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item appearance="bogus" label="One">One</lr-accordion-item>`);
    expect([item.appearance, item.getAttribute('appearance')]).to.deep.equal(['outlined', 'outlined']);
    item.setAttribute('appearance', 'glossy');
    await item.updateComplete;
    expect([item.appearance, item.getAttribute('appearance')]).to.deep.equal(['outlined', 'outlined']);
    (item as unknown as { appearance: unknown }).appearance = 'shiny';
    expect(item.appearance, 'reads back the default at once').to.equal('outlined');
    await item.updateComplete;
    expect(item.getAttribute('appearance')).to.equal('outlined');
    item.appearance = 'filled';
    await item.updateComplete;
    item.removeAttribute('appearance');
    await item.updateComplete;
    expect(item.appearance).to.equal('outlined');
  });
});

describe('lr-accordion-item adopted into another document mid-transition', () => {
  it('settles collapsed content behind until-found in the new document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe srcdoc="<!doctype html><body></body>"></iframe>`);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc');
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="One" expanded>One</lr-accordion-item>`);
    const collapsing = item.collapse();
    frame.contentDocument!.body.append(item);
    await collapsing;
    await item.updateComplete;
    const clip = item.shadowRoot!.querySelector('.panel-clip')!;
    expect([item.expanded, clip.getAttribute('hidden'), item.matches(':state(animating)')]).to.deep.equal([false, 'until-found', false]);
    item.remove();
  });
});

describe('lr-accordion-item animating state on adoption', () => {
  it('ends the transition as soon as it moves to another document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe srcdoc="<!doctype html><body></body>"></iframe>`);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc');
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="One">One</lr-accordion-item>`);
    void item.expand();
    await item.updateComplete;
    expect(item.matches(':state(animating)'), 'animating before the move').to.equal(true);
    frame.contentDocument!.body.append(item);
    expect(item.matches(':state(animating)')).to.equal(false);
    item.remove();
  });
});

it('stops closing later items when a collapse listener supersedes the switch to single mode', async () => {
  const { accordion, items } = await threeItems();
  await Promise.all(items.map(item => item.expand()));
  const closes: string[] = [];
  accordion.addEventListener('lr-collapse', event => {
    closes.push(event.detail.item.id);
    accordion.mode = 'multiple';
  });
  accordion.mode = 'single';
  expect(accordion.mode).to.equal('multiple');
  expect(closes).to.deep.equal(['two']);
  expect(items.map(item => item.expanded)).to.deep.equal([true, false, true]);
});

for (const veto of [true, false]) {
  it(`opens the requested item when a collapse listener switches to multiple and ${veto ? 'vetoes' : 'opens another item'}`, async () => {
    const { accordion, items } = await threeItems();
    accordion.mode = 'single';
    await items[0]!.expand();
    accordion.addEventListener('lr-collapse', event => {
      accordion.mode = 'multiple';
      if (veto) event.preventDefault();
      else void items[2]!.expand();
    }, { once: true });
    await items[1]!.expand();
    expect(items.map(item => item.expanded)).to.deep.equal([veto, true, !veto]);
  });
}

it('never leaves two items open in a single mode when a listener of a close opens one', async () => {
  const mount = async (mode: string) => {
    const el = await fixture<HTMLElementTagNameMap['lr-accordion']>(html`<lr-accordion mode=${mode}>
      ${['a', 'b', 'c'].map(id => html`<lr-accordion-item id=${id} label=${id}>${id}</lr-accordion-item>`)}</lr-accordion>`);
    const items = [...el.querySelectorAll('lr-accordion-item')];
    await Promise.all(items.map(item => item.updateComplete));
    await aTimeout(0);
    return { el, items: items as [typeof items[0], typeof items[0], typeof items[0]] };
  };
  const open = (items: readonly { readonly expanded: boolean; readonly id: string }[]) => items.filter(item => item.expanded).map(item => item.id);

  const { el, items: [a, b, c] } = await mount('multiple');
  await Promise.all([b.expand(), c.expand()]);
  el.addEventListener('lr-collapse', () => { void a.expand(); }, { once: true });
  el.mode = 'single';
  expect(open([a, b, c])).to.deep.equal(['a', 'b']);
  expect(el.mode).to.equal('multiple');
  await el.updateComplete;
  expect(el.getAttribute('mode')).to.equal('multiple');
  el.addEventListener('lr-collapse', () => { el.mode = 'multiple'; }, { once: true });
  el.mode = 'single';
  expect(el.mode, 'the write of the listener is the newer one').to.equal('multiple');

  const single = await mount('single');
  await single.items[1].expand();
  single.el.addEventListener('lr-collapse', () => { void single.items[0].expand(); }, { once: true });
  void single.items[2].expand();
  expect(open(single.items).length).to.equal(1);
});

it('asks each open item of a single accordion once when collapseAll() follows an append', async () => {
  const { accordion, items } = await threeItems();
  accordion.mode = 'single';
  await items[0]!.expand();
  const added = document.createElement('lr-accordion-item') as LyraAccordionItem;
  added.label = 'Four';
  added.expanded = true;
  const asked: string[] = [];
  accordion.addEventListener('lr-collapse', (event) => {
    asked.push((event as CustomEvent<{ item: LyraAccordionItem }>).detail.item.label);
    event.preventDefault();
  });
  accordion.append(added);
  accordion.collapseAll();
  expect(asked).to.deep.equal(['One', 'Four']);
  await added.updateComplete;
  await aTimeout(0);
  expect(asked, 'after the slot reported the item').to.deep.equal(['One', 'Four']);
});

it('ignores expandAll() and collapseAll() while detached after initial mount', async () => {
  const { accordion, items } = await threeItems();
  accordion.mode = 'multiple';
  await accordion.updateComplete;
  accordion.remove();
  accordion.expandAll();
  expect(items.every((item) => !item.expanded)).to.equal(true);
  accordion.collapseAll();
  expect(items.every((item) => !item.expanded)).to.equal(true);
});

it('ignores focusout from body content inside the last focused item', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <button id="outside-acc">Outside</button>
    <lr-accordion>
      <lr-accordion-item label="One" expanded><button id="body-action">Inside body</button></lr-accordion-item>
      <lr-accordion-item label="Two">Two</lr-accordion-item>
    </lr-accordion>
  </div>`);
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside-acc')!;
  const bodyAction = wrapper.querySelector<HTMLButtonElement>('#body-action')!;
  const items = [...wrapper.querySelectorAll<LyraAccordionItem>('lr-accordion-item')];
  await Promise.all(items.map((item) => item.updateComplete));
  await aTimeout(0);

  await focusByKeyboard(buttonFor(items[0]!));
  bodyAction.focus();
  expect(document.activeElement === bodyAction).to.equal(true);
  outside.focus();
  expect(document.activeElement === outside).to.equal(true);
});
