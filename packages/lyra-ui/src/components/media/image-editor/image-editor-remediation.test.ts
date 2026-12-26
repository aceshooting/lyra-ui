import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraImageEditor } from './image-editor.class.js';
import { editorBitmapBox } from './image-editor-bitmap-box.js';
import '../../lr-image-editor.js';

function photo(width = 12, height = 8): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(120 50 30)';
  context.fillRect(0, 0, width, height);
  return canvas.toDataURL();
}

async function ready(template: ReturnType<typeof html>): Promise<LyraImageEditor> {
  const el = await fixture<LyraImageEditor>(template);
  await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'));
  await nextFrame();
  return el;
}

const optionValues = (el: LyraImageEditor, name: string) =>
  [...el.shadowRoot!.querySelectorAll<HTMLOptionElement>(`select[name="${name}"] option`)].map(option => option.value);

it('ignores malformed and revoked presets, crop ratios and tools', async () => {
  const el = await ready(html`<lr-image-editor .src=${photo()}></lr-image-editor>`);
  expect(el.updateComplete === el.updateComplete).to.equal(true);
  const aspects = optionValues(el, 'aspect');
  const revoked = Proxy.revocable<never[]>([], {});
  revoked.revoke();
  for (const key of ['presets', 'cropRatios', 'tools'] as const) Reflect.set(el, key, revoked.proxy);
  await el.updateComplete;
  expect(optionValues(el, 'preset')).to.deep.equal(['original', 'monochrome', 'vivid', 'custom']);
  expect(optionValues(el, 'aspect')).to.deep.equal(aspects);
  expect(el.tools).to.deep.equal([]);
  Reflect.set(el, 'presets', null);
  await el.updateComplete;
  expect(optionValues(el, 'preset')).to.deep.equal(['original', 'monochrome', 'vivid', 'custom']);
  const hostile = { name: 'Hostile', adjustments: { warmth: 30, get exposure(): number { throw new Error('read'); } } };
  Reflect.set(el, 'presets', [null, { name: 'Missing' }, { name: 'Empty', adjustments: null }, { name: 4, adjustments: {} },
    hostile, { name: 'Hostile', adjustments: { warmth: 90 } }]);
  await el.updateComplete;
  expect(optionValues(el, 'preset')).to.deep.equal(['original', 'monochrome', 'vivid', 'app:Hostile', 'custom']);
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  select.value = 'app:Hostile';
  select.dispatchEvent(new Event('change'));
  await el.updateComplete;
  expect([el.editState.adjustments.warmth, el.editState.adjustments.exposure]).to.deep.equal([30, 0]);
});

it('applies an uncapturable split press once and keeps later drags working', async () => {
  const el = await ready(html`<lr-image-editor comparison="split" .src=${photo()}></lr-image-editor>`);
  const root = el.shadowRoot!;
  const canvas = root.querySelector('canvas')!;
  const slider = root.querySelector<HTMLInputElement>('[part~="comparison-slider"]')!;
  const box = editorBitmapBox(canvas);
  const y = box.y + box.height / 2;
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => { errors.push(event.message); };
  window.addEventListener('error', onError);
  try {
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 999, isPrimary: true, button: 0,
      clientX: box.x + box.width * 0.25, clientY: y }));
  } finally {
    window.removeEventListener('error', onError);
  }
  expect(errors).to.deep.equal([]);
  await waitUntil(() => slider.valueAsNumber === 25);
  try {
    await sendMouse({ type: 'move', position: [Math.round(box.x + box.width * 0.5), Math.round(y)] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [Math.round(box.x + box.width * 0.75), Math.round(y)] });
    await sendMouse({ type: 'up' });
    await waitUntil(() => slider.valueAsNumber === 75);
  } finally {
    await resetMouse();
  }
});

it('shows the empty state for a whitespace-only source', async () => {
  const empty = await fixture<LyraImageEditor>(html`<lr-image-editor></lr-image-editor>`);
  const blank = await fixture<LyraImageEditor>(html`<lr-image-editor src="   "></lr-image-editor>`);
  await nextFrame();
  const text = (el: LyraImageEditor) => el.shadowRoot!.querySelector('p')?.textContent;
  expect(text(blank)).to.equal(text(empty));
});

