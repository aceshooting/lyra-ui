import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { nextFrame, elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-split-panel.js';
import type { LyraSplitPanel } from '../../lr-split-panel.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
// Registers the real shipped `ar` catalog's `layout` slice so the `lang="ar-EG"` tests below
// can render without tripping the dev-mode locale-fallback warning that strict-console platform
// lanes treat as fatal (each overrides only one of the two keys the component resolves).
import '../../../translations/ar/layout.js';
import { divider, keydown, pointer } from '../../../../test/split-panel-fixtures.js';

// The tests below listen for removed events to prove that they are not sent.
expectDevWarning('lyra-retired:lr-split-panel:event:lr-reposition-request');

it('emits a cancelable reposition request before the committed event and keeps direct position assignments silent', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const before = element.position;
  let requests = 0;
  let committed = 0;
  let request:
    | {
        position: number;
        positionInPixels: number;
        cancelable: boolean;
        positionAtDispatch: number;
      }
    | undefined;
  let reposition:
    | { cancelable: boolean; positionAtDispatch: number }
    | undefined;

  element.addEventListener('lr-resize-request', (event) => {
    const requestEvent = event as CustomEvent<{
      position: number;
      positionInPixels: number;
    }>;
    requests += 1;
    request = {
      ...requestEvent.detail,
      cancelable: requestEvent.cancelable,
      positionAtDispatch: element.position,
    };
  });
  element.addEventListener('lr-reposition', (event) => {
    committed += 1;
    reposition = {
      cancelable: event.cancelable,
      positionAtDispatch: element.position,
    };
  });

  keydown(element, 'ArrowRight');
  await elementUpdated(element);

  expect(requests).to.equal(1);
  expect(committed).to.equal(1);
  expect(request!.cancelable).to.equal(true);
  expect(request!.positionAtDispatch).to.equal(before);
  expect(request!.position).to.be.closeTo(element.position, 0.001);
  expect(request!.positionInPixels).to.be.closeTo(element.positionInPixels, 0.001);
  expect(reposition).to.deep.equal({
    cancelable: false,
    positionAtDispatch: element.position,
  });

  element.position = 35;
  await elementUpdated(element);
  expect(requests).to.equal(1);
  expect(committed).to.equal(1);
});

it('lets listeners veto proposed pointer and keyboard repositioning without committing', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const before = {
    position: element.position,
    positionInPixels: element.positionInPixels,
  };
  const requests: Array<{
    position: number;
    positionInPixels: number;
    cancelable: boolean;
    positionAtDispatch: number;
  }> = [];
  let committed = 0;
  const veto = (event: Event): void => {
    const request = event as CustomEvent<{
      position: number;
      positionInPixels: number;
    }>;
    requests.push({
      ...request.detail,
      cancelable: request.cancelable,
      positionAtDispatch: element.position,
    });
    request.preventDefault();
  };
  const countCommitted = (): void => {
    committed += 1;
  };
  element.addEventListener('lr-resize-request', veto);
  element.addEventListener('lr-reposition', countCommitted);

  try {
    pointer(handle, 'pointerdown', 202, 200);
    pointer(window, 'pointermove', 202, 240);
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    handle.dispatchEvent(event);
    await elementUpdated(element);

    expect(event.defaultPrevented).to.equal(true);
    expect(element.position).to.equal(before.position);
    expect(element.positionInPixels).to.equal(before.positionInPixels);
    expect(committed).to.equal(0);
    expect(requests.length).to.equal(2);
    expect(requests.every((request) => request.cancelable)).to.equal(true);
    expect(requests.every((request) => request.positionAtDispatch === before.position)).to.equal(true);
    expect(requests.every((request) => request.position > before.position)).to.equal(true);

    pointer(window, 'pointerup', 202, 240);
  } finally {
    pointer(window, 'pointerup', 202, 240);
    element.removeEventListener('lr-resize-request', veto);
    element.removeEventListener('lr-reposition', countCommitted);
  }
});

