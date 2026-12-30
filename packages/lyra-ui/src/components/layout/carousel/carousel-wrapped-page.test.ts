import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { holdFrames } from '../../../../test/frames.js';
import { hoverUntilMatched, resetMouse, sendWheel } from '../../../../test/wtr-mouse.js';
import type { LyraCarousel } from './carousel.class.js';
import '../../lr-carousel.js';
import '../../lr-carousel-item.js';

const slidesOf = (el: LyraCarousel) => [...el.children] as HTMLElement[];
const viewportOf = (el: LyraCarousel) => el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
/** Distance from the viewport start in CSS pixels, along the reading direction. */
function offsetOf(el: LyraCarousel, slide: HTMLElement, view = viewportOf(el).getBoundingClientRect()): number {
  const box = slide.getBoundingClientRect();
  if (el.orientation === 'vertical') return box.top - view.top;
  return getComputedStyle(viewportOf(el)).direction === 'rtl' ? view.right - box.right : box.left - view.left;
}
/** Where a slide starts inside the viewport, in pages. */
function startOf(el: LyraCarousel, slide: HTMLElement): number {
  const view = viewportOf(el).getBoundingClientRect();
  return offsetOf(el, slide, view) / (el.orientation === 'vertical' ? view.height : view.width);
}
/** Waits until slide `index` starts the page and `wrapped` slides stand behind the last one. */
async function atRest(el: LyraCarousel, index: number, wrapped: number): Promise<void> {
  // A smooth scroll may still be moving as it enters the alignment tolerance.
  const aligned = () => el.currentSlide === index && Math.abs(offsetOf(el, slidesOf(el)[index]!)) <= 2 &&
    el.querySelectorAll('[data-carousel-wrapped]').length === wrapped;
  await waitUntil(async () => {
    if (!aligned()) return false;
    const viewport = viewportOf(el);
    const { scrollLeft, scrollTop } = viewport;
    await nextFrame();
    return aligned() && scrollLeft === viewport.scrollLeft && scrollTop === viewport.scrollTop;
  }, `slide ${index} at rest`, { timeout: 4000 });
}
/** A second native scroll can begin after scrollend and pull the page away again. */
async function staysAligned(el: LyraCarousel, index: number): Promise<void> {
  const active = slidesOf(el)[index]!;
  for (let frame = 1; frame <= 5; frame++) {
    await nextFrame();
    expect(el.currentSlide, `slide at frame ${frame}`).to.equal(index);
    expect(Math.abs(offsetOf(el, active)), `offset at frame ${frame}`).to.be.at.most(2);
  }
  expect(getComputedStyle(viewportOf(el)).scrollSnapType).to.contain('mandatory');
}
const link = (name: string) => html`<a href="#${name}" style="display:block;block-size:100%">${name}</a>`;
const plain = () => html`${['A', 'B', 'C'].map(name => html`<div>${link(name)}</div>`)}`;
const items = () => html`${['A', 'B', 'C'].map(name => html`<lr-carousel-item>${link(name)}</lr-carousel-item>`)}`;

