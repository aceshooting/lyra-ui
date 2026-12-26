import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { contrastRatio } from '../../../../test/color-contrast.js';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-lightbox.js';
import '../../lr-lightbox-item.js';
import type { LyraLightbox, LyraLightboxSource } from '../../lr-lightbox.js';
import type { LyraLightboxItem } from '../../lr-lightbox-item.js';
import type { LyraSourceRangeRequest } from '../../../data-sources.js';

const pixel = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"%3E%3C/svg%3E';

it('honors the last open write during a close request and accepts the next close', async () => {
  const el = await fixture<LyraLightbox>(html`<lr-lightbox open></lr-lightbox>`);
  const events: string[] = [];
  el.addEventListener('lr-close-request', () => {
    el.open = false;
    el.open = true;
  }, { once: true });
  for (const name of ['lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide']) {
    el.addEventListener(name, () => events.push(name));
  }
  await el.hide();
  expect(el.hasAttribute('open')).to.equal(true);
  expect(events).to.deep.equal(['lr-close-request']);
  await el.hide();
  expect(el.hasAttribute('open')).to.equal(false);
  expect(events.slice(1)).to.deep.equal(['lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide']);
});

it('reports no close when an lr-hide listener reopens it', async () => {
  const el = await fixture<LyraLightbox>(html`<lr-lightbox open></lr-lightbox>`);
  const closed: string[] = [];
  el.addEventListener('lr-hide', () => { void el.show(); }, { once: true });
  for (const name of ['lr-close', 'lr-after-hide']) el.addEventListener(name, () => closed.push(name));
  await el.hide();
  await el.updateComplete;
  expect([el.open, closed.length]).to.deep.equal([true, 0]);
  await el.hide();
  expect(closed).to.deep.equal(['lr-close', 'lr-after-hide']);
});

for (const mode of ['light', 'dark']) {
  it(`paints source-mode status text legibly on the backdrop in ${mode} mode`, async () => {
    const failing: LyraLightboxSource = { revision: 1, images: { count: 1, read: () => Promise.reject(new Error('unavailable')) } };
    const pending: LyraLightboxSource = { revision: 1, images: { count: 1, read: () => new Promise(() => undefined) } };
    const wrapper = await fixture<HTMLElement>(html`<div data-lr-mode=${mode}>
      <lr-lightbox id="failing" open .imageSource=${failing}></lr-lightbox>
      <lr-lightbox id="pending" open .imageSource=${pending}></lr-lightbox>
    </div>`);
    const failingEl = wrapper.querySelector<LyraLightbox>('#failing')!;
    const pendingEl = wrapper.querySelector<LyraLightbox>('#pending')!;
    await waitUntil(() => failingEl.shadowRoot!.querySelector('[part="source-error"]') !== null);
    await waitUntil(() => pendingEl.shadowRoot!.querySelector('[part="source-loading"]') !== null);
    for (const [el, part] of [[failingEl, 'source-error'], [pendingEl, 'source-loading']] as const) {
      const color = getComputedStyle(el.shadowRoot!.querySelector(`[part~="${part}"]`)!).color;
      expect(contrastRatio(color, getComputedStyle(el.shadowRoot!.querySelector('[part="backdrop"]')!).backgroundColor) >= 4.5).to.equal(true, `${part} contrast in ${mode}`);
    }
  });
}

it('ignores Alt-modified and composing arrow keys instead of navigating', async () => {
  const el = await fixture<LyraLightbox>(html`<lr-lightbox open .images=${[{ src: pixel, alt: 'a' }, { src: pixel, alt: 'b' }]}></lr-lightbox>`);
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  const fire = (init: KeyboardEventInit): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true, ...init });
    panel.dispatchEvent(event);
    return event;
  };
  const alt = fire({ altKey: true });
  const composing = fire({ isComposing: true });
  expect(alt.defaultPrevented).to.equal(false);
  expect(composing.defaultPrevented).to.equal(false);
  expect(el.index).to.equal(0);
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'close-button', 'initial modal focus');
  await sendKeys({ press: 'ArrowRight' });
  expect(el.index).to.equal(1);
});

