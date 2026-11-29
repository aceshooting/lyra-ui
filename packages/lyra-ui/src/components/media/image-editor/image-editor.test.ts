import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraImageEditor } from './image-editor.class.js';
import '../../lr-image-editor.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

function photo(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 800;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(196, 84, 38)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL();
}

async function gradientEditor(dir: 'ltr' | 'rtl' = 'ltr') {
  const source = document.createElement('canvas');
  source.width = 8;
  source.height = 6;
  const pixels = source.getContext('2d')!;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 8; col++) {
      pixels.fillStyle = `rgb(${col * 30}, ${row * 40}, 50)`;
      pixels.fillRect(col, row, 1, 1);
    }
  }
  const el = await fixture<LyraImageEditor>(html`<lr-image-editor dir=${dir} .src=${source.toDataURL()}></lr-image-editor>`);
  const root = el.shadowRoot!;
  await waitUntil(() => !!root.querySelector('canvas'));
  const setControl = async (name: string, value: string, event: string) => {
    const node = root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;
    node.value = value;
    node.dispatchEvent(new Event(event));
    await el.updateComplete;
    await nextFrame();
  };
  const color = (x: number, y: number) => [...root.querySelector('canvas')!.getContext('2d')!.getImageData(x, y, 1, 1).data];
  return { el, root, setControl, color };
}

