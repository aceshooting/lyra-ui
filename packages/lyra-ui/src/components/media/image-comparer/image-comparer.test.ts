import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-image-comparer.js';
import type { LyraImageComparer } from '../../lr-image-comparer.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

it('renders before and after slots with a positioned divider', async () => {
  const el = (await fixture(html`
    <lr-image-comparer position="35" aria-label="Before and after">
      <img slot="before" alt="Before" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" />
      <img slot="after" alt="After" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" />
    </lr-image-comparer>
  `)) as LyraImageComparer;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="before"] slot[name="before"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="after"] slot[name="after"]')).to.exist;
  const positionAt = (selector: string) => getComputedStyle(el.shadowRoot!.querySelector(selector)!).getPropertyValue('--lr-comparer-position').trim();
  for (const layer of ['[part="before"]', '[part="divider"]', '.handle-visual']) expect(positionAt(layer), layer).to.equal('35%');
  // A move restyles whatever inherits the position, and the native range has a tree of its own.
  expect(positionAt('[part="input"]')).to.equal('');
});

it('renders beforeLabel and afterLabel as slot fallbacks without replacing slotted content', async () => {
  const el = await fixture<LyraImageComparer>(html`
    <lr-image-comparer before-label="Original" after-label="Edited" aria-label="Comparison">
      <span slot="after">Slotted result</span>
    </lr-image-comparer>
  `);
  const before = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="before"]')!;
  const after = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="after"]')!;

  expect(before.textContent).to.equal('Original');
  expect(after.textContent).to.equal('Edited');
  expect(after.assignedElements().map((node) => node.textContent)).to.deep.equal([
    'Slotted result',
  ]);
});

it('normalizes and reflects every assigned position into [0, 100]', async () => {
  const el = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  await el.updateComplete;
  const divider = () => el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;

  el.position = NaN;
  await el.updateComplete;
  expect(divider().style.getPropertyValue('--lr-comparer-position')).to.equal('50%'); // documented fallback
  expect(el.position).to.equal(50);
  expect(el.getAttribute('position')).to.equal('50');

  el.position = -20;
  await el.updateComplete;
  expect(divider().style.getPropertyValue('--lr-comparer-position')).to.equal('0%');
  expect(el.position).to.equal(0);
  expect(el.getAttribute('position')).to.equal('0');

  el.position = 150;
  await el.updateComplete;
  expect(divider().style.getPropertyValue('--lr-comparer-position')).to.equal('100%');
  expect(el.position).to.equal(100);
  expect(el.getAttribute('position')).to.equal('100');
});

it('normalizes invalid orientation values through one reflected runtime vocabulary', async () => {
  const el = (await fixture(html`<lr-image-comparer orientation="diagonal"></lr-image-comparer>`)) as LyraImageComparer;
  await el.updateComplete;
  expect(el.orientation).to.equal('horizontal');
  expect(el.getAttribute('orientation')).to.equal('horizontal');
  expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('data-orientation')).to.equal('horizontal');
  expect(el.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-orientation')).to.equal('horizontal');

  el.orientation = 'vertical';
  await el.updateComplete;
  expect(el.orientation).to.equal('vertical');
  expect(el.getAttribute('orientation')).to.equal('vertical');
});

it('relays exactly one native input event after synchronously committing the live position', async () => {
  const el = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  await el.updateComplete;
  const handle = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  const events: Event[] = [];
  const positionsAtDispatch: number[] = [];
  let legacyPositionChanges = 0;
  el.addEventListener('input', (event) => {
    events.push(event);
    positionsAtDispatch.push(el.position);
  });
  el.addEventListener('lr-position-change', () => legacyPositionChanges++);

  handle.value = '51';
  handle.dispatchEvent(new Event('input', { bubbles: true }));

  expect(events).to.have.length(1);
  expect(events[0]!.constructor === el.ownerDocument.defaultView!.Event).to.be.true;
  expect(events[0] instanceof InputEvent).to.be.false;
  expect(events[0]!.target === el).to.be.true;
  expect(events[0]!.bubbles).to.be.true;
  expect(events[0]!.composed).to.be.true;
  expect(positionsAtDispatch).to.deep.equal([51]);
  expect(legacyPositionChanges).to.equal(0);
  expect(el.position).to.equal(51);
});

it('relays exactly one native change after synchronously committing position', async () => {
  const el = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  const input = el.shadowRoot!.querySelector('input[type="range"]') as HTMLInputElement;
  const events: Event[] = [];
  const positionsAtDispatch: number[] = [];
  const typedChanges: CustomEvent[] = [];
  el.addEventListener('change', (event) => {
    events.push(event);
    positionsAtDispatch.push(el.position);
    el.position = 75;
  });
  el.addEventListener('lr-change', (event) => typedChanges.push(event));

  input.value = '64';
  input.dispatchEvent(new Event('change', { bubbles: true, composed: false }));

  expect(events).to.have.length(1);
  expect(events[0]!.constructor === Event).to.be.true;
  expect(events[0]!.target === el).to.be.true;
  expect(events[0]!.bubbles).to.be.true;
  expect(events[0]!.composed).to.be.true;
  expect(positionsAtDispatch).to.deep.equal([64]);
  expect(typedChanges).to.have.length(1);
  expect(typedChanges[0]!.detail).to.deep.equal({ value: 64 });
  expect(el.position).to.equal(75);
});

