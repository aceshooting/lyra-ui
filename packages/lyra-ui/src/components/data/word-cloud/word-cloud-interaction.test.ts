import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-word-cloud.js';
import type { LyraWordCloud } from '../../lr-word-cloud.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { keydown, mountWordCloud, svgEl, WORDS } from '../../../../test/word-cloud-fixtures.js';

function sinkElement(doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
}

expectLocaleFallback('de-DE', ['wordCloud', 'wordCloudWordLimit']);

function clientPoint(el: LyraWordCloud, x: number, y: number): { clientX: number; clientY: number } {
  const matrix = svgEl(el).getScreenCTM();
  if (!matrix) throw new Error('Missing SVG screen transform');
  const point = new DOMPoint(x, y).matrixTransform(matrix);
  return { clientX: point.x, clientY: point.y };
}

function wordClientPoint(el: LyraWordCloud, text: string): { clientX: number; clientY: number } {
  const word = Array.from(el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="word"]')).find(
    (candidate) => candidate.textContent === text,
  );
  if (!word) throw new Error(`Missing rendered word: ${text}`);
  return clientPoint(el, Number(word.getAttribute('x')), Number(word.getAttribute('y')));
}

function clickWord(el: LyraWordCloud, text: string): void {
  const point = wordClientPoint(el, text);
  svgEl(el).dispatchEvent(new MouseEvent('click', { ...point, bubbles: true, composed: true }));
}

function pointerDownWord(el: LyraWordCloud, text: string): void {
  const point = wordClientPoint(el, text);
  svgEl(el).dispatchEvent(
    new PointerEvent('pointerdown', { ...point, pointerId: 1, bubbles: true, composed: true, buttons: 1 }),
  );
}

it('shows a tokenized hover outline on the interactive SVG surface', async () => {
  const el = await mountWordCloud();
  const svg = svgEl(el);
  try {
    await hoverUntilMatched(svg, 'the word-cloud SVG never entered its hover state');
    const computed = getComputedStyle(svg);
    expect(computed.outlineStyle).to.equal('solid');
    expect(computed.outlineWidth).to.not.equal('0px');
    // Drawn inside the SVG box: the horizontally scrolling base would clip an outer outline.
    expect(parseFloat(computed.outlineOffset) + parseFloat(computed.outlineWidth)).to.be.at.most(0);
  } finally {
    await resetMouse();
  }
});

it("fires lr-word-activate with the word's text/weight/group on click", async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${[{ text: 'clickme', weight: 5, group: 'g1' }]}></lr-word-cloud>`
  );
  await el.updateComplete;
  const eventPromise = oneEvent(el, 'lr-word-activate');
  clickWord(el, 'clickme');
  const event = await eventPromise;

  expect((event as CustomEvent).detail).to.deep.equal({ text: 'clickme', weight: 5, group: 'g1' });
});

it('uses one normalized nonnegative weight for layout, activation and announcements', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${[{ text: 'negative', weight: -5 }]}></lr-word-cloud>`
  );
  await el.updateComplete;
  expect(el.words[0]!.weight).to.equal(0);

  const eventPromise = oneEvent(el, 'lr-word-activate');
  clickWord(el, 'negative');
  const event = await eventPromise;

  expect((event as CustomEvent).detail.weight).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent).to.equal('negative, 0');
});

it('moves roving focus with arrow keys, wraps at neither end, and Home/End jump to the ends', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;

  // First arrow press just lands on the first word in declaration order.
  keydown(el, 'ArrowRight');
  await el.updateComplete;
  let ring = el.shadowRoot!.querySelector('[part="focus-ring"]');
  expect(ring != null).to.equal(true);

  keydown(el, 'End');
  await el.updateComplete;
  const eventPromise = oneEvent(el, 'lr-word-activate');
  keydown(el, 'Enter');
  const event = await eventPromise;
  expect((event as CustomEvent).detail.text).to.equal('gamma'); // last in declaration order

  keydown(el, 'Home');
  await el.updateComplete;
  const eventPromise2 = oneEvent(el, 'lr-word-activate');
  keydown(el, ' ');
  const event2 = await eventPromise2;
  expect((event2 as CustomEvent).detail.text).to.equal('alpha'); // first in declaration order
});

