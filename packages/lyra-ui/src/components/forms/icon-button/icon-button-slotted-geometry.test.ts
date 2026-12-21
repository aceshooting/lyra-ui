import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-icon-button.js';
import '../../lr-flag.js';
import type { LyraIconButton } from '../../lr-icon-button.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { TEST_FLAG_SRC } from '../../../../test/icon-button-fixtures.js';

interface WindowWithSvgElement extends Window {
  SVGElement: typeof SVGElement;
}

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-icon-button', 'type');

it('clones nested bare geometry with the adopted owner document SVG constructors', async () => {
  const el = (await fixture(
    html`<lr-icon-button aria-label="Nested geometry"></lr-icon-button>`,
  )) as LyraIconButton;
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const foreignWindow = iframe.contentWindow as WindowWithSvgElement | null;
    if (!foreignWindow) throw new Error('The iframe window was unavailable.');
    const foreignDocument = iframe.contentDocument!;
    foreignDocument.body.append(foreignDocument.adoptNode(el));
    const group = foreignDocument.createElement('g');
    const path = foreignDocument.createElement('path');
    path.setAttribute('d', 'M1 1h2');
    group.append(path);
    el.append(group);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;

    const clone = el.shadowRoot!.querySelector('[part="fallback"] g');
    expect(clone?.namespaceURI).to.equal('http://www.w3.org/2000/svg');
    expect(clone instanceof foreignWindow.SVGElement).to.equal(true);
    expect(clone?.querySelector('path')?.getAttribute('d')).to.equal('M1 1h2');
  } finally {
    iframe.remove();
  }
});

it('hosts slotted natural-aspect-ratio content without cloning it into an SVG', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Français">
      <lr-flag src=${TEST_FLAG_SRC} label="Français" style="block-size: 3rem"></lr-flag>
    </lr-icon-button>
  `);
  const flag = el.querySelector('lr-flag')!;
  const button = el.shadowRoot!.querySelector('button')!;

  // No `icon`, so no <lr-icon> is mounted at all -- which is what used to SVG-namespace-clone
  // the slotted element into an `lr-flag` that never upgraded and never painted.
  expect(el.shadowRoot!.querySelectorAll('lr-icon').length).to.equal(0);
  expect(flag.assignedSlot === el.shadowRoot!.querySelector('slot')).to.equal(true);
  expect(flag.shadowRoot!.querySelectorAll('img').length).to.equal(1);
  expect(flag.getBoundingClientRect().width).to.be.greaterThan(0);

  // 3rem tall at the flag's default 4/3 ratio == 64x48: the button takes the content's natural
  // aspect ratio instead of squashing it to a 1:1 box.
  const box = button.getBoundingClientRect();
  expect(box.width).to.be.greaterThan(box.height);
  expect(box.width).to.equal(64);
  expect(box.height).to.equal(48);
});

it('restores SVG context for slotted bare geometry with no icon and no enclosing svg', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Star">
      <path d="M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z"></path>
    </lr-icon-button>
  `);
  const fallback = el.shadowRoot!.querySelector('[part="fallback"]') as SVGSVGElement | null;
  expect((fallback) != null, 'a fallback SVG must be mounted').to.equal(true);
  const clonedPath = fallback!.querySelector('path');
  expect((clonedPath) != null, 'the bare <path> must be cloned into real SVG namespace').to.equal(true);
  expect(clonedPath!.namespaceURI).to.equal('http://www.w3.org/2000/svg');
  expect(clonedPath!.getAttribute('d')).to.equal('M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z');
  // The original slotted node stays in the light DOM untouched (still there, still HTML-namespaced) --
  // only a clone is added to the internal fallback SVG.
  const original = el.querySelector('path')!;
  expect(original.namespaceURI).to.not.equal('http://www.w3.org/2000/svg');
});

