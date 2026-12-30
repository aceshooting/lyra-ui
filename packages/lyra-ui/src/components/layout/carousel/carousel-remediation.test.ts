import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-carousel.js';
import '../../lr-carousel-item.js';
import '../../lr-input.js';
import type { LyraCarousel } from '../../lr-carousel.js';
import { appendLoopClones, loopCloneFor } from './carousel-loop.js';

it('leaves modified viewport navigation keys to the browser or app', async () => {
  const el = await fixture<LyraCarousel>(html`
    <lr-carousel style="inline-size: 24rem">
      <lr-carousel-item>First</lr-carousel-item>
      <lr-carousel-item>Second</lr-carousel-item>
    </lr-carousel>
  `);
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
  await focusByKeyboard(viewport);
  for (const [key, modifier] of [
    ['ArrowRight', { altKey: true }],
    ['End', { ctrlKey: true }],
    ['ArrowRight', { metaKey: true }],
    ['End', { shiftKey: true }],
  ] as const) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...modifier });
    viewport.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
    expect(el.currentSlide).to.equal(0);
  }
});

describe('descendant keyboard ownership', () => {
  const editors = [
    ['input', html`<input aria-label="Caption" value="abc">`],
    ['textarea', html`<textarea aria-label="Caption">abc</textarea>`],
    ['contenteditable', html`<div contenteditable="true" role="textbox" aria-label="Caption">abc</div>`],
    ['custom input', html`<lr-input label="Caption" value="abc"></lr-input>`],
  ] as const;
  for (const [name, editorTemplate] of editors) {
    for (const placement of ['wrapped', 'slide root'] as const) {
    for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      it(`leaves ${key} in a focused ${name} (${placement})`, async () => {
        const el = await fixture<LyraCarousel>(html`
          <lr-carousel current-slide="1" style="inline-size: 24rem; --lr-transition-normal: 0ms;">
            <lr-carousel-item>First</lr-carousel-item>
            ${placement === 'wrapped' ? html`<lr-carousel-item>${editorTemplate}</lr-carousel-item>` : editorTemplate}
            <lr-carousel-item>Third</lr-carousel-item>
          </lr-carousel>
        `);
        await settlePointer();
        const editor = (placement === 'wrapped' ? el.children[1]!.firstElementChild : el.children[1]) as HTMLElement;
        editor.focus();
        if (editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement) editor.setSelectionRange(1, 1);
        let changes = 0;
        el.addEventListener('lr-slide-change', () => changes++);
        await sendKeys({ press: key });
        await el.updateComplete;
        await settlePointer();
        expect(el.currentSlide).to.equal(1);
        expect(document.activeElement === editor).to.equal(true);
        expect(changes).to.equal(0);
        if (editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement) {
          expect(editor.selectionStart).to.equal(key === 'ArrowRight' ? 2 : key === 'End' ? 3 : 0);
        }
      });
    }
    }
  }

  for (const direction of ['ltr', 'rtl'] as const) {
    for (const orientation of ['horizontal', 'vertical'] as const) {
      it(`retains ${direction} ${orientation} viewport navigation`, async () => {
        const el = await fixture<LyraCarousel>(html`
          <lr-carousel dir=${direction} orientation=${orientation}
            style="inline-size: 24rem; block-size: 12rem; --lr-transition-normal: 0ms;">
            <div>First</div><div>Second</div><div>Third</div>
          </lr-carousel>
        `);
        const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
        viewport.focus();
        const forward = orientation === 'vertical' ? 'ArrowDown' : direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
        await sendKeys({ press: forward });
        await waitUntil(() => el.currentSlide === 1, 'The viewport advances one slide');
        await sendKeys({ press: 'End' });
        await waitUntil(() => el.currentSlide === 2, 'End selects the last slide');
        await sendKeys({ press: 'Home' });
        await waitUntil(() => el.currentSlide === 0, 'Home selects the first slide');
        expect(el.shadowRoot!.activeElement === viewport).to.equal(true);
      });
    }
  }

  for (const key of ['ArrowUp', 'ArrowDown']) {
    it(`leaves vertical ${key} with a descendant textarea`, async () => {
      const el = await fixture<LyraCarousel>(html`
        <lr-carousel orientation="vertical" current-slide="1" style="inline-size: 24rem; block-size: 12rem;">
          <div>First</div><div><textarea aria-label="Caption">first\nsecond</textarea></div><div>Third</div>
        </lr-carousel>
      `);
      const editor = el.querySelector('textarea')!;
      editor.focus();
      await sendKeys({ press: key });
      await el.updateComplete;
      await settlePointer();
      expect(el.currentSlide).to.equal(1);
      expect(document.activeElement === editor).to.equal(true);
    });
  }
});

