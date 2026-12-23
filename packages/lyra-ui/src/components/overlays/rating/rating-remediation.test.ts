import { fixture, expect, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-rating.js';
import type { LyraRating } from '../../lr-rating.js';

for (const custom of [false, true]) {
  it(`keeps readonly validity and aria-invalid synchronized${custom ? ' with a custom error' : ''}`, async () => {
    const el = await fixture<LyraRating>(html`<lr-rating required aria-label="Authored score"></lr-rating>`);
    if (custom) el.setCustomValidity('Try again');
    el.reportValidity();
    for (const readonly of [true, false, true, false]) {
      el.readonly = readonly;
      await el.updateComplete;
      // A read-only rating is barred from validation, so a retained custom error is not announced.
      expect(el.getAttribute('aria-invalid')).to.equal(!readonly && !el.validity.valid ? 'true' : 'false');
      expect(el.validity.customError).to.equal(custom);
      expect(el.getAttribute('aria-label')).to.equal('Authored score');
    }
  });
}

it('renders the form story with an explicit independent reset value of two', async () => {
  const { InAForm } = await import('./rating.stories.js');
  const render = InAForm.render;
  if (typeof render !== 'function') throw new Error('The form story must render its example');
  const form = await fixture<HTMLFormElement>(Reflect.apply(render, undefined, [{}, {}]));
  const rating = form.querySelector<LyraRating>('lr-rating')!;
  expect(rating.defaultValue).to.equal(2);
  rating.value = 5;
  form.reset();
  await rating.updateComplete;
  expect(rating.value).to.equal(2);
});

const press = (el: LyraRating, key: string): void => {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};

it('snaps a fractional precision without leaking floating-point noise', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating precision="0.1" max="1" value="0.2" name="score"></lr-rating>`);
  press(el, 'ArrowRight');
  await el.updateComplete;
  expect(el.value).to.equal(0.3);
  expect(el.getAttribute('aria-valuenow')).to.equal('0.3');
});

it('exposes intrinsic invalidity only after the user has interacted', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating required aria-label="Score"></lr-rating>`);
  expect(el.getAttribute('aria-invalid')).to.equal('false');
  el.reportValidity();
  await el.updateComplete;
  expect(el.getAttribute('aria-invalid')).to.equal('true');
});

it('does not count the blur a fieldset disable forces as interaction', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-rating required aria-label="Score"></lr-rating></fieldset>`);
  const el = fieldset.querySelector('lr-rating')!;
  await focusByKeyboard(el);
  fieldset.disabled = true;
  fieldset.disabled = false;
  await el.updateComplete;
  expect(el.matches(':state(user-invalid)')).to.equal(false);
});

it('steps by ten precision units with PageUp and PageDown', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating max="50" value="5"></lr-rating>`);
  press(el, 'PageUp');
  expect(el.value).to.equal(15);
  press(el, 'PageDown');
  expect(el.value).to.equal(5);
});

for (const size of ['2xs', 'xs', 's']) {
  it(`keeps adjacent ${size} symbol centres at least 24px apart`, async () => {
    const el = await fixture<LyraRating>(html`<lr-rating size=${size}></lr-rating>`);
    const [first, second] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star"]')].map((star) => star.getBoundingClientRect());
    expect(second!.left + second!.width / 2 - (first!.left + first!.width / 2)).to.be.at.least(23.5);
  });
}

it('coerces numeric property bindings while keeping submitted values and rendered limits synchronized', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-rating name="score" label="Score" value="4.5" precision="0.5"></lr-rating></form>`);
  const el = form.querySelector<LyraRating>('lr-rating')!;
  let changes = 0; el.addEventListener('lr-change', () => changes++);
  for (const [bound, maximum, submitted] of [['3.9', 3, '3'], ['6', 6, '4.5'], ['invalid', 5, '4.5']] as const) {
    Reflect.set(el, 'max', bound);
    expect(new FormData(form).get('score')).to.equal(submitted);
    await el.updateComplete;
    expect(el.getAttribute('aria-valuemax')).to.equal(String(maximum));
    expect(el.getAttribute('aria-valuenow')).to.equal(submitted);
    expect(el.shadowRoot!.querySelectorAll('[part~="star"]').length).to.equal(maximum);
    expect(el.value).to.equal(4.5);
  }
  expect(changes).to.equal(0);
});

it('clears a nullable custom-validity binding without changing the rating or its submitted value', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-rating required label="Score" name="score" value="3"></lr-rating></form>`);
  const el = form.querySelector<LyraRating>('lr-rating')!;
  el.setCustomValidity('Choose a different score'); el.reportValidity(); await el.updateComplete;
  expect(el.validity.customError).to.equal(true); expect(el.getAttribute('aria-invalid')).to.equal('true');
  Reflect.apply(el.setCustomValidity, el, [null]); await el.updateComplete;
  expect(el.validity.valid).to.equal(true); expect(el.validationMessage).to.equal('');
  expect(el.getAttribute('aria-invalid')).to.equal('false');
  expect(el.value).to.equal(3); expect(new FormData(form).get('score')).to.equal('3');
});

