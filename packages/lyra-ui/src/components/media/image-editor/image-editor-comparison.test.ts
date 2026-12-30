import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { withCanvasFailure } from '../../../../test/theme-fixtures.js';
import type { LyraImageEditor } from './image-editor.class.js';
import { AdjustedImage, defaultEditorSettings, editorImageGeometry, normalizeEditorPreviewEdge, renderEditorComparison, renderEditorImage } from './image-editor-pixels.js';
import '../../lr-image-editor.js';

function source(width = 12, height = 8): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(120 50 30)';
  context.fillRect(0, 0, width, height);
  return canvas.toDataURL();
}

function pixel(canvas: HTMLCanvasElement, x: number): number[] {
  return [...canvas.getContext('2d')!.getImageData(x, 2, 1, 1).data];
}

it('increases preview resolution when requested and exports full resolution with any preview limit', async () => {
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor .src=${source(1650, 800)}></lr-image-editor>`);
  const root = editor.shadowRoot!;
  await waitUntil(() => root.querySelector('canvas')?.width === 1024);
  editor.previewMaxEdge = 1800;
  await waitUntil(() => root.querySelector('canvas')?.width === 1650);
  editor.setAttribute('preview-max-edge', ' ');
  await waitUntil(() => root.querySelector('canvas')?.width === 1024);
  const image = await createImageBitmap(await editor.exportBlob());
  expect([image.width, image.height]).to.deep.equal([1650, 800]);
  image.close();
});

for (const dir of ['ltr', 'rtl']) {
  it(`compares original and edited pixels on a caller-owned stage using the keyboard in ${dir}`, async () => {
    const canvas = document.createElement('canvas');
    const editor = await fixture<LyraImageEditor>(html`<lr-image-editor dir=${dir} comparison="split"
      .src=${source()} .previewCanvas=${canvas}></lr-image-editor>`);
    const root = editor.shadowRoot!;
    await waitUntil(() => canvas.width === 12);
    const exposure = root.querySelector<HTMLInputElement>('[name="exposure-number"]')!;
    exposure.value = '80';
    exposure.dispatchEvent(new Event('change'));
    await editor.updateComplete;
    await nextFrame();
    const samples = () => [pixel(canvas, 2), pixel(canvas, 10)];
    const original = [120, 50, 30, 255];
    const shown = samples();
    expect(shown[dir === 'ltr' ? 0 : 1]).to.deep.equal(original);
    expect(shown[dir === 'ltr' ? 1 : 0]).not.to.deep.equal(original);
    const slider = root.querySelector<HTMLInputElement>('[part~="comparison-slider"]')!;
    await focusByKeyboard(slider);
    await sendKeys({ press: 'End' });
    await editor.updateComplete;
    await nextFrame();
    expect(samples()).to.deep.equal([original, original]);
    const exported = await createImageBitmap(await editor.exportBlob());
    const copy = document.createElement('canvas');
    copy.getContext('2d')!.drawImage(exported, 0, 0);
    exported.close();
    expect(pixel(copy, 2)).to.deep.equal(shown[dir === 'ltr' ? 1 : 0]);
  });
}

it('places compact controls in one row under dense sizes and hides only built-in looks on request', async () => {
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor size="s" without-builtin-presets
    style="inline-size:320px" .src=${source()}
    .presets=${[{ name: 'My grayscale', adjustments: { saturation: -100 } }]}></lr-image-editor>`);
  const root = editor.shadowRoot!;
  await waitUntil(() => !!root.querySelector('canvas'));
  expect(editor.size).to.equal('s');
  expect(editor.density).to.equal('compact');
  expect(editor.hasAttribute('density')).to.equal(false);
  const values = () => [...root.querySelectorAll<HTMLOptionElement>('select[name="preset"] option')].map(option => option.value);
  expect(values()).to.deep.equal(['original', 'app:My grayscale', 'custom']);
  const slider = root.querySelector<HTMLInputElement>('[name="exposure"]')!;
  const label = slider.labels![0]!.querySelector('span')!.getBoundingClientRect();
  const range = slider.getBoundingClientRect();
  const number = root.querySelector('[name="exposure-number"]')!.getBoundingClientRect();
  expect(range.top).to.be.below(label.bottom);
  expect(number.top).to.be.closeTo(range.top, 1);
  expect(editor.scrollWidth).to.equal(editor.clientWidth);
  editor.withoutBuiltinPresets = false;
  await editor.updateComplete;
  expect(values()).to.deep.equal(['original', 'monochrome', 'vivid', 'app:My grayscale', 'custom']);
});

it('maps deprecated density="compact" to size="s" without reflecting density', async () => {
  const warnings = await captureDeprecationWarnings(
    [{ tag: 'lr-image-editor', kind: 'property', name: 'density' }],
    async () => {
      const editor = await fixture<LyraImageEditor>(html`<lr-image-editor density="compact" .src=${source()}></lr-image-editor>`);
      expect(editor.size).to.equal('s');
      expect(editor.getAttribute('size')).to.equal('s');
      expect(editor.density).to.equal('compact');
      editor.size = 'l';
      await editor.updateComplete;
      expect(editor.density).to.equal('default');
      editor.density = 'compact';
      await editor.updateComplete;
      expect(editor.size).to.equal('s');
    },
  );
  expect(warnings.length).to.be.greaterThan(0);
});

