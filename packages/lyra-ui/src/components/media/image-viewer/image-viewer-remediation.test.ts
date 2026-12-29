import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { sendKeys } from '@web/test-runner-commands';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-image-viewer.js';
import { LyraImageViewer } from '../../lr-image-viewer.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const imageSrc = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function loadedViewer(direction = 'ltr', theme = 'light'): Promise<LyraImageViewer> {
  const el = await fixture<LyraImageViewer>(html`<lr-image-viewer
    dir=${direction} data-lr-mode=${theme} src=${imageSrc} annotatable fit="width"
    style="inline-size: 320px; --lr-theme-transition-normal: 0s linear;"
    .highlights=${[{ id: 'region', label: 'Region', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 25, height: 25 } } }]}
  ></lr-image-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight"]').length === 1, 'loaded highlight should render');
  await el.updateComplete;
  return el;
}

async function paint(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

for (const part of ['rotate-button', 'fit-control', 'annotate-toggle']) {
  it(`keeps the unavailable ${part} resting paint under a native pointer`, async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer data-lr-theme-scope style="--lr-transition-fast: 0s;"></lr-image-viewer>`);
    const control = el.shadowRoot!.querySelector<HTMLButtonElement | HTMLSelectElement>(`[part="${part}"]`)!;
    await resetMouse();
    const resting = getComputedStyle(control).backgroundColor;
    expect(control.disabled).to.equal(true);
    try {
      await hoverUntilMatched(control, `unavailable ${part} should receive hover`);
      await paint();
      expect(getComputedStyle(control).backgroundColor).to.equal(resting);
      await sendMouse({ type: 'down' });
      await paint();
      expect(getComputedStyle(control).backgroundColor).to.equal(resting);
    } finally {
      await resetMouse();
    }
  });
}

for (const direction of ['ltr', 'rtl']) {
  for (const withDraft of [false, true]) {
    it(`keeps highlight Enter owned by the native button (${direction}, draft ${withDraft})`, async () => {
      const el = await loadedViewer(direction);
      const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!;
      const highlight = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="highlight"]')!;
      if (withDraft) {
        wrapper.focus();
        await sendKeys({ press: 'Enter' });
        await el.updateComplete;
      }
      const before = el.shadowRoot!.querySelector('[part="annotation-box"]')?.getAttribute('style') ?? null;
      let highlights = 0;
      let annotations = 0;
      el.addEventListener('lr-highlight-activate', () => { highlights += 1; });
      el.addEventListener('lr-annotation-create', () => { annotations += 1; });
      highlight.focus();
      await sendKeys({ press: 'Enter' });
      await el.updateComplete;
      expect(highlights).to.equal(1);
      expect(annotations).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="annotation-box"]')?.getAttribute('style') ?? null).to.equal(before);
      wrapper.focus();
      if (!withDraft) await sendKeys({ press: 'Enter' });
      await sendKeys({ press: 'ArrowLeft' });
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector<HTMLElement>('[part="annotation-box"]')!.style.left).to.equal('35.5%');
      await sendKeys({ press: 'Enter' });
      await el.updateComplete;
      expect(annotations).to.equal(1);
    });
  }
}

for (const theme of ['light', 'dark']) {
  it(`paints the focused annotation owner using focus tokens in ${theme} mode`, async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'rgb(220, 230, 240)';
    context.fillRect(0, 0, 320, 240);
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer
      data-lr-mode=${theme} .src=${canvas.toDataURL()} fit="actual" annotatable
      style="inline-size: 320px; --lr-theme-transition-normal: 0s linear;"
    ></lr-image-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')?.naturalWidth === 320);
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!;
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-focus-ring-width', '5px');
    el.style.setProperty('--lr-theme-border-width-thin', '2px');
    el.style.setProperty('--lr-theme-color-focus', 'rgb(21, 42, 63)');
    await sendKeys({ press: 'Tab' });
    wrapper.focus();
    await waitUntil(() => wrapper.matches(':focus-visible'));
    const style = getComputedStyle(wrapper);
    expect(style.outlineStyle).to.equal('solid');
    expect(style.outlineWidth).to.equal('5px');
    expect(style.outlineColor).to.equal('rgb(21, 42, 63)');
    const rect = wrapper.getBoundingClientRect();
    const viewport = el.shadowRoot!.querySelector('lr-pan-zoom')!.shadowRoot!.querySelector('[part="viewport"]')!.getBoundingClientRect();
    expect(rect.width).to.equal(320);
    const outset = Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth);
    expect(rect.left - outset, 'the focus indicator remains inside the clipping viewport').to.be.at.least(viewport.left);
    expect(rect.right + outset).to.be.at.most(viewport.right);
    expect(rect.top - outset).to.be.at.least(viewport.top);
    expect(rect.bottom + outset).to.be.at.most(viewport.bottom);
  });
}

