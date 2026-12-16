import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-pan-zoom.js';
import type { LyraFrame, LyraPanZoom } from '../../lr-pan-zoom.js';
import { pointerInViewport } from './pan-zoom-anchor.js';

it('names the viewport from the property or the host aria-label', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom .strings=${{ zoomableFrameLabel: 'Viewport' }}></lr-pan-zoom>`);
  const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
  el.accessibleLabel = 'Inspection';
  await el.updateComplete;
  expect(el.hasAttribute('aria-label')).to.equal(false);
  expect(viewport.getAttribute('aria-label')).to.equal('Inspection');
  el.accessibleLabel = 'Updated inspection';
  await el.updateComplete;
  expect(viewport.getAttribute('aria-label')).to.equal('Updated inspection');
  el.accessibleLabel = '';
  await el.updateComplete;
  expect(viewport.getAttribute('aria-label')).to.equal('Viewport');
  el.setAttribute('aria-label', 'Host purpose');
  await el.updateComplete;
  expect(viewport.getAttribute('aria-label')).to.equal('Host purpose');
  // The viewport is a required focusable name owner, so an empty host label falls back.
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(viewport.getAttribute('aria-label')).to.equal('Viewport');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(viewport.getAttribute('aria-label')).to.equal('Viewport');
});


it('leaves browser zoom shortcuts with Ctrl, Meta or Alt to the browser', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom></lr-pan-zoom>`);
  const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    for (const key of ['+', '=', '-', '0']) {
      const event = new KeyboardEvent('keydown', { key, [modifier]: true, bubbles: true, cancelable: true });
      viewport.dispatchEvent(event);
      expect(event.defaultPrevented, `${modifier} ${key}`).to.equal(false);
    }
  }
  expect(el.zoom).to.equal(1);
  const plain = new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true });
  viewport.dispatchEvent(plain);
  expect(plain.defaultPrevented).to.equal(true);
});

for (const width of [640, 320]) {
  for (const direction of ['ltr', 'rtl']) {
    it(`keeps hidden reset text inside a nested scroller at ${width}px in ${direction}`, async () => {
      const outer = await fixture<HTMLElement>(html`
        <div dir=${direction} style=${`position:relative;inline-size:${width}px;block-size:400px`}>
          <div data-scroller style="block-size:350px;overflow:auto">
            <div style="block-size:800px"></div>
            <lr-pan-zoom zoom="2" .strings=${{
              resetZoom: 'Réinitialiser le niveau de zoom '.repeat(20),
              pdfViewerCurrentZoom: '{percent} pourcent',
            }}><div style="inline-size:80px;block-size:60px">Diagram</div></lr-pan-zoom>
          </div>
        </div>
      `);
      const scroller = outer.querySelector<HTMLElement>('[data-scroller]')!;
      const el = outer.querySelector<LyraPanZoom>('lr-pan-zoom')!;
      await el.updateComplete;
      const reset = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reset"]')!;
      const label = reset.querySelector<HTMLElement>('.sr-only')!;

      expect(scroller.scrollHeight, 'content remains scrollable inside its allocation').to.be.greaterThan(scroller.clientHeight);
      expect(outer.scrollHeight, 'hidden text must not escape the inner scrollport').to.equal(outer.clientHeight);
      expect(label.offsetParent === reset, 'the hidden action name belongs to its reset button').to.equal(true);
      expect(label.textContent).to.contain('Réinitialiser le niveau de zoom');
      expect(reset.textContent).to.contain('200 pourcent');
      expect(reset.hasAttribute('aria-hidden')).to.equal(false);
      expect(label.hasAttribute('aria-hidden')).to.equal(false);
      expect(getComputedStyle(label).display).to.not.equal('none');

      scroller.scrollTop = scroller.scrollHeight;
      expect(scroller.scrollTop).to.be.greaterThan(0);
      expect(outer.scrollHeight, 'scrolling the inner content cannot grow its outer shell').to.equal(outer.clientHeight);
      await focusByKeyboard(reset);
      expect(el.shadowRoot!.activeElement === reset).to.equal(true);
      expect(getComputedStyle(reset).outlineStyle, 'keyboard focus ring still paints').to.equal('solid');
      const changed = oneEvent(el, 'lr-zoom-change');
      await sendKeys({ press: 'Enter' });
      expect((await changed).detail).to.deep.equal({ zoom: 1 });
      await el.updateComplete;
      expect(reset.textContent).to.contain('100 pourcent');
      expect(label.textContent).to.contain('Réinitialiser le niveau de zoom');
      expect(outer.scrollHeight, 'resetting zoom cannot grow the outer shell').to.equal(outer.clientHeight);
      outer.remove();
    });
  }
}