it('dispatches one request per step, never the retired lr-reposition-request, and settles only accepted resizes', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const order: string[] = [];
  for (const type of ['lr-resize-request', 'lr-reposition-request', 'lr-resize', 'lr-reposition', 'lr-resize-change']) {
    element.addEventListener(type, () => order.push(type));
  }
  const start = handle.getBoundingClientRect();
  const x = start.left + start.width / 2;
  pointer(handle, 'pointerdown', 41, x);
  pointer(window, 'pointermove', 41, x + 40);
  expect(order).to.deep.equal(['lr-resize-request', 'lr-resize', 'lr-reposition']);
  pointer(window, 'pointerup', 41, x + 40);
  expect(order.at(-1)).to.equal('lr-resize-change');

  const committedPosition = element.position;
  const veto = (event: Event): void => event.preventDefault();
  element.addEventListener('lr-resize-request', veto);
  order.length = 0;
  keydown(element, 'ArrowRight');
  expect(order).to.deep.equal(['lr-resize-request']);
  expect(element.position).to.equal(committedPosition);
  element.removeEventListener('lr-resize-request', veto);

  order.length = 0;
  keydown(element, 'ArrowRight');
  expect(order).to.deep.equal(['lr-resize-request', 'lr-resize', 'lr-reposition', 'lr-resize-change']);
  element.position = 35;
  await elementUpdated(element);
  expect(order.length).to.equal(4);

  order.length = 0;
  pointer(handle, 'pointerdown', 42, x);
  pointer(window, 'pointermove', 42, x + 25);
  pointer(window, 'pointercancel', 42, x + 25);
  expect(order).to.deep.equal(['lr-resize-request', 'lr-resize', 'lr-reposition']);
});

it('uses drag-start bounds for proposals and rechecks constraints before each accepted pointer tick', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  pointer(handle, 'pointerdown', 43, x);
  const probes = ['.constraint-min', '.constraint-max'].map((selector) =>
    element.shadowRoot!.querySelector(selector) as HTMLElement,
  );
  const originals = probes.map((probe) => probe.getBoundingClientRect);
  let reads = 0;
  probes.forEach((probe, index) => {
    probe.getBoundingClientRect = function () {
      reads += 1;
      return originals[index]!.call(this);
    };
  });
  try {
    pointer(window, 'pointermove', 43, x + 20);
    pointer(window, 'pointermove', 43, x + 40);
    expect(reads).to.equal(4);
  } finally {
    probes.forEach((probe, index) => { probe.getBoundingClientRect = originals[index]!; });
    pointer(window, 'pointercancel', 43, x + 40);
  }
});

it('retires a drag when constraints change without changing the panel allocation', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size:400px;block-size:100px;--min:0px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  let settled = 0;
  element.addEventListener('lr-resize-change', () => { settled += 1; });
  pointer(handle, 'pointerdown', 45, x);
  element.style.setProperty('--min', '80px');
  (element as unknown as { measureAndSynchronize(initial: boolean): void }).measureAndSynchronize(false);
  pointer(window, 'pointermove', 45, x + 40);
  pointer(window, 'pointerup', 45, x + 40);
  expect(settled).to.equal(0);
  expect(handle.hasAttribute('data-dragging')).to.equal(false);
});

it('lets a resize-request listener take ownership of the position without a stale commit', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size:400px;block-size:100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const original = element.position;
  const events: string[] = [];
  element.addEventListener('lr-resize-request', () => { element.position = original; events.push('request'); });
  element.addEventListener('lr-resize', () => events.push('resize'));
  keydown(element, 'ArrowRight');
  expect(element.position).to.equal(original);
  expect(events).to.deep.equal(['request']);
});

it('keeps an active drag alive when a resize-request listener writes position and triggers a nested vetoed request', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size:400px;block-size:100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const original = element.position;
  let depth = 0;
  let resizes = 0;
  element.addEventListener('lr-resize-request', (event) => {
    depth++;
    if (depth > 1) {
      event.preventDefault();
      return;
    }
    element.position = original;
    keydown(element, 'ArrowLeft');
  });
  element.addEventListener('lr-resize', () => { resizes++; });

  pointer(handle, 'pointerdown', 46, x);
  expect(handle.hasAttribute('data-dragging')).to.equal(true);
  pointer(window, 'pointermove', 46, x + 40);

  expect(element.position).to.equal(original);
  expect(resizes).to.equal(0);
  expect(
    handle.hasAttribute('data-dragging'),
    'the outer guard write must suppress commit without falling through to stopDragging()',
  ).to.equal(true);
  pointer(window, 'pointerup', 46, x + 40);
});