it('routes word-focus feedback through a light-DOM sink and repeats identical edge announcements', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${[{ text: 'alpha', weight: 10 }]}></lr-word-cloud>`
  );
  const mirror = el.shadowRoot!.querySelector('[part="live-region"]') as HTMLElement;
  expect(sinkTexts(), 'the initial layout must stay silent').to.deep.equal([]);
  expect(mirror.getAttribute('aria-hidden')).to.equal('true');
  expect(mirror.getAttribute('role')).to.equal(null);
  expect(mirror.getAttribute('aria-live')).to.equal(null);

  keydown(el, 'ArrowRight');
  keydown(el, 'ArrowRight');
  await el.updateComplete;
  expect(sinkTexts()).to.deep.equal(['alpha, 10', 'alpha, 10']);

  el.remove();
  expect(sinkElement() === null).to.be.true;
});

it('re-targets word-focus announcements after cross-document adoption', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${[{ text: 'alpha', weight: 10 }]}></lr-word-cloud>`
  );
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  try {
    frameDocument.body.append(el);
    keydown(el, 'ArrowRight');
    await el.updateComplete;
    expect(sinkElement() === null, 'the original document must release the adopted cloud').to.be.true;
    expect(sinkTexts('polite', frameDocument)).to.deep.equal(['alpha, 10']);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('swaps which arrow key advances/retreats roving focus under dir="rtl"', async () => {
  // Mirrors lr-tree's identical dir="rtl" arrow-key swap test -- word-cloud
  // is one of the components named in AGENTS.md's RTL roving-focus history.
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud dir="rtl" .words=${WORDS}></lr-word-cloud>`);
  await el.updateComplete;

  // First arrow press (either key) just lands on the first word, same as LTR.
  keydown(el, 'ArrowLeft');
  await el.updateComplete;
  const eventPromise1 = oneEvent(el, 'lr-word-activate');
  keydown(el, 'Enter');
  expect((await eventPromise1).detail.text).to.equal('alpha');

  // Under RTL, ArrowLeft is the mirrored "forward" key -- advances to the next word.
  keydown(el, 'ArrowLeft');
  await el.updateComplete;
  const eventPromise2 = oneEvent(el, 'lr-word-activate');
  keydown(el, 'Enter');
  expect((await eventPromise2).detail.text).to.equal('beta');

  // ArrowRight is the mirrored "backward" key under RTL -- retreats to the previous word.
  keydown(el, 'ArrowRight');
  await el.updateComplete;
  const eventPromise3 = oneEvent(el, 'lr-word-activate');
  keydown(el, 'Enter');
  expect((await eventPromise3).detail.text).to.equal('alpha');
});

it('announces the first word on keyboard focus and supports immediate activation', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  expect(sinkTexts()).to.deep.equal([]);

  await focusByKeyboard(svgEl(el) as unknown as HTMLElement);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="focus-ring"]') !== null).to.equal(true);
  expect(sinkTexts()).to.deep.equal(['alpha, 10']);

  const eventPromise = oneEvent(el, 'lr-word-activate');
  keydown(el, 'Enter');
  expect((await eventPromise).detail.text).to.equal('alpha');
});

it('ignores synthetic Enter dispatched while its SVG does not own focus', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  let fired = false;
  el.addEventListener('lr-word-activate', () => (fired = true), { once: true });
  keydown(el, 'Enter');
  expect(fired).to.be.false;
});

it('fresh End focuses the last word before Enter activates it', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;

  keydown(el, 'End');
  await el.updateComplete;
  const eventPromise = oneEvent(el, 'lr-word-activate');
  keydown(el, 'Enter');
  expect((await eventPromise).detail.text).to.equal('gamma');
});

it('activating the nearest word through the SVG surface sets the keyboard cursor', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  clickWord(el, 'beta');
  await el.updateComplete;

  const eventPromise = oneEvent(el, 'lr-word-activate');
  keydown(el, 'Enter');
  const event = await eventPromise;
  expect((event as CustomEvent).detail.text).to.equal('beta');
});

it('uses one adequately sized SVG hit surface instead of tiny per-word pointer targets', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`
  );
  await el.updateComplete;

  const surface = svgEl(el);
  const rect = surface.getBoundingClientRect();
  expect(rect.width).to.be.at.least(24);
  expect(rect.height).to.be.at.least(24);
  for (const word of el.shadowRoot!.querySelectorAll('[part="word"]')) {
    expect(getComputedStyle(word).pointerEvents).to.equal('none');
  }

  const eventPromise = oneEvent(el, 'lr-word-activate');
  clickWord(el, 'gamma');
  expect((await eventPromise).detail.text).to.equal('gamma');
});

