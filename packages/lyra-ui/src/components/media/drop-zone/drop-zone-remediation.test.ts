import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-drop-zone.js';
import '../../lr-file-input.js';
import { sinkTexts } from '../../../../test/announcements.js';
import type { LyraDropZone } from '../../lr-drop-zone.js';

it('announces a second identical drop outcome again', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple><p>Drop here</p></lr-drop-zone>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const count = (): number => sinkTexts('polite').filter((text) => text === '1 file added.').length;
  const drop = (name: string): void => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['x'], name, { type: 'text/plain' }));
    const event = new DragEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: transfer });
    base.dispatchEvent(event);
  };
  const before = count();
  drop('a.txt');
  await el.updateComplete;
  expect(count()).to.equal(before + 1);
  drop('b.txt');
  await el.updateComplete;
  expect(count()).to.equal(before + 2);
});

it('stacks the targeted overlay above ordinary content layers', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><section id="region">Region</section><lr-drop-zone for="region"></lr-drop-zone></div>`);
  const zone = wrapper.querySelector<LyraDropZone>('lr-drop-zone')!;
  await zone.updateComplete;
  const overlay = zone.shadowRoot!.querySelector('[part="overlay"]')!;
  expect(Number(getComputedStyle(overlay).zIndex) > 1).to.equal(true);
});

it('renders a bounded rejection list with a summary of the rest', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple .allowedMimeTypes=${['image/png']}><p>Drop</p></lr-drop-zone>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const transfer = new DataTransfer();
  for (let index = 0; index < 30; index++) transfer.items.add(new File(['x'], `f${index}.txt`, { type: 'text/plain' }));
  const event = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  base.dispatchEvent(event);
  await el.updateComplete;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="rejection"] li')];
  expect(rows.length).to.equal(21);
  expect(rows[20]!.textContent).to.equal('and 10 more not shown.');
});

it('uses the numeric selection count to choose a plural message', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-drop-zone']>(html`<lr-drop-zone multiple locale="sl" .strings=${{
    fileInputAccepted: { two: 'pair', other: 'other', one: 'singular' },
  }}></lr-drop-zone>`);
  await el.updateComplete;
  const transfer = new DataTransfer();
  for (const name of ['a', 'b']) transfer.items.add(new File(['x'], name));
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(event);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent).to.equal('pair');
});

it('distinguishes accepted and rejected drags by stroke in forced colors', async () => {
  await setForcedColors('active');
  try {
    const el = await fixture<LyraDropZone>(html`<lr-drop-zone></lr-drop-zone>`);
    const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay"]')!;
    overlay.hidden = false;
    overlay.dataset['dragState'] = 'accept';
    expect(getComputedStyle(overlay).borderTopStyle).to.equal('double');
    expect(getComputedStyle(overlay).outlineStyle).to.equal('solid');
    overlay.dataset['dragState'] = 'reject';
    expect(getComputedStyle(overlay).borderTopStyle).to.equal('dotted');
    expect(getComputedStyle(overlay).outlineStyle).to.equal('double');
  } finally {
    await setForcedColors('none');
  }
});

it('keeps announcing after moving to another document', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const el = await fixture<LyraDropZone>(html`<lr-drop-zone></lr-drop-zone>`);
    frame.contentDocument!.adoptNode(el);
    frame.contentDocument!.body.append(el);
    await el.updateComplete;
    expect(el.ownerDocument === frame.contentDocument).to.equal(true);
  } finally {
    frame.remove();
  }
});

it('uses the semantic twelve-percent overlay fills for accepted and rejected drags', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-drop-zone data-lr-theme-scope style="--lr-transition-fast: 0s"></lr-drop-zone>
    <span id="accept" style="background: color-mix(in srgb, var(--lr-color-success) 12%, transparent)"></span>
    <span id="reject" style="background: color-mix(in srgb, var(--lr-color-danger) 12%, transparent)"></span>
  </div>`);
  const el = wrapper.querySelector<LyraDropZone>('lr-drop-zone')!;
  await el.updateComplete;
  const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay"]')!;
  overlay.hidden = false;
  for (const state of ['accept', 'reject']) {
    overlay.dataset['dragState'] = state;
    expect(getComputedStyle(overlay).backgroundColor).to.equal(getComputedStyle(wrapper.querySelector(`#${state}`)!).backgroundColor);
  }
});

