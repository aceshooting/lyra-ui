import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { EditorCropInteraction } from './image-editor-crop.js';
import { maxAnnotations } from './image-editor-markup.js';
import { defaultEditorSettings } from './image-editor-pixels.js';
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

  it('maps deprecated density values to size and preserves centered cropX on full-width crops', async () => {
    const editor = await ready();
    const warnings = await captureDevWarnings(async () => {
      editor.density = 'compact';
      await editor.updateComplete;
      expect(editor.size).to.equal('s');
      editor.density = 'default';
      await editor.updateComplete;
      expect(editor.size).to.equal('m');
    });
    expect(warnings.some((message) => message.includes('density'))).to.equal(true);

    // A 4:1 aspect crop on an 8x4 photo spans full width (rect.width === 1) with rect.height < 1.
    editor.cropBox = true;
    editor.editState = { ...editor.editState, freeCrop: false, aspect: 4, cropScale: 100, cropX: 50, cropY: 0 };
    await editor.updateComplete;
    const canvas = canvasOf(editor)!;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await editor.updateComplete;
    expect(editor.editState.cropX).to.equal(50);
    expect(editor.editState.cropY).to.be.greaterThan(0);
  });

  it('settles pre-completed, broken, and superseded images in updated() microtasks', async () => {
    const validSrc = photo(6, 4, 'rgb(30, 90, 140)');
    const brokenSrc = 'data:image/png;base64,AA==';
    const home = await fixture<HTMLDivElement>(html`<div></div>`);
    const completeDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete')!;
    const widthDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalWidth')!;
    const heightDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalHeight')!;
    let forcedComplete = false;
    let forcedWidth = 0;
    let forcedHeight = 0;
    const patchImages = (complete: boolean, width: number, height: number): void => {
      forcedComplete = complete;
      forcedWidth = width;
      forcedHeight = height;
    };
    Object.defineProperty(HTMLImageElement.prototype, 'complete', {
      configurable: true,
      get() { return forcedComplete ? true : completeDesc.get!.call(this); },
    });
    Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', {
      configurable: true,
      get() { return forcedComplete ? forcedWidth : widthDesc.get!.call(this); },
    });
    Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', {
      configurable: true,
      get() { return forcedComplete ? forcedHeight : heightDesc.get!.call(this); },
    });
    try {
      // Pre-completed valid image whose load event was swallowed before hydration attached listeners.
      patchImages(true, 6, 4);
      const hydrated = document.createElement('lr-image-editor') as LyraImageEditor;
      hydrated.src = validSrc;
      const hydratedRoot = hydrated.attachShadow({ mode: 'open' });
      hydratedRoot.addEventListener('load', (event) => { event.stopImmediatePropagation(); }, { capture: true });
      home.append(hydrated);
      await hydrated.updateComplete;
      await waitUntil(() => canvasOf(hydrated) !== null);
      expect(canvasOf(hydrated) !== null).to.equal(true);

      // Pre-completed broken image with zero naturalWidth transitions to the load-failed state and emits lr-error.
      patchImages(true, 0, 0);
      const failed = document.createElement('lr-image-editor') as LyraImageEditor;
      let failedErrors = 0;
      failed.addEventListener('lr-error', () => { failedErrors += 1; });
      failed.src = brokenSrc;
      const failedRoot = failed.attachShadow({ mode: 'open' });
      failedRoot.addEventListener('error', (event) => { event.stopImmediatePropagation(); }, { capture: true });
      home.append(failed);
      await failed.updateComplete;
      await waitUntil(() => failedRoot.textContent?.includes('failed to load') === true);
      expect([canvasOf(failed) === null, failedErrors]).to.deep.equal([true, 1]);

      // Mutating src before the pre-completed microtask runs makes the earlier attempt stale with no lr-error.
      const stale = document.createElement('lr-image-editor') as LyraImageEditor;
      let staleErrors = 0;
      stale.addEventListener('lr-error', () => { staleErrors += 1; });
      stale.src = brokenSrc;
      const staleRoot = stale.attachShadow({ mode: 'open' });
      staleRoot.addEventListener('error', (event) => { event.stopImmediatePropagation(); }, { capture: true });
      home.append(stale);
      (stale as unknown as { performUpdate(): void }).performUpdate();
      patchImages(false, 0, 0);
      stale.src = validSrc;
      await stale.updateComplete;
      await waitUntil(() => canvasOf(stale) !== null);
      expect([canvasOf(stale) !== null, staleErrors]).to.deep.equal([true, 0]);
    } finally {
      Object.defineProperty(HTMLImageElement.prototype, 'complete', completeDesc);
      Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', widthDesc);
      Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', heightDesc);
    }
  });

  it('discards an active markup draft before pointerup when annotations reach the maximum capacity mid-draw', async () => {
    const editor = await ready({ tools: ['rect'] });
    editor.shadowRoot!.querySelector<HTMLButtonElement>('[data-tool="rect"]')!.click();
    await editor.updateComplete;
    const canvas = canvasOf(editor)!;
    const rect = canvas.getBoundingClientRect();
    const originalRect = CanvasRenderingContext2D.prototype.rect;
    let draftRects = 0;
    CanvasRenderingContext2D.prototype.rect = function (...args: Parameters<typeof originalRect>) {
      draftRects += 1;
      return originalRect.apply(this, args);
    };
    try {
      canvas.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 1,
        clientX: rect.left + 1, clientY: rect.top + 1,
      }));
      canvas.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 1,
        clientX: rect.left + 4, clientY: rect.top + 3,
      }));
      await editor.updateComplete;
      await waitUntil(() => draftRects > 0, 'rect draft never painted on preview canvas');
    } finally {
      CanvasRenderingContext2D.prototype.rect = originalRect;
    }

    const full = Array.from({ length: maxAnnotations }, () => ({
      tool: 'rect' as const, points: [[0, 0], [2, 2]] as const,
    }));
    editor.annotations = full;
    await editor.updateComplete;
    // Before pointerup, the active drawing gesture has already been discarded so Escape is not consumed.
    const escapeBeforeUp = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    canvas.dispatchEvent(escapeBeforeUp);
    expect(escapeBeforeUp.defaultPrevented, 'active draft was already discarded before pointerup').to.equal(false);

    canvas.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 1,
      clientX: rect.left + 4, clientY: rect.top + 3,
    }));
    await editor.updateComplete;
    expect(editor.annotations.length).to.equal(maxAnnotations);
  });

  it('handles crop interaction draw guards, disconnects its ResizeObserver, and avoids redundant canvas dimension writes', async () => {
    const crop = new EditorCropInteraction();
    // Drawing before connect is a safe no-op.
    crop.draw();

    const container = await fixture<HTMLDivElement>(html`<div style="width: 200px; height: 200px"></div>`);
    const canvas = document.createElement('canvas');
    canvas.width = 10;
    canvas.height = 10;
    canvas.style.width = '100px';
    canvas.style.height = '100px';
    container.append(canvas);

    const originalDisconnect = ResizeObserver.prototype.disconnect;
    let observerDisconnects = 0;
    ResizeObserver.prototype.disconnect = function () {
      observerDisconnects += 1;
      return originalDisconnect.call(this);
    };
    const widthDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')!;
    const heightDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'height')!;
    let widthWrites = 0;
    let heightWrites = 0;
    Object.defineProperty(canvas, 'width', {
      configurable: true,
      get: () => widthDesc.get!.call(canvas),
      set: (value: number) => { widthWrites += 1; widthDesc.set!.call(canvas, value); },
    });
    Object.defineProperty(canvas, 'height', {
      configurable: true,
      get: () => heightDesc.get!.call(canvas),
      set: (value: number) => { heightWrites += 1; heightDesc.set!.call(canvas, value); },
    });
    try {
      const rect = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
      crop.connect(canvas, {
        rect, minWidth: 0.1, minHeight: 0.1, description: 'Crop',
        onChange: () => {}, onResize: () => {},
      });
      expect(observerDisconnects).to.equal(0);
      // Reconnecting without onResize detaches the active ResizeObserver.
      crop.connect(canvas, {
        rect, minWidth: 0.1, minHeight: 0.1, description: 'Crop',
        onChange: () => {}, onResize: undefined,
      });
      expect(observerDisconnects).to.equal(1);

      const large = new Image();
      large.src = photo(800, 800, 'rgb(80, 120, 160)');
      await large.decode();
      const box = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 9,
        clientX: box.left + box.width / 2, clientY: box.top + box.height / 2,
      }));
      expect(crop.dragging).to.equal(true);
      const settings = defaultEditorSettings();
      settings.adjustments.exposure = 25;
      // First draw resizes both mismatched dimensions; second draw skips redundant dimension writes.
      crop.drawPhoto(canvas, large, settings, 800, rect);
      expect([canvas.width, canvas.height, widthWrites, heightWrites]).to.deep.equal([800, 800, 1, 1]);
      crop.drawPhoto(canvas, large, settings, 800, rect);
      expect([canvas.width, canvas.height, widthWrites, heightWrites]).to.deep.equal([800, 800, 1, 1]);
      crop.disconnect();
      crop.draw();
      expect(crop.dragging).to.equal(false);
    } finally {
      ResizeObserver.prototype.disconnect = originalDisconnect;
    }
  });
});