it('emits lr-index-change after the clamped index has rendered', async () => {
  const other = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="9" height="9"%3E%3C/svg%3E';
  const el = await fixture<LyraLightbox>(html`<lr-lightbox open index="1" .images=${[{ src: pixel, alt: 'a' }, { src: other, alt: 'b' }]}></lr-lightbox>`);
  let renderedAtEvent = '';
  el.addEventListener('lr-index-change', () => {
    renderedAtEvent = el.shadowRoot!.querySelector('lr-pan-zoom')?.src ?? '';
  });
  const changed = new Promise<void>((resolve) => el.addEventListener('lr-index-change', () => resolve(), { once: true }));
  el.images = [{ src: pixel, alt: 'a' }];
  await changed;
  expect(el.index).to.equal(0);
  expect(renderedAtEvent).to.equal(pixel);
});

it('paints hovered and pressed controls from their public tokens', async () => {
  const el = await fixture<LyraLightbox>(html`<lr-lightbox open style="--lr-transition-interactive: none; --lr-lightbox-control-hover-bg: rgb(1, 2, 3); --lr-lightbox-control-hover-color: rgb(4, 5, 6); --lr-lightbox-control-active-bg: rgb(7, 8, 9); --lr-lightbox-control-active-color: rgb(10, 11, 12)" .images=${[{ src: pixel, alt: 'a' }]}></lr-lightbox>`);
  const close = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
  await resetMouse();
  try {
    await hoverUntilMatched(close, 'close button hover');
    expect(getComputedStyle(close).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(close).color).to.equal('rgb(4, 5, 6)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => close.matches(':active'), 'pressed state');
    expect(getComputedStyle(close).backgroundColor).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(close).color).to.equal('rgb(10, 11, 12)');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('reports the rendered image after navigation and discards superseded requests', async () => {
  const el = await fixture<LyraLightbox>(html`<lr-lightbox open .images=${['a', 'b', 'c'].map(alt => ({ src: pixel, alt }))}></lr-lightbox>`);
  const changes: string[] = [];
  el.addEventListener('lr-index-change', event => {
    changes.push(`${event.detail.index}/${el.shadowRoot!.querySelector('lr-pan-zoom')?.alt}`);
  });
  el.next();
  el.next();
  await el.updateComplete;
  expect(changes).to.deep.equal(['2/c']);
  el.previous();
  el.index = 0;
  await el.updateComplete;
  expect(changes).to.deep.equal(['2/c']);
});

it('keeps the icon controls at the icon-button square under a tall inherited line-height at 200% root size', async () => {
  const root = document.documentElement;
  const previous = root.style.fontSize;
  root.style.fontSize = '200%';
  try {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="line-height: 1.6">
      <lr-lightbox open style="--lr-icon-button-size: 44px"><span slot="close-icon">×</span><img src=${pixel} alt="One"><img src=${pixel} alt="Two"></lr-lightbox>
    </div>`);
    const el = wrapper.querySelector<LyraLightbox>('lr-lightbox')!;
    await el.updateComplete;
    const close = el.shadowRoot!.querySelector('[part="close-button"]')!.getBoundingClientRect();
    expect([close.width, close.height]).to.deep.equal([44, 44]);
  } finally {
    root.style.fontSize = previous;
  }
});

const tint = (color: string): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${color}"/></svg>`)}`;

async function itemGallery(): Promise<LyraLightbox> {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-lightbox label="Trip">
      ${['red', 'green', 'blue'].map((color) => html`<lr-lightbox-item src=${tint(color)} alt=${color}
        ><img src=${tint(color)} alt=${color} /></lr-lightbox-item>`)}
    </lr-lightbox>
  </div>`);
  const el = wrapper.querySelector<LyraLightbox>('lr-lightbox')!;
  await el.updateComplete;
  return el;
}

function touch(target: Element, type: string, x: number, id = 7): void {
  target.dispatchEvent(new PointerEvent(type, {
    pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: 0, bubbles: true, composed: true,
  }));
}

describe('lr-lightbox navigation and gesture remediation', () => {
  const stageOf = (el: LyraLightbox): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="stage"]')!;
  const slideOf = (el: LyraLightbox): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="slide"]')!;

  it('animates next() and a loop wrap as the next slide, entering from the start side under RTL', async () => {
    const el = await itemGallery();
    el.dir = 'rtl';
    el.loop = true;
    await el.show();
    try {
      const latest = (): string => {
        const motion = slideOf(el).getAnimations().filter((animation) => animation.id.startsWith('lightbox.slide.'));
        const animation = motion[motion.length - 1];
        return animation ? `${animation.id} ${String((animation.effect as KeyframeEffect).getKeyframes()[0]!['transform'])}` : '';
      };
      el.next();
      await el.updateComplete;
      expect(latest()).to.match(/^lightbox\.slide\.next translateX\(calc\(-1 \*/);
      el.previous();
      await el.updateComplete;
      expect(latest()).to.match(/^lightbox\.slide\.previous translateX\(calc\(1 \*/);
      el.goTo(2);
      await el.updateComplete;
      el.next();
      await el.updateComplete;
      expect(el.index).to.equal(0);
      expect(latest()).to.match(/^lightbox\.slide\.next /);
    } finally {
      await el.close();
    }
  });

  it('captures a swipe once it drags and settles it when the stage loses capture', async () => {
    const el = await itemGallery();
    await el.show();
    const stage = stageOf(el);
    const captured: number[] = [];
    const stub = stage as unknown as Record<string, unknown>;
    Object.assign(stub, {
      setPointerCapture: (id: number) => { captured.push(id); },
      hasPointerCapture: () => true,
      releasePointerCapture: () => undefined,
    });
    try {
      touch(stage, 'pointerdown', 300);
      expect(captured).to.deep.equal([]);
      touch(stage, 'pointermove', 250);
      expect(captured).to.deep.equal([7]);
      const slide = slideOf(el);
      slide.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 7, bubbles: true, composed: true }));
      expect(slide.hasAttribute('data-dragging'), 'a descendant losing implicit capture keeps the drag').to.equal(true);
      stage.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 7, bubbles: true, composed: true }));
      expect(slide.hasAttribute('data-dragging')).to.equal(false);
      touch(stage, 'pointerup', 150);
      await el.updateComplete;
      expect(el.index).to.equal(0);
    } finally {
      for (const key of ['setPointerCapture', 'hasPointerCapture', 'releasePointerCapture']) delete stub[key];
      await el.close();
    }
  });

  it('drops an active zoom when zooming is turned off so swiping works again', async () => {
    const el = await itemGallery();
    await el.show();
    try {
      el.zoomIn();
      await waitUntil(() => el.matches(':state(zoomed)'), 'zoomed in');
      el.withoutZoom = true;
      await waitUntil(() => !el.matches(':state(zoomed)'), 'turning zoom off clears the zoomed state');
      expect((el.shadowRoot!.querySelector('lr-pan-zoom') as unknown as { zoom: number }).zoom).to.equal(1);
      touch(stageOf(el), 'pointerdown', 200);
      touch(stageOf(el), 'pointerup', 100);
      await el.updateComplete;
      expect(el.index).to.equal(1);
    } finally {
      await el.close();
    }
  });

  it('moves the active mark with the shown item, also across a same-place reparent', async () => {
    const el = await itemGallery();
    el.index = 1;
    await el.show();
    const [first, second] = el.items as LyraLightboxItem[];
    try {
      second!.parentNode!.insertBefore(second!, second!.nextSibling);
      expect(second!.hasAttribute('data-active'), 'reparented in place stays active').to.equal(true);
      expect(second!.matches(':state(active)')).to.equal(true);
      second!.removeAttribute('src');
      await waitUntil(() => !second!.hasAttribute('data-active'), 'an item that leaves the gallery is no longer active');
      expect(second!.matches(':state(active)')).to.equal(false);
      expect(el.currentItem?.alt).to.equal('blue');
      expect(el.currentItem!.hasAttribute('data-active')).to.equal(true);
      expect(first!.hasAttribute('data-active')).to.equal(false);
    } finally {
      await el.close();
    }
  });

  it('ignores mutations inside a shown custom slide instead of rescanning its items', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.innerHTML = `<lr-lightbox label="Custom">
      <lr-lightbox-item thumbnail="${tint('red')}" alt="Live"><template><ul class="live"></ul></template></lr-lightbox-item>
      <lr-lightbox-item src="${tint('blue')}" alt="Blue"></lr-lightbox-item>
    </lr-lightbox>`;
    const el = wrapper.querySelector<LyraLightbox>('lr-lightbox')!;
    await el.updateComplete;
    await el.show();
    const live = el.querySelector(':scope > [data-lightbox-slide] .live')!;
    let scans = 0;
    const original = el.querySelectorAll.bind(el);
    const host = el as unknown as Record<string, unknown>;
    host['querySelectorAll'] = (selectors: string) => {
      if (selectors === 'lr-lightbox-item') scans++;
      return original(selectors);
    };
    try {
      for (let i = 0; i < 3; i++) {
        live.append(document.createElement('li'));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      expect(scans).to.equal(0);
      el.append(document.createElement('lr-lightbox-item'));
      await waitUntil(() => scans > 0, 'a real item change still rescans');
    } finally {
      delete host['querySelectorAll'];
      await el.close();
    }
  });
});