for (const [name, slides, dir, orientation] of [
  ['plain slides', plain, 'ltr', 'horizontal'],
  ['plain slides in RTL', plain, 'rtl', 'horizontal'],
  ['plain slides in a column', plain, 'ltr', 'vertical'],
  ['slides without copies', items, 'ltr', 'horizontal'],
] as const) {
  it(`shows the real first slide after the last one: ${name}`, async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel loop slides-per-page="2" dir=${dir} orientation=${orientation}
      style="inline-size:400px;block-size:240px;--slide-gap:0px">${slides()}</lr-carousel>`);
    await atRest(el, 0, 0);
    const [first, , last] = slidesOf(el) as [HTMLElement, HTMLElement, HTMLElement];
    const changes: number[] = [];
    el.addEventListener('lr-slide-change', event => changes.push(event.detail.index));
    for (const move of [() => el.goToSlide(2, 'instant'), () => el.previous('instant'), () => el.previous('smooth')]) {
      move();
      await atRest(el, 2, 1);
      expect(startOf(el, first)).to.be.closeTo(0.5, 0.02);
      expect([first.inert, last.inert]).to.deep.equal([false, false]);
      const box = first.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      expect(first.contains(hit), 'the visible link is the real one').to.equal(true);
      el.next('instant');
      await atRest(el, 0, 0);
      expect(startOf(el, slidesOf(el)[1]!)).to.be.closeTo(0.5, 0.02);
    }
    expect(changes).to.deep.equal([2, 0, 2, 0, 2, 0]);
    el.goToSlide(2, 'instant');
    await atRest(el, 2, 1);
    el.loop = false;
    await atRest(el, 1, 0);
    el.loop = true;
    el.goToSlide(2, 'instant');
    await staysAligned(el, 2);
    expect(startOf(el, first)).to.be.closeTo(0.5, 0.02);
    expect(first.hasAttribute('data-carousel-wrapped')).to.equal(true);
    expect(changes).to.deep.equal([2, 0, 2, 0, 2, 0, 2, 1, 2]);
    el.remove();
    expect(first.hasAttribute('data-carousel-wrapped')).to.equal(false);
  });
}

it('stops copying at the first slide that cannot be copied from each end', async () => {
  const el = await fixture<LyraCarousel>(html`<lr-carousel loop slides-per-page="4">
    <div>A</div><div>B</div><lr-carousel-item>C</lr-carousel-item><div>D</div><div>E</div>
  </lr-carousel>`);
  const copies = (side: string) => [...el.shadowRoot!.querySelectorAll(`[data-carousel-clone="${side}"]`)]
    .map(slide => slide.textContent);
  expect(copies('before')).to.deep.equal(['D', 'E']);
  expect(copies('after')).to.deep.equal(['A', 'B']);
});

it('aligns wrapped slides and arrow keys with the scroll container direction', async () => {
  const el = await fixture<LyraCarousel>(html`<lr-carousel dir="ltr" loop slides-per-page="2"
    style="inline-size:400px;block-size:240px;--slide-gap:0px">${items()}</lr-carousel>`);
  await atRest(el, 0, 0);
  const viewport = viewportOf(el);
  viewport.style.direction = 'rtl';
  el.goToSlide(2, 'instant');
  await atRest(el, 2, 1);
  expect(startOf(el, slidesOf(el)[0]!)).to.be.closeTo(0.5, 0.02);
  viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(el.currentSlide).to.equal(1);
});

for (const [orientation, dir, input] of [
  ['horizontal', 'rtl', 'ArrowLeft'],
  ['vertical', 'ltr', 'swipe'],
] as const) {
  it(`accepts a new ${input} before the frame after returning from the last page`, async () => {
    const el = await fixture<LyraCarousel>(html`<lr-carousel loop slides-per-page="2" data-lr-motion="reduce"
      orientation=${orientation} dir=${dir} style="inline-size:400px;block-size:240px;--slide-gap:0px">${plain()}</lr-carousel>`);
    await atRest(el, 0, 0);
    el.goToSlide(2, 'instant');
    await atRest(el, 2, 1);
    const viewport = viewportOf(el);
    const changes: number[] = [];
    el.addEventListener('lr-slide-change', event => changes.push(event.detail.index));
    const release = holdFrames();
    try {
      el.goToSlide(0, 'smooth');
      await el.updateComplete;
      // The first slide just moved back from the end. Snapping to its old position
      // can start a second native scroll after the instant correction has finished.
      expect(Math.abs(offsetOf(el, slidesOf(el)[0]!))).to.be.at.most(2);
      expect(getComputedStyle(viewport).scrollSnapType).to.equal('none');
      if (input === 'swipe') {
        viewport.dispatchEvent(new Event('touchstart'));
        expect(getComputedStyle(viewport).scrollSnapType).to.contain('mandatory');
        viewport.scrollBy({ top: viewport.clientHeight / 2, behavior: 'instant' });
        viewport.dispatchEvent(new Event('scrollend'));
      } else {
        viewport.dispatchEvent(new KeyboardEvent('keydown', { key: input, bubbles: true }));
      }
      expect(el.currentSlide).to.equal(1);
      await el.updateComplete;
    } finally {
      release();
    }
    await atRest(el, 1, 0);
    expect(getComputedStyle(viewport).scrollSnapType).to.contain('mandatory');
    expect(changes).to.deep.equal([0, 1]);
  });
}

it('keeps the active slide in place when copies appear or disappear without an index change', async () => {
  const el = await fixture<LyraCarousel>(html`<lr-carousel slides-per-page="2"
    style="inline-size:400px;block-size:240px;--slide-gap:0px">${plain()}</lr-carousel>`);
  await atRest(el, 0, 0);
  el.goToSlide(1, 'instant');
  await atRest(el, 1, 0);
  const active = slidesOf(el)[1]!;
  for (const loop of [true, false]) {
    el.loop = loop;
    await el.updateComplete;
    expect(Math.abs(offsetOf(el, active))).to.be.at.most(2);
    await staysAligned(el, 1);
  }
});

it('restores snapping when removed during an instant loop correction', async () => {
  const el = await fixture<LyraCarousel>(html`<lr-carousel loop slides-per-page="2"
    style="inline-size:400px;block-size:240px;--slide-gap:0px">${items()}</lr-carousel>`);
  await atRest(el, 0, 0);
  const parent = el.parentNode!;
  const viewport = viewportOf(el);
  const release = holdFrames();
  try {
    el.goToSlide(2, 'instant');
    await el.updateComplete;
    el.remove();
    parent.appendChild(el);
    expect(getComputedStyle(viewport).scrollSnapType).to.contain('mandatory');
  } finally {
    release();
  }
  await atRest(el, 2, 1);
  expect(getComputedStyle(viewport).scrollSnapType).to.contain('mandatory');
});

/** The part of the viewport that slides or visible copies cover, 0 to 1. */
function covered(el: LyraCarousel): number {
  const view = viewportOf(el).getBoundingClientRect();
  const [start, end] = el.orientation === 'vertical' ? ['top', 'bottom'] as const : ['left', 'right'] as const;
  return [...slidesOf(el), ...el.shadowRoot!.querySelectorAll<HTMLElement>('.loop-clones > *')]
    .filter(slide => getComputedStyle(slide).visibility !== 'hidden')
    .map(slide => slide.getBoundingClientRect())
    .reduce((sum, box) => sum + Math.max(0, Math.min(box[end], view[end]) - Math.max(box[start], view[start])), 0) /
    (view[end] - view[start]);
}

for (const [count, perPage] of [[3, 2], [5, 3]] as const) {
  // `plainFrom` is the first slide that gets a copy; the slides before it never do.
  for (const [dir, orientation, plainFrom] of [
    ['ltr', 'horizontal', 0], ['rtl', 'horizontal', 0], ['ltr', 'vertical', 0],
    ['ltr', 'horizontal', count], ['rtl', 'horizontal', count], ['ltr', 'vertical', count],
    ['ltr', 'horizontal', 1],
  ] as const) {
    // WebKit can start a carousel that copies only some of five slides on another page.
    if (count === 5 && plainFrom === 1) continue;
    const copied = plainFrom === 0;
    it(`leaves no gap when the user scrolls away: ${count}/${perPage} ${dir} ${orientation}, copies from ${plainFrom}`, async () => {
      const names = Array.from({ length: count }, (_unused, index) => `S${index}`);
      const el = await fixture<LyraCarousel>(html`<lr-carousel loop slides-per-page=${perPage} dir=${dir} orientation=${orientation}
        style="inline-size:420px;block-size:240px;--slide-gap:0px">${names.map((name, index) => index >= plainFrom
          ? html`<div>${link(name)}</div>` : html`<lr-carousel-item>${link(name)}</lr-carousel-item>`)}</lr-carousel>`);
      await atRest(el, 0, 0);
      const viewport = viewportOf(el);
      for (const slide of slidesOf(el)) slide.style.transition = 'all 5s';
      /** A held gesture: moves in small steps with snapping off, as a drag does, then lets go. */
      const scroll = async (slots: number, check?: () => void) => {
        const vertical = orientation === 'vertical';
        const step = (vertical ? viewport.clientHeight : viewport.clientWidth) / perPage / 5 * Math.sign(slots) * (dir === 'rtl' ? -1 : 1);
        viewport.style.scrollSnapType = 'none';
        const held = (event: Event) => event.stopPropagation();
        el.shadowRoot!.addEventListener('scrollend', held, { capture: true });
        for (let moved = 0; moved < Math.abs(slots) * 5; moved += 1) {
          viewport.scrollBy({ [vertical ? 'top' : 'left']: step, behavior: 'instant' });
          await nextFrame();
          await nextFrame();
          expect(covered(el), `step ${moved}`).to.be.closeTo(1, 0.02);
          check?.();
        }
        el.shadowRoot!.removeEventListener('scrollend', held, { capture: true });
        viewport.style.scrollSnapType = '';
      };
      const last = count - 1;
      const first = slidesOf(el)[0]!.querySelector('a')!;
      el.goToSlide(last, 'instant');
      await atRest(el, last, perPage - 1);
      expect(covered(el), 'at rest').to.be.closeTo(1, 0.02);
      first.focus({ preventScroll: true });
      let steps = 0;
      await scroll(-perPage, () => {
        steps += 1;
        if (steps === 1) expect(document.activeElement === first, 'focus stays').to.equal(true);
      });
      await atRest(el, last - perPage, 0);
      expect(covered(el)).to.be.closeTo(1, 0.02);
      el.goToSlide(last, 'instant');
      await atRest(el, last, perPage - 1);
      await scroll(1);
      // Without copies the track ends here, so the page stays as it is.
      const expected = copied ? 0 : last;
      await atRest(el, expected, copied ? 0 : perPage - 1);
      await staysAligned(el, expected);
      expect(covered(el)).to.be.closeTo(1, 0.02);
    });
  }
}

for (const [count, perPage, copied] of [[3, 2, true], [5, 3, true], [3, 2, false], [5, 3, false]] as const) {
  it(`settles where a wheel goes from a wrapped page: ${count}/${perPage}${copied ? '' : ' without copies'}`, async () => {
    const names = Array.from({ length: count }, (_unused, index) => `S${index}`);
    const el = await fixture<LyraCarousel>(html`<lr-carousel loop slides-per-page=${perPage}
      style="inline-size:420px;block-size:240px;--slide-gap:0px">${names.map(name => copied
        ? html`<div>${name}</div>` : html`<lr-carousel-item>${name}</lr-carousel-item>`)}</lr-carousel>`);
    await atRest(el, 0, 0);
    const last = count - 1;
    el.goToSlide(last, 'instant');
    await atRest(el, last, perPage - 1);
    const changes: number[] = [];
    el.addEventListener('lr-slide-change', event => changes.push(event.detail.index));
    const wheel = async (deltaX: number) => {
      const before = changes.length;
      await sendWheel({ deltaX });
      await waitUntil(() => changes.length > before, 'the slide changes', { timeout: 4000 });
      // wait-reason: long enough for a browser that follows a moved slide to show it.
      await aTimeout(400);
      await atRest(el, el.currentSlide, Math.max(0, el.currentSlide + perPage - count));
      expect(covered(el)).to.be.closeTo(1, 0.02);
    };
    try {
      await hoverUntilMatched(viewportOf(el), 'the viewport is under the pointer');
      if (copied) {
        await wheel(-420);
        expect(changes).to.deep.equal([last - perPage]);
      } else {
        // An engine can choose a nearer slide for one turn of the wheel, but every turn goes on.
        while (el.currentSlide > 0) await wheel(-420);
        expect(changes).to.deep.equal([...changes].sort((a, b) => b - a));
      }
    } finally {
      await resetMouse();
    }
  });
}

it('adopts a scroll to the slides behind the last one and returns to the first', async () => {
  const el = await fixture<LyraCarousel>(html`<lr-carousel loop slides-per-page="2"
    style="inline-size:400px;block-size:240px;--slide-gap:0px">${plain()}</lr-carousel>`);
  await atRest(el, 0, 0);
  el.goToSlide(2, 'instant');
  await atRest(el, 2, 1);
  const changes: number[] = [];
  el.addEventListener('lr-slide-change', event => changes.push(event.detail.index));
  viewportOf(el).scrollBy({ left: 200, behavior: 'instant' });
  await atRest(el, 0, 0);
  expect(changes).to.deep.equal([0]);
});

it('applies every slide state before lr-slide-change', async () => {
  const el = await fixture<LyraCarousel>(html`<lr-carousel style="inline-size:400px;block-size:240px">${plain()}</lr-carousel>`);
  await atRest(el, 0, 0);
  const seen: [number, boolean, string | null, boolean][] = [];
  el.addEventListener('lr-slide-change', ({ detail: { index, slide } }) => {
    slide.querySelector('a')!.focus({ preventScroll: true });
    seen.push([index, slide.inert, slide.getAttribute('aria-hidden'), document.activeElement === slide.querySelector('a')]);
  });
  el.next('instant');
  await atRest(el, 1, 0);
  viewportOf(el).focus({ preventScroll: true });
  await sendKeys({ press: 'End' });
  await atRest(el, 2, 0);
  viewportOf(el).scrollTo({ left: 0, behavior: 'instant' });
  await atRest(el, 0, 0);
  expect(seen).to.deep.equal([[1, false, null, true], [2, false, null, true], [0, false, null, true]]);
});