describe('carousel slide reconciliation and scrolling', () => {
  const viewportOf = (el: LyraCarousel): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
  const offsetOf = (el: LyraCarousel, slide: Element): number =>
    slide.getBoundingClientRect().left - viewportOf(el).getBoundingClientRect().left;
  const scrollEnd = (el: LyraCarousel): void => {
    viewportOf(el).dispatchEvent(new Event('scrollend'));
  };

  for (const method of ['goToSlide', 'next', 'previous'] as const) {
    it(`reports the slide selected by ${method}() before the first render after applying slide states`, async () => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const el = document.createElement('lr-carousel');
      const slides = ['A', 'B', 'C'].map(textContent => Object.assign(document.createElement('div'), { textContent }));
      el.append(...slides);
      if (method === 'previous') el.currentSlide = 2;
      const seen: unknown[] = [];
      el.addEventListener('lr-slide-change', event => {
        const { index, slide } = event.detail;
        seen.push([index, el.currentSlide, slide === slides[1], event.bubbles, event.composed, event.cancelable,
          slides.map(item => [item.inert, item.getAttribute('aria-hidden')])]);
      });
      if (method === 'goToSlide') {
        el.goToSlide(1, 'instant');
        host.append(el);
      } else {
        host.append(el);
        el[method]('instant');
      }
      expect(el.currentSlide).to.equal(1);
      await el.updateComplete;
      await el.updateComplete;
      expect(seen).to.deep.equal([[1, 1, true, true, true, false, [[true, 'true'], [false, null], [true, 'true']]]]);
    });
  }

  for (const change of ['later move', 'direct write', 'replacement'] as const) {
    it(`discards a superseded slide change before initial reconciliation (${change})`, async () => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const el = document.createElement('lr-carousel');
      const target = document.createElement('div');
      el.append(document.createElement('div'), target, document.createElement('div'));
      const seen: number[] = [];
      el.addEventListener('lr-slide-change', event => seen.push(event.detail.index));
      host.append(el);
      el.next('instant');
      if (change === 'later move') el.next('instant');
      else if (change === 'direct write') {
        el.currentSlide = 2;
        el.currentSlide = 1;
      } else target.replaceWith(document.createElement('div'));
      await el.updateComplete;
      await el.updateComplete;
      expect(seen).to.deep.equal(change === 'later move' ? [2] : []);
      expect(el.currentSlide).to.equal(change === 'later move' ? 2 : 1);
    });
  }

  it('keeps a second move made by the first slide change listener during initialization', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-carousel');
    el.append(document.createElement('div'), document.createElement('div'), document.createElement('div'));
    const changes: number[] = [];
    el.addEventListener('lr-slide-change', event => {
      changes.push(event.detail.index);
      if (changes.length === 1) el.next('instant');
    });
    host.append(el);
    el.previous('instant');
    el.next('instant');
    await el.updateComplete;
    await el.updateComplete;
    expect(changes).to.deep.equal([1, 2]);
    expect(el.currentSlide).to.equal(2);
    expect([...el.children].map(slide => slide.hasAttribute('inert'))).to.deep.equal([true, true, false]);
  });

  it('declines loop snapshots of slides that carry a slot and matches only clone roots', () => {
    const slide = (markup: string): HTMLElement => Object.assign(document.createElement('div'), { innerHTML: markup });
    const before = document.createElement('span');
    const after = document.createElement('span');
    // A copied slot would join the carousel's shadow tree and claim its light-DOM content.
    appendLoopClones(before, after, [
      slide('One <span data-carousel-index="1">nested</span>'),
      slide('Two'),
      slide('Three <slot name="caption"></slot>'),
    ], 1);
    expect([before.childElementCount, after.childElementCount]).to.deep.equal([0, 1]);
    expect(loopCloneFor(after, 0) === after.firstElementChild).to.equal(true);
    expect(loopCloneFor(after, 1) === undefined).to.equal(true);
  });

  it('releases a scroll target the finished scroll could not reach', async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel style="inline-size: 300px"><div>A</div><div>B</div><div>C</div></lr-carousel>`);
    const slides = [...el.children];
    el.goToSlide(2, 'instant');
    await el.updateComplete;
    const viewport = viewportOf(el);
    viewport.scrollBy({ left: offsetOf(el, slides[0]!), behavior: 'instant' });
    scrollEnd(el);
    viewport.scrollBy({ left: offsetOf(el, slides[1]!), behavior: 'instant' });
    scrollEnd(el);
    await waitUntil(() => el.currentSlide === 1, 'a later settled scroll was never adopted');
  });

  it('aligns to a slide a change listener requests while a scrolled slide is adopted', async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel style="inline-size: 300px"><div>A</div><div>B</div><div>C</div></lr-carousel>`);
    const slides = [...el.children];
    el.addEventListener('lr-slide-change', () => el.goToSlide(2, 'instant'), { once: true });
    viewportOf(el).scrollBy({ left: offsetOf(el, slides[1]!), behavior: 'instant' });
    scrollEnd(el);
    await el.updateComplete;
    await waitUntil(() => Math.abs(offsetOf(el, slides[2]!)) < 2, 'the requested slide was never aligned');
    expect(el.currentSlide).to.equal(2);
  });

  it('announces a new active slide after removal or insertion, once its state is applied', async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel style="inline-size: 300px"><div>A</div><div>B</div><div>C</div></lr-carousel>`);
    el.goToSlide(1, 'instant');
    await el.updateComplete;
    const events: { index: number; text: string | null; inert: boolean; slides: number }[] = [];
    el.addEventListener('lr-slide-change', (event) => {
      const { index, slide } = (event as CustomEvent<{ index: number; slide: HTMLElement }>).detail;
      events.push({ index, text: slide.textContent, inert: slide.inert, slides: el.slides });
    });
    el.children[1]!.remove();
    await waitUntil(() => events.length > 0, 'removing the active slide changed it silently');
    expect(events).to.deep.equal([{ index: 1, text: 'C', inert: false, slides: 2 }]);
    el.prepend(Object.assign(document.createElement('div'), { textContent: 'Z' }));
    await waitUntil(() => events.length > 1, 'an insertion before the active slide moved it silently');
    expect(events[1]).to.deep.equal({ index: 2, text: 'C', inert: false, slides: 3 });
    expect(el.currentSlide).to.equal(2);
  });

  it('applies hidden-slide state before announcing the replacement slide', async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel style="inline-size: 300px"><div>A</div><div>B</div><div>C</div></lr-carousel>`);
    el.goToSlide(1, 'instant');
    await el.updateComplete;
    let observed: unknown[] = [];
    el.addEventListener('lr-slide-change', (event) => {
      const { index, slide } = (event as CustomEvent<{ index: number; slide: HTMLElement }>).detail;
      observed = [index, slide.textContent, slide.inert, el.slides];
    }, { once: true });
    const changed = oneEvent(el, 'lr-slide-change');
    (el.children[1] as HTMLElement).hidden = true;
    await changed;
    expect(observed).to.deep.equal([1, 'C', false, 2]);
  });

  it('drags at the layout scale of a transformed ancestor', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="transform: scale(0.5); transform-origin: 0 0">
      <lr-carousel mouse-dragging style="inline-size: 320px"><div>One</div><div>Two</div><div>Three</div></lr-carousel>
    </div>`);
    const el = wrapper.querySelector<LyraCarousel>('lr-carousel')!;
    await el.updateComplete;
    const viewport = viewportOf(el);
    const targets: number[] = [];
    viewport.scrollTo = ((options: ScrollToOptions) => { targets.push(options.left ?? NaN); }) as typeof viewport.scrollTo;
    const pointer = (type: string, clientX: number): void => {
      viewport.dispatchEvent(new PointerEvent(type, { pointerId: 31, pointerType: 'mouse', isPrimary: true, button: 0, clientX, bubbles: true }));
    };
    try {
      pointer('pointerdown', 200);
      pointer('pointermove', 150);
      expect(targets).to.deep.equal([100]);
    } finally {
      pointer('pointerup', 150);
      Reflect.deleteProperty(viewport, 'scrollTo');
    }
  });

  it('falls back to the localized region name for a whitespace-only host aria-label', async () => {
    const plain = await fixture<LyraCarousel>(html`<lr-carousel><div>One</div></lr-carousel>`);
    const el = await fixture<LyraCarousel>(html`<lr-carousel aria-label="   "><div>One</div></lr-carousel>`);
    const region = (carousel: LyraCarousel): string | null =>
      carousel.shadowRoot!.querySelector('[part~="carousel"]')!.getAttribute('aria-label');
    expect(region(el)).to.equal(region(plain));
    expect(region(el)?.trim()).to.not.equal('');
  });

  it('leaves presses on disclosure summaries and media controls to those controls', async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel mouse-dragging style="inline-size: 320px">
      <div><details><summary>More</summary>Body</details><audio controls aria-label="Clip"></audio></div><div>Two</div>
    </lr-carousel>`);
    const viewport = viewportOf(el);
    for (const target of [el.querySelector('summary')!, el.querySelector('audio')!]) {
      target.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 41, pointerType: 'mouse', isPrimary: true, button: 0, clientX: 100, bubbles: true, composed: true,
      }));
      expect(viewport.hasAttribute('data-dragging'), target.localName).to.equal(false);
      viewport.dispatchEvent(new PointerEvent('pointerup', { pointerId: 41, pointerType: 'mouse', bubbles: true }));
    }
  });

  it('pads the autoplay pill from the spacing scale', async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel autoplay autoplay-interval="60000"
      style="inline-size: 300px; --lr-space-s: 11px"><div>One</div><div>Two</div></lr-carousel>`);
    const style = getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part~="autoplay-button"]')!);
    expect([style.paddingInlineStart, style.paddingInlineEnd, style.paddingBlockStart]).to.deep.equal(['11px', '11px', '0px']);
  });

  it('re-renders without rewriting unchanged slide attributes', async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel>
      <lr-carousel-item>One</lr-carousel-item><lr-carousel-item>Two</lr-carousel-item><div>Three</div>
    </lr-carousel>`);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    const records: string[] = [];
    const observer = new MutationObserver((list) => records.push(...list.map((record) => record.attributeName ?? record.type)));
    for (const slide of el.children) observer.observe(slide, { attributes: true });
    el.requestUpdate();
    await el.updateComplete;
    records.push(...observer.takeRecords().map((record) => record.attributeName ?? record.type));
    observer.disconnect();
    expect(records).to.deep.equal([]);
  });

  it('stops the old-document autoplay interval and rebinds visibility tracking on adoption', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameWin = frame.contentWindow!;
    const frameDoc = frame.contentDocument!;
    const oldOriginalSet = window.setInterval;
    const oldOriginalClear = window.clearInterval;
    const newOriginalSet = frameWin.setInterval;
    let oldCleared = 0;
    let newStarted = 0;
    window.clearInterval = ((id?: number) => {
      oldCleared += 1;
      return oldOriginalClear.call(window, id);
    }) as typeof window.clearInterval;
    frameWin.setInterval = ((handler: TimerHandler, timeout?: number) => {
      newStarted += 1;
      return newOriginalSet.call(frameWin, handler, timeout);
    }) as typeof frameWin.setInterval;
    const el = await fixture<LyraCarousel>(html`<lr-carousel autoplay autoplay-interval="60000" style="inline-size: 300px">
      <div>One</div><div>Two</div>
    </lr-carousel>`);
    try {
      const beforeClears = oldCleared;
      frameDoc.body.append(el);
      await el.updateComplete;
      expect(oldCleared, 'old-document interval cleared on adoption').to.be.greaterThan(beforeClears);
      expect(newStarted, 'autoplay restarted on destination window').to.be.greaterThan(0);
    } finally {
      el.remove();
      window.setInterval = oldOriginalSet;
      window.clearInterval = oldOriginalClear;
      frameWin.setInterval = newOriginalSet;
      frame.remove();
    }
  });
});