it('normalizes mixed-case xlink:href and strips focus/edit attributes when cloning bare geometry', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button aria-label="Glyph"></lr-icon-button>`);
  const safeUse = document.createElement('use');
  safeUse.setAttribute('id', 'safe-use');
  safeUse.setAttribute('part', 'glyph-use');
  safeUse.setAttribute('tabindex', '0');
  safeUse.setAttribute('autofocus', '');
  safeUse.setAttribute('contenteditable', 'true');
  safeUse.setAttributeNS('http://www.w3.org/1999/xlink', 'XLINK:HREF', '#local-glyph');
  const unsafeUse = document.createElement('use');
  unsafeUse.setAttribute('id', 'unsafe-use');
  unsafeUse.setAttributeNS('http://www.w3.org/1999/xlink', 'XLINK:HREF', 'javascript:alert(1)');
  el.append(safeUse, unsafeUse);
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part="fallback"] #safe-use')), 'fallback SVG cloned');
  const fallback = el.shadowRoot!.querySelector<SVGSVGElement>('[part="fallback"]')!;
  const clonedSafe = fallback.querySelector('#safe-use')!;
  const clonedUnsafe = fallback.querySelector('#unsafe-use')!;
  expect(clonedSafe.getAttribute('href')).to.equal('#local-glyph');
  expect(clonedSafe.getAttribute('part')).to.equal('glyph-use');
  expect(clonedSafe.hasAttribute('tabindex')).to.equal(false);
  expect(clonedSafe.hasAttribute('autofocus')).to.equal(false);
  expect(clonedSafe.hasAttribute('contenteditable')).to.equal(false);
  expect(clonedUnsafe.hasAttribute('href')).to.equal(false);
});

it('gives the fallback svg the same fill/stroke defaults lr-icon own wrapper uses, so bare stroke-style geometry renders outlined', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Star">
      <path d="M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z"></path>
    </lr-icon-button>
  `);
  const fallback = el.shadowRoot!.querySelector('[part="fallback"]') as SVGSVGElement;
  expect(fallback.getAttribute('fill')).to.equal('none');
  expect(fallback.getAttribute('stroke')).to.equal('currentColor');
  expect(fallback.getAttribute('stroke-width')).to.equal('1.75');
  expect(fallback.getAttribute('stroke-linecap')).to.equal('round');
  expect(fallback.getAttribute('stroke-linejoin')).to.equal('round');
});

it('lets a slotted node with its own fill/stroke override the fallback svg defaults', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Dot">
      <circle cx="12" cy="12" r="8" fill="red" stroke="blue"></circle>
    </lr-icon-button>
  `);
  const fallback = el.shadowRoot!.querySelector('[part="fallback"]') as SVGSVGElement;
  // Parent svg still carries the base defaults...
  expect(fallback.getAttribute('fill')).to.equal('none');
  // ...but the cloned child's own explicit attributes win for that child, matching today's
  // verbatim-attribute-copy behavior.
  const clonedCircle = fallback.querySelector('circle')!;
  expect(clonedCircle.getAttribute('fill')).to.equal('red');
  expect(clonedCircle.getAttribute('stroke')).to.equal('blue');
});

it('strips event-handler and href attributes when cloning slotted bare-geometry SVG content (defense in depth)', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Star">
      <circle cx="12" cy="12" r="5" onload="window.__lrIconButtonSlotXss = 'onload'"></circle>
      <use xlink:href="javascript:window.__lrIconButtonSlotXss = 'href'"></use>
    </lr-icon-button>
  `);
  const fallback = el.shadowRoot!.querySelector('[part="fallback"]') as SVGSVGElement;
  const clonedCircle = fallback.querySelector('circle')!;
  expect(clonedCircle.hasAttribute('onload')).to.be.false;
  const clonedUse = fallback.querySelector('use');
  expect(clonedUse === null || !clonedUse.hasAttribute('xlink:href')).to.be.true;
});

it('skips an attribute name the DOM refuses and bounds nesting when cloning bare geometry', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button aria-label="Star"></lr-icon-button>`);
  // The HTML parser admits names such as `=bad` that setAttribute() rejects.
  el.innerHTML = '<path =bad="1" d="M0 0h1" fill="red"></path><g></g>';
  let parent: Element = el.querySelector('g')!;
  for (let level = 0; level < 400; level++) {
    const child = document.createElement('g');
    parent.append(child);
    parent = child;
  }
  await waitUntil(() => el.shadowRoot!.querySelector('[part="fallback"] path') !== null);
  const fallback = el.shadowRoot!.querySelector('[part="fallback"]')!;
  expect(fallback.querySelector('path')!.getAttribute('fill')).to.equal('red');
  let depth = 0;
  for (let node = fallback.querySelector(':scope > g'); node; node = node.firstElementChild) depth++;
  expect(depth).to.equal(256);
});

it('keeps a same-document href on slotted bare use geometry, written as an unprefixed href', async () => {
  const el = (await fixture(html`
    <lr-icon-button aria-label="Star">
      <use id="same" href="#glyph"></use>
      <use id="legacy" xlink:href="#glyph"></use>
      <use id="external" href="https://tracker.test/a.svg#x"></use>
    </lr-icon-button>
  `)) as LyraIconButton;
  await el.updateComplete;
  const href = (id: string) => el.shadowRoot!.querySelector(`[part="fallback"] #${id}`)!.getAttribute('href');
  expect([href('same'), href('legacy'), href('external')]).to.deep.equal(['#glyph', '#glyph', null]);
});

