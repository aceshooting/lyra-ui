import { expect, fixture, html } from '@open-wc/testing';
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
