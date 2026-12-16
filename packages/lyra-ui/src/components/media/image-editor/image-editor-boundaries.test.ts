import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraImageEditor } from './image-editor.class.js';
import '../../lr-image-editor.js';

function photo(width: number, height: number, fill = 'rgb(48, 87, 121)'): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = fill;
  context.fillRect(0, 0, width, height);
  return canvas.toDataURL();
}

const canvasOf = (editor: LyraImageEditor) => editor.shadowRoot!.querySelector('canvas');

async function ready(overrides: Partial<LyraImageEditor> = {}): Promise<LyraImageEditor> {
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor .src=${photo(8, 4)}></lr-image-editor>`);
  Object.assign(editor, overrides);
  await waitUntil(() => canvasOf(editor)?.width === 8);
  await editor.updateComplete;
  return editor;
}

const preset = (editor: LyraImageEditor) => editor.shadowRoot!.querySelector<HTMLSelectElement>('[name="preset"]')!;

async function choose(editor: LyraImageEditor, value: string): Promise<void> {
  preset(editor).value = value;
  preset(editor).dispatchEvent(new Event('change'));
  await editor.updateComplete;
}

async function failure(promise: Promise<unknown>): Promise<string | undefined> {
  try { await promise; return undefined; } catch (error) { return (error as Error).name; }
}

describe('image editor preset state', () => {
  it('shows a restored neutral edit as the original look and any other as custom', async () => {
    const editor = await ready();
    const neutral = editor.editState;
    await choose(editor, 'vivid');
    expect(editor.hasEdits()).to.equal(true);
    editor.editState = neutral;
    await editor.updateComplete;
    expect(preset(editor).value).to.equal('original');
    editor.editState = { ...neutral, adjustments: { ...neutral.adjustments, exposure: 20 } };
    await editor.updateComplete;
    expect(preset(editor).value).to.equal('custom');
  });

  it('keeps the edit but drops the look name when the chosen look stops being offered', async () => {
    const editor = await ready({ presets: [{ name: 'Dusk', adjustments: { exposure: -30 } }] });
    await choose(editor, 'app:Dusk');
    expect(preset(editor).value).to.equal('app:Dusk');
    const dusk = editor.editState;
    editor.presets = [];
    await editor.updateComplete;
    expect(preset(editor).value).to.equal('custom');
    expect(editor.editState).to.deep.equal(dusk);

    await choose(editor, 'vivid');
    editor.builtinPresets = ['vivid'];
    await editor.updateComplete;
    expect(preset(editor).value).to.equal('vivid');
    editor.withoutBuiltinPresets = true;
    await editor.updateComplete;
    expect(preset(editor).value).to.equal('custom');
  });

  it('offers no look or crop from a list whose length cannot be read', async () => {
    const refuse = (): never => { throw new Error('unreadable'); };
    const unreadable = () => new Proxy([1], { getOwnPropertyDescriptor: refuse });
    const editor = await ready({ presets: [{ name: 'Dusk', adjustments: { exposure: -30 } }] });
    expect(preset(editor).querySelectorAll('[value="app:Dusk"]')).to.have.length(1);
    Reflect.set(editor, 'presets', unreadable());
    Reflect.set(editor, 'cropRatios', unreadable());
    await editor.updateComplete;
    expect(preset(editor).querySelectorAll('[value^="app:"]')).to.have.length(0);
    await choose(editor, 'vivid');
    expect(editor.hasEdits()).to.equal(true);
  });

  it('leaves drawing when the active tool is no longer offered', async () => {
    const editor = await ready({ tools: ['pen', 'rect'] });
    const tool = (name: string) => editor.shadowRoot!.querySelector<HTMLButtonElement>(`[data-tool="${name}"]`);
    tool('rect')!.click();
    await editor.updateComplete;
    expect(tool('rect')!.getAttribute('aria-pressed')).to.equal('true');
    editor.tools = ['pen'];
    await editor.updateComplete;
    editor.tools = ['pen', 'rect'];
    await editor.updateComplete;
    expect(tool('rect')!.getAttribute('aria-pressed')).to.equal('false');
  });
});

describe('image editor history and source boundaries', () => {
  it('redoes markup with the keyboard from the drawing canvas', async () => {
    const editor = await ready({ tools: ['rect'] });
    editor.shadowRoot!.querySelector<HTMLButtonElement>('[data-tool="rect"]')!.click();
    await editor.updateComplete;
    await focusByKeyboard(canvasOf(editor)!);
    for (const key of ['Enter', 'Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowDown', 'Shift+ArrowDown', 'Enter']) await sendKeys({ press: key });
    await waitUntil(() => editor.annotations.length === 1);
    await sendKeys({ press: 'Control+z' });
    expect(editor.annotations.length).to.equal(0);
    const redone = oneEvent(editor, 'lr-annotation-change');
    await sendKeys({ press: 'Control+Shift+z' });
    expect((await redone).detail.annotations.length).to.equal(1);
  });

  it('blanks the caller’s canvas when an editor without a picture reconnects', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><canvas width="10" height="10"></canvas><lr-image-editor></lr-image-editor></div>`);
    const editor = wrapper.querySelector('lr-image-editor')!;
    const stage = wrapper.querySelector('canvas')!;
    editor.previewCanvas = stage;
    await editor.updateComplete;
    editor.remove();
    stage.width = 10;
    wrapper.append(editor);
    expect(stage.width).to.equal(0);
  });

  it('opens a picture the browser had already decoded', async () => {
    const src = photo(8, 4, 'rgb(10, 120, 30)');
    const warm = new Image();
    warm.src = src;
    await warm.decode();
    const editor = document.createElement('lr-image-editor') as LyraImageEditor;
    editor.src = src;
    const home = await fixture<HTMLDivElement>(html`<div></div>`);
    const loaded = oneEvent(editor, 'lr-load');
    home.append(editor);
    await loaded;
    expect(canvasOf(editor)!.width).to.equal(8);
  });

  it('rejects the export and frees its surface when drawing or encoding throws', async () => {
    const editor = await ready();
    const surfaces: HTMLCanvasElement[] = [];
    const create = document.createElement.bind(document);
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    document.createElement = ((name: string) => {
      const element = create(name);
      if (name === 'canvas') surfaces.push(element as HTMLCanvasElement);
      return element;
    }) as typeof document.createElement;
    try {
      HTMLCanvasElement.prototype.toBlob = () => { throw new DOMException('Tainted', 'SecurityError'); };
      expect(await failure(editor.exportBlob())).to.equal('SecurityError');
      HTMLCanvasElement.prototype.toBlob = toBlob;
      CanvasRenderingContext2D.prototype.drawImage = () => { throw new DOMException('Broken', 'InvalidStateError'); };
      expect(await failure(editor.exportBlob())).to.equal('InvalidStateError');
      expect(surfaces.length).to.be.at.least(2);
      expect(surfaces.every(surface => surface.width === 0)).to.equal(true);
    } finally {
      HTMLCanvasElement.prototype.toBlob = toBlob;
      CanvasRenderingContext2D.prototype.drawImage = drawImage;
      delete (document as { createElement?: unknown }).createElement;
    }
    expect((await editor.exportBlob()).type).to.equal('image/png');
  });
});
