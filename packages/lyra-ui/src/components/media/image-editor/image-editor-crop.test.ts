import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LyraImageEditor } from './image-editor.class.js';
import '../../lr-image-editor.js';
import { editorBitmapBox } from './image-editor-bitmap-box.js';
import { EditorCropInteraction, type EditorCropRect } from './image-editor-crop.js';

it('moves and resizes the freely proportioned crop using physical arrow keys and preserves the caller-owned canvas', async () => {
  const canvas = await fixture<HTMLCanvasElement>(html`<canvas dir="rtl" tabindex="2" role="img" aria-label="Photo" aria-description="Original"></canvas>`);
  const editor = new EditorCropInteraction();
  const changes: EditorCropRect[] = [];
  editor.connect(canvas, { rect: { x: .2, y: .3, width: .4, height: .5 }, minWidth: .01, minHeight: .02,
    description: 'Crop instructions', onChange: rect => changes.push(rect) });
  const press = (key: string, shiftKey = false) => canvas.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, cancelable: true }));
  expect(canvas.getAttribute('aria-description')).to.contain('Crop instructions');
  expect(press('ArrowLeft')).to.equal(false);
  expect(changes.at(-1)!.x).to.be.closeTo(.19, .00001);
  expect(press('ArrowDown', true)).to.equal(false);
  expect(changes.at(-1)!.height).to.be.closeTo(.51, .00001);
  expect(changes.at(-1)!.width).to.equal(.4);
  editor.disconnect();
  expect(canvas.tabIndex).to.equal(2);
  expect(canvas.getAttribute('aria-description')).to.equal('Original');
  expect(canvas.getAttribute('aria-label')).to.equal('Photo');
  expect(press('ArrowLeft')).to.equal(true);
});

it('maps pointer edge resizing through a letterboxed preview and releases events on a canvas swap', async () => {
  const canvas = await fixture<HTMLCanvasElement>(html`<canvas width="200" height="100"></canvas>`);
  Object.assign(canvas.style, { width: '200px', height: '200px', objectFit: 'contain', touchAction: 'pan-x' });
  const interaction = new EditorCropInteraction();
  let rect = { x: .25, y: .25, width: .5, height: .5 };
  const options = { rect, minWidth: .01, minHeight: .01, description: 'Crop', onChange(next: EditorCropRect) { rect = next; } };
  interaction.connect(canvas, options);
  const box = canvas.getBoundingClientRect();
  const pointer = (type: string, x: number, y: number) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: box.left + x, clientY: box.top + y, button: 0, pointerId: 1, isPrimary: true, cancelable: true,
  }));
  pointer('pointerdown', 150, 100);
  pointer('pointermove', 170, 100);
  pointer('pointerup', 170, 100);
  expect(rect.width).to.be.closeTo(.6, .00001);
  expect(rect.height).to.equal(.5);
  const other = document.createElement('canvas');
  interaction.connect(other, options);
  expect(canvas.style.touchAction).to.equal('pan-x');
  expect(canvas.hasAttribute('tabindex')).to.equal(false);
  interaction.disconnect();
});

it('draws the thirds grid, handles and shaded surround only onto the preview', async () => {
  const canvas = await fixture<HTMLCanvasElement>(html`<canvas width="240" height="180"></canvas>`);
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'red';
  context.fillRect(0, 0, 240, 180);
  const interaction = new EditorCropInteraction();
  interaction.connect(canvas, { rect: { x: .25, y: .25, width: .5, height: .5 },
    minWidth: .01, minHeight: .01, description: 'Crop', onChange() {} });
  interaction.draw();
  const pixel = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data];
  expect(pixel(80, 65)).to.deep.equal([255, 0, 0, 255]);
  expect(pixel(5, 5)[0]).to.be.lessThan(255);
  expect(pixel(100, 65)).not.to.deep.equal(pixel(80, 65));
  expect(pixel(81, 75)).not.to.deep.equal(pixel(80, 65));
  expect(pixel(60, 45)).not.to.deep.equal(pixel(80, 65));
  interaction.disconnect();
});

it('positions the bitmap inside a padded preview with end-edge offsets', async () => {
  const canvas = await fixture<HTMLCanvasElement>(html`<canvas width="200" height="80"></canvas>`);
  Object.assign(canvas.style, { width: '210px', height: '150px', boxSizing: 'content-box',
    border: '2px solid', padding: '5px', objectFit: 'none', objectPosition: 'right 4px bottom 12px' });
  const bounds = canvas.getBoundingClientRect();
  const content = editorBitmapBox(canvas);
  expect(content.width).to.equal(200);
  expect(content.height).to.equal(80);
  expect(content.x - bounds.left).to.be.closeTo(13, .01);
  expect(content.y - bounds.top).to.be.closeTo(65, .01);
});