it('paints a computed SVG-native pressed cue for the pointer-down frame', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`
  );
  await el.updateComplete;
  svgEl(el).focus();
  await el.updateComplete;
  const normalRing = el.shadowRoot!.querySelector('[part="focus-ring"]') as SVGRectElement;
  const normalDash = getComputedStyle(normalRing).strokeDasharray;

  pointerDownWord(el, 'beta');
  await el.updateComplete;
  const pressedRing = el.shadowRoot!.querySelector('[part="focus-ring"]') as SVGRectElement;
  expect(pressedRing.hasAttribute('data-pressed')).to.be.true;
  expect(getComputedStyle(pressedRing).strokeDasharray).to.not.equal(normalDash);

  svgEl(el).dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true, composed: true }));
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="focus-ring"]') as SVGRectElement).hasAttribute('data-pressed')).to.be
    .false;
});

it('resets the roving-focus cursor when words changes', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  keydown(el, 'ArrowRight');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="focus-ring"]')).to.exist;

  el.words = [{ text: 'fresh', weight: 1 }];
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="focus-ring"]')) == null).to.be.true;
});

it('preserves the focused word and its announcement across an explicit theme relayout', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  clickWord(el, 'beta');
  await el.updateComplete;
  const announcement = el.shadowRoot!.querySelector('[part="live-region"]')!.textContent;

  el.style.setProperty('--lr-font', 'monospace');
  el.refreshTheme();
  await el.updateComplete;

  const eventPromise = oneEvent(el, 'lr-word-activate');
  keydown(el, 'Enter');
  expect((await eventPromise).detail.text).to.equal('beta');
  expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent).to.equal(announcement);
});

it('localizes the whole focused-word announcement and formats its weight with the effective locale', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud
    locale="de-DE"
    .strings=${{ wordCloudWordAnnouncement: '{weight} :: {text}' }}
    .words=${[{ text: 'alpha', weight: 1234.5 }]}
  ></lr-word-cloud>`);
  await el.updateComplete;

  keydown(el, 'ArrowRight');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent).to.equal('1.234,5 :: alpha');
});

it('falls back to bounding-rect hit testing when the SVG has no screen transform', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`
  );
  await el.updateComplete;
  const svg = svgEl(el);
  const original = svg.getScreenCTM;
  svg.getScreenCTM = () => null;
  try {
    const rect = svg.getBoundingClientRect();
    const eventPromise = oneEvent(el, 'lr-word-activate');
    svg.dispatchEvent(
      new MouseEvent('click', {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        bubbles: true,
        composed: true,
      })
    );
    const event = await eventPromise;
    expect(WORDS.map((w) => w.text)).to.include((event as CustomEvent).detail.text);
  } finally {
    svg.getScreenCTM = original;
  }
});

it('ignores pointerdown/click when both the screen transform and the fallback bounding rect are unusable', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`
  );
  await el.updateComplete;
  const svg = svgEl(el);
  const originalCtm = svg.getScreenCTM;
  const originalRect = svg.getBoundingClientRect;
  svg.getScreenCTM = () => null;
  svg.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  try {
    let fired = false;
    el.addEventListener('lr-word-activate', () => (fired = true), { once: true });
    svg.dispatchEvent(
      new PointerEvent('pointerdown', {
        clientX: 10,
        clientY: 10,
        pointerId: 1,
        bubbles: true,
        composed: true,
        buttons: 1,
      })
    );
    svg.dispatchEvent(new MouseEvent('click', { clientX: 10, clientY: 10, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(fired).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="focus-ring"]') == null).to.be.true;
  } finally {
    svg.getScreenCTM = originalCtm;
    svg.getBoundingClientRect = originalRect;
  }
});

