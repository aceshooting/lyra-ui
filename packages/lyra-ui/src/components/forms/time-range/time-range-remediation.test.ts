import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { centerOf } from '../../../../test/geometry.js';
import type { LyraTimeRange } from '../../lr-time-range.js';
import '../../lr-time-range.js';

for (const entry of ['track', 'handle-start']) {
  for (const button of [1, 2]) {
    it(`time-range ignores mouse button ${button} on ${entry} without capturing or emitting`, async () => {
      const el = await fixture<LyraTimeRange>(html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const rect = base.getBoundingClientRect();
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${entry}"]`)!;
      let captures = 0;
      for (const handle of el.shadowRoot!.querySelectorAll<HTMLElement>('[role="slider"]')) {
        handle.setPointerCapture = () => captures += 1;
      }
      const events: string[] = [];
      for (const name of ['input', 'change', 'lr-input', 'lr-change']) el.addEventListener(name, () => events.push(name));
      target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 51, pointerType: 'mouse', button, clientX: rect.left + rect.width * 0.35 }));
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 51, pointerType: 'mouse', buttons: button === 1 ? 4 : 2, clientX: rect.left + rect.width * 0.4 }));
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 51, pointerType: 'mouse', button }));
      expect([el.start, el.end]).to.deep.equal([20, 80]);
      expect(captures).to.equal(0);
      expect(events).to.deep.equal([]);
    });
  }

  for (const pointerType of ['mouse', 'touch', 'pen']) {
    it(`time-range retains primary ${pointerType} interaction from ${entry} including nonprimary pointer identity`, async () => {
      const el = await fixture<LyraTimeRange>(html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const rect = base.getBoundingClientRect();
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${entry}"]`)!;
      for (const handle of el.shadowRoot!.querySelectorAll<HTMLElement>('[role="slider"]')) handle.setPointerCapture = () => {};
      let inputs = 0;
      let changes = 0;
      el.addEventListener('lr-input', () => inputs += 1);
      el.addEventListener('lr-change', () => changes += 1);
      target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 52, pointerType, button: 0, isPrimary: false, clientX: rect.left + rect.width * 0.3 }));
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 52, pointerType, buttons: 1, clientX: rect.left + rect.width * 0.4 }));
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 52, pointerType, button: 0 }));
      expect(el.start).to.be.greaterThan(20);
      expect(el.end).to.equal(80);
      expect(inputs).to.be.greaterThan(0);
      expect(changes).to.equal(1);
    });
  }
}

it('time-range keeps honest validity where the environment has no attachInternals', async () => {
  const { LyraTimeRange } = await import('./time-range.class.js');
  Object.defineProperty(LyraTimeRange.prototype, 'attachInternals', { configurable: true, value: undefined });
  try {
    const el = await fixture<LyraTimeRange>(html`<lr-time-range min="0" max="100" start="10" end="20"></lr-time-range>`);
    const invalid = () =>
      [...el.shadowRoot!.querySelectorAll('[role="slider"]')].map((handle) => handle.getAttribute('aria-invalid'));
    expect(invalid(), 'a legal range is not announced invalid').to.deep.equal(['false', 'false']);
    expect(el.checkValidity()).to.equal(true);
    el.setCustomValidity('Pick a narrower range');
    await el.updateComplete;
    expect(el.checkValidity(), 'a custom error is kept').to.equal(false);
    expect(el.validationMessage).to.equal('Pick a narrower range');
    expect(invalid()).to.deep.equal(['true', 'true']);
  } finally {
    delete (LyraTimeRange.prototype as unknown as Record<string, unknown>)['attachInternals'];
  }
});

it('time-range relays one host focus/blur pair for a visit, not one per handle', async () => {
  const { sendKeys } = await import('@web/test-runner-commands');
  const { focusByKeyboard } = await import('../../../../test/wtr-focus.js');
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>
    <button id="after">After</button>
  </div>`);
  const el = wrapper.querySelector('lr-time-range') as LyraTimeRange;
  await el.updateComplete;
  const events: string[] = [];
  el.addEventListener('focus', () => events.push('focus'));
  el.addEventListener('blur', () => events.push('blur'));
  const [start] = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="slider"]');
  await focusByKeyboard(start!);
  await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement?.getAttribute('part'), 'Tab moved to the end handle').to.contain('handle-end');
  await sendKeys({ press: 'Tab' });
  expect(events).to.deep.equal(['focus', 'blur']);
});

it('time-range releases pointer capture when disabling aborts a drag', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`);
  await el.updateComplete;
  const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle-start"]')!;
  const released: number[] = [];
  let captured = false;
  handle.setPointerCapture = () => {
    captured = true;
  };
  handle.hasPointerCapture = () => captured;
  handle.releasePointerCapture = (pointerId: number) => {
    released.push(pointerId);
    captured = false;
  };
  const rect = handle.getBoundingClientRect();
  handle.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, composed: true, pointerId: 7, pointerType: 'mouse', button: 0,
    clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
  }));
  expect(captured, 'the drag captured the pointer').to.equal(true);
  el.disabled = true;
  expect(released, 'the aborted drag gives the pointer back').to.deep.equal([7]);
});