const broken = 'data:image/png;base64,AAAA';
const good = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"%3E%3C/svg%3E';

it('shows localized failure text and emits lr-render-error when the image fails', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom src=${broken}></lr-pan-zoom>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'failure text');
  expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('The image failed to load.');
  expect(el.shadowRoot!.querySelector('img') === null).to.equal(true);
});

it('emits lr-render-error once and recovers when src changes', async () => {
  const el = document.createElement('lr-pan-zoom') as LyraPanZoom;
  let errors = 0;
  el.addEventListener('lr-render-error', () => { errors++; });
  const failed = oneEvent(el, 'lr-render-error');
  el.src = broken;
  document.body.append(el);
  await failed;
  expect(errors).to.equal(1);
  el.src = good;
  await waitUntil(() => el.shadowRoot!.querySelector('img') !== null && el.shadowRoot!.querySelector('[part="error"]') === null);
  el.remove();
});

it('reports only the first failure from the currently displayed image', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom src=${good}></lr-pan-zoom>`);
  const oldImage = el.shadowRoot!.querySelector('img')!;
  let errors = 0;
  el.addEventListener('lr-render-error', () => { errors++; });
  el.src = `${good}#replacement`;
  oldImage.dispatchEvent(new Event('error'));
  await el.updateComplete;
  oldImage.dispatchEvent(new Event('error'));
  expect(errors).to.equal(0);
  const current = el.shadowRoot!.querySelector('img')!;
  current.dispatchEvent(new Event('error'));
  current.dispatchEvent(new Event('error'));
  expect(errors).to.equal(1);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('The image failed to load.');
});

it('leaves Alt-modified and composing zoom keys alone', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom src=${good}></lr-pan-zoom>`);
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  const composing = new KeyboardEvent('keydown', { key: '+', bubbles: true, composed: true, cancelable: true, isComposing: true });
  viewport.dispatchEvent(composing);
  expect(composing.defaultPrevented).to.equal(false);
  expect(el.zoom).to.equal(1);
});

it('eases hover and press paint on the zoom buttons', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom src=${good}></lr-pan-zoom>`);
  const property = getComputedStyle(el.shadowRoot!.querySelector('[part="zoom-in"]')!).transitionProperty;
  expect(property.includes('color'), property).to.equal(true);
  expect(property.includes('border-color'), property).to.equal(true);
});

it('applies shared icon action tokens to the native toolbar control', async () => {
  const el = await fixture<HTMLElement>(html`<lr-pan-zoom style="--lr-icon-button-border: 3px solid rgb(11, 22, 33); --lr-icon-button-bg: rgb(21, 31, 41); --lr-icon-button-radius: 9px"></lr-pan-zoom>`);
  const style = getComputedStyle(el.shadowRoot!.querySelector('[part="zoom-in"]')!);
  expect(style.borderTopColor).to.equal('rgb(11, 22, 33)');
  expect(style.borderTopWidth).to.equal('3px');
  expect(style.backgroundColor).to.equal('rgb(21, 31, 41)');
  expect(style.borderTopLeftRadius).to.equal('9px');
});

it('paints hovered zoom controls from the component hover token', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom style="--lr-transition-interactive: none; --lr-pan-zoom-control-hover-bg: rgb(1, 2, 3)"></lr-pan-zoom>`);
  const zoomIn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in"]')!;
  await resetMouse();
  try {
    await hoverUntilMatched(zoomIn, 'zoom-in hover');
    await waitUntil(() => getComputedStyle(zoomIn).backgroundColor === 'rgb(1, 2, 3)', 'hover token paints the control');
  } finally {
    await resetMouse();
  }
});

it('reports the rendered zoom and discards a superseded zoom action', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom></lr-pan-zoom>`);
  const changes: string[] = [];
  el.addEventListener('lr-zoom-change', event => {
    const content = el.shadowRoot!.querySelector('[part="content"]')!;
    changes.push(`${event.detail.zoom}/${content.getAttribute('data-zoom')}`);
  });
  el.zoomIn();
  el.zoomIn();
  await el.updateComplete;
  expect(changes).to.deep.equal(['1.5/1.5']);
  el.zoomOut();
  el.zoom = 2;
  await el.updateComplete;
  expect(changes).to.deep.equal(['1.5/1.5']);
});