it('settles a drag at the last accepted move, but not at a position the application set while refusing one', async () => {
  for (const [corrected, settled] of [[undefined, 60], [65, undefined]] as const) {
    const key = `split-panel-refused-${corrected ?? 'kept'}`;
    localStorage.removeItem(key);
    const element = (await fixture(html`
      <lr-split-panel storage-key=${key} style="inline-size:400px;block-size:100px"></lr-split-panel>
    `)) as LyraSplitPanel;
    const handle = divider(element);
    handle.setPointerCapture = () => {};
    const rect = handle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const step = (element.positionInPixels! / element.position) * 10;
    const settlements: number[] = [];
    element.addEventListener('lr-resize-change', (event) => settlements.push(Math.round(event.detail.position)));
    element.addEventListener('lr-resize-request', (event) => {
      if (event.detail.position < 65) return;
      event.preventDefault();
      if (corrected !== undefined) element.position = corrected;
    });
    pointer(handle, 'pointerdown', 47, x);
    pointer(window, 'pointermove', 47, x + step);
    pointer(window, 'pointermove', 47, x + 2 * step);
    pointer(window, 'pointerup', 47, x + 2 * step);
    expect(settlements).to.deep.equal(settled === undefined ? [] : [settled]);
    expect(Object.keys(localStorage).filter((name) => name.includes(key)).length).to.equal(settled === undefined ? 0 : 1);
    for (const name of Object.keys(localStorage)) if (name.includes(key)) localStorage.removeItem(name);
  }
});

it('ends an in-flight drag when inherited direction changes', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="ltr"><lr-split-panel style="inline-size:400px;block-size:100px"></lr-split-panel></div>
  `);
  const element = wrapper.querySelector('lr-split-panel') as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const before = element.position;
  pointer(handle, 'pointerdown', 44, x);
  wrapper.dir = 'rtl';
  // Native input arrives in another task, after inherited-context observation has settled.
  await nextFrame();
  await element.updateComplete;
  pointer(window, 'pointermove', 44, x + 40);
  pointer(window, 'pointerup', 44, x + 40);
  expect(element.position).to.equal(before);
  expect(handle.hasAttribute('data-dragging')).to.be.false;
});

it('maps pointer movement through the logical inline axis in RTL', async () => {
  const element = (await fixture(html`
    <lr-split-panel dir="rtl" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const rect = divider(element).getBoundingClientRect();
  const startX = rect.left + rect.width / 2;

  pointer(divider(element), 'pointerdown', 6, startX);
  pointer(window, 'pointermove', 6, startX + 40);
  await elementUpdated(element);
  expect(element.position).to.be.closeTo(40, 1);
  pointer(window, 'pointerup', 6, startX + 40);
});

it('uses vertical ArrowUp/ArrowDown independently of RTL', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      dir="rtl"
      orientation="vertical"
      style="inline-size: 300px; block-size: 200px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  keydown(element, 'ArrowDown');
  await elementUpdated(element);
  expect(element.position).to.be.greaterThan(50);
  keydown(element, 'ArrowUp');
  await elementUpdated(element);
  expect(element.position).to.be.closeTo(50, 0.1);
});

it('ends a drag on cancellation or capture loss and clears transient state across reconnect', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 9, 200);
  pointer(window, 'pointermove', 9, 240);
  await elementUpdated(element);
  pointer(window, 'pointercancel', 9, 240);
  const cancelledAt = element.position;
  pointer(window, 'pointermove', 9, 300);
  await elementUpdated(element);
  expect(element.position).to.equal(cancelledAt);

  pointer(divider(element), 'pointerdown', 10, 240);
  element.remove();
  pointer(window, 'pointermove', 10, 300);
  expect(element.position).to.equal(cancelledAt);
  document.body.append(element);
  await element.updateComplete;

  pointer(divider(element), 'pointerdown', 11, 240);
  pointer(window, 'pointermove', 11, 260);
  await elementUpdated(element);
  expect(element.position).to.be.greaterThan(cancelledAt);
  pointer(divider(element), 'lostpointercapture', 11, 260);
  const captureLostAt = element.position;
  pointer(window, 'pointermove', 11, 300);
  await elementUpdated(element);
  expect(element.position).to.equal(captureLostAt);
});

it('drags along the block axis using clientY in vertical orientation', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      orientation="vertical"
      style="inline-size: 300px; block-size: 200px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 40, 0, 100);
  pointer(window, 'pointermove', 40, 0, 140);
  await elementUpdated(element);
  expect(element.position).to.be.greaterThan(50);
  pointer(window, 'pointerup', 40, 0, 140);
});