it('marks and underlines only the pointer-hovered word, clearing both on pointerleave', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`
  );
  await el.updateComplete;
  const underlined = () => Array.from(el.shadowRoot!.querySelectorAll('[part="word"]'))
    .filter(word => getComputedStyle(word).textDecorationLine.includes('underline'))
    .map(word => word.textContent);
  expect(underlined()).to.deep.equal([]);
  const point = wordClientPoint(el, 'beta');
  svgEl(el).dispatchEvent(
    new PointerEvent('pointermove', { ...point, pointerId: 1, bubbles: true, composed: true })
  );
  await el.updateComplete;
  const betaNode = Array.from(el.shadowRoot!.querySelectorAll('[part="word"]')).find(
    (n) => n.textContent === 'beta'
  )!;
  expect(betaNode.hasAttribute('data-hovered')).to.be.true;
  expect(underlined()).to.deep.equal(['beta']);

  svgEl(el).dispatchEvent(new PointerEvent('pointerleave', { pointerId: 1, bubbles: true, composed: true }));
  await el.updateComplete;
  expect(betaNode.hasAttribute('data-hovered')).to.be.false;
  expect(underlined()).to.deep.equal([]);
});

it('clears pointer hover when a relayout replaces the words under a stationary pointer', async () => {
  const el = await fixture<LyraWordCloud>(html`
    <lr-word-cloud
      style="inline-size: 320px; block-size: 192px"
      .words=${WORDS}
    ></lr-word-cloud>
  `);
  const point = wordClientPoint(el, 'beta');
  svgEl(el).dispatchEvent(
    new PointerEvent('pointermove', { ...point, pointerId: 1, bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="word"][data-hovered]')?.textContent).to.equal('beta');

  el.words = [
    { text: 'replacement-zero', weight: 10 },
    { text: 'replacement-one', weight: 5 },
  ];
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="word"][data-hovered]') == null,
    'the replacement at the same original index must not inherit stale hover',
  ).to.be.true;
});

it('ignores a non-navigation key without moving the keyboard cursor', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  const event = new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true });
  svgEl(el).dispatchEvent(event);
  await el.updateComplete;

  expect(event.defaultPrevented).to.be.false;
  expect(el.shadowRoot!.querySelectorAll('[part="focus-ring"]')).to.have.length(0);
});

it('clears the pressed cue on pointercancel', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`
  );
  await el.updateComplete;
  pointerDownWord(el, 'beta');
  await el.updateComplete;
  let ring = el.shadowRoot!.querySelector('[part="focus-ring"]') as SVGRectElement;
  expect(ring.hasAttribute('data-pressed')).to.be.true;

  svgEl(el).dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true, composed: true }));
  await el.updateComplete;
  ring = el.shadowRoot!.querySelector('[part="focus-ring"]') as SVGRectElement;
  expect(ring.hasAttribute('data-pressed')).to.be.false;
});