it('normalizes every keyboard direction and commit in LTR and RTL', async () => {
  const el = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  const input = el.shadowRoot!.querySelector('input[type="range"]') as HTMLInputElement;
  const emitted: string[] = [];
  el.addEventListener('input', () => emitted.push('input'));
  el.addEventListener('change', () => emitted.push('change'));

  const cases: ReadonlyArray<{
    orientation: 'horizontal' | 'vertical';
    direction: 'ltr' | 'rtl';
    key: string;
    expected: number;
  }> = [
    { orientation: 'horizontal', direction: 'ltr', key: 'ArrowLeft', expected: 49 },
    { orientation: 'horizontal', direction: 'ltr', key: 'ArrowRight', expected: 51 },
    { orientation: 'horizontal', direction: 'ltr', key: 'ArrowUp', expected: 51 },
    { orientation: 'horizontal', direction: 'ltr', key: 'ArrowDown', expected: 49 },
    { orientation: 'horizontal', direction: 'rtl', key: 'ArrowLeft', expected: 51 },
    { orientation: 'horizontal', direction: 'rtl', key: 'ArrowRight', expected: 49 },
    { orientation: 'horizontal', direction: 'rtl', key: 'ArrowUp', expected: 51 },
    { orientation: 'horizontal', direction: 'rtl', key: 'ArrowDown', expected: 49 },
    { orientation: 'vertical', direction: 'ltr', key: 'ArrowLeft', expected: 49 },
    { orientation: 'vertical', direction: 'ltr', key: 'ArrowRight', expected: 51 },
    { orientation: 'vertical', direction: 'ltr', key: 'ArrowUp', expected: 49 },
    { orientation: 'vertical', direction: 'ltr', key: 'ArrowDown', expected: 51 },
    { orientation: 'vertical', direction: 'rtl', key: 'ArrowLeft', expected: 49 },
    { orientation: 'vertical', direction: 'rtl', key: 'ArrowRight', expected: 51 },
    { orientation: 'vertical', direction: 'rtl', key: 'ArrowUp', expected: 49 },
    { orientation: 'vertical', direction: 'rtl', key: 'ArrowDown', expected: 51 },
    { orientation: 'horizontal', direction: 'ltr', key: 'Home', expected: 0 },
    { orientation: 'horizontal', direction: 'ltr', key: 'End', expected: 100 },
    { orientation: 'horizontal', direction: 'ltr', key: 'PageUp', expected: 60 },
    { orientation: 'horizontal', direction: 'ltr', key: 'PageDown', expected: 40 },
    { orientation: 'vertical', direction: 'ltr', key: 'PageUp', expected: 40 },
    { orientation: 'vertical', direction: 'ltr', key: 'PageDown', expected: 60 },
  ];

  for (const testCase of cases) {
    el.orientation = testCase.orientation;
    el.setAttribute('dir', testCase.direction);
    el.position = 50;
    await el.updateComplete;
    emitted.length = 0;

    for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
      const shortcut = new KeyboardEvent('keydown', { key: testCase.key, [modifier]: true, bubbles: true, cancelable: true });
      input.dispatchEvent(shortcut);
      expect(shortcut.defaultPrevented, modifier).to.be.false;
      expect(el.position).to.equal(50);
      expect(emitted).to.deep.equal([]);
    }

    const keydown = new KeyboardEvent('keydown', {
      key: testCase.key,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(keydown);
    await el.updateComplete;
    expect(keydown.defaultPrevented, `${testCase.orientation}/${testCase.direction} ${testCase.key} prevents native double handling`).to.be.true;
    expect(el.position, `${testCase.orientation}/${testCase.direction} ${testCase.key}`).to.equal(testCase.expected);
    expect(emitted, `${testCase.orientation}/${testCase.direction} ${testCase.key} live event`).to.deep.equal(['input']);

    const releaseWithModifier = testCase.key === 'ArrowLeft';
    const keyup = new KeyboardEvent('keyup', {
      key: testCase.key,
      altKey: releaseWithModifier,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(keyup);
    expect(keyup.defaultPrevented, `${testCase.orientation}/${testCase.direction} ${testCase.key} default action`).to.equal(!releaseWithModifier);
    expect(emitted, `${testCase.orientation}/${testCase.direction} ${testCase.key} event order`).to.deep.equal(['input', 'change']);
  }
});

it('keeps the native comparison range steady through a modified arrow shortcut', async () => {
  const el = await fixture<LyraImageComparer>(html`<lr-image-comparer></lr-image-comparer>`);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  const defaults: boolean[] = [];
  const changes: Event[] = [];
  el.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') defaults.push(event.defaultPrevented);
  });
  el.addEventListener('lr-input', event => changes.push(event));
  el.addEventListener('lr-change', event => changes.push(event));
  await focusByKeyboard(input);
  await sendKeys({ press: 'Alt+ArrowLeft' });
  expect(defaults).to.deep.equal([false]);
  expect([el.position, input.value, changes.length]).to.deep.equal([50, '50', 0]);
  await sendKeys({ press: 'ArrowLeft' });
  expect([el.position, input.value, changes.length]).to.deep.equal([49, '49', 2]);
});

it('renders the handle slot and resolves both upstream sizing properties', async () => {
  const el = (await fixture(html`<lr-image-comparer
    style="--divider-width: 7px; --handle-size: 31px"
  >
    <span slot="handle" aria-hidden="true">drag</span>
  </lr-image-comparer>`)) as LyraImageComparer;
  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;
  const handleVisual = el.shadowRoot!.querySelector('.handle-visual') as HTMLElement;
  const handleSlot = el.shadowRoot!.querySelector('slot[name="handle"]') as HTMLSlotElement;

  expect(handleSlot.assignedElements().map((node) => node.localName)).to.deep.equal(['span']);
  expect(getComputedStyle(divider).inlineSize).to.equal('7px');
  expect(getComputedStyle(handleVisual).inlineSize).to.equal('31px');
  expect(getComputedStyle(handleVisual).blockSize).to.equal('31px');
});

it('draws the handle ring from the thin border-width token', async () => {
  const el = (await fixture(html`<lr-image-comparer data-lr-theme-scope
    style="--lr-theme-border-width-thin: 3px"
  ></lr-image-comparer>`)) as LyraImageComparer;
  const handleVisual = el.shadowRoot!.querySelector('.handle-visual') as HTMLElement;
  expect(getComputedStyle(handleVisual).borderTopWidth).to.equal('3px');
});

it('exposes namespaced sizing properties that the bare upstream names still feed', async () => {
  const namespaced = (await fixture(html`<lr-image-comparer
    style="--lr-image-comparer-divider-width: 9px; --lr-image-comparer-handle-size: 37px"
  ></lr-image-comparer>`)) as LyraImageComparer;
  const namespacedDivider = namespaced.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;
  const namespacedHandle = namespaced.shadowRoot!.querySelector('.handle-visual') as HTMLElement;
  expect(getComputedStyle(namespacedDivider).inlineSize).to.equal('9px');
  expect(getComputedStyle(namespacedHandle).inlineSize).to.equal('37px');
  expect(getComputedStyle(namespacedHandle).blockSize).to.equal('37px');

  // The namespaced name wins when both are set, so a themed app is never overridden by a stray
  // generic --handle-size inherited from somewhere up the tree.
  const both = (await fixture(html`<lr-image-comparer
    style="--divider-width: 3px; --handle-size: 21px; --lr-image-comparer-divider-width: 9px; --lr-image-comparer-handle-size: 37px"
  ></lr-image-comparer>`)) as LyraImageComparer;
  expect(getComputedStyle(both.shadowRoot!.querySelector('[part="divider"]') as HTMLElement).inlineSize)
    .to.equal('9px');
  expect(getComputedStyle(both.shadowRoot!.querySelector('.handle-visual') as HTMLElement).inlineSize)
    .to.equal('37px');
});

it('keeps the full-bleed range hit surface at the icon floor and fills an explicit host allocation', async () => {
  const empty = (await fixture(html`
    <lr-image-comparer style="inline-size: 320px" aria-label="Empty comparison"></lr-image-comparer>
  `)) as LyraImageComparer;
  const oneLine = (await fixture(html`
    <lr-image-comparer style="inline-size: 320px" aria-label="Short comparison">
      <div slot="before">Before</div>
      <div slot="after">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  const fixedHeight = (await fixture(html`
    <lr-image-comparer style="inline-size: 320px; block-size: 200px" aria-label="Fixed comparison">
      <div slot="before">Before</div>
      <div slot="after">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  await Promise.all([empty.updateComplete, oneLine.updateComplete, fixedHeight.updateComplete]);

  const inputFor = (el: LyraImageComparer) => el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  expect(inputFor(empty).getBoundingClientRect().height, 'an empty comparer keeps a usable drag surface').to.be.at.least(36);
  expect(inputFor(oneLine).getBoundingClientRect().height, 'one-line content cannot shrink the drag surface').to.be.at.least(36);

  const base = fixedHeight.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const input = inputFor(fixedHeight);
  const hostRect = fixedHeight.getBoundingClientRect();
  const baseRect = base.getBoundingClientRect();
  const inputRect = input.getBoundingClientRect();
  expect(hostRect.height).to.equal(200);
  expect(baseRect.height, 'the comparison viewport fills an explicit host block size').to.equal(hostRect.height);
  expect(inputRect.height, 'the native range fills the comparison viewport').to.equal(baseRect.height);

  const clientX = Math.round(inputRect.left + inputRect.width / 2);
  const clientY = Math.round(inputRect.bottom - 4);
  const hit = fixedHeight.shadowRoot!.elementFromPoint(clientX, clientY) as HTMLElement | null;
  expect(hit?.getAttribute('part'), 'the lower explicit allocation remains a real drag target').to.equal('input');
  try {
    // `:state(dragging)` is set by a pointerdown handler, so it needs the event dispatched, the
    // handler run and the CustomStateSet updated -- strictly more than a UA-painted `:active`.
    // Land the pointer first (hoverUntilMatched proves the move was processed, not merely sent),
    // then poll: reading it straight after `sendMouse` lost the race on Firefox's unsharded run.
    await hoverUntilMatched(input, 'the range never took the pointer at its lower allocation', (rect) => [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.bottom - 4),
    ]);
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => fixedHeight.matches(':state(dragging)'),
      'pressing the lower allocation never began a drag',
    );
  } finally {
    await resetMouse();
  }
  await waitUntil(
    () => !fixedHeight.matches(':state(dragging)'),
    'releasing the pointer never ended the drag',
  );
});

it('contains long unbroken 320px comparisons in LTR and Arabic RTL and mirrors the handle', async () => {
  const longLtr = `BeforeSurfaceWithoutAnyNaturalBreakOpportunity${'BeforeAfter'.repeat(14)}`;
  const longArabic = `سطحقبلمقارنةدونفاصلطبيعي${'قبوبعد'.repeat(36)}`;
  const root = await fixture<HTMLDivElement>(html`
    <div style="display: grid; gap: var(--lr-space-m)">
      <div data-case="ltr" style="inline-size: 320px; max-inline-size: 320px">
        <lr-image-comparer
          position="35"
          aria-label="Before and after comparison"
          style="block-size: var(--lr-size-10rem)"
        >
          <div slot="before" style="padding: var(--lr-space-m)">${longLtr}</div>
          <div slot="after" style="padding: var(--lr-space-m)">${longLtr}</div>
          <span slot="handle" aria-hidden="true">⇆</span>
        </lr-image-comparer>
      </div>
      <div data-case="rtl" dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 320px">
        <lr-image-comparer
          position="35"
          aria-label="مقارنة قبل وبعد"
          style="block-size: var(--lr-size-10rem)"
        >
          <div slot="before" style="padding: var(--lr-space-m)">${longArabic}</div>
          <div slot="after" style="padding: var(--lr-space-m)">${longArabic}</div>
          <span slot="handle" aria-hidden="true">⇆</span>
        </lr-image-comparer>
      </div>
    </div>
  `);

  const comparerFor = (direction: 'ltr' | 'rtl') => {
    const wrapper = root.querySelector<HTMLElement>(`[data-case="${direction}"]`)!;
    const el = wrapper.querySelector<LyraImageComparer>('lr-image-comparer')!;
    return {
      direction,
      wrapper,
      el,
      base: el.shadowRoot!.querySelector<HTMLElement>("[part~='base'][part~='comparison']")!,
      before: el.shadowRoot!.querySelector<HTMLElement>("[part='before']")!,
      after: el.shadowRoot!.querySelector<HTMLElement>("[part='after']")!,
      divider: el.shadowRoot!.querySelector<HTMLElement>("[part='divider']")!,
      input: el.shadowRoot!.querySelector<HTMLInputElement>("[part='input']")!,
      handle: el.shadowRoot!.querySelector<HTMLElement>('.handle-visual')!,
      beforeContent: el.querySelector<HTMLElement>('[slot="before"]')!,
      afterContent: el.querySelector<HTMLElement>('[slot="after"]')!,
    };
  };

  const ltr = comparerFor('ltr');
  const rtl = comparerFor('rtl');
  await Promise.all([ltr.el.updateComplete, rtl.el.updateComplete]);

  const expectContained = (inner: DOMRect, outer: DOMRect, label: string) => {
    expect(inner.left, `${label} left edge`).to.be.at.least(outer.left - 2);
    expect(inner.right, `${label} right edge`).to.be.at.most(outer.right + 2);
    expect(inner.top, `${label} top edge`).to.be.at.least(outer.top - 2);
    expect(inner.bottom, `${label} bottom edge`).to.be.at.most(outer.bottom + 2);
  };

  for (
    const { direction, wrapper, el, base, before, after, input, beforeContent, afterContent } of [ltr, rtl]
  ) {
    const wrapperRect = wrapper.getBoundingClientRect();
    const hostRect = el.getBoundingClientRect();
    const baseRect = base.getBoundingClientRect();
    const beforeRect = before.getBoundingClientRect();
    const afterRect = after.getBoundingClientRect();
    const beforeContentRect = beforeContent.getBoundingClientRect();
    const afterContentRect = afterContent.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();

    expect(wrapper.scrollWidth, `${direction} wrapper has no horizontal overflow`).to.be.at.most(
      wrapper.clientWidth + 1,
    );
    for (const [name, element] of [
      ['base', base],
      ['before layer', before],
      ['after layer', after],
      ['before content', beforeContent],
      ['after content', afterContent],
    ] as const) {
      expect(element.scrollWidth, `${direction} ${name} has no horizontal overflow`).to.be.at.most(
        element.clientWidth + 1,
      );
    }
    expectContained(hostRect, wrapperRect, `${direction} host`);
    expectContained(baseRect, hostRect, `${direction} base/comparison`);
    expectContained(beforeRect, baseRect, `${direction} before layer`);
    expectContained(afterRect, baseRect, `${direction} after layer`);
    expectContained(beforeContentRect, beforeRect, `${direction} before content`);
    expectContained(afterContentRect, afterRect, `${direction} after content`);
    expectContained(inputRect, baseRect, `${direction} native range`);
    expect(inputRect.width, `${direction} native range keeps a 36px inline interaction floor`).to.be.at.least(
      36,
    );
    expect(inputRect.height, `${direction} native range keeps a 36px block interaction floor`).to.be.at.least(
      36,
    );
  }

  const ltrBase = ltr.base.getBoundingClientRect();
  const rtlBase = rtl.base.getBoundingClientRect();
  const ltrDivider = ltr.divider.getBoundingClientRect();
  const rtlDivider = rtl.divider.getBoundingClientRect();
  const ltrHandle = ltr.handle.getBoundingClientRect();
  const rtlHandle = rtl.handle.getBoundingClientRect();
  const ltrCenter = ltrHandle.left + ltrHandle.width / 2;
  const rtlCenter = rtlHandle.left + rtlHandle.width / 2;
  const ltrDividerCenter = ltrDivider.left + ltrDivider.width / 2;
  const rtlDividerCenter = rtlDivider.left + rtlDivider.width / 2;
  expect(ltrDividerCenter, 'LTR divider and handle share a center').to.be.closeTo(ltrCenter, 1);
  expect(rtlDividerCenter, 'RTL divider and handle share a center').to.be.closeTo(rtlCenter, 1);
  expect(ltrCenter - ltrBase.left, 'LTR position 35 starts 35% from the physical left').to.be.closeTo(
    ltrBase.width * 0.35,
    1,
  );
  expect(rtlBase.right - rtlCenter, 'RTL position 35 mirrors to 35% from the physical right').to.be.closeTo(
    rtlBase.width * 0.35,
    1,
  );
});

it('keeps interactive descendants of the decorative handle slot out of focus and the accessibility tree', async () => {
  const el = (await fixture(html`<lr-image-comparer aria-label="Compare images">
    <div slot="before">Before</div>
    <div slot="after">After</div>
    <button slot="handle" type="button">Decorative button</button>
  </lr-image-comparer>`)) as LyraImageComparer;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  const decorativeButton = el.querySelector('[slot="handle"]') as HTMLButtonElement;

  input.focus();
  decorativeButton.focus();

  expect(document.activeElement?.localName).to.equal('lr-image-comparer');
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('input');
  await expect(el).to.be.accessible();
});

it('admits only one primary pointer and clears its gesture on every terminal path', async () => {
  const el = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  const input = el.shadowRoot!.querySelector('input[type="range"]') as HTMLInputElement;

  const pointer = (type: string, init: PointerEventInit) =>
    input.dispatchEvent(new PointerEvent(type, { bubbles: true, ...init }));

  pointer('pointerdown', { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 2 });
  pointer('pointerdown', { pointerId: 2, pointerType: 'mouse', isPrimary: true, button: 1 });
  pointer('pointerdown', { pointerId: 3, pointerType: 'pen', isPrimary: true, button: 2 });
  pointer('pointerdown', { pointerId: 4, pointerType: 'touch', isPrimary: false, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.false;

  pointer('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.true;
  pointer('pointerdown', { pointerId: 8, pointerType: 'touch', isPrimary: true, button: 0 });
  pointer('pointercancel', { pointerId: 8, pointerType: 'touch', isPrimary: true, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.true;
  pointer('lostpointercapture', { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.false;

  pointer('pointerdown', { pointerId: 9, pointerType: 'pen', isPrimary: true, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.true;
  pointer('pointercancel', { pointerId: 9, pointerType: 'pen', isPrimary: true, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.false;

  pointer('pointerdown', { pointerId: 10, pointerType: 'mouse', isPrimary: true, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.true;
  pointer('pointerup', { pointerId: 10, pointerType: 'mouse', isPrimary: true, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.false;

  pointer('pointerdown', { pointerId: 11, pointerType: 'mouse', isPrimary: true, button: 0 });
  expect(el.matches(':state(dragging)')).to.be.true;
  el.remove();
  expect(el.matches(':state(dragging)')).to.be.false;
});

it('keeps fallback chevrons in physical order while custom handles remain intact in every axis and direction', async () => {
  for (const orientation of ['horizontal', 'vertical'] as const) {
    for (const direction of ['ltr', 'rtl'] as const) {
      const fallbackWrapper = await fixture<HTMLDivElement>(html`
        <div dir=${direction}>
          <lr-image-comparer
            .orientation=${orientation}
            style="inline-size: 200px; block-size: 120px"
          ></lr-image-comparer>
        </div>
      `);
      const fallbackEl = fallbackWrapper.querySelector('lr-image-comparer') as LyraImageComparer;
      await fallbackEl.updateComplete;
      const fallback = fallbackEl.shadowRoot!.querySelector('.handle-fallback') as HTMLElement;
      const [first, second] = [...fallback.querySelectorAll('svg')].map((svg) => svg.getBoundingClientRect());
      expect(getComputedStyle(fallback).direction, `${orientation}/${direction} fallback direction`).to.equal('ltr');
      expect(getComputedStyle(fallback).flexDirection, `${orientation}/${direction} fallback flex order`).to.equal('row');
      if (orientation === 'horizontal') {
        expect(first!.left, `${orientation}/${direction} first glyph remains physically left`).to.be.lessThan(second!.left);
      } else {
        expect(first!.top, `${orientation}/${direction} first glyph remains physically top`).to.be.lessThan(second!.top);
      }

      const customWrapper = await fixture<HTMLDivElement>(html`
        <div dir=${direction}>
          <lr-image-comparer
            .orientation=${orientation}
            style="inline-size: 200px; block-size: 120px"
          ><span slot="handle">${orientation}-${direction}</span></lr-image-comparer>
        </div>
      `);
      const customEl = customWrapper.querySelector('lr-image-comparer') as LyraImageComparer;
      await customEl.updateComplete;
      const slot = customEl.shadowRoot!.querySelector('slot[name="handle"]') as HTMLSlotElement;
      expect(slot.assignedElements().map((node) => node.textContent)).to.deep.equal([
        `${orientation}-${direction}`,
      ]);
    }
  }
});

it('falls back to the localized default label when no aria-label is set', async () => {
  const el = (await fixture(html`
    <lr-image-comparer>
      <div slot="before">Before</div>
      <div slot="after">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const handle = el.shadowRoot!.querySelector('[part="input"]') as HTMLElement;
  expect(base.getAttribute('aria-label')).to.equal('Image comparison');
  expect(handle.getAttribute('aria-label')).to.equal('Image comparison');
});

it('uses localized names for blank host labels and honors named overrides on the comparison group and range', async () => {
  const el = (await fixture(html`
    <lr-image-comparer aria-label="" .strings=${{ imageComparerLabel: 'Localized comparison' }}>
      <div slot="before">Before</div>
      <div slot="after">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  const labels = (): Array<string | null> => [base.getAttribute('aria-label'), input.getAttribute('aria-label')];

  expect(base.getAttribute('role')).to.equal('group');
  expect(input.type).to.equal('range');
  expect(labels()).to.deep.equal(['Localized comparison', 'Localized comparison']);

  el.setAttribute('aria-label', 'Updated comparison');
  await el.updateComplete;
  expect(labels()).to.deep.equal(['Updated comparison', 'Updated comparison']);

  el.setAttribute('aria-label', ' \t ');
  await el.updateComplete;
  expect(labels()).to.deep.equal(['Localized comparison', 'Localized comparison']);

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(labels()).to.deep.equal(['Localized comparison', 'Localized comparison']);
});

it('renders a .strings override for the default label', async () => {
  const el = (await fixture(html`
    <lr-image-comparer .strings=${{ imageComparerLabel: 'Comparaison des images' }}>
      <div slot="before">Before</div>
      <div slot="after">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute('aria-label')).to.equal('Comparaison des images');
});

it('switches the native range handle to a vertical writing-mode so drag input maps to the visible vertical divider', async () => {
  const horizontal = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  await horizontal.updateComplete;
  const horizontalHandle = horizontal.shadowRoot!.querySelector('[part="input"]') as HTMLElement;
  expect(getComputedStyle(horizontalHandle).writingMode).to.equal('horizontal-tb');

  const vertical = (await fixture(html`<lr-image-comparer orientation="vertical"></lr-image-comparer>`)) as LyraImageComparer;
  await vertical.updateComplete;
  const verticalHandle = vertical.shadowRoot!.querySelector('[part="input"]') as HTMLElement;
  expect(getComputedStyle(verticalHandle).writingMode).to.equal('vertical-lr');
  // Pinned to ltr regardless of an ambient dir="rtl" so the handle's top-to-bottom value
  // progression always matches the divider's own always-top-anchored inset-block-start.
  expect(getComputedStyle(verticalHandle).direction).to.equal('ltr');
  expect(verticalHandle.getAttribute('aria-orientation')).to.equal('vertical');
  expect(horizontalHandle.getAttribute('aria-orientation')).to.equal('horizontal');
});

it('forwards host focus(), blur(), and click() to the range handle', async () => {
  const el = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  const handle = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  let clicks = 0;
  handle.addEventListener('click', () => clicks++);
  el.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('input');
  el.blur();
  expect((el.shadowRoot!.activeElement) === (null)).to.equal(true);
  el.click();
  expect(clicks).to.equal(1);
});

it('tints the divider on hover and deepens it while the drag handle is pressed', async () => {
  // [part="input"] is a 1%-opacity full-bleed range input, so it has nothing of its own to tint:
  // both interaction states reach the divider through a :has() indirection. That is exactly the
  // shape that silently never matches if the selector drifts, and a stylesheet-text assertion
  // cannot tell a matching selector from a dead one -- so this reads the rendered colour.
  const el = (await fixture(html`
    <lr-image-comparer aria-label="Compare images">
      <div slot="before" style="inline-size: 200px; block-size: 120px">Before</div>
      <div slot="after" style="inline-size: 200px; block-size: 120px">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  await el.updateComplete;
  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;
  const handle = el.shadowRoot!.querySelector('[part="input"]') as HTMLElement;

  const resting = getComputedStyle(divider).backgroundColor;
  const rect = handle.getBoundingClientRect();
  expect(rect.width, 'the handle covers the comparer, so it is what the pointer lands on').to.be.greaterThan(0);
  try {
    // The divider follows the pointer state of the whole comparison and
    // repaints through its own `transition: background-color`, so a synchronous
    // read right after `sendMouse` can either sample before the browser processed the native
    // pointer event or mid-transition. Land the pointer with hoverUntilMatched() (proves the move
    // was processed, not merely sent) and poll the settled color with waitUntil() -- never read a
    // pointer-driven repaint synchronously (docs/agents/testing.md).
    await hoverUntilMatched(handle, 'the input never took the pointer at the comparer center');
    let hovered = '';
    await waitUntil(() => {
      hovered = getComputedStyle(divider).backgroundColor;
      return hovered !== resting;
    }, 'hovering the invisible handle never tinted the visible divider');

    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(divider).backgroundColor !== hovered,
      'pressing the handle never deepened the divider past its hover tint',
    );
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
  }
});

it('declares a non-zero transition on the divider background so hover/press paint eases like lr-button', async () => {
  const el = (await fixture(html`
    <lr-image-comparer aria-label="Compare images">
      <div slot="before">Before</div>
      <div slot="after">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;
  const computed = getComputedStyle(divider);
  expect(computed.transitionDuration).to.not.equal('0s');
  expect(computed.transitionProperty).to.include('background-color');
});

it('leaves the resting divider background unchanged (unset-regression)', async () => {
  const el = (await fixture(html`
    <lr-image-comparer aria-label="Compare images">
      <div slot="before">Before</div>
      <div slot="after">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;
  const sharedSurface = getComputedStyle(el).getPropertyValue('--lr-color-surface').trim();
  const probe = document.createElement('div');
  probe.style.color = sharedSurface;
  el.shadowRoot!.appendChild(probe);
  const resolvedSurface = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(divider).backgroundColor).to.equal(resolvedSurface);
});

it('is accessible', async () => {
  const el = (await fixture(html`
    <lr-image-comparer aria-label="Compare images">
      <div slot="before">Before</div>
      <div slot="after">After</div>
    </lr-image-comparer>
  `)) as LyraImageComparer;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('relays exactly one native focus/blur pair with payload', async () => {
  const el = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  const handle = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  const related = document.createElement('button');
  const nativeEvents: FocusEvent[] = [];
  const sequence: string[] = [];
  el.addEventListener('focus', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('focus');
  });
  el.addEventListener('blur', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('blur');
  });
  let legacyFocus = 0;
  let legacyBlur = 0;
  el.addEventListener('lr-focus', () => legacyFocus++);
  el.addEventListener('lr-blur', () => legacyBlur++);

  handle.dispatchEvent(new FocusEvent('focus', {
    bubbles: true,
    composed: true,
    relatedTarget: related,
    view: window,
  }));
  handle.dispatchEvent(new FocusEvent('blur', {
    bubbles: true,
    composed: true,
    relatedTarget: related,
    view: window,
  }));

  expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
  expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
  expect(nativeEvents.every((event) => event.target === el && event.bubbles && event.composed)).to.be.true;
  expect(nativeEvents.every((event) => event.relatedTarget === related)).to.be.true;
  expect([legacyFocus, legacyBlur]).to.deep.equal([0, 0]);
  expect(sequence).to.deep.equal(['focus', 'blur']);
});

it('commits a dirty keyboard gesture before relaying blur', async () => {
  const el = (await fixture(html`<lr-image-comparer></lr-image-comparer>`)) as LyraImageComparer;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  const sequence: string[] = [];
  el.addEventListener('input', () => sequence.push('input'));
  el.addEventListener('change', () => sequence.push('change'));
  el.addEventListener('blur', () => sequence.push('blur'));

  input.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowRight',
    bubbles: true,
    cancelable: true,
  }));
  input.dispatchEvent(new FocusEvent('blur', {
    bubbles: true,
    composed: true,
    relatedTarget: document.body,
    view: window,
  }));

  expect(sequence).to.deep.equal(['input', 'change', 'blur']);
});

describe('a slotted [hidden] comparison pane child', () => {
  it('is removed from the rendered box in both panes', async () => {
    const el = (await fixture(html`
      <lr-image-comparer aria-label="Before and after">
        <div id="gone-before" slot="before" hidden>Before, hidden</div>
        <div id="shown-before" slot="before">Before</div>
        <div id="gone-after" slot="after" hidden>After, hidden</div>
        <div id="shown-after" slot="after">After</div>
      </lr-image-comparer>
    `)) as LyraImageComparer;
    await el.updateComplete;
    for (const id of ['#gone-before', '#gone-after']) {
      const gone = el.querySelector<HTMLElement>(id)!;
      expect(getComputedStyle(gone).display, id).to.equal('none');
      expect(gone.getClientRects().length, id).to.equal(0);
    }
    // The companions prove the pane rules are still live, so the assertions above cannot pass
    // merely because the comparer failed to style its slotted panes at all.
    for (const id of ['#shown-before', '#shown-after']) {
      const shown = el.querySelector<HTMLElement>(id)!;
      expect(getComputedStyle(shown).display, id).to.equal('block');
      expect(shown.getClientRects().length, id).to.equal(1);
    }
  });
});

describe('aria-describedby forwarding', () => {
  it('resolves host description ids onto the inner type="range" handle', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="comparer-hint">Drag the handle to compare.</span>
        <lr-image-comparer aria-describedby="comparer-hint"></lr-image-comparer>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-image-comparer') as LyraImageComparer;
    const description = wrapper.querySelector('#comparer-hint')!;
    const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };

    if (Reflect.has(input, 'ariaDescribedByElements')) {
      expect(input.ariaDescribedByElements ?? []).to.include(description);
    } else {
      expect(input.getAttribute('aria-describedby')).to.contain('comparer-hint');
    }
  });
});

it('leaves non-slider keys and boundary presses to the browser without emitting', async () => {
  const el = (await fixture(html`<lr-image-comparer position="0"></lr-image-comparer>`)) as LyraImageComparer;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  const emitted: string[] = [];
  el.addEventListener('input', () => emitted.push('input'));
  el.addEventListener('change', () => emitted.push('change'));
  const press = (type: 'keydown' | 'keyup', key: string): boolean => {
    const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    return event.defaultPrevented;
  };

  // A non-slider key is never claimed, so Tab and typing keep their native behavior.
  expect(press('keydown', 'Tab')).to.be.false;
  expect(press('keyup', 'Tab')).to.be.false;
  // Home at the minimum is claimed (no native double move) but changes nothing.
  expect(press('keydown', 'Home')).to.be.true;
  await el.updateComplete;
  expect(el.position).to.equal(0);
  // A slider keyup without a preceding value change commits nothing.
  expect(press('keyup', 'Home')).to.be.false;
  expect(press('keydown', 'ArrowLeft')).to.be.true;
  expect(press('keyup', 'ArrowLeft')).to.be.false;
  expect(emitted).to.deep.equal([]);

  el.position = 100;
  await el.updateComplete;
  expect(press('keydown', 'End')).to.be.true;
  expect(press('keydown', 'PageUp')).to.be.true;
  expect(el.position).to.equal(100);
  expect(emitted).to.deep.equal([]);
});

it('drops a pending keyboard change when the element is removed before keyup', async () => {
  const host = await fixture<HTMLDivElement>(html`<div><lr-image-comparer position="40"></lr-image-comparer></div>`);
  const el = host.querySelector('lr-image-comparer') as LyraImageComparer;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  const changes: number[] = [];
  el.addEventListener('lr-change', (event) => changes.push((event as CustomEvent<{ value: number }>).detail.value));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  await el.updateComplete;
  el.remove();
  host.append(el);
  await el.updateComplete;
  const reattached = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  reattached.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(changes).to.deep.equal([]);
});

it('speaks the position as the range value text', async () => {
  const el = await fixture<LyraImageComparer>(html`<lr-image-comparer position="35" aria-label="Comparison"></lr-image-comparer>`);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  expect(input.getAttribute('aria-valuetext')).to.match(/35/);
});

it('positions the divider without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraImageComparer;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraImageComparer>(html`<lr-image-comparer position="35"></lr-image-comparer>`);
    await el.updateComplete;
    el.position = 60;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!.style.getPropertyValue('--lr-comparer-position')).to.equal('60%');
});
