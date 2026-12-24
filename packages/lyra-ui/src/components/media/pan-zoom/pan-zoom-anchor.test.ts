import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-pan-zoom.js';
import type { LyraPanZoom } from '../../lr-pan-zoom.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

const src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="green"/></svg>');
async function frame(dir: string) {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom dir=${dir} src=${src} fit="contain" frame="plain"
    without-controls style="inline-size: 240px; block-size: 200px"></lr-pan-zoom>`);
  const image = el.shadowRoot!.querySelector('img')!;
  await image.decode();
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  return { el, image, viewport };
}

for (const dir of ['ltr', 'rtl']) {
  it(`anchors a letterboxed image through fit and exact zoom changes in ${dir}`, async () => {
    const { el, image, viewport } = await frame(dir);
    const x = 72, y = 88;
    // A 240 × 120 image centered vertically has 40px of letterboxing on either side.
    const u = x / 240, v = (y - 40) / 120;
    el.fit = 'actual';
    el.zoomTo(1, { x, y });
    await el.updateComplete;
    const assertPoint = () => {
      const box = image.getBoundingClientRect(), port = viewport.getBoundingClientRect();
      expect(box.left + box.width * u - port.left - viewport.clientLeft).to.be.closeTo(x, 1.5);
      expect(box.top + box.height * v - port.top - viewport.clientTop).to.be.closeTo(y, 1.5);
    };
    assertPoint();
    el.zoomTo(1.37, { x, y });
    await el.updateComplete;
    expect(el.zoom).to.equal(1.37);
    assertPoint();
    el.centerView();
    expect(Math.abs(viewport.scrollLeft)).to.be.closeTo((viewport.scrollWidth - viewport.clientWidth) / 2, 1);
    expect(viewport.scrollTop).to.be.closeTo((viewport.scrollHeight - viewport.clientHeight) / 2, 1);
    el.resetView();
    await el.updateComplete;
    expect(Math.abs(viewport.scrollLeft) + viewport.scrollTop).to.equal(0);
  });
}

it('opts into click-to-zoom, keeps the cursor anchored and offers a centered keyboard toggle', async () => {
  const { el, image, viewport } = await frame('ltr');
  const bounds = viewport.getBoundingClientRect();
  const position: [number, number] = [Math.round(bounds.left + 72), Math.round(bounds.top + 88)];
  await sendMouse({ type: 'click', position });
  expect(el.fit).to.equal('contain');
  el.clickToZoom = true;
  await el.updateComplete;
  await sendMouse({ type: 'click', position });
  await waitUntil(() => el.fit === 'actual');
  expect(image.getBoundingClientRect().left + 240).to.be.closeTo(position[0], 1.5);
  await focusByKeyboard(viewport);
  await sendKeys({ press: 'Enter' });
  expect(el.fit).to.equal('contain');
});

it('preserves the viewed center through an attribute fit change and resets it explicitly', async () => {
  const { el, image, viewport } = await frame('rtl');
  el.setAttribute('fit', 'actual');
  await el.updateComplete;
  expect(Math.abs(viewport.scrollLeft)).to.be.closeTo((viewport.scrollWidth - viewport.clientWidth) / 2, 1);
  expect(viewport.scrollTop).to.be.closeTo((viewport.scrollHeight - viewport.clientHeight) / 2, 1);
  expect(image.getBoundingClientRect().width).to.equal(800);
  el.fit = 'width';
  el.resetView();
  await el.updateComplete;
  expect(Math.abs(viewport.scrollLeft) + viewport.scrollTop).to.equal(0);
});

it('pans a clicked-to-zoom image by dragging and returns to the original width fit on a click', async () => {
  const { el, viewport } = await frame('ltr');
  el.clickToZoom = true;
  el.fit = 'width';
  await el.updateComplete;
  const rect = viewport.getBoundingClientRect();
  const position: [number, number] = [Math.round(rect.left + 100), Math.round(rect.top + 80)];
  await sendMouse({ type: 'click', position });
  expect(el.fit).to.equal('actual');
  const oldLeft = viewport.scrollLeft;
  await sendMouse({ type: 'down' });
  try {
    await sendMouse({ type: 'move', position: [position[0] - 40, position[1]] });
  } finally {
    await sendMouse({ type: 'up' });
  }
  expect(viewport.scrollLeft).to.be.greaterThan(oldLeft);
  expect(el.fit).to.equal('actual');
  await sendMouse({ type: 'click', position });
  expect(el.fit).to.equal('width');
});

it('anchors slotted content, coalesces calls, and bounds nonfinite zoom and coordinates', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom frame="plain" without-controls
    style="inline-size: 220px; block-size: 160px"><div style="width: 600px; height: 400px"></div></lr-pan-zoom>`);
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  viewport.scrollTo(80, 55);
  const item = el.firstElementChild!;
  const fraction = (x: number) => {
    const rect = item.getBoundingClientRect();
    return (viewport.getBoundingClientRect().left + x - rect.left) / rect.width;
  };
  const before = fraction(32);
  el.zoomTo(1.5);
  el.zoomTo(2, { x: 32, y: 60 });
  await el.updateComplete;
  expect(fraction(32)).to.be.closeTo(before, 0.002);
  el.zoomTo(NaN, { x: Infinity, y: NaN });
  await el.updateComplete;
  expect(el.zoom).to.equal(1);
  expect(Number.isFinite(viewport.scrollLeft)).to.equal(true);
});

it('centers the new scale when it is asked to in the same turn as a zoom, and drops an anchor for a replaced image', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom aria-label="Plan" style="inline-size: 200px; block-size: 160px">
    <div style="inline-size: 600px; block-size: 400px"></div></lr-pan-zoom>`);
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  el.zoomTo(2);
  el.centerView();
  await el.updateComplete;
  expect(viewport.scrollWidth).to.be.greaterThan(viewport.clientWidth);
  expect(viewport.scrollLeft).to.be.closeTo((viewport.scrollWidth - viewport.clientWidth) / 2, 1);
  expect(viewport.scrollTop).to.be.closeTo((viewport.scrollHeight - viewport.clientHeight) / 2, 1);
  const before = [viewport.scrollLeft, viewport.scrollTop];
  el.zoomTo(2, { x: 0, y: 0 });
  el.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  await el.updateComplete;
  expect(before.every((offset) => offset > 0)).to.equal(true);
  expect(el.shadowRoot!.querySelector('img') === null).to.equal(false);
});