it('resets transient interaction state (focus/hover/press/live text) on disconnect', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`
  );
  await el.updateComplete;
  keydown(el, 'ArrowRight');
  pointerDownWord(el, 'beta');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="focus-ring"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent).to.not.equal('');

  const parent = el.parentNode!;
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="focus-ring"]')) == null).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent).to.equal('');
});

it('draws a focus ring with rotated geometry for a keyboard-focused mixed word', async () => {
  const originalRandom = Math.random;
  try {
    Math.random = () => 0;
    const el = await fixture<LyraWordCloud>(html`
      <lr-word-cloud
        word-rotation="mixed"
        .words=${[{ text: 'rotated-wide-word', weight: 1 }]}
      ></lr-word-cloud>
    `);
    await el.updateComplete;
    svgEl(el).focus();
    await el.updateComplete;

    const word = el.shadowRoot!.querySelector('[part="word"]')!;
    const ring = el.shadowRoot!.querySelector('[part="focus-ring"]')!;
    expect(word.getAttribute('transform')).to.contain('rotate(-90');
    expect(Number(ring.getAttribute('height'))).to.be.greaterThan(Number(ring.getAttribute('width')));
  } finally {
    Math.random = originalRandom;
  }
});

describe('lr-word-cloud pointer hit-testing', () => {
  const LONG = 'extraordinarily-long-heavy-word';
  const words = [
    { text: LONG, weight: 100 },
    ...Array.from({ length: 12 }, (_, index) => ({ text: `w${index}`, weight: 40 - index * 3 })),
  ];

  for (const rotated of [false, true]) {
    it(`resolves the end of a long ${rotated ? 'rotated ' : ''}word to that word, not to a nearer neighbour centre`, async () => {
      const originalRandom = Math.random;
      Math.random = () => (rotated ? 0 : 0.99);
      try {
        const el = await fixture<LyraWordCloud>(html`
          <lr-word-cloud
            word-rotation="mixed"
            style="inline-size: 640px; block-size: 360px"
            .words=${words}
          ></lr-word-cloud>
        `);
        const centres = Array.from(el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="word"]'), (node) => ({
          text: node.textContent,
          x: Number(node.getAttribute('x')),
          y: Number(node.getAttribute('y')),
          length: node.getBBox().width,
        }));
        const long = centres.find((word) => word.text === LONG)!;
        const probe = {
          x: long.x + (rotated ? 0 : 0.35 * long.length),
          y: long.y + (rotated ? 0.35 * long.length : 0),
        };
        const distance = (word: { x: number; y: number }): number => Math.hypot(probe.x - word.x, probe.y - word.y);
        expect(
          centres.some((word) => word !== long && distance(word) < distance(long)),
          'a neighbour centre must be nearer than the long word centre',
        ).to.equal(true);

        const activated: string[] = [];
        el.addEventListener('lr-word-activate', (event) => activated.push(event.detail.text));
        const point = clientPoint(el, probe.x, probe.y);
        svgEl(el).dispatchEvent(new MouseEvent('click', { ...point, bubbles: true, composed: true }));
        svgEl(el).dispatchEvent(new PointerEvent('pointermove', { ...point, pointerId: 1, bubbles: true, composed: true }));
        await el.updateComplete;
        expect(activated).to.deep.equal([LONG]);
        expect(el.shadowRoot!.querySelector('[part="word"][data-hovered]')?.textContent).to.equal(LONG);
      } finally {
        Math.random = originalRandom;
      }
    });
  }
});

it('reads no styles and parses no colors when only the hovered word changes', async () => {
  const words = Array.from({ length: 30 }, (_, index) => ({
    text: `w${index}`,
    weight: index + 1,
    ...(index % 2 ? { color: 'rgb(1, 2, 3)' } : { group: `g${index % 3}` }),
  }));
  for (const { palette, legend } of [
    { palette: undefined, legend: [] },
    { palette: ['rgb(7, 8, 9)'], legend: [{ label: 'Key', color: 'rgb(4, 5, 6)' }] },
  ]) {
    const el = await fixture<LyraWordCloud>(html`
      <lr-word-cloud
        with-legend
        style="inline-size: 640px; block-size: 360px"
        .palette=${palette}
        .legend=${legend}
        .words=${words}
      ></lr-word-cloud>
    `);
    const css = CSS as { supports: typeof CSS.supports };
    const getComputedStyle = window.getComputedStyle;
    const supports = css.supports;
    const calls = { styleReads: 0, colorParses: 0 };
    window.getComputedStyle = ((...args: Parameters<typeof getComputedStyle>) => {
      calls.styleReads++;
      return getComputedStyle(...args);
    }) as typeof window.getComputedStyle;
    css.supports = ((...args: Parameters<typeof supports>) => {
      calls.colorParses++;
      return Reflect.apply(supports, CSS, args) as boolean;
    }) as typeof supports;
    try {
      for (const text of ['w3', 'w8', 'w14']) {
        svgEl(el).dispatchEvent(
          new PointerEvent('pointermove', { ...wordClientPoint(el, text), pointerId: 1, bubbles: true, composed: true }),
        );
        await el.updateComplete;
      }
    } finally {
      window.getComputedStyle = getComputedStyle;
      css.supports = supports;
    }
    expect(calls).to.deep.equal({ styleReads: 0, colorParses: 0 });
  }
});

describe('lr-word-cloud cleared by a synchronous relayout', () => {
  it('ignores pointer and keyboard input that arrives before the empty state renders', async () => {
    const el = await mountWordCloud();
    const svg = svgEl(el);
    const fired: string[] = [];
    el.addEventListener('lr-word-activate', () => fired.push('activate'));
    el.words = [];
    // The public synchronous refresh lays the cloud out again right now, while the words that were
    // drawn stay on screen until the update it requests renders the empty state.
    el.refreshTheme();
    svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 10, clientY: 10 }));
    svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }));
    svg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    svg.dispatchEvent(key);
    await el.updateComplete;
    expect(fired).to.deep.equal([]);
    expect(key.defaultPrevented).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part="word"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  });
});

it('does not throw when keyboard focus reaches the SVG with no matching ordered word', async () => {
  const el = await mountWordCloud();
  const svg = svgEl(el);
  // Simulate an out-of-range focused index before keyboard focus reaches the SVG.
  (el as unknown as { focusedIndex: number | null }).focusedIndex = 99;
  const errors: ErrorEvent[] = [];
  const onError = (event: ErrorEvent): void => { errors.push(event); };
  window.addEventListener('error', onError);
  try {
    await focusByKeyboard(svg);
    expect(errors).to.have.length(0);
  } finally {
    window.removeEventListener('error', onError);
  }
});

it('does not activate a word that replaced the pressed one before the release', async () => {
  const el = await mountWordCloud();
  const activated: string[] = [];
  el.addEventListener('lr-word-activate', (event) => { activated.push(event.detail.text); });
  const press = async (text: string, during: () => Promise<unknown>): Promise<void> => {
    const { clientX, clientY } = wordClientPoint(el, text);
    await sendMouse({ type: 'move', position: [clientX, clientY] });
    await sendMouse({ type: 'down' });
    await during();
    await sendMouse({ type: 'up' });
    await el.updateComplete;
  };
  try {
    await press('alpha', async () => {});
    expect(activated).to.deep.equal(['alpha']);
    await press('alpha', async () => { el.words = [{ text: 'other', weight: 10 }]; await el.updateComplete; });
    expect(activated).to.deep.equal(['alpha']);
    await press('other', async () => {});
    expect(activated).to.deep.equal(['alpha', 'other']);
  } finally {
    await resetMouse();
  }
});