const ratingBase = (el: LyraRating): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
const ratingStars = (el: LyraRating): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star"]')];
const ratingFills = (el: LyraRating): string =>
  ratingStars(el).map((star) => star.querySelector<HTMLElement>('[part="star-fill"]')!.style.inlineSize).join(',');

it('starts a hover preview from the symbol under the pointer, or from the committed rating over a gap', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating max="5" value="3"></lr-rating>`);
  const hovers: string[] = [];
  el.addEventListener('lr-hover', (event) => hovers.push(`${event.detail.phase}:${event.detail.value}`));
  const base = ratingBase(el);
  const [first, , , , fifth] = ratingStars(el).map((star) => star.getBoundingClientRect());
  // pointerenter does not bubble: the row's listener only ever sees the row itself as the target.
  const enter = (x: number, y: number): boolean =>
    base.dispatchEvent(new PointerEvent('pointerenter', { clientX: x, clientY: y, composed: true }));
  const leave = (): boolean => base.dispatchEvent(new PointerEvent('pointerleave', { composed: true }));
  // Just inside the row's top edge: within the hit-area floor, above the vertically centred symbols.
  const gap: [number, number] = [first!.left + 1, base.getBoundingClientRect().top + 1];

  enter(...gap);
  await el.updateComplete;
  expect(ratingFills(el), 'entering over a gap keeps the committed rating').to.equal('100%,100%,100%,0%,0%');
  leave();
  enter(fifth!.right - 1, fifth!.top + fifth!.height / 2);
  await el.updateComplete;
  expect(ratingFills(el)).to.equal('100%,100%,100%,100%,100%');
  leave();
  enter(...gap);
  await el.updateComplete;
  expect(ratingFills(el), 're-entry never resumes the previous gesture').to.equal('100%,100%,100%,0%,0%');
  leave();
  expect(hovers).to.deep.equal(['start:3', 'end:3', 'start:5', 'end:5', 'start:3', 'end:3']);
});

it('falls back to whole steps for a non-positive precision', async () => {
  for (const precision of ['0', '-0.5']) {
    const el = await fixture<LyraRating>(html`<lr-rating precision=${precision} value="1"></lr-rating>`);
    press(el, 'ArrowRight');
    expect(el.value, `precision="${precision}"`).to.equal(2);
  }
});

it('treats a re-commit of an out-of-range value at its clamped bound as a no-op gesture', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating max="5" label="Score"></lr-rating>`);
  el.value = 10;
  await el.updateComplete;
  const log: string[] = [];
  for (const name of ['lr-change-request', 'input', 'lr-input', 'change', 'lr-change', 'lr-activate']) {
    el.addEventListener(name, () => log.push(name));
  }
  press(el, 'End');
  expect(log).to.deep.equal(['lr-activate']);
});

it('keeps a removed default-value attribute removed and normalizes a non-finite default', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating label="Score" default-value="3"></lr-rating>`);
  el.removeAttribute('default-value');
  await el.updateComplete;
  expect(el.hasAttribute('default-value')).to.equal(false);
  expect(el.defaultValue).to.equal(0);

  el.defaultValue = Number.NaN;
  expect(el.defaultValue).to.equal(0);
  expect(el.getAttribute('default-value')).to.equal('0');
});

it('restores the declared label and size defaults when their attributes are removed', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating label="Score" size="l"></lr-rating>`);
  el.removeAttribute('label');
  el.removeAttribute('size');
  await el.updateComplete;
  expect(el.label).to.equal('');
  expect(el.size).to.equal('m');
  expect(el.getAttribute('data-effective-size')).to.equal('m');
});

it('keeps the disabled cursor on a rating that is both disabled and readonly', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating disabled readonly label="Score"></lr-rating>`);
  expect(getComputedStyle(ratingBase(el)).cursor).to.equal('not-allowed');
});

it('writes no host attributes for a hover-only preview update', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating max="5" value="1" label="Score"></lr-rating>`);
  const [, second, third] = ratingStars(el);
  const move = (star: HTMLElement): void => {
    const box = star.getBoundingClientRect();
    star.dispatchEvent(new PointerEvent('pointermove', {
      clientX: box.right - 1, clientY: box.top + box.height / 2, bubbles: true, composed: true,
    }));
  };
  move(second!);
  await el.updateComplete;
  const written: string[] = [];
  const read: string[] = [];
  const setAttribute = el.setAttribute;
  const getAttribute = el.getAttribute;
  el.setAttribute = (name: string, value: string): void => {
    written.push(name);
    setAttribute.call(el, name, value);
  };
  try {
    move(third!);
    // Install the read spy after pointerValue() resolved direction so only the update cycle is measured.
    el.getAttribute = (name: string): string | null => {
      read.push(name);
      return getAttribute.call(el, name);
    };
    await el.updateComplete;
    expect(ratingFills(el)).to.equal('100%,100%,100%,0%,0%');
    expect(written).to.deep.equal([]);
    expect(read, 'hover-only updates skip syncHostSemantics completely').to.deep.equal([]);
  } finally {
    Reflect.deleteProperty(el, 'setAttribute');
    Reflect.deleteProperty(el, 'getAttribute');
  }
});