describe('<lr-image-editor>', () => {
  it('names the empty editor and rejects exports without a loaded source', async () => {
    const el = await fixture<LyraImageEditor>(html`<lr-image-editor></lr-image-editor>`);
    expect(el.shadowRoot!.querySelector('section')!.getAttribute('aria-label')).to.equal('Image editor');
    await expect(el).to.be.accessible();
    let rejected = false;
    try { await el.exportBlob(); } catch { rejected = true; }
    expect(rejected).to.equal(true);
  });

  it('fits 320px RTL allocation and adjusts exposure with the keyboard', async () => {
    const el = await fixture<LyraImageEditor>(html`<lr-image-editor dir="rtl" style="width:320px"
      .src=${photo()} .strings=${{ imageEditorExposure: 'مستوى التعرض' }}></lr-image-editor>`);
    const root = el.shadowRoot!;
    await waitUntil(() => !!root.querySelector('canvas'));
    const input = root.querySelector<HTMLInputElement>('[name="exposure"]')!;
    expect(getComputedStyle(input).direction).to.equal('rtl');
    expect(input.labels![0]!.textContent).to.contain('مستوى التعرض');
    expect(el.scrollWidth).to.be.at.most(el.clientWidth);
    await focusByKeyboard(input);
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(input.valueAsNumber).to.equal(1);
    expect(root.querySelector<HTMLSelectElement>('[name="preset"]')!.value).to.equal('custom');
  });

  it('rotates the displayed crop after a flip and keeps the chosen aspect selected', async () => {
    const { el, root, setControl, color } = await gradientEditor();
    await setControl('aspect', String(4 / 3), 'change');
    await setControl('cropScale', '50', 'input');
    await setControl('cropX', '0', 'input');
    await setControl('cropY', '0', 'input');
    const press = async (name: string) => {
      Array.from(root.querySelectorAll('button')).find(b => b.textContent?.trim() === name)!.click();
      await el.updateComplete;
      await nextFrame();
    };
    await press('Flip horizontally');
    const canvas = root.querySelector('canvas')!;
    const originalCorner = color(0, 0);
    expect(originalCorner).to.deep.equal([90, 0, 50, 255]);
    await press('Rotate');
    expect([canvas.width, canvas.height]).to.deep.equal([3, 4]);
    expect(color(2, 0)).to.deep.equal(originalCorner);
    const aspect = root.querySelector<HTMLSelectElement>('[name="aspect"]')!;
    expect(aspect.value).to.equal(String(3 / 4));
    // The user-chosen option must still follow the state after a second turn.
    await press('Rotate');
    expect([canvas.width, canvas.height]).to.deep.equal([4, 3]);
    expect(aspect.value).to.equal(String(4 / 3));
  });

  it('applies named presets and synchronizes precise values with sliders', async () => {
    const { el, root, setControl } = await gradientEditor();
    const sliders = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="range"]'));
    expect(sliders.length).to.be.greaterThan(0);
    for (const slider of sliders) {
      const numeric = root.querySelector<HTMLInputElement>(`input[type="number"][name="${slider.name}-number"]`);
      expect(numeric?.valueAsNumber, slider.name).to.equal(slider.valueAsNumber);
      expect([numeric?.min, numeric?.max, numeric?.step], slider.name).to.deep.equal([slider.min, slider.max, slider.step]);
    }
    el.presets = [{ name: 'Evening', adjustments: { exposure: 17, warmth: 32 } }];
    await el.updateComplete;
    const select = root.querySelector<HTMLSelectElement>('[name="preset"]')!;
    const option = Array.from(select.options).find(item => item.text === 'Evening')!;
    await setControl('preset', option.value, 'change');
    const number = root.querySelector<HTMLInputElement>('[name="exposure-number"]')!;
    expect(number.valueAsNumber).to.equal(17);
    await setControl('exposure-number', '-21', 'change');
    expect(root.querySelector<HTMLInputElement>('[name="exposure"]')!.valueAsNumber).to.equal(-21);
    expect(select.value).to.equal('custom');
    await setControl('exposure', '9', 'input');
    expect(number.valueAsNumber).to.equal(9);
  });

  it('draws a covered straightened image in an external stage and restores the internal preview', async () => {
    const { el, root, setControl } = await gradientEditor();
    const stage = document.createElement('canvas');
    stage.setAttribute('role', 'img');
    stage.setAttribute('aria-label', 'Edited photo');
    el.previewCanvas = stage;
    await el.updateComplete;
    expect(root.querySelectorAll('canvas').length).to.equal(0);
    const pixels = () => [...stage.getContext('2d')!.getImageData(0, 0, 8, 6).data];
    const before = pixels();
    await setControl('straighten-number', '9.5', 'change');
    const after = pixels();
    expect(after).not.to.deep.equal(before);
    expect(after.filter((_, i) => i % 4 === 3).every(alpha => alpha === 255)).to.equal(true);
    const exported = await createImageBitmap(await el.exportBlob());
    const copy = document.createElement('canvas').getContext('2d')!;
    copy.drawImage(exported, 0, 0);
    exported.close();
    expect([...copy.getImageData(0, 0, 8, 6).data]).to.deep.equal(after);
    Array.from(root.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Rotate')!.click();
    await el.updateComplete;
    await nextFrame();
    expect([stage.width, stage.height]).to.deep.equal([6, 8]);
    const turned = stage.getContext('2d')!.getImageData(0, 0, 6, 8).data;
    expect(turned.filter((_, i) => i % 4 === 3).every(alpha => alpha === 255)).to.equal(true);
    el.previewCanvas = undefined;
    await el.updateComplete;
    expect(root.querySelector('canvas')!.width).to.equal(6);
  });

  it('moves the crop with the slider thumb under RTL', async () => {
    const { root, setControl, color } = await gradientEditor('rtl');
    for (const [key, value] of [['cropScale', '100'], ['cropX', '50'], ['cropY', '50']]) {
      expect(root.querySelector<HTMLInputElement>(`[name="${key}-number"]`)?.value).to.equal(value);
    }
    await setControl('cropScale-number', '50', 'change');
    await setControl('cropY-number', '0', 'change');
    await setControl('cropX-number', '0', 'change');
    // An RTL range puts its minimum at the inline-start (right) edge, so the crop sits at the right.
    expect(color(0, 0)).to.deep.equal([120, 0, 50, 255]);
    expect(root.querySelector<HTMLInputElement>('[name="cropX"]')!.value).to.equal('0');
    await setControl('cropX', '100', 'input');
    expect(root.querySelector<HTMLInputElement>('[name="cropX-number"]')!.value).to.equal('100');
    expect(color(0, 0)).to.deep.equal([0, 0, 50, 255]);
  });

  it('redraws the preview once per frame for consecutive slider inputs', async () => {
    const { el, root } = await gradientEditor();
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    let draws = 0;
    try {
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
        draws++;
        return (draw as (...values: unknown[]) => void).apply(this, args);
      } as typeof draw;
      const input = root.querySelector<HTMLInputElement>('[name="exposure"]')!;
      for (const value of ['10', '20', '30']) {
        input.value = value;
        input.dispatchEvent(new Event('input'));
        await el.updateComplete;
      }
      expect(draws).to.equal(0);
      await nextFrame();
      expect(draws).to.equal(1);
    } finally { CanvasRenderingContext2D.prototype.drawImage = draw; }
  });

  it('exports the full edited crop while the original preview is selected', async () => {
    const el = await fixture<LyraImageEditor>(html`<lr-image-editor
      .src=${photo()} alt="Color sample" .strings=${{ imageEditorExposure: 'Light level' }}></lr-image-editor>`);
    const root = el.shadowRoot!;
    await waitUntil(() => !!root.querySelector('canvas'));
    expect(root.querySelector('canvas')!.width).to.equal(1024);
    expect(root.querySelectorAll('input[type="range"]').length).to.equal(13);
    expect(root.querySelector<HTMLInputElement>('[name="exposure"]')!.labels![0]!.textContent).to.contain('Light level');
    await expect(el).to.be.accessible();
    const choose = (name: string, value: string) => {
      const select = root.querySelector<HTMLSelectElement>(`[name="${name}"]`)!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
    };
    choose('preset', 'monochrome');
    await el.updateComplete;
    choose('aspect', '1');
    await el.updateComplete;
    const crop = root.querySelector<HTMLInputElement>('[name="cropScale"]')!;
    crop.value = '50';
    crop.dispatchEvent(new Event('input'));
    await el.updateComplete;
    await nextFrame();
    expect(root.querySelector('canvas')!.width).to.equal(400);
    const button = (text: string) => Array.from(root.querySelectorAll('button')).find(item => item.textContent?.trim() === text)!;
    button('Before').click();
    await el.updateComplete;
    await nextFrame();
    expect(root.querySelector('canvas')!.width).to.equal(1024);
    const completion = oneEvent(el, 'lr-export');
    button('Export image').click();
    const { detail } = await completion as CustomEvent<{ blob: Blob }>;
    expect(detail.blob.type).to.equal('image/png');
    const url = URL.createObjectURL(detail.blob);
    try {
      const exported = new Image();
      exported.src = url;
      await exported.decode();
      expect([exported.width, exported.height]).to.deep.equal([400, 400]);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(exported, 0, 0);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      expect(r).to.equal(g);
      expect(g).to.equal(b);
    } finally { URL.revokeObjectURL(url); }
    el.src = 'javascript:void(0)';
    await el.updateComplete;
    expect(!!root.querySelector('canvas')).to.equal(false);
    expect(root.textContent).to.contain('The image failed to load.');
  });
});

it('paints the pressed before/after toggle with the system selection pair under forced colors', async () => {
  const { root } = await gradientEditor();
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probe = document.createElement('span');
    probe.style.cssText = 'forced-color-adjust: none; color: Highlight; background: HighlightText';
    root.append(probe);
    const [before, after] = [...root.querySelectorAll<HTMLButtonElement>('.actions button')].map((button) => getComputedStyle(button));
    expect([after!.backgroundColor, after!.color]).to.deep.equal([getComputedStyle(probe).color, getComputedStyle(probe).backgroundColor]);
    expect(before!.backgroundColor).to.not.equal(after!.backgroundColor);
    probe.remove();
  } finally {
    await setForcedColors('none');
  }
});