it('ignores pointer events from an unrelated pointer while a drag is active', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 50, 200);
  pointer(window, 'pointermove', 51, 260); // unrelated pointerId, ignored
  await elementUpdated(element);
  expect(element.position).to.equal(50);

  pointer(window, 'pointerup', 51, 260); // unrelated pointerId, ignored
  await elementUpdated(element);
  expect(element.position).to.equal(50);

  pointer(window, 'pointermove', 50, 260); // the real pointer still drags
  await elementUpdated(element);
  expect(element.position).to.be.greaterThan(50);
  pointer(window, 'pointerup', 50, 260);
});

it('inverts pointer-drag direction when primary is end', async () => {
  const element = (await fixture(html`
    <lr-split-panel primary="end" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 52, 200);
  pointer(window, 'pointermove', 52, 260);
  await elementUpdated(element);
  expect(element.position).to.be.lessThan(50);
  pointer(window, 'pointerup', 52, 260);
});

it('resizes smaller on ArrowLeft in LTR', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  keydown(element, 'ArrowLeft');
  await elementUpdated(element);
  expect(element.position).to.be.lessThan(50);
});

it('inverts keyboard-arrow direction when primary is end', async () => {
  const element = (await fixture(html`
    <lr-split-panel primary="end" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  keydown(element, 'ArrowRight');
  await elementUpdated(element);
  expect(element.position).to.be.lessThan(50);
});

it('ignores keys that map to no resize action', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  keydown(element, 'ArrowUp'); // vertical-only key on a horizontal panel
  await elementUpdated(element);
  expect(element.position).to.equal(50);
});

it('tolerates releasePointerCapture rejecting an already-released capture', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  const originalRelease = handle.releasePointerCapture.bind(handle);
  handle.releasePointerCapture = () => {
    throw new DOMException('Already released', 'InvalidStateError');
  };
  try {
    // `sendMouse` resolves when the synthesized command completes, not when the engine has
    // processed the pointer event -- so a press dispatched straight after a single move can miss a
    // divider that settled elsewhere, and reading `data-dragging` straight after the release can
    // sample a drag the engine has not ended yet. Land the pointer with hoverUntilMatched(), then
    // wait for the drag to actually begin: without that, "never dragged at all" and "released
    // cleanly despite the throwing capture" are indistinguishable, and the release stub is only
    // reached while a capture is in place.
    await hoverUntilMatched(handle, 'divider never reported :hover');
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => handle.hasAttribute('data-dragging'),
      'pressing the divider never started a drag',
    );
    await sendMouse({ type: 'up' });
    await waitUntil(
      () => !handle.hasAttribute('data-dragging'),
      'the divider never left its dragging state after releasePointerCapture threw',
    );
    await elementUpdated(element);
    expect(handle.hasAttribute('data-dragging')).to.equal(false);
  } finally {
    handle.releasePointerCapture = originalRelease;
    await resetMouse();
  }
});

it('does not save a drag under the storage key of the view that replaced the dragged one', async () => {
  const stored = (name: string): string => `lr-split-panel:${name}:position`;
  const saved = JSON.stringify({ version: 1, primary: null, value: 30 });
  localStorage.setItem(stored('drag-view-b'), saved);
  try {
    for (const moveAgain of [false, true]) {
      const element = await fixture<LyraSplitPanel>(html`
        <lr-split-panel storage-key="drag-view-a" style="inline-size:400px;block-size:100px"></lr-split-panel>
      `);
      const handle = divider(element);
      handle.setPointerCapture = () => {};
      const rect = handle.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      pointer(handle, 'pointerdown', 48, x);
      pointer(window, 'pointermove', 48, x + 40);
      element.storageKey = 'drag-view-b';
      await element.updateComplete;
      if (moveAgain) pointer(window, 'pointermove', 48, x + 60);
      pointer(window, 'pointerup', 48, x + 60);
      expect(localStorage.getItem(stored('drag-view-b'))).to.equal(saved);
      expect(localStorage.getItem(stored('drag-view-a'))).to.equal(null);
      expect(handle.hasAttribute('data-dragging')).to.equal(false);
    }
  } finally {
    for (const name of ['drag-view-a', 'drag-view-b']) localStorage.removeItem(stored(name));
  }
});