describe('current pagination dot pointer feedback', () => {
  afterEach(async () => { await resetMouse(); });
  const mount = (style = '') => fixture<LyraCarousel>(html`<lr-carousel pagination
    style=${`inline-size: 300px; --lr-transition-interactive: none; ${style}`}>
    <div>A</div><div>B</div><div>C</div></lr-carousel>`);
  const dotOf = (item: Element): HTMLElement => item.querySelector<HTMLElement>('[part="indicator-dot"]')!;

  it('deepens the current dot from its own fill while pressed and keeps its paint under hover', async () => {
    const el = await mount('--lr-carousel-indicator-current-bg: rgb(200, 0, 0)');
    const item = el.shadowRoot!.querySelector<HTMLElement>('[part~="pagination-item-active"]')!;
    const dot = dotOf(item);
    expect(getComputedStyle(dot).backgroundColor).to.equal('rgb(200, 0, 0)');
    await hoverUntilMatched(item, 'the current pagination item never registered :hover');
    expect(getComputedStyle(dot).backgroundColor, 'hover keeps the current paint').to.equal('rgb(200, 0, 0)');
    await sendMouse({ type: 'down' });
    try {
      await waitUntil(() => item.matches(':active'), 'press never activated the current item');
      await waitUntil(() => getComputedStyle(dot).backgroundColor !== 'rgb(200, 0, 0)', 'press changes the current dot');
      const [r, g, b] = getComputedStyle(dot).backgroundColor.match(/[\d.]+/g)!.map(Number);
      expect(r! > g! && r! > b!, 'the pressed fill keeps the current hue').to.equal(true);
    } finally {
      await sendMouse({ type: 'up' });
    }
  });

  it('still paints resting dots from the pagination pointer tokens', async () => {
    const el = await mount('--lr-carousel-pagination-hover-bg: rgb(1, 2, 3)');
    const item = el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="pagination-item"]')[1]!;
    await hoverUntilMatched(item, 'the resting pagination item never registered :hover');
    await waitUntil(() => getComputedStyle(dotOf(item)).backgroundColor === 'rgb(1, 2, 3)', 'hover token reaches a resting dot');
  });
});