it('reports an initially blocked source without announcing it on mount, then announces a later block', async () => {
  const message = 'Blocked picture on mount';
  let errors = 0;
  const el = await fixture<LyraImageEditor>(html`<lr-image-editor src="javascript:void(0)"
    .strings=${{ imageViewerFailedToLoad: message }} @lr-error=${() => { errors += 1; }}></lr-image-editor>`);
  await waitUntil(() => errors === 1);
  expect(el.shadowRoot!.textContent).to.contain(message);
  expect(sinkTexts('assertive').includes(message)).to.equal(false);
  el.src = '';
  await el.updateComplete;
  el.src = 'javascript:void(1)';
  await waitUntil(() => errors === 2);
  expect(sinkTexts('assertive').includes(message)).to.equal(true);
});

it('keeps focus in the markup toolbar when a keyboard undo disables the focused Undo button', async () => {
  const el = await ready(html`<lr-image-editor tools="redact" .src=${photo(40, 20)}></lr-image-editor>`);
  const root = el.shadowRoot!;
  el.annotations = [{ tool: 'redact', points: [[2, 2], [10, 10]] }];
  el.reset();
  await el.updateComplete;
  const undo = root.querySelector<HTMLButtonElement>('[data-history="undo"]')!;
  await focusByKeyboard(undo);
  await sendKeys({ press: 'Control+z' });
  await el.updateComplete;
  expect(undo.disabled).to.equal(true);
  expect(root.activeElement?.getAttribute('data-tool')).to.equal('redact');
});

