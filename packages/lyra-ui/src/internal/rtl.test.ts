import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../components/lr-masonry.js';
import '../components/lr-rating.js';
import '../components/lr-time-range.js';
import type { LyraElement } from './lyra-element.js';
import { isRtl, rtlAwarePlacement } from './rtl.js';

it('reads the resolved direction off the element, not a fixed default', async () => {
  const ltr = await fixture(html`<div dir="ltr"></div>`);
  const rtl = await fixture(html`<div dir="rtl"></div>`);
  expect(isRtl(ltr)).to.be.false;
  expect(isRtl(rtl)).to.be.true;
});

it('inherits direction from an ancestor when not set directly on the element', async () => {
  const wrapper = await fixture(html`<div dir="rtl"><span></span></div>`);
  const child = wrapper.querySelector('span')!;
  expect(isRtl(child)).to.be.true;
});

it('resolves an adopted element through its owner window without consulting the ambient window', () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const foreignWindow = iframe.contentWindow!;
  const foreignDocument = iframe.contentDocument!;
  const ambientDescriptor = Object.getOwnPropertyDescriptor(window, 'getComputedStyle');
  const ownerDescriptor = Object.getOwnPropertyDescriptor(foreignWindow, 'getComputedStyle');
  const ownerGetComputedStyle = foreignWindow.getComputedStyle.bind(foreignWindow);
  let ownerCalls = 0;
  const element = foreignDocument.createElement('div');
  element.dir = 'rtl';
  foreignDocument.body.append(element);

  Object.defineProperty(window, 'getComputedStyle', {
    configurable: true,
    value() {
      throw new Error('ambient getComputedStyle used');
    },
  });
  Object.defineProperty(foreignWindow, 'getComputedStyle', {
    configurable: true,
    value(target: Element, pseudo?: string | null) {
      ownerCalls += 1;
      return ownerGetComputedStyle(target, pseudo);
    },
  });

  try {
    expect(isRtl(element)).to.equal(true);
    expect(ownerCalls).to.be.greaterThan(0);
  } finally {
    if (ambientDescriptor) Object.defineProperty(window, 'getComputedStyle', ambientDescriptor);
    if (ownerDescriptor) Object.defineProperty(foreignWindow, 'getComputedStyle', ownerDescriptor);
    element.remove();
    iframe.remove();
  }
});

describe('rtlAwarePlacement', () => {
  it('passes a left/right placement through unchanged under LTR', async () => {
    const ltr = await fixture(html`<div dir="ltr"></div>`);
    expect(rtlAwarePlacement('right-start', ltr)).to.equal('right-start');
    expect(rtlAwarePlacement('left-end', ltr)).to.equal('left-end');
  });

  it('swaps a left/right placement, preserving its alignment suffix, under RTL', async () => {
    const rtl = await fixture(html`<div dir="rtl"></div>`);
    expect(rtlAwarePlacement('right-start', rtl)).to.equal('left-start');
    expect(rtlAwarePlacement('left-end', rtl)).to.equal('right-end');
    expect(rtlAwarePlacement('left', rtl)).to.equal('right');
  });

  it('leaves a top/bottom placement unchanged under RTL', async () => {
    const rtl = await fixture(html`<div dir="rtl"></div>`);
    expect(rtlAwarePlacement('bottom-start', rtl)).to.equal('bottom-start');
    expect(rtlAwarePlacement('top-end', rtl)).to.equal('top-end');
  });

  it('skips getComputedStyle for top/bottom placements and when direction is pre-resolved', async () => {
    const el = await fixture<HTMLDivElement>(html`<div dir="ltr"></div>`);
    const orig = window.getComputedStyle;
    let calls = 0;
    window.getComputedStyle = function counted(this: Window, target: Element, pseudo?: string | null) {
      calls += 1;
      return orig.call(window, target, pseudo);
    } as typeof window.getComputedStyle;
    try {
      expect(rtlAwarePlacement('bottom', el)).to.equal('bottom');
      expect(rtlAwarePlacement('top-start', el)).to.equal('top-start');
      expect(rtlAwarePlacement('right-start', el, 'rtl')).to.equal('left-start');
      expect(rtlAwarePlacement('left-end', el, 'ltr')).to.equal('left-end');
      expect(calls, 'zero getComputedStyle calls when direction-agnostic or pre-resolved').to.equal(0);
    } finally {
      window.getComputedStyle = orig;
    }
  });
});

it('reads an explicit direction on a detached element', () => {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('dir', 'rtl');
  const child = wrapper.appendChild(document.createElement('span'));
  expect(isRtl(child)).to.equal(true);
});

describe('geometry under a CSS direction that differs from the dir attribute', () => {
  const press = (part: string, value: string, before: unknown, after: unknown) => async (el: LyraElement) => {
    // As with `::part(base)`: the direction of the part itself counts, not only the host's.
    el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.style.direction = 'rtl';
    const target = el.shadowRoot!.querySelector(part)!;
    expect(Reflect.get(el, value)).to.equal(before);
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    expect(Reflect.get(el, value)).to.equal(after);
  };
  for (const [markup, check] of [
    [html`<lr-rating dir="ltr" value="2"></lr-rating>`, press('[part~="base"]', 'value', 2, 3)],
    [html`<lr-time-range dir="ltr" min="0" max="100" step="1" start="20" end="60"></lr-time-range>`,
      press('[part="handle-start"]', 'start', 20, 21)],
    [html`<lr-masonry dir="ltr" style="direction: rtl; inline-size: 300px" columns="3" gap="0"><div>1</div><div>2</div><div>3</div></lr-masonry>`,
      async (el: LyraElement) => {
        const lefts = () => [...el.children].map(item => Math.round(item.getBoundingClientRect().left - el.getBoundingClientRect().left));
        await waitUntil(() => lefts().join() === '200,100,0', 'columns run from the right edge');
      }],
  ] as const) {
    it(`${/<([\w-]+)/.exec(markup.strings[0]!)![1]} follows the CSS`, async () => {
      const el = await fixture<LyraElement>(markup);
      await el.updateComplete;
      await check(el);
    });
  }
});