it('returns the viewport to its origin immediately even under smooth scrolling', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <style>.smooth::part(viewport) { scroll-behavior: smooth; }</style>
    <lr-pan-zoom class="smooth" style="inline-size: 200px; block-size: 160px">
      <div style="inline-size: 800px; block-size: 800px"></div>
    </lr-pan-zoom></div>`);
  const el = wrapper.querySelector<LyraPanZoom>('lr-pan-zoom')!;
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  viewport.scrollTo({ left: 120, top: 120, behavior: 'instant' });
  expect(viewport.scrollTop).to.equal(120);
  el.resetView();
  expect([viewport.scrollLeft, viewport.scrollTop]).to.deep.equal([0, 0]);
});

it('clamps stored and reflected zoom into bounds without firing spurious zoom changes', async () => {
  const wide = await fixture<LyraPanZoom>(html`<lr-pan-zoom zoom="6" max-zoom="8"></lr-pan-zoom>`);
  expect(wide.zoom).to.equal(6);
  expect(wide.getAttribute('zoom')).to.equal('6');
  wide.maxZoom = 3;
  await wide.updateComplete;
  expect(wide.zoom).to.equal(3);
  expect(wide.getAttribute('zoom')).to.equal('3');

  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom></lr-pan-zoom>`);
  const changes: number[] = [];
  el.addEventListener('lr-zoom-change', event => { changes.push(event.detail.zoom); });
  el.zoom = 99;
  await el.updateComplete;
  expect(el.zoom).to.equal(4);
  expect(el.getAttribute('zoom')).to.equal('4');
  el.zoomTo(4);
  await el.updateComplete;
  expect(el.getAttribute('zoom')).to.equal('4');
  el.minZoom = 2;
  el.zoom = 1;
  await el.updateComplete;
  expect(el.zoom).to.equal(2);
  expect(el.getAttribute('zoom')).to.equal('2');
  el.resetZoom();
  await el.updateComplete;
  expect(changes).to.deep.equal([]);
  el.zoomIn();
  await el.updateComplete;
  expect(changes).to.deep.equal([2.25]);
  el.zoom = Number.NaN;
  await el.updateComplete;
  expect(el.zoom).to.equal(2);
  expect(el.getAttribute('zoom')).to.equal('2');
});

it('keeps the load-failure message at text size and wrapped inside a narrow zoomed viewport', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom zoom="4" src=${broken} style="inline-size: 320px"></lr-pan-zoom>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'failure text');
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  expect(viewport.scrollWidth <= viewport.clientWidth, 'no horizontal overflow').to.equal(true);
  expect(viewport.scrollHeight <= viewport.clientHeight, 'no vertical overflow').to.equal(true);
  expect(parseFloat(getComputedStyle(error).paddingTop)).to.be.greaterThan(0);
  const line = parseFloat(getComputedStyle(el).fontSize) * 3;
  expect(error.getBoundingClientRect().height < line + 2 * parseFloat(getComputedStyle(error).paddingTop)).to.equal(true);
});

it('exports the LyraFrame type from the registration entry point', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom frame="plain"></lr-pan-zoom>`);
  const frame: LyraFrame = el.frame;
  expect(frame).to.equal('plain');
});

const tallImage = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="1363" height="2048"%3E%3Crect width="100%25" height="100%25" fill="blue"/%3E%3C/svg%3E';

it('emits no lr-zoom-change from a host detached before its update', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom></lr-pan-zoom>`);
  let events = 0;
  el.addEventListener('lr-zoom-change', () => { events++; });
  el.zoomIn();
  el.remove();
  await el.updateComplete;
  expect(el.zoom).to.equal(1.25);
  expect(events).to.equal(0);
});