it('exports authored markup colours under forced colours when exporting before markup renders', async () => {
  const el = await ready(html`<lr-image-editor style="--lr-image-editor-markup-color: rgb(255, 0, 255)"
    .src=${photo(400, 200)}></lr-image-editor>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    el.annotations = [{ tool: 'rect', points: [[100, 50], [300, 150]] }];
    const bitmap = await createImageBitmap(await el.exportBlob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    expect([...context.getImageData(100, 100, 1, 1).data]).to.deep.equal([255, 0, 255, 255]);
  } finally {
    await setForcedColors('none');
  }
});

it('paints the split divider with the overlay colour tokens', async () => {
  const el = await ready(html`<lr-image-editor comparison="split" .src=${photo()}
    style="--lr-color-overlay-strong: rgb(255, 0, 255); --lr-color-on-strong-overlay: rgb(0, 255, 255)"></lr-image-editor>`);
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  const pixel = (x: number) => [...canvas.getContext('2d')!.getImageData(x, 2, 1, 1).data];
  expect([pixel(5), pixel(6)]).to.deep.equal([[255, 0, 255, 255], [0, 255, 255, 255]]);
});

it('rings the focused canvas and keeps disabled toolbar buttons inert to pointer and forced-colour paint', async () => {
  const el = await ready(html`<lr-image-editor tools="pen" .src=${photo(40, 20)}></lr-image-editor>`);
  const root = el.shadowRoot!;
  const pen = root.querySelector<HTMLButtonElement>('[data-tool="pen"]')!;
  pen.click();
  await el.updateComplete;
  el.cropBox = true;
  await el.updateComplete;
  expect([pen.disabled, pen.getAttribute('aria-pressed')]).to.deep.equal([true, 'true']);
  const canvas = root.querySelector('canvas')!;
  await focusByKeyboard(canvas);
  expect(getComputedStyle(canvas).outlineStyle).to.equal('solid');
  const enabled = root.querySelector<HTMLButtonElement>('.actions button')!;
  expect([getComputedStyle(enabled).cursor, getComputedStyle(pen).cursor]).to.deep.equal(['pointer', 'not-allowed']);
  let hovered = true;
  try {
    await hoverUntilMatched(pen, 'disabled tool button never matched :hover');
  } catch {
    hovered = false;
  }
  if (hovered) expect(getComputedStyle(pen).outlineStyle).to.equal('none');
  await resetMouse();
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probe = document.createElement('span');
    probe.style.cssText = 'forced-color-adjust: none; color: Highlight';
    root.append(probe);
    const highlight = getComputedStyle(probe).color;
    probe.remove();
    expect(getComputedStyle(pen).backgroundColor === highlight).to.equal(false);
  } finally {
    await setForcedColors('none');
  }
});

it('clamps and rounds comparison slider input while keeping its rendered value synchronized', async () => {
  const el = await ready(html`<lr-image-editor comparison="split" .src=${photo()}></lr-image-editor>`);
  const slider = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="comparison-slider"]')!;
  slider.value = '63';
  slider.dispatchEvent(new Event('input'));
  await el.updateComplete;
  expect(slider.value).to.equal('63');

  Object.defineProperty(slider, 'valueAsNumber', { configurable: true, get: () => 142.4 });
  slider.dispatchEvent(new Event('input'));
  await el.updateComplete;
  expect(slider.value).to.equal('100');

  Object.defineProperty(slider, 'valueAsNumber', { configurable: true, get: () => Number.NaN });
  slider.dispatchEvent(new Event('input'));
  await el.updateComplete;
  expect(slider.value).to.equal('100');
  Reflect.deleteProperty(slider, 'valueAsNumber');
});

it('preserves later author touch-action, cursor and tabindex writes when editor interactions release', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <canvas style="inline-size:200px;block-size:120px"></canvas>
    <lr-image-editor comparison="split" tools="pen" .src=${photo(40, 20)}></lr-image-editor>
  </div>`);
  const canvas = wrapper.querySelector('canvas')!;
  const el = wrapper.querySelector<LyraImageEditor>('lr-image-editor')!;
  el.previewCanvas = canvas;
  await waitUntil(() => canvas.width === 40);

  // Split comparison leases touch-action; an external write during the lease survives release.
  expect(canvas.style.getPropertyValue('touch-action')).to.equal('none');
  canvas.style.setProperty('touch-action', 'pan-x');
  await Promise.resolve();
  expect(canvas.style.getPropertyValue('touch-action')).to.equal('none');
  el.comparison = 'buttons';
  await el.updateComplete;
  expect(canvas.style.getPropertyValue('touch-action')).to.equal('pan-x');

  // Crop interaction leases tabindex and touch-action without clobbering later author writes.
  el.cropBox = true;
  await el.updateComplete;
  expect(canvas.tabIndex).to.equal(0);
  canvas.setAttribute('tabindex', '3');
  canvas.style.setProperty('touch-action', 'manipulation');
  await Promise.resolve();
  el.cropBox = false;
  await el.updateComplete;
  expect(canvas.getAttribute('tabindex')).to.equal('3');
  expect(canvas.style.getPropertyValue('touch-action')).to.equal('manipulation');

  // Markup interaction leases cursor, touch-action and tabindex and restores later author writes.
  canvas.removeAttribute('tabindex');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-tool="pen"]')!.click();
  await el.updateComplete;
  expect(canvas.tabIndex).to.equal(0);
  canvas.setAttribute('tabindex', '4');
  canvas.style.setProperty('cursor', 'grab');
  canvas.style.setProperty('touch-action', 'pan-y');
  await Promise.resolve();
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-tool="pen"]')!.click();
  await el.updateComplete;
  expect(canvas.getAttribute('tabindex')).to.equal('4');
  expect(canvas.style.getPropertyValue('cursor')).to.equal('grab');
  expect(canvas.style.getPropertyValue('touch-action')).to.equal('pan-y');
});