it('time-range keeps a fractional min as the step grid anchor for keyboard and pointer input', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range min="0.5" max="10" start="0.5" end="10" step="1"></lr-time-range>`);
  const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle-start"]')!;
  const stops: number[] = [];
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
    handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    stops.push(el.start);
  }
  expect(stops).to.deep.equal([1.5, 2.5, 3.5, 2.5, 1.5, 0.5]);
  const rect = el.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!.getBoundingClientRect();
  handle.setPointerCapture = () => {};
  el.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, pointerId: 61, pointerType: 'mouse', button: 0, clientX: rect.left + rect.width * (0.9 / 9.5),
  }));
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 61, pointerType: 'mouse', button: 0 }));
  expect(el.start).to.equal(1.5);
});

it('time-range keeps a non-finite end at the domain end instead of left of its start', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range min="0" max="100" start="80" end="not-a-number"></lr-time-range>`);
  const part = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
  expect(part('handle-end').style.insetInlineStart).to.equal('100%');
  expect(part('range').style.inlineSize).to.equal('20%');
});

it('time-range resets a blank declared end to the domain end, as it initialised', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-time-range min="10" max="90" end=""></lr-time-range></form>`);
  const el = form.querySelector('lr-time-range') as LyraTimeRange;
  await el.updateComplete;
  expect(el.end).to.equal(90);
  el.end = 50;
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect([el.start, el.end]).to.deep.equal([10, 90]);
});

it('time-range steps from the in-domain value when the domain narrowed in the same task', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range min="0" max="100" start="20" end="60" step="1"></lr-time-range>`);
  el.max = 50;
  el.shadowRoot!.querySelector<HTMLElement>('[part="handle-end"]')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await el.updateComplete;
  expect(el.end).to.equal(49);
});

it('time-range does not focus a handle when an input listener disables the control mid-seek', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`);
  for (const handle of el.shadowRoot!.querySelectorAll<HTMLElement>('[role="slider"]')) handle.setPointerCapture = () => {};
  el.addEventListener('lr-input', () => { el.disabled = true; }, { once: true });
  const rect = el.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!.getBoundingClientRect();
  el.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, pointerId: 71, pointerType: 'mouse', button: 0, clientX: rect.left + rect.width * 0.1,
  }));
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 71, pointerType: 'mouse', button: 0 }));
  expect(el.start).to.equal(10);
  expect(el.shadowRoot!.activeElement === null, 'no handle took focus').to.equal(true);
});

it('time-range keeps a host label that changes after mount across value updates', async () => {
  const root = await fixture<HTMLElement>(html`<div><span id="tr-a">Hours</span><span id="tr-b">Shift</span>
    <lr-time-range aria-labelledby="tr-a" min="0" max="100" start="20" end="80"></lr-time-range></div>`);
  const el = root.querySelector('lr-time-range') as LyraTimeRange;
  await el.updateComplete;
  el.setAttribute('aria-labelledby', 'tr-b');
  el.start = 30;
  await el.updateComplete;
  const group = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement & { ariaLabelledByElements?: Element[] | null };
  await waitUntil(() => {
    const current = Reflect.has(group, 'ariaLabelledByElements')
      ? (group.ariaLabelledByElements ?? []).map((node) => node.id).join(' ')
      : group.getAttribute('aria-labelledby') ?? '';
    return current.includes('tr-b') && !current.includes('tr-a');
  }, 'the group follows the new host label');
});

it('time-range paints track, range and handles with system colours under forced colors', async function () {
  const { setForcedColors } = await import('../../../../test/wtr-media.js');
  try {
    await setForcedColors('active');
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const wrapper = await fixture<HTMLElement>(html`<div>
      <div id="CanvasText" style="background-color: CanvasText"></div>
      <div id="Highlight" style="background-color: Highlight"></div>
      <div id="GrayText" style="background-color: GrayText"></div>
      <lr-time-range style="--lr-transition-interactive: none" min="0" max="100" start="20" end="80"></lr-time-range></div>`);
    const el = wrapper.querySelector('lr-time-range') as LyraTimeRange;
    await el.updateComplete;
    const bg = (node: Element) => getComputedStyle(node).backgroundColor;
    const system = (name: string) => bg(wrapper.querySelector(`#${name}`)!);
    const part = (name: string) => bg(el.shadowRoot!.querySelector(`[part="${name}"]`)!);
    expect(system('CanvasText'), 'distinct system colours').not.to.equal(system('Highlight'));
    expect([part('track'), part('range'), part('handle-start')])
      .to.deep.equal([system('CanvasText'), system('Highlight'), system('Highlight')]);
    el.disabled = true;
    await el.updateComplete;
    expect([part('range'), part('handle-end')]).to.deep.equal([system('GrayText'), system('GrayText')]);
  } finally {
    await setForcedColors('none');
  }
});