describe('loop clone freshness and safety', () => {
  it('refreshes loop clones when a managed attribute changes on slide content', async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel loop style="inline-size: 300px"><div>One <span hidden>secret</span></div><div>Two</div><div>Three</div></lr-carousel>`);
    const cloneSpan = () => el.shadowRoot!.querySelector('[data-carousel-clone="after"][data-carousel-index="0"] span');
    await waitUntil(() => cloneSpan() !== null, 'the first slide is cloned after the last');
    el.children[0]!.querySelector('span')!.removeAttribute('hidden');
    await waitUntil(() => cloneSpan()?.hasAttribute('hidden') === false, 'the clone follows the unhidden descendant');
  });

  it('declines loop snapshots of dialogs, popovers, customized built-ins and shadow hosts', () => {
    const slide = (markup: string): HTMLElement => Object.assign(document.createElement('div'), { innerHTML: markup });
    const host = slide('Host <div class="host"></div>');
    host.querySelector('.host')!.attachShadow({ mode: 'open' }).textContent = 'shadow';
    for (const candidate of [
      slide('Dialog <dialog open>Open</dialog>'),
      slide('Popover <div popover>Tip</div>'),
      slide('Built-in <button is="w10-fancy-button">Go</button>'),
      host,
    ]) {
      const before = document.createElement('span');
      const after = document.createElement('span');
      appendLoopClones(before, after, [candidate], 1);
      expect([before.childElementCount, after.childElementCount], candidate.textContent ?? '').to.deep.equal([0, 0]);
    }
  });
});

it('resumes non-loop autoplay after leaving the final page', async () => {
  const originalSetInterval = window.setInterval;
  const originalClearInterval = window.clearInterval;
  let tick: (() => void) | undefined;
  window.setInterval = ((handler: TimerHandler) => {
    if (typeof handler === 'function') tick = () => handler();
    return 72;
  }) as typeof window.setInterval;
  window.clearInterval = (() => { tick = undefined; }) as typeof window.clearInterval;
  try {
    const el = await fixture<LyraCarousel>(html`<lr-carousel autoplay autoplay-interval="1000" style="inline-size: 300px">
      <div>One</div><div>Two</div>
    </lr-carousel>`);
    const timer = () => (el as unknown as { timer?: number }).timer;
    tick!();
    await el.updateComplete;
    expect(el.currentSlide).to.equal(1);
    expect(timer(), 'the final page stops the timer').to.equal(undefined);
    el.previous();
    await el.updateComplete;
    expect(el.currentSlide).to.equal(0);
    expect(timer(), 'returning from the final page re-arms autoplay').to.equal(72);
    el.currentSlide = 1;
    await el.updateComplete;
    tick?.();
    el.currentSlide = 0;
    await el.updateComplete;
    expect(timer(), 'a property return re-arms autoplay too').to.equal(72);
  } finally {
    window.setInterval = originalSetInterval;
    window.clearInterval = originalClearInterval;
  }
});

it('renders no template whitespace with every control under pre-wrap', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-carousel autoplay navigation pagination style="inline-size: 300px"><div>A</div><div>B</div><div>C</div></lr-carousel></div>`);
  const el = wrapper.querySelector<LyraCarousel>('lr-carousel')!;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="pagination"]') !== null).to.equal(true);
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
});

it('arms no autoplay timer while a non-looping carousel rests on its final page', async () => {
  const timer = (el: LyraCarousel): unknown => (el as unknown as { timer?: unknown }).timer;
  const el = await fixture<LyraCarousel>(html`<lr-carousel autoplay autoplay-interval="60000" current-slide="1"
    style="inline-size: 300px; --lr-transition-normal: 0ms"><div>One</div><div>Two</div></lr-carousel>`);
  expect(el.currentSlide).to.equal(1);
  expect(timer(el), 'mounted on the final page').to.equal(undefined);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  base.dispatchEvent(new PointerEvent('pointerenter'));
  base.dispatchEvent(new PointerEvent('pointerleave'));
  expect(timer(el), 'pointer left on the final page').to.equal(undefined);
  el.currentSlide = 0;
  await el.updateComplete;
  expect(timer(el), 'moved back to the first page').to.not.equal(undefined);
  el.currentSlide = 1;
  await el.updateComplete;
  expect(timer(el), 'arrived at the final page').to.equal(undefined);
  el.loop = true;
  await el.updateComplete;
  expect(timer(el), 'a looping carousel keeps playing').to.not.equal(undefined);
});
