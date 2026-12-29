import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-details.js';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import type { LyraDetails, LyraDetailsToggleDetail } from './details.class.js';
import type { LyraAccordionItem } from './accordion-item.class.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { SLOT_PRESENCE_UNRESOLVED } from '../../../internal/lyra-element.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

describe('lr-details interactions', () => {
  it('lets slotted summary content cancel its click before the native toggle is handled', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details><span slot="summary">More</span>Body</lr-details>`);
    const label = el.querySelector('span')!;
    let requests = 0;
    el.addEventListener('lr-show', () => { requests++; });
    label.addEventListener('click', event => event.preventDefault(), { once: true });
    label.click();
    await el.updateComplete;
    expect([el.open, requests]).to.deep.equal([false, 0]);
    label.click();
    await el.updateComplete;
    expect([el.open, requests]).to.deep.equal([true, 1]);
  });

  it('forwards host focus and blur to the native summary', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Settings">Body</lr-details>`);

    await focusByKeyboard(el);
    expect(el.shadowRoot!.activeElement?.localName).to.equal('summary');

    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('replays a connected host focus request after its first render', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-details');
    wrapper.append(el);

    el.focus({ preventScroll: true });
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.localName).to.equal('summary');
  });

  it('routes a host click through the summary lifecycle and honors a veto', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Settings">Body</lr-details>`);
    const toggles: LyraDetailsToggleDetail[] = [];
    el.addEventListener('lr-toggle', (event) => toggles.push(event.detail));
    el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });

    el.click();
    expect(el.open).to.equal(false);

    const opened = oneEvent(el, 'lr-after-show');
    el.click();
    expect(el.open).to.equal(true);
    await opened;

    const closed = oneEvent(el, 'lr-after-hide');
    el.click();
    expect(el.open).to.equal(false);
    await closed;
    expect(toggles).to.deep.equal([
      { expanded: true, source: 'user' },
      { expanded: false, source: 'user' },
    ]);
  });

  it('leaves a disabled summary programmatically focusable while suppressing host click activation', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details disabled open summary="Settings">Body</lr-details>`);
    let clicks = 0;
    el.addEventListener('click', () => clicks++, { capture: true });

    await focusByKeyboard(el);
    expect(el.shadowRoot!.activeElement?.localName).to.equal('summary');

    el.click();
    expect(el.open).to.equal(true);
    expect(clicks).to.equal(0);
  });

  it('moves focus to the summary when the panel that held it collapses', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details open summary="S"><button id="in">In</button></lr-details>`);
    const inner = el.querySelector<HTMLElement>('#in')!;
    await focusByKeyboard(inner);
    el.open = false;
    await el.updateComplete;
    const summary = el.shadowRoot!.querySelector<HTMLElement>('summary')!;
    expect(deepActiveElementIn(document) === summary).to.equal(true);
  });

  it('reflects the host aria-describedby onto the summary', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><p id="note">Help</p><lr-details summary="S" aria-describedby="note">B</lr-details></div>`);
    const el = wrapper.querySelector<LyraDetails>('lr-details')!;
    await el.updateComplete;
    const summary = el.shadowRoot!.querySelector<HTMLElement>('summary')!;
    const described = summary.ariaDescribedByElements ?? [];
    expect(described.length === 1 && described[0] === wrapper.querySelector('#note')).to.equal(true);
  });
});

describe('lr-accordion-item interactions', () => {
  it('moves focus to the trigger when the panel that held it collapses', async () => {
    const el = await fixture<LyraAccordionItem>(html`<lr-accordion-item expanded label="L"><button id="in">In</button></lr-accordion-item>`);
    await focusByKeyboard(el.querySelector<HTMLElement>('#in')!);
    el.expanded = false;
    await el.updateComplete;
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    expect(deepActiveElementIn(document) === trigger).to.equal(true);
  });

  it('floors the trigger at the size tier height like lr-details', async () => {
    const el = await fixture<LyraAccordionItem>(
      html`<lr-accordion-item label="L" style="--lr-form-control-height: 28px"></lr-accordion-item>`,
    );
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    expect(parseFloat(getComputedStyle(trigger).minBlockSize)).to.equal(28);
  });

  it('reflects the host aria-describedby onto the trigger', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><p id="note">Help</p><lr-accordion-item label="L" aria-describedby="note">B</lr-accordion-item></div>`);
    const el = wrapper.querySelector<LyraAccordionItem>('lr-accordion-item')!;
    await el.updateComplete;
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    const described = trigger.ariaDescribedByElements ?? [];
    expect(described.length === 1 && described[0] === wrapper.querySelector('#note')).to.equal(true);
  });
});