it('ignores assignment to the readonly dragging property', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone></lr-drop-zone>`);
  expect(() => { (el as unknown as { dragging: boolean }).dragging = true; }).not.to.throw();
  expect(el.dragging).to.equal(false);
});

it('sizes the overlay on the same tier ladder as the lr-file-input dropzone', async () => {
  for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl']) {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-drop-zone size=${size}></lr-drop-zone>
      <lr-file-input size=${size}></lr-file-input>
    </div>`);
    const zone = wrapper.querySelector<LyraDropZone>('lr-drop-zone')!;
    const input = wrapper.querySelector('lr-file-input')!;
    await zone.updateComplete;
    await (input as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    const overlay = getComputedStyle(zone.shadowRoot!.querySelector('[part="overlay"]')!);
    const field = getComputedStyle(input.shadowRoot!.querySelector('.dropzone-content')!);
    expect(overlay.paddingInlineStart, `${size} padding`).to.equal(field.paddingInlineStart);
    expect(overlay.fontSize, `${size} font size`).to.equal(field.fontSize);
  }
});

function dragFiles(target: HTMLElement, type: string, files: File[]): void {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  const event = new DragEvent(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  target.dispatchEvent(event);
}

function roundedBox(element: Element): number[] {
  const rect = element.getBoundingClientRect();
  return [rect.left, rect.top, rect.width, rect.height].map((value) => Math.round(value));
}

it('lays the overlay over its own box again once for is cleared', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <section id="geometry-region" style="margin: 40px; block-size: 60px; inline-size: 120px">Region</section>
    <lr-drop-zone for="geometry-region"><div style="block-size: 200px">Wrapped</div></lr-drop-zone>
  </div>`);
  const zone = wrapper.querySelector<LyraDropZone>('lr-drop-zone')!;
  const region = wrapper.querySelector<HTMLElement>('#geometry-region')!;
  await zone.updateComplete;
  dragFiles(region, 'dragenter', [new File(['x'], 'a.txt', { type: 'text/plain' })]);
  await zone.updateComplete;
  region.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
  zone.for = '';
  await zone.updateComplete;
  dragFiles(zone.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!, 'dragenter', [new File(['x'], 'b.txt', { type: 'text/plain' })]);
  await zone.updateComplete;
  const overlay = zone.shadowRoot!.querySelector('[part="overlay"]')!;
  expect(roundedBox(overlay)).to.deep.equal(roundedBox(zone));
});

it('stays a wrapper for a self, foreign-document or unreadable target', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const zone = await fixture<LyraDropZone>(html`<lr-drop-zone><div style="block-size: 40px">Wrapped</div></lr-drop-zone>`);
    const foreign = frame.contentDocument!.createElement('section');
    frame.contentDocument!.body.append(foreign);
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    for (const target of [zone, foreign, revocable.proxy as unknown as Element]) {
      zone.target = target;
      await zone.updateComplete;
      expect(zone.matches(':state(targeted)')).to.equal(false);
      expect(getComputedStyle(zone).display).to.equal('block');
    }
  } finally {
    frame.remove();
  }
});

it('unbinds a target removed from another shadow root', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><div id="shadow-host"></div><lr-drop-zone></lr-drop-zone></div>`);
  const shadow = wrapper.querySelector('#shadow-host')!.attachShadow({ mode: 'open' });
  const region = document.createElement('section');
  region.textContent = 'Region';
  shadow.append(region);
  const zone = wrapper.querySelector<LyraDropZone>('lr-drop-zone')!;
  zone.target = region;
  await zone.updateComplete;
  expect(zone.matches(':state(targeted)')).to.equal(true);
  region.remove();
  await waitUntil(() => !zone.matches(':state(targeted)'), 'the removed target stayed bound');
});