it('blocks interaction, focus, and click as soon as :disabled matches on a fieldset', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(
    html`<fieldset><lr-rating value="2" label="Score"></lr-rating></fieldset>`,
  );
  const el = fieldset.querySelector<LyraRating>('lr-rating')!;
  // The browser invokes the formDisabledCallback captured at definition time, synchronously with
  // the fieldset change, so an instance stub cannot defer it. Recreate the window where :disabled
  // already matches but the callback's state has not caught up by clearing that state directly.
  const state = el as unknown as { _fieldsetDisabled: boolean };
  try {
    fieldset.disabled = true;
    state._fieldsetDisabled = false;
    expect(el.matches(':disabled')).to.equal(true);
    expect(el.effectiveDisabled).to.equal(false);
    let clicks = 0;
    el.addEventListener('click', () => {
      clicks += 1;
    });
    press(el, 'ArrowRight');
    el.focus();
    el.click();
    expect(el.value).to.equal(2);
    expect(document.activeElement === el).to.equal(false);
    expect(clicks).to.equal(0);
  } finally {
    el.formDisabledCallback(true);
  }
});

it('does not look up the fallback rating localization when an authored aria-label names the host', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating aria-label="Authored score" value="1"></lr-rating>`);
  let localized = 0;
  const target = el as unknown as { localize(key: string): string };
  const original = target.localize;
  target.localize = function spyLocalize(key: string): string {
    if (key === 'rating') localized += 1;
    return original.call(this, key);
  };
  try {
    el.value = 4;
    await el.updateComplete;
    expect(localized).to.equal(0);
    expect(el.getAttribute('aria-label')).to.equal('Authored score');
  } finally {
    Reflect.deleteProperty(target, 'localize');
  }
});

it('previews and commits the same fractional score from the leading edge of an RTL symbol', async () => {
  const form = await fixture<HTMLFormElement>(html`<form dir="rtl"><lr-rating name="score" value="1" precision="0.5"></lr-rating></form>`);
  const rating = form.querySelector<LyraRating>('lr-rating')!;
  const star = ratingStars(rating)[2]!.getBoundingClientRect();
  const position: [number, number] = [Math.round(star.right - star.width / 4), Math.round(star.top + star.height / 2)];
  const previews: number[] = [];
  rating.addEventListener('lr-hover', event => previews.push(event.detail.value));
  try {
    await resetMouse();
    await sendMouse({ type: 'move', position });
    await rating.updateComplete;
    expect(previews).to.include(2.5);
    expect(ratingFills(rating)).to.equal('100%,100%,50%,0%,0%');
    expect(new FormData(form).get('score')).to.equal('1');
    await sendMouse({ type: 'click', position });
    await rating.updateComplete;
    expect(rating.getAttribute('aria-valuenow')).to.equal('2.5');
    expect(new FormData(form).get('score')).to.equal('2.5');
  } finally { await resetMouse(); }
});

it('clips fractional fills accurately without per-star container-type recalcs and skips host semantic writes on non-semantic toggles', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating max="5" precision="0.5" value="2.5" label="Score"></lr-rating>`);
  const stars = ratingStars(el);
  expect(getComputedStyle(stars[0]!).containerType).to.equal('normal');

  const thirdStar = stars[2]!;
  const thirdFill = thirdStar.querySelector<HTMLElement>('[part="star-fill"]')!;
  const outlineSvg = thirdStar.querySelector('svg')!;
  const fillSvg = thirdFill.querySelector('svg')!;
  expect(fillSvg.getBoundingClientRect().width).to.be.closeTo(outlineSvg.getBoundingClientRect().width, 0.2);
  expect(thirdFill.getBoundingClientRect().width).to.be.closeTo(outlineSvg.getBoundingClientRect().width / 2, 0.2);

  let hostReads = 0;
  const originalGetAttribute = el.getAttribute;
  el.getAttribute = (name: string): string | null => {
    hostReads += 1;
    return originalGetAttribute.call(el, name);
  };
  try {
    el.clearable = true;
    el.withLabel = true;
    await el.updateComplete;
    expect(hostReads, 'non-host-semantic prop toggles skip syncHostSemantics').to.equal(0);
  } finally {
    Reflect.deleteProperty(el, 'getAttribute');
  }
});