it('delivers the settled item event after a move within its accordion', async () => {
  const group = await fixture<HTMLElement>(html`<lr-accordion><lr-accordion-item label="More">Body</lr-accordion-item></lr-accordion>`);
  const item = group.querySelector<LyraAccordionItem>('lr-accordion-item')!;
  let settled = 0;
  group.addEventListener('lr-after-expand', () => settled++);
  const expanding = item.expand();
  group.append(item);
  await expanding;
  expect(settled).to.equal(1);
});

it('inherits accordion surface and spacing overrides', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="--lr-accordion-radius: 13px">
    <lr-accordion ></lr-accordion>
  </div>`);
  const el = wrapper.querySelector('lr-accordion')!;
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="base"]')!).borderTopLeftRadius).to.equal('13px');
});

it('inherits accordion-item surface and spacing overrides', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="--lr-accordion-item-font-size: 21px">
    <lr-accordion-item label="Sales"></lr-accordion-item>
  </div>`);
  const el = wrapper.querySelector('lr-accordion-item')!;
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="accordion-item"]')!).fontSize).to.equal('21px');
});

it('skips an aria-disabled accordion item during keyboard navigation', async () => {
  const group = await fixture<HTMLElement>(html`<lr-accordion>
    <lr-accordion-item label="A"></lr-accordion-item><lr-accordion-item label="B" aria-disabled="true"></lr-accordion-item>
    <lr-accordion-item label="C"></lr-accordion-item></lr-accordion>`);
  const [a, , c] = [...group.querySelectorAll('lr-accordion-item')];
  const trigger = a!.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;
  await focusByKeyboard(trigger);
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
  expect(deepActiveElementIn(document) === c!.shadowRoot!.querySelector('[part~="button"]')).to.equal(true);
});

it('updates the summary name after a host aria-label change', async () => {
  const el = await fixture<HTMLElement>(html`<lr-details aria-label="One">Body</lr-details>`);
  el.setAttribute('aria-label', 'Two');
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(el.shadowRoot!.querySelector('summary')!.getAttribute('aria-label')).to.equal('Two');
});

it('accepts a programmatic accessibleLabel on the summary', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-details']>(html`<lr-details summary="More">Body</lr-details>`);
  el.accessibleLabel = 'Quarterly results';
  await el.updateComplete;
  const owner = el.shadowRoot!.querySelector('summary')!;
  expect(owner.getAttribute('aria-label')).to.equal('Quarterly results');
});

it('draws the details and accordion focus rings wholly inside their triggers', async () => {
  const el = await fixture<HTMLElement>(html`<div><lr-details summary="A"></lr-details>
    <lr-accordion-item label="B"></lr-accordion-item></div>`);
  for (const host of el.children) {
    const trigger = host.shadowRoot!.querySelector<HTMLElement>('summary, button')!;
    await focusByKeyboard(trigger);
    const style = getComputedStyle(trigger);
    expect(parseFloat(style.outlineWidth)).to.be.greaterThan(0);
    expect(parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)).to.be.at.most(0);
  }
});

