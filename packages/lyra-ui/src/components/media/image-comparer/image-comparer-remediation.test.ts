import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-image-comparer.js';
import type { LyraImageComparer } from '../../lr-image-comparer.js';

const comparer = (style = ''): Promise<LyraImageComparer> =>
  fixture<LyraImageComparer>(html`<lr-image-comparer style=${style}><div slot="before">a</div><div slot="after">b</div></lr-image-comparer>`);

it('retints the divider and handle through public tokens', async () => {
  const el = await comparer('--lr-image-comparer-divider-color: rgb(255, 0, 0); --lr-image-comparer-handle-bg: rgb(0, 0, 255); --lr-image-comparer-handle-color: rgb(0, 255, 0); --lr-image-comparer-handle-border-color: rgb(1, 2, 3)');
  const divider = getComputedStyle(el.shadowRoot!.querySelector('[part="divider"]')!);
  const handle = getComputedStyle(el.shadowRoot!.querySelector('.handle-visual')!);
  expect(divider.backgroundColor).to.equal('rgb(255, 0, 0)');
  expect(handle.backgroundColor).to.equal('rgb(0, 0, 255)');
  expect(handle.color).to.equal('rgb(0, 255, 0)');
  expect(handle.borderTopColor).to.equal('rgb(1, 2, 3)');
});

it('keeps the divider distinguishable from the canvas in forced colors', async () => {
  const el = await comparer();
  await setForcedColors('active');
  try {
    const divider = el.shadowRoot!.querySelector('[part="divider"]')!;
    const base = el.shadowRoot!.querySelector('[part~="base"]')!;
    expect(getComputedStyle(divider).backgroundColor !== getComputedStyle(base).backgroundColor).to.equal(true);
  } finally {
    await setForcedColors('none');
  }
});

const rangeOf = (el: LyraImageComparer): HTMLInputElement => el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
const pointer = (target: EventTarget, type: string, pointerId: number): void => {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId, pointerType: 'mouse', isPrimary: true, button: 0 }));
};

it('ends an uncaptured drag released outside the comparer and admits the next one', async () => {
  const el = await comparer();
  const input = rangeOf(el);
  pointer(input, 'pointerdown', 41);
  expect(el.matches(':state(dragging)')).to.equal(true);
  pointer(document.body, 'pointerup', 41);
  expect(el.matches(':state(dragging)')).to.equal(false);
  pointer(input, 'pointerdown', 42);
  expect(el.matches(':state(dragging)')).to.equal(true);
  pointer(document.body, 'pointercancel', 42);
  expect(el.matches(':state(dragging)')).to.equal(false);
});

it('releases a held pointer capture when the gesture ends without a pointer event', async () => {
  const el = await comparer();
  const input = rangeOf(el);
  let captured: number | undefined;
  input.setPointerCapture = (id: number): void => { captured = id; };
  input.hasPointerCapture = (id: number): boolean => captured === id;
  input.releasePointerCapture = (id: number): void => { if (captured === id) captured = undefined; };
  pointer(input, 'pointerdown', 43);
  expect(captured).to.equal(43);
  el.remove();
  expect(captured === undefined).to.equal(true);
});

it('commits a keyboard move once when a native change lands before keyup', async () => {
  const el = await comparer();
  const input = rangeOf(el);
  const changes: number[] = [];
  el.addEventListener('lr-change', (event) => changes.push((event as CustomEvent<{ value: number }>).detail.value));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  await el.updateComplete;
  input.value = '70';
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(changes).to.deep.equal([70]);
});

it('repairs an invalid orientation or position attribute written over the reflected value', async () => {
  const el = await fixture<LyraImageComparer>(html`<lr-image-comparer orientation="horizontal" position="50"></lr-image-comparer>`);
  el.setAttribute('orientation', 'bogus');
  el.setAttribute('position', 'bogus');
  await el.updateComplete;
  expect([el.orientation, el.getAttribute('orientation'), el.position, el.getAttribute('position')])
    .to.deep.equal(['horizontal', 'horizontal', 50, '50']);
});