it('keeps unbroken rejected names and overlay text inside a 320px allocation', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 320px">
    <lr-drop-zone accept="image/*" .strings=${{ dropzoneRejectedType: 'x'.repeat(120) }}><div style="min-block-size: 4rem">Region</div></lr-drop-zone>
  </div>`);
  const zone = wrapper.querySelector<LyraDropZone>('lr-drop-zone')!;
  const base = zone.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  dragFiles(base, 'dragenter', [new File(['x'], 'a.txt', { type: 'text/plain' })]);
  await zone.updateComplete;
  const overlay = zone.shadowRoot!.querySelector('[part="overlay"]')!.getBoundingClientRect();
  const text = zone.shadowRoot!.querySelector('[part="overlay-text"]')!.getBoundingClientRect();
  expect(text.right <= overlay.right + 1 && text.left >= overlay.left - 1).to.equal(true);
  base.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
  dragFiles(base, 'drop', [new File(['x'], `${'quarterly_installation_report_'.repeat(6)}final.txt`, { type: 'text/plain' })]);
  await zone.updateComplete;
  const rejection = zone.shadowRoot!.querySelector<HTMLElement>('[part="rejection"]')!;
  expect(rejection.scrollWidth).to.be.at.most(rejection.clientWidth);
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
});

it('snapshots the MIME allow list on assignment like lr-file-input', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple></lr-drop-zone>`);
  const allowed = ['image/png'];
  el.allowedMimeTypes = allowed;
  allowed.push('text/plain');
  expect(Object.isFrozen(el.allowedMimeTypes)).to.equal(true);
  expect([...el.allowedMimeTypes]).to.deep.equal(['image/png']);
  const result = new Promise<CustomEvent<{ rejected: readonly { reason: string }[] }>>((resolve) =>
    el.addEventListener('lr-files', (event) => resolve(event as CustomEvent<{ rejected: readonly { reason: string }[] }>), { once: true }));
  dragFiles(el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!, 'drop', [new File(['x'], 'notes.txt', { type: 'text/plain' })]);
  expect((await result).detail.rejected.map((entry) => entry.reason)).to.deep.equal(['type']);
});

it('normalizes size synchronously, restores m on removal, and repairs a foreign token', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone size="s"></lr-drop-zone>`);
  expect(el.size).to.equal('s');
  el.removeAttribute('size');
  expect(el.size).to.equal('m');
  el.setAttribute('size', 'huge');
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  el.size = null as unknown as LyraDropZone['size'];
  expect(el.size).to.equal('m');
  const fresh = await fixture<LyraDropZone>(html`<lr-drop-zone></lr-drop-zone>`);
  expect(fresh.getAttribute('size')).to.equal('m');
});

it('renders no template whitespace under white-space: pre, including the rejection list', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre"><lr-drop-zone accept="image/*"
    ><p>Drop</p></lr-drop-zone></div>`);
  const el = wrapper.querySelector('lr-drop-zone')!;
  const transfer = new DataTransfer();
  transfer.items.add(new File(['x'], 'x.txt', { type: 'text/plain' }));
  const event = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(event);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="rejection"]')).to.not.equal(null);
  expect(renderedTemplateWhitespace(el)).to.deep.equal([]);
});

it('covers a region in a higher stacking context only from inside that context', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <lr-drop-zone for="stacked-region" style="--lr-drop-zone-overlay-z-index: 2147483647"></lr-drop-zone>
    <div class="layer" style="position: fixed; inset: 0 auto auto 0; z-index: 5; inline-size: 200px; block-size: 120px">
      <section id="stacked-region" style="block-size: 120px; background: white">Region</section>
    </div>
    <dialog style="inline-size: 200px; padding: 0"><section id="modal-region" style="block-size: 120px">Region</section></dialog>
  </div>`);
  const zone = root.querySelector<LyraDropZone>('lr-drop-zone')!;
  const layer = root.querySelector<HTMLElement>('.layer')!;
  const dialog = root.querySelector('dialog')!;
  const overlay = () => zone.shadowRoot!.querySelector<HTMLElement>('[part="overlay"]')!;
  const covers = async (region: HTMLElement): Promise<boolean> => {
    zone.setAttribute('for', region.id);
    await zone.updateComplete;
    dragFiles(region, 'dragenter', [new File(['x'], 'x.txt', { type: 'text/plain' })]);
    await zone.updateComplete;
    expect(overlay().hidden, region.id).to.equal(false);
    // Hit testing follows paint order once the overlay takes part in it.
    overlay().style.pointerEvents = 'auto';
    const rect = region.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + 40, rect.top + 40);
    overlay().style.pointerEvents = '';
    dragFiles(region, 'drop', []);
    await zone.updateComplete;
    return hit === zone;
  };
  const stacked = root.querySelector<HTMLElement>('#stacked-region')!;
  const modal = root.querySelector<HTMLElement>('#modal-region')!;
  root.style.isolation = 'isolate';
  zone.style.setProperty('--lr-drop-zone-overlay-z-index', '1');
  expect(await covers(stacked), 'below a higher layer').to.equal(false);
  layer.append(zone);
  await zone.updateComplete;
  expect(await covers(stacked), 'inside that layer').to.equal(true);

  root.append(zone);
  zone.style.setProperty('--lr-drop-zone-overlay-z-index', '2147483647');
  dialog.showModal();
  try {
    expect(await covers(modal), 'behind a modal dialog at any z-index').to.equal(false);
    dialog.append(zone);
    await zone.updateComplete;
    expect(await covers(modal), 'inside the dialog').to.equal(true);
  } finally {
    dialog.close();
  }
});