describe('lr-details summary, group and motion edges', () => {
  it('collapses the built-in chevron at the reduced-motion duration even with an authored hide duration', async () => {
    // The private value a [data-lr-motion="reduce"] scope assigns.
    const wrap = await fixture<HTMLElement>(html`<div style="--_lr-motion-duration: 0.001ms">
      <lr-details summary="S" style="--hide-duration: 900ms; --show-duration: 900ms">Body</lr-details>
    </div>`);
    const el = wrap.querySelector('lr-details') as LyraDetails;
    const icon = el.shadowRoot!.querySelector<HTMLElement>('.icon-fallback')!;
    expect(parseFloat(getComputedStyle(icon).transitionDuration)).to.be.below(0.01);
  });

  it('keeps authored header actions visible while slot presence is unresolved', async () => {
    const el = document.createElement('lr-details') as LyraDetails & Record<symbol, () => boolean>;
    el[SLOT_PRESENCE_UNRESOLVED] = () => true;
    document.body.append(el);
    try {
      await el.updateComplete;
      const actions = el.shadowRoot!.querySelector<HTMLElement>('[part~="header-actions"]')!;
      expect(actions.hidden).to.equal(false);
      expect(el.shadowRoot!.querySelector('.summary-content')!.textContent!.trim()).to.equal('Details');
    } finally {
      el.remove();
    }
  });

  it('leaves a nested ARIA control in the summary to its own activation', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details
      ><span slot="summary">Title <span role="button" tabindex="0" id="pin">Pin</span></span>Body</lr-details
    >`);
    el.querySelector<HTMLElement>('#pin')!.click();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    el.querySelector<HTMLElement>('[slot="summary"]')!.click();
    await el.updateComplete;
    expect(el.open).to.equal(true);
  });

  it('names the scroll region after the slotted summary first', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div style="display:flex; flex-direction:column; block-size:8rem">
        <lr-details open summary="Property"
          ><span slot="summary"><svg aria-hidden="true" width="8" height="8"></svg>
            Slotted   name </span
          ><p style="margin:0; block-size:30rem">long</p></lr-details
        >
      </div>
    `);
    const el = wrap.querySelector('lr-details') as LyraDetails;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    await waitUntil(() => content.getAttribute('tabindex') === '0', 'overflowing content takes a tab stop');
    expect(content.getAttribute('aria-label')).to.equal('Slotted name');
    await el.hide();
    expect(content.hasAttribute('tabindex')).to.equal(false);
  });

  it('closes a newly rendered open member when its open peer vetoes the close', async () => {
    const wrap = await fixture<HTMLElement>(html`<div><lr-details name="veto-first" open summary="A">A</lr-details></div>`);
    const a = wrap.querySelector('lr-details') as LyraDetails;
    a.addEventListener('lr-hide', (event) => event.preventDefault());
    const b = document.createElement('lr-details');
    b.name = 'veto-first';
    b.open = true;
    wrap.append(b);
    await b.updateComplete;
    await waitUntil(() => !b.open && !b.hasAttribute('open'), 'the new member stayed open beside a vetoing peer', { timeout: 500 });
    expect(a.open).to.equal(true);
  });

  it('closes a reconnected open member when its open peer vetoes the close', async () => {
    const wrap = await fixture<HTMLElement>(html`<div><lr-details name="veto-move" open summary="A">A</lr-details></div>`);
    const a = wrap.querySelector('lr-details') as LyraDetails;
    a.addEventListener('lr-hide', (event) => event.preventDefault());
    const shadowHost = document.createElement('div');
    wrap.append(shadowHost);
    const root = shadowHost.attachShadow({ mode: 'open' });
    const c = document.createElement('lr-details');
    c.name = 'veto-move';
    c.open = true;
    root.append(c);
    await c.updateComplete;
    expect(c.open).to.equal(true);
    const toggles: string[] = [];
    c.addEventListener('lr-toggle', (event) => toggles.push((event as CustomEvent<LyraDetailsToggleDetail>).detail.source));
    wrap.append(c);
    await waitUntil(() => !c.open, 'the reconnected member stayed open beside a vetoing peer', { timeout: 500 });
    expect(a.open).to.equal(true);
    await waitUntil(() => toggles.length === 1, 'the peer close was not reported');
    expect(toggles).to.deep.equal(['peer']);
  });

  it('mixes the pressed summary fill from the hover token', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-details summary="Press" style="--lr-details-summary-hover-bg: rgb(10, 20, 30); --lr-color-mix-active: 0%">Body</lr-details>
      <span id="probe" style="background-color: color-mix(in oklab, rgb(10, 20, 30), rgb(0, 0, 0) 0%)"></span>
    </div>`);
    const el = wrap.querySelector('lr-details') as LyraDetails;
    const summary = el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
    const expected = getComputedStyle(wrap.querySelector('#probe')!).backgroundColor;
    try {
      await hoverUntilMatched(summary, 'pointer did not reach the summary');
      await sendMouse({ type: 'down' });
      await waitUntil(() => summary.matches(':active'), 'the summary never reported :active');
      await waitUntil(() => getComputedStyle(summary).backgroundColor === expected, 'the pressed fill ignored the hover token');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('marks the hovered summary with a system outline under forced colors', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Forced">Body</lr-details>`);
    const summary = el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      await hoverUntilMatched(summary, 'pointer did not reach the summary');
      await waitUntil(() => getComputedStyle(summary).outlineStyle !== 'none', 'hover drew no forced-colors outline');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
