import { expect, fixture, html } from '@open-wc/testing';
import { EditorMarkupInteraction, type EditorMarkupOptions } from './image-editor-markup-interaction.js';
import { EditorCropInteraction, type EditorCropRect } from './image-editor-crop.js';
import { attachEditorComparisonDrag } from './image-editor-comparison.js';
import { drawEditorMarkup, type LyraImageEditorAnnotation } from './image-editor-markup.js';

async function surface() {
  const canvas = await fixture<HTMLCanvasElement>(html`<canvas width="200" height="100"></canvas>`);
  const captured = new Set<number>();
  canvas.setPointerCapture = id => { captured.add(id); };
  canvas.hasPointerCapture = id => captured.has(id);
  canvas.releasePointerCapture = id => { captured.delete(id); };
  const pointer = (type: string, x: number, y: number, id = 1, props: PointerEventInit = {}) => {
    const box = canvas.getBoundingClientRect();
    return canvas.dispatchEvent(new PointerEvent(type, {
      pointerId: id, isPrimary: true, button: 0, cancelable: true,
      clientX: box.left + x, clientY: box.top + y, ...props,
    }));
  };
  const key = (name: string, init: KeyboardEventInit = {}) =>
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: name, cancelable: true, ...init }));
  return { canvas, captured, pointer, key };
}

it('keeps a single owner of a drawing gesture across a tool change or removal', async () => {
  const { canvas, captured, pointer, key } = await surface();
  const interaction = new EditorMarkupInteraction();
  const commits: LyraImageEditorAnnotation[] = [];
  const history: string[] = [];
  const options: EditorMarkupOptions = { tool: 'rect', description: 'Draw', matrix: new DOMMatrix(),
    sourceWidth: 200, sourceHeight: 100, onCommit: shape => { commits.push(shape); },
    onDraft() {}, onRepaint() {}, onHistory: action => { history.push(action); } };
  interaction.connect(canvas, options);
  pointer('pointerdown', 20, 20, 3, { button: 2 });
  pointer('pointerdown', 20, 20, 3, { isPrimary: false });
  expect(interaction.drawing).to.be.false;
  pointer('pointerdown', 30, 30);
  pointer('pointerdown', 100, 50, 2);
  pointer('pointermove', 100, 50, 2);
  pointer('pointerup', 100, 50, 2);
  key('Enter');
  expect(commits.length).to.equal(0);
  expect([...captured]).to.deep.equal([1]);
  interaction.connect(canvas, { ...options, tool: 'arrow' });
  expect(captured.size).to.equal(0);
  pointer('pointerup', 100, 50);
  expect(commits.length).to.equal(0);
  pointer('pointerdown', 80, 60);
  pointer('pointerup', 120, 80);
  expect(commits.map(shape => shape.tool)).to.deep.equal(['arrow']);
  expect(captured.size).to.equal(0);
  key('z', { ctrlKey: true, shiftKey: true });
  key('Enter', { isComposing: true });
  expect(history).to.deep.equal(['redo']);
  expect(interaction.drawing).to.be.false;
  key('ArrowLeft'); key('ArrowUp');
  key('Enter'); key('ArrowLeft'); key('ArrowUp'); key('Enter');
  expect(commits[1]?.points).to.deep.equal([[98, 49], [96, 48]]);
  expect(key('Escape')).to.be.true;
  pointer('pointerdown', 40, 35);
  interaction.disconnect();
  expect(captured.size).to.equal(0);
  pointer('pointerup', 80, 70);
  expect(commits.length).to.equal(2);
});

it('ignores a collapsed bitmap and resumes drawing after layout is restored', async () => {
  const { canvas, pointer } = await surface();
  const interaction = new EditorMarkupInteraction();
  const commits: LyraImageEditorAnnotation[] = [];
  interaction.connect(canvas, { tool: 'pen', description: 'Pen', matrix: new DOMMatrix(), sourceWidth: 200,
    sourceHeight: 100, onCommit: shape => { commits.push(shape); }, onDraft() {}, onRepaint() {}, onHistory() {} });
  canvas.hidden = true;
  pointer('pointerdown', 0, 0);
  expect(interaction.drawing).to.be.false;
  canvas.hidden = false;
  pointer('pointerdown', 25, 30);
  canvas.hidden = true;
  pointer('pointermove', 150, 70);
  canvas.hidden = false;
  pointer('pointerup', 40, 30);
  expect(commits[0]?.points).to.deep.equal([[25, 30], [40, 30]]);
  interaction.disconnect();
});