it('caches preview paint across slider redraws and invalidates on theme change and adoption', async () => {
  const el = await ready(html`<lr-image-editor tools="rect" .src=${photo(40, 20)}
    style="--lr-image-editor-markup-color: rgb(255, 0, 255)"></lr-image-editor>`);
  el.annotations = [{ tool: 'rect', points: [[4, 4], [36, 16]] }];
  await el.updateComplete;
  await nextFrame();

  const originalComputed = window.getComputedStyle;
  let markupProbes = 0;
  window.getComputedStyle = function (target: Element, pseudo?: string | null) {
    if (target.closest('.markup-scope') !== null) markupProbes += 1;
    return originalComputed.call(window, target, pseudo);
  };
  try {
    const exposure = el.shadowRoot!.querySelector<HTMLInputElement>('input[name="exposure"]')!;
    for (const value of ['10', '20', '30']) {
      exposure.value = value;
      exposure.dispatchEvent(new Event('input'));
      await el.updateComplete;
      await nextFrame();
    }
    expect(markupProbes, 'slider redraws reuse cached previewPaint').to.equal(0);

    el.style.setProperty('--lr-image-editor-markup-color', 'rgb(0, 255, 0)');
    await waitUntil(() => markupProbes > 0, 'theme mutation invalidates previewPaint');
  } finally {
    window.getComputedStyle = originalComputed;
  }

  // Keyboard overlay colours are also cached across repeated marker moves in one focus session.
  const rect = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-tool="rect"]')!;
  rect.click();
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  await focusByKeyboard(canvas);
  await nextFrame();
  let canvasProbes = 0;
  window.getComputedStyle = function (target: Element, pseudo?: string | null) {
    if (target === canvas || target.closest('canvas') === canvas) canvasProbes += 1;
    return originalComputed.call(window, target, pseudo);
  };
  try {
    for (let step = 0; step < 3; step += 1) {
      await sendKeys({ press: 'ArrowRight' });
      await nextFrame();
    }
    expect(canvasProbes, 'repeated marker moves reuse cached overlay stroke colours').to.equal(0);
    el.style.setProperty('--lr-color-on-strong-overlay', 'rgb(240, 240, 240)');
    await waitUntil(() => canvasProbes > 0, 'theme mutation invalidates overlay stroke colours');
  } finally {
    window.getComputedStyle = originalComputed;
  }

  // Adoption clears the old-document comparison scratch and queues a fresh preview in the new document.
  el.comparison = 'split';
  await el.updateComplete;
  await nextFrame();
  const state = el as unknown as { comparisonScratch?: HTMLCanvasElement; previewPaint?: unknown };
  const initialScratch = state.comparisonScratch;
  expect(initialScratch !== undefined).to.equal(true);
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  try {
    iframe.contentDocument!.body.append(iframe.contentDocument!.adoptNode(el));
    expect(state.comparisonScratch === undefined || state.comparisonScratch?.ownerDocument === iframe.contentDocument).to.equal(true);
    await waitUntil(() => state.comparisonScratch?.ownerDocument === iframe.contentDocument, 'scratch canvas recreated in adopted document');
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('pre-mounts the polite channel that annotation counts announce through', async () => {
  const el = await ready(html`<lr-image-editor .src=${photo()} tools="rect"></lr-image-editor>`);
  const sinks = (el as unknown as { announcements: { sinks: Map<string, unknown> } }).announcements.sinks;
  expect([...sinks.keys()].sort()).to.deep.equal(['assertive', 'polite']);
});

it('releases the comparison scratch canvas on disconnect and zeroes discarded export canvases', async () => {
  const el = await ready(html`<lr-image-editor .src=${photo(64, 48)} comparison="split"></lr-image-editor>`);
  const state = el as unknown as { comparisonScratch?: HTMLCanvasElement };
  await waitUntil(() => state.comparisonScratch !== undefined, 'split preview allocates its scratch canvas');
  const scratch = state.comparisonScratch!;
  expect(scratch.width).to.be.greaterThan(0);
  const exported: HTMLCanvasElement[] = [];
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, ...args: Parameters<HTMLCanvasElement['toBlob']>) {
    exported.push(this);
    return toBlob.apply(this, args);
  };
  try {
    await el.exportBlob();
  } finally {
    HTMLCanvasElement.prototype.toBlob = toBlob;
  }
  expect(exported).to.have.lengthOf(1);
  expect([exported[0]!.width, exported[0]!.height]).to.deep.equal([0, 0]);
  el.remove();
  expect(state.comparisonScratch === undefined).to.equal(true);
  expect([scratch.width, scratch.height]).to.deep.equal([0, 0]);
});

it('keeps preset and aspect option elements free of literal selected="false" attributes', async () => {
  const el = await ready(html`<lr-image-editor .src=${photo()} tools="adjust,crop"></lr-image-editor>`);
  const options = [...el.shadowRoot!.querySelectorAll<HTMLOptionElement>('select option')];
  expect(options.length).to.be.greaterThan(1);
  for (const option of options) {
    expect(option.getAttribute('selected')).to.not.equal('false');
  }
  expect(options.filter((option) => option.selected).length).to.be.greaterThan(0);
});