for (const dir of ['ltr', 'rtl']) {
  it(`time-range moves each handle with its value and keeps the hit area inside (${dir})`, async () => {
    const el = await fixture<LyraTimeRange>(html`<lr-time-range dir=${dir} style="inline-size: 320px; --lr-transition-interactive: none" min="0" max="100" start="0" end="100"></lr-time-range>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const measure = (name: string): { center: number; before: number; after: number } => {
      const handle = el.shadowRoot!.querySelector<HTMLElement>(`[part="handle-${name}"]`)!;
      const box = handle.getBoundingClientRect();
      const track = base.getBoundingClientRect();
      const hit = getComputedStyle(handle, '::before');
      const size = parseFloat(hit.width);
      const offset = parseFloat(hit.left) + new DOMMatrix(hit.transform).e + handle.clientLeft;
      const left = box.left + offset - track.left;
      const right = track.right - (box.left + offset + size);
      const center = box.left + box.width / 2 - track.left;
      return dir === 'rtl' ? { center: track.width - center, before: right, after: left } : { center, before: left, after: right };
    };
    for (const [name, values] of [['start', [0, 1, 2, 50, 99, 100]], ['end', [100, 99, 98, 50, 1, 0]]] as const) {
      el.start = 0; el.end = 100;
      const centers: number[] = [];
      for (const value of values) {
        if (name === 'start') el.start = value; else el.end = value;
        await el.updateComplete;
        const { center, before, after } = measure(name);
        centers.push(center);
        expect(Math.min(before, after), `${name} ${value}: hit area`).to.be.at.least(-0.5);
      }
      const ordered = [...centers].sort((a, b) => (name === 'start' ? a - b : b - a));
      expect(centers, name).to.deep.equal(ordered);
      const step = base.querySelector('[part="track"]')!.getBoundingClientRect().width / 100;
      expect(Math.abs(centers[1]! - centers[0]!), `${name}: first step`).to.be.closeTo(step, 0.1);
      expect(centers[3], `${name}: middle`).to.be.closeTo(160, 0.5);
    }
  });

  it(`time-range drags both handles along the painted interval and seeks on the same axis (${dir})`, async () => {
    const el = await fixture<LyraTimeRange>(html`<lr-time-range dir=${dir}
      style="inline-size: 320px; font-size: 20px; --lr-transition-interactive: none"></lr-time-range>`);
    const part = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
    const base = part('base').getBoundingClientRect();
    for (const [handleSize, hitSize] of [['', ''], ['1rem', 'calc(2em + 2px)'], ['2.5em', '2rem']] as const) {
      el.style.setProperty('--lr-time-range-handle-size', handleSize);
      el.style.setProperty('--lr-time-range-hit-size', hitSize);
      el.start = 0;
      el.end = 100;
      await el.updateComplete;
      const start = part('handle-start');
      const hit = parseFloat(getComputedStyle(start, '::before').width);
      const inset = Math.max(start.getBoundingClientRect().width, hit) / 2;
      const first = centerOf(start)[0];
      const last = centerOf(part('handle-end'))[0];
      for (const [name, endpoint, step] of [['start', first, 1], ['end', last, 99]] as const) {
        const handle = part(`handle-${name}`);
        handle.setPointerCapture = () => {};
        handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 81, clientX: endpoint }));
        const next = Math.round(first + (last - first) * step / 100);
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 81, clientX: next }));
        await el.updateComplete;
        expect(el[name]).to.equal(step);
        expect(Math.min(endpoint - base.left, base.right - endpoint)).to.be.closeTo(inset, 0.1);
        expect(centerOf(handle)[0]).to.be.closeTo(next, 0.6);
        const fill = part('range').getBoundingClientRect();
        expect(endpoint < base.left + base.width / 2 ? fill.left : fill.right).to.be.closeTo(next, 0.6);
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 81, clientX: endpoint }));
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 81 }));
        expect(el[name]).to.equal(name === 'start' ? 0 : 100);
      }
      const quarter = first + (last - first) / 4;
      part('track').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 82, clientX: quarter }));
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 82 }));
      expect(el.start).to.equal(25);
    }
  });
}

it('time-range collapses the axis at the center when the hit target is wider than its base', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range style="inline-size: 20px"></lr-time-range>`);
  const center = centerOf(el)[0];
  for (const handle of el.shadowRoot!.querySelectorAll('[role="slider"]')) {
    expect(centerOf(handle)[0]).to.be.closeTo(center, 0.1);
  }
  expect(el.shadowRoot!.querySelector('[part="range"]')!.getBoundingClientRect().width).to.equal(0);
});