it('pans a scaled frame by the pointer distance in layout pixels', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="transform: scale(2); transform-origin: 0 0;">
    <lr-pan-zoom fit="contain" zoom="2" src=${tallImage} style="inline-size: 175px; block-size: 200px"></lr-pan-zoom>
  </div>`);
  const el = wrapper.querySelector('lr-pan-zoom')!;
  await el.updateComplete;
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  const image = el.shadowRoot!.querySelector('img')!;
  await image.decode();
  try {
    await hoverUntilMatched(viewport, 'the viewport receives the drag');
    const { left, top, width, height } = viewport.getBoundingClientRect();
    const x = Math.round(left + width / 2);
    const y = Math.round(top + height / 2);
    await sendMouse({ type: 'move', position: [x, y] });
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(image).cursor === 'grabbing');
    await sendMouse({ type: 'move', position: [x, y - 80] });
    await waitUntil(() => viewport.scrollTop > 0);
    await sendMouse({ type: 'up' });
    expect(viewport.scrollTop).to.be.closeTo(40, 1.5);
  } finally {
    await resetMouse();
  }
});

it('zooms around the center when a requested point cannot be read', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom><div style="inline-size: 400px; block-size: 400px"></div></lr-pan-zoom>`);
  const hostile = new Proxy({}, { get: () => { throw new Error('hostile point'); } }) as { x: number; y: number };
  const revocable = Proxy.revocable({ x: 1, y: 1 }, {});
  revocable.revoke();
  expect(() => el.zoomTo(2, hostile)).to.not.throw();
  await el.updateComplete;
  expect(el.zoom).to.equal(2);
  expect(() => el.zoomTo(3, revocable.proxy)).to.not.throw();
  await el.updateComplete;
  expect(el.zoom).to.equal(3);
});

it('normalizes and repairs reflected frame and fit values', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom frame="bogus" fit="bogus"></lr-pan-zoom>`);
  expect(el.frame).to.equal('card');
  expect(el.fit).to.equal('actual');
  expect(el.getAttribute('frame')).to.equal('card');
  expect(el.getAttribute('fit')).to.equal('actual');
  el.frame = 'plain';
  await el.updateComplete;
  expect(el.getAttribute('frame')).to.equal('plain');
  Reflect.set(el, 'frame', 'sideways');
  await el.updateComplete;
  expect(el.frame).to.equal('card');
  expect(el.getAttribute('frame')).to.equal('card');
  el.fit = 'width';
  await el.updateComplete;
  Reflect.set(el, 'fit', 'sideways');
  await el.updateComplete;
  expect(el.fit).to.equal('actual');
  expect(el.getAttribute('fit')).to.equal('actual');
  el.removeAttribute('frame');
  el.removeAttribute('fit');
  await el.updateComplete;
  expect(el.frame).to.equal('card');
  expect(el.fit).to.equal('actual');
});

it('reflects the default frame and fit on a bare element', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom></lr-pan-zoom>`);
  expect(el.getAttribute('frame')).to.equal('card');
  expect(el.getAttribute('fit')).to.equal('actual');
});

it('reads a finite pointer position in a viewport collapsed by a zero scale', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="transform: scale(0)"><lr-pan-zoom></lr-pan-zoom></div>`);
  const viewport = wrapper.querySelector('lr-pan-zoom')!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  const point = pointerInViewport(viewport, new MouseEvent('click', { clientX: 40, clientY: 30 }));
  expect([Number.isFinite(point.x), Number.isFinite(point.y)]).to.deep.equal([true, true]);
});

it('reports a zoom action once when its host moves before the update', async () => {
  const el = await fixture<LyraPanZoom>(html`<lr-pan-zoom></lr-pan-zoom>`);
  const parent = el.parentNode!;
  const changes: number[] = [];
  el.addEventListener('lr-zoom-change', event => { changes.push(event.detail.zoom); });
  el.zoomIn();
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="content"]')!.getAttribute('data-zoom')).to.equal('1.25');
  expect(changes).to.deep.equal([1.25]);
});

it('reports no zoom change on connect for an action taken while detached', async () => {
  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  const actions: Record<string, { run: (el: LyraPanZoom) => void; zoom: number }> = {
    zoomIn: { run: (el) => el.zoomIn(), zoom: 1.25 },
    zoomOut: { run: (el) => el.zoomOut(), zoom: 0.75 },
    zoomTo: { run: (el) => el.zoomTo(2), zoom: 2 },
    resetZoom: { run: (el) => { el.zoom = 3; el.resetZoom(); }, zoom: 1 },
  };
  for (const [name, { run, zoom }] of Object.entries(actions)) {
    for (const mounted of [false, true]) {
      const label = `${name}, ${mounted ? 'removed' : 'new'} host`;
      const el = document.createElement('lr-pan-zoom') as LyraPanZoom;
      if (mounted) {
        container.append(el);
        await el.updateComplete;
        el.remove();
      }
      const changes: number[] = [];
      el.addEventListener('lr-zoom-change', (event) => { changes.push(event.detail.zoom); });
      run(el);
      container.append(el);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="content"]')!.getAttribute('data-zoom'), label).to.equal(String(zoom));
      expect(changes, label).to.deep.equal([]);

      el.zoomTo(1.5);
      await el.updateComplete;
      expect(changes, `${label}, then connected`).to.deep.equal([1.5]);
    }
  }
});