it('redraws after a hidden preview is revealed or resized, and releases previous canvases', async () => {
  const stage = await fixture<HTMLElement>(html`<div hidden><canvas></canvas><canvas></canvas></div>`);
  const [first, second] = Array.from(stage.querySelectorAll('canvas')) as [HTMLCanvasElement, HTMLCanvasElement];
  for (const canvas of [first, second]) Object.assign(canvas.style, { width: '160px', height: '100px' });
  let active = first;
  let updates = 0;
  const crop = new EditorCropInteraction();
  const options = {
    rect: { x: .25, y: .25, width: .5, height: .5 }, minWidth: .01, minHeight: .01, description: 'Crop',
    onChange() {},
    onResize() {
      updates++;
      active.width = 320;
      active.height = 200;
      crop.connect(active, options);
      crop.draw();
    },
  };
  crop.connect(active, options);
  crop.draw();
  stage.hidden = false;
  await waitUntil(() => updates === 1, 'revealed stage repaints');
  active.style.width = '240px';
  await waitUntil(() => updates === 2, 'resized stage repaints');
  active = second;
  crop.connect(active, options);
  crop.draw();
  first.style.width = '180px';
  active.width = 480;
  active.height = 300;
  crop.draw();
  // wait-reason: allow native resize delivery and the next frame to expose a stale or repeated repaint.
  await nextFrame(); await nextFrame();
  expect(updates).to.equal(2);
  active.style.height = '120px';
  await waitUntil(() => updates === 3, 'replacement stage repaints');
  crop.disconnect();
  active.style.height = '140px';
  // wait-reason: a disconnected observer must stay silent across layout and native resize delivery.
  await nextFrame(); await nextFrame();
  expect(updates).to.equal(3);
  crop.connect(active, options);
  crop.draw();
  active.style.height = '160px';
  await waitUntil(() => updates === 4, 'reconnected stage repaints');
  crop.disconnect();
});

it('does not request a second repaint for an intrinsic size change already included in a draw', async () => {
  const canvas = await fixture<HTMLCanvasElement>(html`<canvas width="160" height="100"></canvas>`);
  let requested = 0;
  const crop = new EditorCropInteraction();
  crop.connect(canvas, { rect: { x: 0, y: 0, width: 1, height: 1 }, minWidth: .01, minHeight: .01,
    description: 'Crop', onChange() {}, onResize() { requested++; } });
  canvas.width = 240;
  canvas.height = 150;
  crop.draw();
  expect(canvas.getBoundingClientRect().width).to.equal(240);
  // wait-reason: native resize delivery follows the synchronous intrinsic size change and overlay draw.
  await nextFrame(); await nextFrame();
  expect(requested).to.equal(0);
  crop.disconnect();
});

it('shows the exported vignette within an offset crop on the full preview', async () => {
  const source = document.createElement('canvas');
  source.width = source.height = 200;
  const sourceContext = source.getContext('2d')!;
  sourceContext.fillStyle = 'rgb(180 180 180)';
  sourceContext.fillRect(0, 0, 200, 200);
  const stage = await fixture<HTMLCanvasElement>(html`<canvas></canvas>`);
  stage.style.width = '200px';
  stage.style.height = '200px';
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor crop-box .previewCanvas=${stage}></lr-image-editor>`);
  editor.editState = { ...editor.editState, cropScale: 50, cropX: 20, cropY: 10,
    adjustments: { ...editor.editState.adjustments, vignette: 100 } };
  editor.src = source.toDataURL();
  await waitUntil(() => stage.width === 200);
  const bitmap = await createImageBitmap(await editor.exportBlob());
  try {
    expect([bitmap.width, bitmap.height]).to.deep.equal([100, 100]);
    const exported = document.createElement('canvas').getContext('2d')!;
    exported.drawImage(bitmap, 0, 0);
    const preview = stage.getContext('2d')!;
    for (const [x, y] of [[20, 20], [75, 75], [50, 40]] as const) {
      const expected = Array.from(exported.getImageData(x, y, 1, 1).data);
      expect(Array.from(preview.getImageData(x + 20, y + 10, 1, 1).data)).to.deep.equal(expected);
    }
  } finally {
    bitmap.close();
  }
});