it('rejects executable and embedded descendants and secondary resource sinks from inert geometry', async () => {
  const flag = window as unknown as Record<string, unknown>;
  delete flag['__lrIconButtonSlotXss'];
  const source = new DOMParser().parseFromString(
    '<path d="M0 0h1" fill="url(https://tracker.test/paint.svg#x)" ' +
      'style="stroke: url(https://tracker.test/stroke.svg#x)">' +
      '<script>window.__lrIconButtonSlotXss = "script";</script>' +
      '<foreignObject><div>embedded</div></foreignObject>' +
      '<style>path { stroke: url(https://tracker.test/style.svg#x); }</style>' +
      '<image href="https://tracker.test/image.svg" />' +
    '</path>',
    'text/html',
  );
  const el = (await fixture(html`<lr-icon-button aria-label="Custom"></lr-icon-button>`)) as LyraIconButton;
  const sourcePath = source.body.firstElementChild;
  if (!sourcePath) throw new Error('The inert geometry fixture did not parse a path.');
  el.append(document.importNode(sourcePath, true));
  await aTimeout(0);
  await el.updateComplete;

  const fallback = el.shadowRoot!.querySelector('[part="fallback"]') as SVGSVGElement;
  const cloned = fallback.querySelector('path')!;
  expect(fallback.querySelectorAll('script, foreignObject, style, image')).to.have.length(0);
  expect(cloned.hasAttribute('fill')).to.be.false;
  expect(cloned.hasAttribute('style')).to.be.false;
  expect(flag['__lrIconButtonSlotXss']).to.equal(undefined);
  expect(fallback.innerHTML.includes('tracker.test')).to.be.false;
});

it('never runs a slotted custom element through the bare-geometry clone path', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Français">
      <lr-flag src=${TEST_FLAG_SRC} label="Français"></lr-flag>
    </lr-icon-button>
  `);
  // No fallback SVG at all -- lr-flag is a complete element, not bare geometry.
  expect((el.shadowRoot!.querySelector('[part="fallback"]')) == null).to.be.true;
  const flag = el.querySelector('lr-flag')!;
  expect(flag.shadowRoot!.querySelectorAll('img').length).to.equal(1);
});

it('leaves a complete slotted svg/img untouched by the fallback path', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Custom">
      <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"></circle></svg>
    </lr-icon-button>
  `);
  expect((el.shadowRoot!.querySelector('[part="fallback"]')) == null).to.be.true;
  expect(el.querySelectorAll('svg').length).to.equal(1);
});

it('still floors slotted content at the tappable target size on both axes', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Tiny">
      <span style="display: block; inline-size: 0.5rem; block-size: 0.5rem"></span>
    </lr-icon-button>
  `);
  const box = el.shadowRoot!.querySelector('button')!.getBoundingClientRect();
  expect(box.width).to.equal(36);
  expect(box.height).to.equal(36);
});

describe('collecting an already-slotted bare-geometry fallback without relying on the initial slotchange', () => {
  it('mounts the fallback SVG when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding (`onSlotChange`) ever sees it.
    const el = document.createElement('lr-icon-button') as LyraIconButton;
    el.setAttribute('aria-label', 'Star');
    const path = document.createElement('path');
    path.setAttribute('d', 'M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z');
    el.append(path);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true },
    );
    try {
      await el.updateComplete;
      // Give a real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted === 1, 'the initial slotchange was intercepted');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all",
      ).to.equal(1);
      const fallback = el.shadowRoot!.querySelector('[part="fallback"]') as SVGSVGElement | null;
      expect(
        fallback != null,
        "firstUpdated() collected the already-slotted bare geometry and mounted the fallback SVG, with no slotchange ever reaching the component's own listener",
      ).to.equal(true);
      const clonedPath = fallback!.querySelector('path');
      expect(clonedPath != null, 'the bare <path> must be cloned into the fallback SVG').to.equal(true);
      expect(clonedPath!.namespaceURI).to.equal('http://www.w3.org/2000/svg');
      expect(clonedPath!.getAttribute('d')).to.equal('M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z');
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not duplicate the fallback geometry', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once.
    const el = document.createElement('lr-icon-button') as LyraIconButton;
    el.setAttribute('aria-label', 'Star');
    const path = document.createElement('path');
    path.setAttribute('d', 'M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z');
    el.append(path);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener('slotchange', () => realSlotchangeCount++, { capture: true });
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the real initial slotchange fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation',
      ).to.be.greaterThan(0);
      const fallback = el.shadowRoot!.querySelector('[part="fallback"]') as SVGSVGElement | null;
      expect(fallback != null, 'the fallback SVG is still mounted exactly once').to.equal(true);
      // Exactly one cloned <path> -- a second collection pass over the same assigned elements
      // must not append a duplicate.
      expect(fallback!.querySelectorAll('path').length).to.equal(1);
    } finally {
      el.remove();
    }
  });
});