it('drags on an external stage and restores its touch action when split mode ends', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><canvas style="inline-size:240px; block-size:160px"></canvas>
    <lr-image-editor comparison="split" .src=${source()}></lr-image-editor></div>`);
  const editor = wrapper.querySelector<LyraImageEditor>('lr-image-editor')!;
  const canvas = wrapper.querySelector('canvas')!;
  canvas.style.setProperty('touch-action', 'pan-y', 'important');
  editor.previewCanvas = canvas;
  await waitUntil(() => canvas.width === 12);
  const slider = editor.shadowRoot!.querySelector<HTMLInputElement>('[part~="comparison-slider"]')!;
  const rect = canvas.getBoundingClientRect();
  const centerY = Math.round(rect.top + rect.height * 0.5);
  try {
    await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width * 0.5), centerY] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width * 0.75), centerY] });
    await sendMouse({ type: 'up' });
    await waitUntil(() => slider.valueAsNumber === 75);
  } finally {
    await resetMouse();
  }
  editor.comparison = 'buttons';
  await editor.updateComplete;
  expect(canvas.style.getPropertyValue('touch-action')).to.equal('pan-y');
  expect(canvas.style.getPropertyPriority('touch-action')).to.equal('important');
});

it('keeps the preview bound and aligns the neutral and edited sides after a transform and crop', async () => {
  expect([NaN, -4.4, 1200.9, 5000].map(normalizeEditorPreviewEdge)).to.deep.equal([1024, 1, 1200, 4096]);
  const image = document.createElement('img');
  image.src = source();
  await image.decode();
  const settings = defaultEditorSettings();
  settings.turns = 1;
  settings.cropScale = 70;
  settings.cropX = 10;
  const neutral = document.createElement('canvas');
  renderEditorImage(neutral, image, settings);
  const edited = { ...settings, adjustments: { ...settings.adjustments, exposure: 50 } };
  const comparison = document.createElement('canvas');
  const scratch = document.createElement('canvas');
  renderEditorComparison(comparison, scratch, image, edited, 1024, 50, false);
  expect([comparison.width, comparison.height]).to.deep.equal([neutral.width, neutral.height]);
  expect(pixel(comparison, 0)).to.deep.equal(pixel(neutral, 0));
  expect(pixel(comparison, comparison.width - 1)).to.deep.equal(pixel(scratch, comparison.width - 1));
});

it('requests readback on the first split and neutral draws before later color adjustments', async () => {
  const image = new Image();
  image.src = source();
  await image.decode();
  const stage = document.createElement('canvas');
  const comparison = document.createElement('canvas');
  const neutral = defaultEditorSettings();
  const edited = { ...neutral, adjustments: { ...neutral.adjustments, exposure: -100 } };
  const nativeContext = HTMLCanvasElement.prototype.getContext;
  const firstHints = new Map<HTMLCanvasElement, boolean>();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, options?: CanvasRenderingContext2DSettings) {
    if (id === '2d' && !firstHints.has(this)) firstHints.set(this, options?.willReadFrequently === true);
    return nativeContext.call(this, id as '2d', options);
  } as typeof nativeContext;
  try {
    renderEditorComparison(stage, comparison, image, neutral, 1024, 50, false);
    renderEditorComparison(stage, comparison, image, edited, 1024, 50, false);
    expect(pixel(comparison, 2)).to.deep.equal([60, 25, 15, 255]);
    // The same display surface can leave split comparison and become the adjusted image.
    renderEditorImage(stage, image, edited);
    expect(pixel(stage, 2)).to.deep.equal([60, 25, 15, 255]);
    expect([firstHints.get(stage), firstHints.get(comparison)]).to.deep.equal([true, true]);
  } finally {
    HTMLCanvasElement.prototype.getContext = nativeContext;
  }
});

it('repaints an adjusted preview when a working canvas cannot get a context', async () => {
  const image = new Image();
  image.src = source();
  await image.decode();
  const settings = defaultEditorSettings();
  settings.adjustments.exposure = -100;
  const geometry = editorImageGeometry(image.naturalWidth, image.naturalHeight, settings);
  const stage = document.createElement('canvas');
  stage.width = geometry.width;
  stage.height = geometry.height;
  const context = stage.getContext('2d', { willReadFrequently: true })!;
  const adjusted = new AdjustedImage();

  adjusted.draw(context, image, settings, geometry);
  expect(pixel(stage, 2)).to.deep.equal([60, 25, 15, 255]);
  context.clearRect(0, 0, stage.width, stage.height);
  withCanvasFailure('context', () => {
    adjusted.draw(context, image, settings, geometry);
  });
  expect(pixel(stage, 2)).to.deep.equal([60, 25, 15, 255]);

  // A transient failure must leave the next draw free to build the cached frame.
  context.clearRect(0, 0, stage.width, stage.height);
  adjusted.draw(context, image, settings, geometry);
  expect(pixel(stage, 2)).to.deep.equal([60, 25, 15, 255]);
  adjusted.release();
});

it('keeps an existing external 2D context and its alpha settings when adjusting a preview', async () => {
  const canvas = document.createElement('canvas');
  const originalContext = canvas.getContext('2d', { alpha: false })!;
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor .previewCanvas=${canvas} .src=${source()}></lr-image-editor>`);
  await waitUntil(() => canvas.width === 12);
  editor.editState = { ...editor.editState, adjustments: { ...editor.editState.adjustments, exposure: -100 } };
  await waitUntil(() => originalContext.getImageData(2, 2, 1, 1).data[0] === 60);
  expect(canvas.getContext('2d') === originalContext).to.equal(true);
  const reference = document.createElement('canvas');
  const referenceContext = reference.getContext('2d', { alpha: false })!;
  reference.width = canvas.width;
  reference.height = canvas.height;
  referenceContext.clearRect(0, 0, 1, 1);
  originalContext.clearRect(0, 0, 1, 1);
  expect([...originalContext.getImageData(0, 0, 1, 1).data]).to.deep.equal([...referenceContext.getImageData(0, 0, 1, 1).data]);
});