/** A loadable PNG of the given natural size. */
function pngOfSize(width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.toDataURL('image/png');
}

async function loadInto(el: LyraImageViewer, src: string): Promise<void> {
  const loaded = oneEvent(el, 'lr-load');
  el.src = src;
  await loaded;
  await el.updateComplete;
  await paint();
}

describe('layout allocation', () => {
  it('fits a contain image to a sized host instead of the viewport minimum', async () => {
    const el = await fixture<LyraImageViewer>(
      html`<lr-image-viewer style="inline-size: 1000px; block-size: 700px"></lr-image-viewer>`
    );
    await loadInto(el, pngOfSize(900, 1600));
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="rotation-frame"]')!.hasAttribute('data-measured'),
      'the rotation frame was never measured'
    );
    await paint();
    const image = el.shadowRoot!.querySelector('[part="image"]')!.getBoundingClientRect();
    const viewport = el.shadowRoot!
      .querySelector('lr-pan-zoom')!
      .shadowRoot!.querySelector('[part="viewport"]')!;
    expect(image.height, 'the image uses the allocation').to.be.greaterThan(400);
    expect(image.width).to.be.at.most(viewport.clientWidth + 1);
    expect(image.height).to.be.at.most(viewport.clientHeight + 1);
  });

  it('keeps an auto-height viewer at the viewport minimum in contain mode', async () => {
    const el = await fixture<LyraImageViewer>(
      html`<lr-image-viewer style="inline-size: 600px; --lr-pan-zoom-min-block-size: 160px"></lr-image-viewer>`
    );
    await loadInto(el, pngOfSize(1600, 900));
    const viewport = el.shadowRoot!
      .querySelector('lr-pan-zoom')!
      .shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    expect(viewport.getBoundingClientRect().height, 'the viewport does not grow to the image').to.equal(160);
    const image = el.shadowRoot!.querySelector('[part="image"]')!.getBoundingClientRect();
    expect(image.height).to.be.at.most(viewport.clientHeight + 1);
  });

  it('keeps a bounded actual-size portrait scrollable when the viewport minimum is 100%', async () => {
    const el = await fixture<LyraImageViewer>(html`
      <lr-image-viewer fit="actual"
        style="inline-size: 500px; block-size: 350px; --lr-pan-zoom-min-block-size: 100%"
      ></lr-image-viewer>
    `);
    await loadInto(el, pngOfSize(500, 900));
    const frame = el.shadowRoot!.querySelector('lr-pan-zoom')!;
    const viewport = frame.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    const controls = frame.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
    expect(controls.getBoundingClientRect().bottom).to.be.at.most(el.getBoundingClientRect().bottom);
    viewport.scrollTop = viewport.scrollHeight;
    expect(viewport.scrollTop).to.be.greaterThan(0);
    const image = el.shadowRoot!.querySelector('[part="image"]')!;
    expect(image.getBoundingClientRect().bottom).to.be.within(
      viewport.getBoundingClientRect().top, viewport.getBoundingClientRect().bottom,
    );
  });

  for (const fit of ['contain', 'width'] as const) {
    for (const rotation of [0, 90] as const) {
      it(`keeps a loaded ${fit} image and its measured frame stable at ${rotation} degrees`, async () => {
        const el = await fixture<LyraImageViewer>(
          html`<lr-image-viewer style="inline-size: 640px" fit=${fit} rotation=${rotation}></lr-image-viewer>`
        );
        await loadInto(el, pngOfSize(640, 480));
        const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="rotation-frame"]')!;
        await waitUntil(() => frame.hasAttribute('data-measured'), 'the rotation frame was never measured');
        for (let i = 0; i < 3; i += 1) await paint();
        const settled = frame.style.width;
        for (let i = 0; i < 3; i += 1) await paint();
        expect(frame.style.width, 'the measurement does not feed back into itself').to.equal(settled);
        const image = el.shadowRoot!.querySelector('[part="image"]')!.getBoundingClientRect();
        const box = frame.getBoundingClientRect();
        expect(image.width).to.be.greaterThan(100);
        expect(Math.abs(image.width - box.width)).to.be.at.most(1);
        expect(Math.abs(image.height - box.height)).to.be.at.most(1);
      });
    }
  }

  it('re-measures the rotation frame after a plain DOM move into a narrower container', async () => {
    const wide = await fixture<HTMLElement>(html`<div style="inline-size: 640px"></div>`);
    const narrow = document.createElement('div');
    narrow.style.inlineSize = '320px';
    wide.after(narrow);
    try {
      const el = document.createElement('lr-image-viewer') as LyraImageViewer;
      el.fit = 'width';
      wide.append(el);
      await loadInto(el, pngOfSize(640, 480));
      const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="rotation-frame"]')!;
      await waitUntil(() => parseFloat(frame.style.width) > 400, 'the wide frame was never measured');
      narrow.append(el);
      await waitUntil(
        () => parseFloat(frame.style.width) <= 320,
        'the moved viewer kept the wide measurement'
      );
    } finally {
      narrow.remove();
    }
  });
});