it('moves a crop from its interior, ignores unrelated pointers and preserves its keyboard shortcuts', async () => {
  const { canvas, pointer, key } = await surface();
  const interaction = new EditorCropInteraction();
  const initial = { x: .25, y: .25, width: .5, height: .5 };
  let rect: EditorCropRect = initial;
  interaction.connect(canvas, { rect, minWidth: .01, minHeight: .01, description: 'Crop', onChange: next => { rect = next; } });
  pointer('pointerdown', 10, 10);
  pointer('pointerdown', 100, 5);
  pointer('pointermove', 130, 50);
  expect(rect).to.equal(initial);
  canvas.hidden = true;
  pointer('pointerdown', 0, 0);
  canvas.hidden = false;
  pointer('pointerdown', 100, 50);
  pointer('pointerdown', 100, 50, 2);
  pointer('pointermove', 110, 60, 2);
  pointer('pointerup', 110, 60, 2);
  pointer('pointerup', 120, 60);
  expect([rect.x, rect.y]).to.deep.equal([.35, .35]);
  expect(key('ArrowUp', { isComposing: true })).to.be.true;
  expect(key('ArrowDown', { altKey: true })).to.be.true;
  expect(key('ArrowUp')).to.be.false;
  expect(rect.y).to.be.closeTo(.34, .0001);
  interaction.disconnect();
});

it('releases a captured RTL comparison drag when the comparison closes', async () => {
  const { canvas, captured, pointer } = await surface();
  const positions: number[] = [];
  const disconnect = attachEditorComparisonDrag(canvas, pos => { positions.push(pos); }, true);
  pointer('pointerdown', 20, 10, 2, { button: 2 });
  pointer('pointerdown', 20, 10, 2, { isPrimary: false });
  pointer('pointerdown', 50, 20);
  pointer('pointerdown', 150, 20, 2);
  canvas.hidden = true;
  pointer('pointermove', 70, 10);
  canvas.hidden = false;
  pointer('pointermove', 150, 20);
  expect(positions).to.deep.equal([75, 25]);
  disconnect();
  expect(captured.size).to.equal(0);
  pointer('pointermove', 175, 20);
  expect(positions).to.deep.equal([75, 25]);
});

it('outlines a high-contrast redaction without exposing its interior pixels', async () => {
  const { canvas } = await surface();
  const ctx = canvas.getContext('2d')!;
  const markup = { annotations: [{ tool: 'redact' as const, points: [[20, 20], [60, 60]] as const }],
    paint: { stroke: 'red', redact: 'black', outline: 'white' } };
  drawEditorMarkup(ctx, new DOMMatrix(), markup, 200, 100);
  const pixel = (x: number) => [...ctx.getImageData(x, 40, 1, 1).data];
  expect(pixel(20)).to.deep.equal([255, 255, 255, 255]);
  expect(pixel(40)).to.deep.equal([0, 0, 0, 255]);
});

it('ignores a held Enter so keyboard markup commits once per press', async () => {
  const { canvas, key } = await surface();
  const interaction = new EditorMarkupInteraction();
  const commits: LyraImageEditorAnnotation[] = [];
  interaction.connect(canvas, { tool: 'pen', description: 'Draw', matrix: new DOMMatrix(), sourceWidth: 200, sourceHeight: 100,
    onCommit: shape => { commits.push(shape); }, onDraft() {}, onRepaint() {}, onHistory() {} });
  key('Enter');
  for (let index = 0; index < 4; index++) expect(key('Enter', { repeat: true })).to.equal(false);
  expect(commits).to.have.lengthOf(0);
  key('ArrowRight');
  key('Enter');
  expect(commits).to.have.lengthOf(1);
  interaction.disconnect();
});

it('leaves crop arrows claimed by an earlier listener or an IME composition untouched', async () => {
  const canvas = await fixture<HTMLCanvasElement>(html`<canvas width="200" height="100"></canvas>`);
  const interaction = new EditorCropInteraction();
  const changes: EditorCropRect[] = [];
  interaction.connect(canvas, { rect: { x: .2, y: .2, width: .5, height: .5 }, minWidth: .01, minHeight: .01,
    description: 'Crop', onChange: rect => { changes.push(rect); } });
  const claim = (event: Event) => event.preventDefault();
  canvas.addEventListener('keydown', claim, { capture: true, once: true });
  canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', keyCode: 229, bubbles: true, cancelable: true }));
  expect(changes).to.have.lengthOf(0);
  canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  expect(changes).to.have.lengthOf(1);
  interaction.disconnect();
});