describe('lr-lightbox strip, fit and forced colors', () => {
  it('keeps the first thumbnail reachable when the strip overflows, in LTR and RTL', async () => {
    const many = Array.from({ length: 30 }, (_, index) => ({ src: pixel, alt: `Image ${index}` }));
    for (const dir of ['ltr', 'rtl']) {
      const el = await fixture<LyraLightbox>(html`<lr-lightbox dir=${dir} with-thumbnails open .images=${many}></lr-lightbox>`);
      const strip = el.shadowRoot!.querySelector<HTMLElement>('[part~="thumbnails"]')!;
      const first = strip.firstElementChild!.getBoundingClientRect();
      const box = strip.getBoundingClientRect();
      expect(strip.scrollWidth > strip.clientWidth, `${dir} strip overflows`).to.equal(true);
      if (dir === 'ltr') expect(first.left >= box.left - 0.5, 'first thumbnail starts inside the strip').to.equal(true);
      else expect(first.right <= box.right + 0.5, 'first thumbnail starts inside the RTL strip').to.equal(true);
      el.open = false;
    }
    const few = await fixture<LyraLightbox>(html`<lr-lightbox with-thumbnails open .images=${many.slice(0, 3)}></lr-lightbox>`);
    const strip = few.shadowRoot!.querySelector<HTMLElement>('[part~="thumbnails"]')!;
    const box = strip.getBoundingClientRect();
    const start = strip.firstElementChild!.getBoundingClientRect().left - box.left;
    const end = box.right - strip.lastElementChild!.getBoundingClientRect().right;
    expect(Math.abs(start - end) <= 1, 'a short strip stays centered').to.equal(true);
    few.open = false;
  });

  it('stops reading strip descriptors once the thumbnail strip is turned off', async () => {
    let strip: AbortSignal | undefined;
    const source: LyraLightboxSource = {
      revision: 1,
      images: {
        count: 40,
        read: (request: LyraSourceRangeRequest) => request.limit === 1
          ? Promise.resolve([{ key: String(request.offset), order: request.offset, value: { src: pixel, alt: 'Current' } }])
          : new Promise<never>(() => { strip = request.signal; }),
      },
    };
    const el = await fixture<LyraLightbox>(html`<lr-lightbox with-thumbnails .imageSource=${source}></lr-lightbox>`);
    await el.show();
    try {
      await waitUntil(() => strip !== undefined, 'strip read started');
      el.withThumbnails = false;
      await el.updateComplete;
      expect(strip!.aborted).to.equal(true);
    } finally {
      await el.close();
    }
  });

  it('repairs an invalid fit attribute to the value it normalizes to', async () => {
    const el = await fixture<LyraLightbox>(html`<lr-lightbox fit="bogus"></lr-lightbox>`);
    expect(el.fit).to.equal('actual');
    expect(el.getAttribute('fit')).to.equal('actual');
    el.setAttribute('fit', 'contain');
    await el.updateComplete;
    expect(el.fit).to.equal('contain');
    el.fit = 'nope' as never;
    await el.updateComplete;
    expect(el.getAttribute('fit')).to.equal('actual');
  });

  it('keeps the controls and the current thumbnail distinct under forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const el = await fixture<LyraLightbox>(html`<lr-lightbox with-thumbnails open
        .images=${[{ src: pixel, alt: 'a' }, { src: pixel, alt: 'b' }]}></lr-lightbox>`);
      const root = el.shadowRoot!;
      for (const part of ['close-button', 'next-button']) {
        expect(getComputedStyle(root.querySelector(`[part~="${part}"]`)!).borderTopStyle, part).to.not.equal('none');
      }
      const [current, other] = [...root.querySelectorAll('[part~="thumbnail"]')];
      expect(getComputedStyle(current!).outlineStyle).to.not.equal(getComputedStyle(other!).outlineStyle);
      el.open = false;
    } finally {
      await setForcedColors('none');
    }
  });

  it('blurs an item trigger, ignores Shift+Enter/Space on source-less triggers and repairs invalid type attributes', async () => {
    const item = await fixture<LyraLightboxItem>(html`<lr-lightbox-item thumbnail=${tint('red')}></lr-lightbox-item>`);
    const trigger = item.shadowRoot!.querySelector<HTMLAnchorElement>('[part="trigger"]')!;
    item.focus();
    expect(item.shadowRoot!.activeElement === trigger).to.equal(true);
    item.blur();
    expect(item.shadowRoot!.activeElement === null).to.equal(true);

    let clicks = 0;
    item.addEventListener('click', () => { clicks += 1; });
    for (const key of ['Enter', ' ']) {
      const event = new KeyboardEvent('keydown', { key, shiftKey: true, bubbles: true, composed: true, cancelable: true });
      trigger.dispatchEvent(event);
      expect(event.defaultPrevented, `Shift+${key} is ignored`).to.equal(false);
    }
    expect(clicks).to.equal(0);

    item.setAttribute('type', 'bogus');
    await item.updateComplete;
    expect(item.type).to.equal('image');
    expect(item.getAttribute('type')).to.equal('image');
  });

  it('resets zoom on close and synchronously clears open, zoomed and active states before lr-after-hide on unmount', async () => {
    const el = await itemGallery();
    await el.show();
    el.zoomIn();
    await waitUntil(() => el.matches(':state(zoomed)'), 'zoomed before close');
    await el.close();
    await el.updateComplete;
    expect(el.matches(':state(zoomed)'), 'closing clears zoomed state').to.equal(false);
    expect((el.shadowRoot!.querySelector('lr-pan-zoom') as unknown as { zoom: number }).zoom).to.equal(1);

    await el.show();
    el.zoomIn();
    await waitUntil(() => el.matches(':state(zoomed)'), 'zoomed before unmount');
    const active = el.items[0]!;
    expect(active.hasAttribute('data-active')).to.equal(true);
    expect(active.matches(':state(active)')).to.equal(true);

    let snapshotAtAfterHide: { openState: boolean; zoomedState: boolean; itemAttr: boolean; itemState: boolean } | undefined;
    const hidden = new Promise<void>((resolve) => {
      el.addEventListener('lr-after-hide', () => {
        snapshotAtAfterHide = {
          openState: el.matches(':state(open)'),
          zoomedState: el.matches(':state(zoomed)'),
          itemAttr: active.hasAttribute('data-active'),
          itemState: active.matches(':state(active)'),
        };
        resolve();
      }, { once: true });
    });
    el.remove();
    await hidden;
    expect(snapshotAtAfterHide).to.deep.equal({
      openState: false,
      zoomedState: false,
      itemAttr: false,
      itemState: false,
    });
  });
});

it('keeps slotted control icons decorative and out of the tab order', async () => {
  const icons = ['close-icon', 'previous-icon', 'next-icon'];
  const el = await fixture<LyraLightbox>(html`<lr-lightbox open loop .images=${[{ src: pixel, alt: 'One' }, { src: pixel, alt: 'Two' }]}>
    ${icons.map(name => html`<span slot=${name} tabindex="0">${name}</span>`)}</lr-lightbox>`);
  await waitUntil(() => icons.every(name => el.shadowRoot!.querySelector(`slot[name="${name}"]`) !== null), 'every control renders');
  const wrappers = icons.map(name => el.shadowRoot!.querySelector(`slot[name="${name}"]`)?.parentElement);
  expect(wrappers.map(node => [node?.getAttribute('aria-hidden'), node?.hasAttribute('inert')]))
    .to.deep.equal(icons.map(() => ['true', true]));
  expect(['previous-glyph', 'next-glyph'].every(name => el.shadowRoot!.querySelector(`[part="${name}"]`) !== null)).to.equal(true);
  await expect(el).to.be.accessible();
});

it('leaves the play glyph unmirrored under right-to-left text', async () => {
  const el = await fixture<LyraLightboxItem>(html`<lr-lightbox-item dir="rtl" type="video" src="data:,"></lr-lightbox-item>`);
  for (const node of el.shadowRoot!.querySelectorAll('[part="play-glyph"], [part="play-glyph"] svg')) {
    expect(getComputedStyle(node).transform).to.equal('none');
  }
});