it('repairs an out-of-range or blank position attribute that normalizes to a new value', async () => {
  const el = await fixture<LyraImageComparer>(html`<lr-image-comparer position="50"></lr-image-comparer>`);
  el.setAttribute('position', '150');
  await el.updateComplete;
  expect([el.position, el.getAttribute('position')]).to.deep.equal([100, '100']);
  el.setAttribute('position', '-5');
  await el.updateComplete;
  expect([el.position, el.getAttribute('position')]).to.deep.equal([0, '0']);
  el.setAttribute('position', 'bogus');
  await el.updateComplete;
  expect([el.position, el.getAttribute('position')]).to.deep.equal([50, '50']);
});

it('picks up a host description that mounts after the comparer', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-image-comparer aria-describedby="late-hint"></lr-image-comparer></div>`);
  const el = wrapper.querySelector<LyraImageComparer>('lr-image-comparer')!;
  const input = rangeOf(el) as HTMLInputElement & { ariaDescribedByElements?: readonly Element[] | null };
  if (!Reflect.has(input, 'ariaDescribedByElements')) return;
  const hint = document.createElement('span');
  hint.id = 'late-hint';
  hint.textContent = 'Drag to compare.';
  wrapper.append(hint);
  await waitUntil(() => (input.ariaDescribedByElements ?? []).includes(hint), 'the late description was never projected');
});

it('paints the divider in the system highlight while the range is engaged in forced colors', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-image-comparer><div slot="before">a</div><div slot="after">b</div></lr-image-comparer>
    <span id="rest" style="background-color: CanvasText"></span><span id="engaged" style="background-color: Highlight"></span>
  </div>`);
  const el = wrapper.querySelector<LyraImageComparer>('lr-image-comparer')!;
  const divider = el.shadowRoot!.querySelector('[part="divider"]')!;
  await setForcedColors('active');
  try {
    const probe = (id: string): string => getComputedStyle(wrapper.querySelector(`#${id}`)!).backgroundColor;
    expect(getComputedStyle(divider).backgroundColor).to.equal(probe('rest'));
    await focusByKeyboard(rangeOf(el));
    await waitUntil(() => getComputedStyle(divider).backgroundColor === probe('engaged'), 'the engaged divider kept its resting paint');
  } finally {
    await setForcedColors('none');
  }
});

it('falls back to the localized label for a non-string accessible label', async () => {
  const el = await comparer();
  const group = el.shadowRoot!.querySelector('[part~="base"]')!;
  const fallback = group.getAttribute('aria-label');
  el.accessibleLabel = 42 as unknown as string;
  await el.updateComplete;
  expect(group.getAttribute('aria-label')).to.equal(fallback);
});

it('leaves a key that an earlier listener handled or that belongs to composition alone', async () => {
  const el = await comparer();
  const input = rangeOf(el);
  const press = (init: KeyboardEventInit, handled = false): number => {
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true, ...init });
    if (handled) event.preventDefault();
    input.dispatchEvent(event);
    return el.position;
  };
  const before = el.position;
  expect(press({}, true)).to.equal(before);
  expect(press({ isComposing: true })).to.equal(before);
  expect(press({})).to.equal(before + 1);
});

it('holds a fractional position in the range, moves whole steps from it, and rounds pointer edits', async () => {
  const el = await comparer();
  const input = rangeOf(el);
  el.position = 25.75;
  await el.updateComplete;
  expect(input.value).to.equal('25.75');
  await focusByKeyboard(input);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
  await el.updateComplete;
  expect([el.position, input.value]).to.deep.equal([26.75, '26.75']);
  const values: number[] = [];
  el.addEventListener('lr-input', (event) => values.push(event.detail.value));
  el.addEventListener('lr-change', (event) => values.push(event.detail.value));
  for (const type of ['input', 'change']) {
    input.value = '40.4';
    input.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    await el.updateComplete;
  }
  expect(values).to.deep.equal([40, 40]);
  expect([el.position, input.value]).to.deep.equal([40, '40']);
});