describe('caller labels', () => {
  it('replaces whitespace-only highlight labels and names with localized ones', async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer
      name="   "
      .highlights=${[{ id: 'a', label: '   ', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } } }]}
    ></lr-image-viewer>`);
    await loadInto(el, imageSrc);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight"]') !== null);
    const highlight = el.shadowRoot!.querySelector('[part="highlight"]')!;
    expect(highlight.getAttribute('aria-label')!.trim()).to.not.equal('');
    expect(highlight.querySelector('[part="highlight-label"]') === null).to.equal(true);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('aria-label')!.trim()).to.not.equal('');
  });
});

describe('public actions and events', () => {
  it('declares zoomIn/zoomOut/resetZoom as methods', () => {
    for (const name of ['zoomIn', 'zoomOut', 'resetZoom']) {
      expect(typeof (LyraImageViewer.prototype as unknown as Record<string, unknown>)[name]).to.equal('function');
      expect(Object.prototype.hasOwnProperty.call(document.createElement('lr-image-viewer'), name)).to.equal(false);
    }
  });

  it('emits lr-annotatable-change for the toggle button only', async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);
    await loadInto(el, imageSrc);
    const details: unknown[] = [];
    el.addEventListener('lr-annotatable-change', (event) => details.push((event as CustomEvent).detail));
    el.annotatable = true;
    await el.updateComplete;
    el.annotatable = false;
    await el.updateComplete;
    expect(details, 'programmatic writes stay silent').to.deep.equal([]);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="annotate-toggle"]')!.click();
    await el.updateComplete;
    expect(details).to.deep.equal([{ annotatable: true }]);
    expect(el.annotatable).to.equal(true);
  });
});

describe('declarative anchor', () => {
  it('does not re-scroll for a parent re-render with the same anchor; scrollToAnchor() repeats', async () => {
    const mount = await fixture<HTMLElement>(html`<div></div>`);
    const anchor = { kind: 'region' as const, rect: { x: 10, y: 10, width: 20, height: 20 } };
    const view = () => html`<lr-image-viewer .anchor=${anchor}></lr-image-viewer>`;
    render(view(), mount);
    const el = mount.querySelector('lr-image-viewer') as LyraImageViewer;
    const results: unknown[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent).detail));
    const first = oneEvent(el, 'lr-anchor-result');
    await loadInto(el, imageSrc);
    expect((await first).detail).to.deep.equal({ found: true });
    render(view(), mount);
    await el.updateComplete;
    render(view(), mount);
    await el.updateComplete;
    await paint();
    expect(results, 'identical anchor re-commits are not new requests').to.deep.equal([{ found: true }]);
    expect(await el.scrollToAnchor(anchor)).to.equal(true);
  });
});

describe('image navigation and highlight feedback', () => {
  it('ignores IME-composing and Ctrl-modified keys on the annotation wrapper and the highlights', async () => {
    const el = await loadedViewer();
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!;
    const press = (init: KeyboardEventInit, target: HTMLElement = wrapper): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true, ...init });
      target.dispatchEvent(event);
      return event;
    };
    expect(press({ isComposing: true }).defaultPrevented).to.equal(false);
    expect(press({ ctrlKey: true }).defaultPrevented).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') === null).to.equal(true);
    expect(press({}).defaultPrevented).to.equal(true);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') !== null).to.equal(true);
  });

  it('does not emit view-change events for attributes present at first render', async () => {
    const seen: string[] = [];
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer fit="width" rotation="90"
      @lr-fit-change=${() => seen.push('fit')} @lr-rotation-change=${() => seen.push('rotation')}></lr-image-viewer>`);
    await el.updateComplete;
    expect(seen).to.deep.equal([]);
    el.rotation = 180;
    await el.updateComplete;
    expect(seen).to.deep.equal(['rotation']);
  });

  it('does not emit view-change events for properties written before the first render', async () => {
    const seen: string[] = [];
    const el = document.createElement('lr-image-viewer') as LyraImageViewer;
    el.addEventListener('lr-fit-change', () => seen.push('fit'));
    el.addEventListener('lr-rotation-change', () => seen.push('rotation'));
    el.fit = 'width';
    el.rotation = 90;
    document.body.append(el);
    await el.updateComplete;
    el.remove();
    expect(seen).to.deep.equal([]);
  });

  it('announces how many highlights are shown once the render cap is exceeded', async () => {
    const highlights = Array.from({ length: 205 }, (_, index) => ({
      id: `h${index}`, anchor: { kind: 'region' as const, rect: { x: 1, y: 1, width: 2, height: 2 } },
    }));
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${imageSrc} .highlights=${highlights}></lr-image-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-layer"]') !== null);
    await waitUntil(
      () => [...document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}]`)].some((sink) => sink.textContent?.includes('Showing 200 of 205 highlights.')),
      'limit notice', { timeout: 2000 },
    );
  });

  it('keeps the label of a highlight on the image top edge inside the image', async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${imageSrc} style="inline-size: 320px; block-size: 240px"
      .highlights=${[{ id: 'top', label: 'Top edge', anchor: { kind: 'region', rect: { x: 10, y: 0, width: 30, height: 30 } } }]}></lr-image-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-label"]') !== null);
    await paint();
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight-label"]')!;
    const box = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight"]')!;
    expect(label.getBoundingClientRect().top >= box.getBoundingClientRect().top - 0.5).to.equal(true);
  });
});

it('eases hover and press paint on the toolbar controls', async () => {
  const el = await fixture<LyraImageViewer>(html`<lr-image-viewer data-lr-theme-scope></lr-image-viewer>`);
  for (const part of ['rotate-button', 'fit-control', 'annotate-toggle']) {
    const property = getComputedStyle(el.shadowRoot!.querySelector(`[part="${part}"]`)!).transitionProperty;
    expect(property.includes('background-color'), `${part} transition: ${property}`).to.equal(true);
  }
});

it('applies shared icon action tokens to the native toolbar control', async () => {
  const el = await fixture<HTMLElement>(html`<lr-image-viewer style="--lr-icon-button-border: 3px solid rgb(11, 22, 33); --lr-icon-button-bg: rgb(21, 31, 41); --lr-icon-button-radius: 9px"></lr-image-viewer>`);
  const style = getComputedStyle(el.shadowRoot!.querySelector('[part="rotate-button"]')!);
  expect(style.borderTopColor).to.equal('rgb(11, 22, 33)');
  expect(style.borderTopWidth).to.equal('3px');
  expect(style.backgroundColor).to.equal('rgb(21, 31, 41)');
  expect(style.borderTopLeftRadius).to.equal('9px');
});

it('keeps modified arrows and repeated Enter from acting on annotations', async () => {
  const el = await loadedViewer();
  el.highlights = [...el.highlights, { ...el.highlights[0]!, id: 'second' }];
  await el.updateComplete;
  const highlight = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight"]')!;
  const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, cancelable: true });
  highlight.dispatchEvent(arrow);
  expect(arrow.defaultPrevented).to.equal(false);
  const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!;
  const enter = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true });
  wrapper.dispatchEvent(enter);
  expect(enter.defaultPrevented).to.equal(false);
});

it('paints hovered toolbar controls from the component hover token', async () => {
  const el = await loadedViewer();
  el.style.setProperty('--lr-image-viewer-control-hover-bg', 'rgb(1, 2, 3)');
  el.style.setProperty('--lr-transition-interactive', 'none');
  const rotate = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rotate-button"]')!;
  await waitUntil(() => !rotate.disabled, 'rotate enabled');
  await resetMouse();
  try {
    await hoverUntilMatched(rotate, 'rotate hover');
    await waitUntil(() => getComputedStyle(rotate).backgroundColor === 'rgb(1, 2, 3)', 'hover token paints the control');
  } finally {
    await resetMouse();
  }
});

describe('state synchronization', () => {
  it('keeps the fit control on the current fit after a user choice and later programmatic changes', async () => {
    const el = await loadedViewer();
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="fit-control"]')!;
    select.value = 'actual';
    select.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(el.fit).to.equal('actual');
    for (const fit of ['contain', 'actual', 'width'] as const) {
      el.fit = fit;
      await el.updateComplete;
      expect(select.value, `after fit=${fit}`).to.equal(fit);
    }
  });

  it('repairs a foreign fit or rotation attribute that normalizes to the value already held', async () => {
    const el = await loadedViewer();
    el.fit = 'contain';
    await el.updateComplete;
    el.setAttribute('fit', 'bogus');
    el.setAttribute('rotation', '360');
    await el.updateComplete;
    expect([el.fit, el.getAttribute('fit'), el.rotation, el.getAttribute('rotation')]).to.deep.equal(['contain', 'contain', 0, '0']);
    const viewport = el.shadowRoot!.querySelector('[part="frame"]')!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    expect(getComputedStyle(viewport).containerType).to.equal('size');
  });

  it('settles an image that completed before its load listener could observe it', async () => {
    const src = pngOfSize(7, 5);
    const preload = new Image();
    preload.src = src;
    await preload.decode();
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const loads: { naturalWidth: number; naturalHeight: number }[] = [];
    const mount = (swallow: boolean): LyraImageViewer => {
      const el = document.createElement('lr-image-viewer') as LyraImageViewer;
      el.src = src;
      el.addEventListener('lr-load', (event) => { loads.push((event as CustomEvent<{ naturalWidth: number; naturalHeight: number }>).detail); });
      container.append(el);
      // Stands in for a server-rendered image whose terminal event fired before hydration.
      if (swallow) for (const type of ['load', 'error']) el.shadowRoot!.addEventListener(type, (event) => event.stopPropagation(), true);
      return el;
    };
    const operable = (el: LyraImageViewer): boolean => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rotate-button"]')?.disabled === false;

    const missed = mount(true);
    await waitUntil(() => missed.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')?.complete === true, 'image completes');
    missed.name = 'Photo';
    await waitUntil(() => operable(missed), 'a completed image settles without its load event');
    expect(loads).to.deep.equal([{ naturalWidth: 7, naturalHeight: 5 }]);

    // A complete cached image whose native load is still queued reports one load, not two.
    const cached = mount(false);
    await waitUntil(() => operable(cached), 'cached image settles');
    await paint();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(loads.length).to.equal(2);
  });

  it('ignores annotation pointer input on a collapsed image wrapper', async () => {
    const el = await loadedViewer();
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!;
    wrapper.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
    wrapper.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 7, isPrimary: true, button: 0, clientX: 4, clientY: 4, bubbles: true, composed: true, cancelable: true,
    }));
    wrapper.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, isPrimary: true, clientX: 9, clientY: 9, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length).to.equal(0);
  });

  it('resolves false instead of throwing for a target whose fields cannot be read', async () => {
    const el = await loadedViewer();
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const result = oneEvent(el, 'lr-anchor-result');
    let thrown = false;
    let found: Promise<boolean> | undefined;
    try { found = el.scrollToAnchor(proxy as never); } catch { thrown = true; }
    expect(thrown).to.equal(false);
    expect(await found).to.equal(false);
    expect((await result).detail.found).to.equal(false);
  });

  it('keeps focus on a remaining highlight when the focused highlight is removed', async () => {
    const el = await loadedViewer();
    const region = (id: string, x: number) => ({ id, label: id, anchor: { kind: 'region' as const, rect: { x, y: 10, width: 20, height: 20 } } });
    el.highlights = [region('a', 10), region('b', 50)];
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight"]').length === 2);
    await focusByKeyboard(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight"]')[1]!);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-highlight-id')).to.equal('b');
    el.highlights = [region('a', 10)];
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-highlight-id')).to.equal('a');
  });

  it('announces keyboard annotation progress in the shared polite region', async () => {
    const el = await loadedViewer();
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!;
    await focusByKeyboard(wrapper);
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Escape' });
    const polite = () => [...document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`)].map((node) => node.textContent);
    await waitUntil(() => polite().includes('Region cancelled.'), 'forced cancellation notice');
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => polite().includes('Region added.'), 'forced commit notice');
  });

  it('does not settle a completed image after disconnect and resets highlight-limit reporting on reconnect', async () => {
    const src = pngOfSize(6, 4);
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${src}></lr-image-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')?.complete === true);
    let loads = 0;
    let errors = 0;
    el.addEventListener('lr-load', () => { loads += 1; });
    el.addEventListener('lr-render-error', () => { errors += 1; });
    const loadedImg = el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
    (el as unknown as { loadState: { kind: string } }).loadState = { kind: 'loading' };
    (el as unknown as { settleCompletedImage(node: HTMLImageElement | null): void }).settleCompletedImage(loadedImg);
    el.remove();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([loads, errors]).to.deep.equal([0, 0]);

    // A decode()-based settlement also drops cleanly when disconnected before decode resolves.
    let rejectDecode!: () => void;
    const decodeViewer = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${src}></lr-image-viewer>`);
    let decodeErrors = 0;
    decodeViewer.addEventListener('lr-render-error', () => { decodeErrors += 1; });
    const img = decodeViewer.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
    (decodeViewer as unknown as { loadState: { kind: string } }).loadState = { kind: 'loading' };
    Object.defineProperty(img, 'complete', { configurable: true, get: () => true });
    Object.defineProperty(img, 'naturalWidth', { configurable: true, get: () => 0 });
    Object.defineProperty(img, 'decode', {
      configurable: true,
      value: () => new Promise<void>((_resolve, reject) => { rejectDecode = reject; }),
    });
    (decodeViewer as unknown as { settleCompletedImage(node: HTMLImageElement | null): void }).settleCompletedImage(img);
    decodeViewer.remove();
    rejectDecode();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(decodeErrors).to.equal(0);

    // Disconnecting resets reportedHighlightTotal so reconnecting can announce the cap again.
    const highlights = Array.from({ length: 205 }, (_, index) => ({
      id: `cap-${index}`, anchor: { kind: 'region' as const, rect: { x: 1, y: 1, width: 2, height: 2 } },
    }));
    const capped = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${imageSrc} .highlights=${highlights}></lr-image-viewer>`);
    await waitUntil(() => (capped as unknown as { reportedHighlightTotal: number }).reportedHighlightTotal === 205);
    capped.remove();
    expect((capped as unknown as { reportedHighlightTotal: number }).reportedHighlightTotal).to.equal(0);
  });

  it('reports no failure of an image whose source is replaced before it was decoded', async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${imageSrc}></lr-image-viewer>`);
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
    let failures = 0;
    el.addEventListener('lr-render-error', () => { failures += 1; });
    const rejections: (() => void)[] = [];
    Object.defineProperties(img, {
      complete: { configurable: true, get: () => true },
      naturalWidth: { configurable: true, get: () => 0 },
      decode: { configurable: true, value: () => new Promise<void>((_resolve, reject) => rejections.push(reject)) },
    });
    (el as unknown as { loadState: { kind: string } }).loadState = { kind: 'loading' };
    await el.updateComplete;
    expect(rejections.length, 'the viewer waits for the decoder').to.equal(1);
    // The failure is known before the viewer renders the new source.
    rejections[0]!();
    el.src = `${imageSrc}#next`;
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve));
    expect(failures).to.equal(0);
  });

  it('ignores highlight arrow navigation when the source highlight id is no longer rendered', async () => {
    const el = await loadedViewer();
    const region = (id: string, x: number) => ({ id, label: id, anchor: { kind: 'region' as const, rect: { x, y: 10, width: 20, height: 20 } } });
    el.highlights = [region('a', 10), region('b', 50)];
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight"]').length === 2);
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
    (el as unknown as { onHighlightKeyDown(e: KeyboardEvent, id: string): void }).onHighlightKeyDown(event, 'missing-id');
    expect(event.defaultPrevented).to.equal(false);
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });
});

describe('lr-image-viewer source, strings, layout and zoom hardening', () => {
  it('retires a pending anchor retry when the source is replaced', async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src="data:image/png;base64,AAAA"></lr-image-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'broken source settles to error');
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 10;
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
    const pending = el.scrollToAnchor({ kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } });
    await new Promise((resolve) => setTimeout(resolve, 30));
    el.src = imageSrc;
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')?.complete === true);
    expect(await pending).to.equal(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(results).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector('[data-reveal-target]') === null).to.equal(true);
  });

  it('keeps a navigation requested after the replacement source was assigned', async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src="data:image/png;base64,AAAA"></lr-image-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'broken source settles to error');
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 10;
    el.src = imageSrc;
    expect(await el.scrollToAnchor({ kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } })).to.equal(true);
  });

  it('forwards .strings overrides to the composed pan-zoom controls', async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${imageSrc} .strings=${{ zoomIn: 'Agrandir' }}></lr-image-viewer>`);
    await el.updateComplete;
    const frame = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('[part="frame"]')!;
    await frame.updateComplete;
    expect(frame.shadowRoot!.querySelector('[part="zoom-in"]')?.getAttribute('aria-label')).to.equal('Agrandir');
  });

  it('renders no template whitespace in the image chrome under an inherited pre-wrap', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"><lr-image-viewer
      src=${imageSrc} annotatable style="inline-size: 320px"
      .highlights=${[{ id: 'a', label: 'A', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 25, height: 25 } } },
        { id: 'b', anchor: { kind: 'region', rect: { x: 50, y: 50, width: 20, height: 20 } } }]}
    ></lr-image-viewer></div>`);
    const el = wrapper.querySelector<LyraImageViewer>('lr-image-viewer')!;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight"]').length === 2, 'highlights render');
    el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!.focus();
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') !== null).to.equal(true);
    const frame = el.shadowRoot!.querySelector('[part="frame"]')!;
    expect(renderedTemplateWhitespace(el.shadowRoot!, { allow: (text) => frame.shadowRoot!.contains(text) })).to.deep.equal([]);
  });

  it('clamps zoom into the active bounds on writes and when the bounds shrink', async () => {
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${imageSrc} zoom="999"></lr-image-viewer>`);
    await el.updateComplete;
    expect(el.zoom).to.equal(4);
    expect(el.getAttribute('zoom')).to.equal('4');
    el.zoom = Number.NaN;
    await el.updateComplete;
    expect(el.zoom).to.equal(1);
    expect(el.getAttribute('zoom')).to.equal('1');
    el.zoom = 3;
    await el.updateComplete;
    el.maxZoom = 2;
    await el.updateComplete;
    expect(el.zoom).to.equal(2);
    expect(el.getAttribute('zoom')).to.equal('2');
  });

  it('does not emit spurious fit or rotation change events on initial mount', async () => {
    const events: string[] = [];
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    container.addEventListener('lr-fit-change', () => events.push('fit'));
    container.addEventListener('lr-rotation-change', () => events.push('rotation'));
    render(html`<lr-image-viewer fit="width" rotation="90" src=${imageSrc}></lr-image-viewer>`, container);
    const el = container.querySelector<LyraImageViewer>('lr-image-viewer')!;
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    el.fit = 'actual';
    el.rotation = 180;
    await el.updateComplete;
    expect(events).to.deep.equal(['rotation', 'fit']);
  });

  it('keeps contain layout and restores reflection when fit attribute is removed at default contain', async () => {
    const el = await fixture<LyraImageViewer>(
      html`<lr-image-viewer fit="contain" src=${imageSrc} style="inline-size:240px;block-size:180px"></lr-image-viewer>`,
    );
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]') !== null);
    let fitEvents = 0;
    el.addEventListener('lr-fit-change', () => { fitEvents += 1; });
    el.removeAttribute('fit');
    await el.updateComplete;
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
    expect(el.fit).to.equal('contain');
    expect(el.getAttribute('fit')).to.equal('contain');
    expect(getComputedStyle(img).objectFit).to.equal('contain');
    expect(fitEvents).to.equal(0);
  });

  it('keeps highlight transparent with Highlight border under forced colors on hover and press', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const el = await loadedViewer();
      el.annotatable = false;
      await el.updateComplete;
      await paint();
      const highlight = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight"]')!;
      const restingBorder = getComputedStyle(highlight).borderTopColor;
      await hoverUntilMatched(highlight, 'highlight hovered');
      await waitUntil(() => getComputedStyle(highlight).borderTopColor !== restingBorder, 'highlight border changes on hover');
      expect(getComputedStyle(highlight).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
      const rect = highlight.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [rect.left + rect.width / 2, rect.top + rect.height / 2] });
      await sendMouse({ type: 'down' });
      await waitUntil(() => highlight.matches(':active'), 'highlight pressed');
      expect(getComputedStyle(highlight).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
