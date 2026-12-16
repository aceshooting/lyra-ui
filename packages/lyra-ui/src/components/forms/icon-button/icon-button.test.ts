import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { fixture, expect, html, oneEvent, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-icon-button.js';
import '../../lr-flag.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraIconButton } from '../../lr-icon-button.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';

interface WindowWithSvgElement extends Window {
  SVGElement: typeof SVGElement;
}

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-icon-button', 'type');

it('inherits its public radius from an ancestor theme wrapper', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-icon-button-radius: 17px">
      <lr-icon-button name="close" label="Close"></lr-icon-button>
    </div>
  `);
  const el = wrapper.querySelector('lr-icon-button') as LyraIconButton;
  const button = el.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;
  expect(getComputedStyle(button).borderTopLeftRadius).to.equal('17px');
});

/** A 1x1 inline SVG, so `<lr-flag>` renders synchronously with no peer-package round trip. */
const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3C/svg%3E';

it('forwards host aria-pressed and aria-current reactively to the internal control', async () => {
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="star" aria-label="Favorite" aria-pressed="true" aria-current="page"></lr-icon-button>`
  );
  const control = () => el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
  expect(control().getAttribute('aria-pressed')).to.equal('true');
  expect(control().getAttribute('aria-current')).to.equal('page');

  el.setAttribute('aria-pressed', 'false');
  await el.updateComplete;
  expect(control().getAttribute('aria-pressed')).to.equal('false');

  el.removeAttribute('aria-pressed');
  el.removeAttribute('aria-current');
  await el.updateComplete;
  expect(control().hasAttribute('aria-pressed')).to.equal(false);
  expect(control().hasAttribute('aria-current')).to.equal(false);
});

it('forwards its accessible label and click event', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  expect(el.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Dismiss');
  const event = oneEvent(el, 'click');
  el.shadowRoot!.querySelector('button')!.click();
  expect((await event).bubbles).to.be.true;
});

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

it('relays exactly one native focus/blur pair, and never lr-focus/lr-blur', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button></div>
  `);
  const el = wrapper.querySelector('lr-icon-button') as LyraIconButton;
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  wrapper.addEventListener('focus', (event) => nativeEvents.push(event as FocusEvent));
  wrapper.addEventListener('blur', (event) => nativeEvents.push(event as FocusEvent));
  wrapper.addEventListener('lr-focus', () => aliases.push('lr-focus'));
  wrapper.addEventListener('lr-blur', () => aliases.push('lr-blur'));

  el.focus();
  el.blur();

  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it('keeps the visual glyph independent from the icon button hit target', async () => {
  const el = await fixture(html`<lr-icon-button icon="search" aria-label="Search"></lr-icon-button>`);
  const icon = el.shadowRoot!.querySelector('lr-icon')!;
  const button = el.shadowRoot!.querySelector('button')!;

  // --lr-icon-button-size is a tappable-target *floor*, not a fixed size: a small glyph pads
  // out to it on both axes.
  expect(button.getBoundingClientRect().width).to.equal(36);
  expect(button.getBoundingClientRect().height).to.equal(36);
  expect(getComputedStyle(icon).inlineSize).to.equal('20px');
});

it('grows the rendered hit target to the platform touch-target floor under a coarse pointer', async () => {
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="search" aria-label="Search"></lr-icon-button>`,
  );
  const button = el.shadowRoot!.querySelector('button')!;
  const restore = forceCoarsePointer(el);
  try {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(button.getBoundingClientRect().width).to.equal(44);
    expect(button.getBoundingClientRect().height).to.equal(44);
  } finally {
    restore();
  }
});

it('grows a dense row deliberately shrunk below the floor back up under a coarse pointer', async () => {
  // The documented dense-row opt-out (icon-button.class.ts's own doc block, and
  // copy-button/message-actions's size-ladder gotchas): an ancestor lowers
  // --lr-theme-icon-button-size below the ordinary 2.5rem/40px floor for a fine-pointer layout.
  // The coarse-pointer safety net must still win once the pointer is a finger.
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-icon-button-size: 1.5rem">
      <lr-icon-button icon="search" aria-label="Search"></lr-icon-button>
    </div>
  `);
  const el = wrapper.querySelector('lr-icon-button') as LyraIconButton;
  const button = el.shadowRoot!.querySelector('button')!;
  expect(button.getBoundingClientRect().width, 'shrunk on a fine pointer').to.equal(24);
  const restore = forceCoarsePointer(el);
  try {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(button.getBoundingClientRect().width, 'grown back under a coarse pointer').to.equal(44);
    expect(button.getBoundingClientRect().height, 'grown back under a coarse pointer').to.equal(44);
  } finally {
    restore();
  }
});

it('renders exactly one resolved lr-icon and no stray slot wrapper for a named glyph', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const icons = el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete: Promise<unknown> }>('lr-icon');
  expect(icons.length).to.equal(1);
  const icon = icons[0];
  if (!icon) throw new Error('The resolved icon was not rendered.');
  expect(icon.getAttribute('name')).to.equal('close');
  await icon.updateComplete;
  expect(icon.shadowRoot!.querySelector('path')!.getAttribute('d')).to.equal('m6 6 12 12M18 6 6 18');
  // The glyph is not wrapped around the default slot, so slotted content is a sibling of it.
  // (Assertions stay on counts/strings -- a failed DOM-element `equal` hangs the whole file.)
  expect(icon.querySelectorAll('slot').length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('slot').length).to.equal(1);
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

it('exposes --lr-icon-button-radius, defaulting to the shared token default', async () => {
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`,
  );
  const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
  expect(cs.borderRadius).to.equal('8px');
});

it('defaults --lr-icon-button-padding-inline to 0, keeping an icon-only button at its hit-area floor', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  const cs = getComputedStyle(button);
  expect(cs.paddingInlineStart).to.equal('0px');
  expect(cs.paddingInlineEnd).to.equal('0px');
  expect(cs.minInlineSize).to.equal('36px');
  const box = button.getBoundingClientRect();
  expect(box.width).to.equal(36);
  expect(box.height).to.equal(36);
});

it('pads a text label through --lr-icon-button-padding-inline, logically and without dropping the floor', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-icon-button aria-label="Currency"><span>€ EUR</span></lr-icon-button>
      <lr-icon-button aria-label="Currency" style="--lr-icon-button-padding-inline: 12px"><span>€ EUR</span></lr-icon-button>
      <lr-icon-button icon="close" aria-label="Dismiss" style="--lr-icon-button-padding-inline: 2px"></lr-icon-button>
    </div>
  `);
  const [plain, padded, icon] = [...wrapper.querySelectorAll<LyraIconButton>('lr-icon-button')];
  const control = (host: LyraIconButton) => host.shadowRoot!.querySelector('button')!;
  const paddedStyle = getComputedStyle(control(padded!));
  expect(paddedStyle.paddingInlineStart).to.equal('12px');
  expect(paddedStyle.paddingInlineEnd).to.equal('12px');
  expect(paddedStyle.paddingBlockStart, 'block padding is untouched').to.equal('0px');
  expect(paddedStyle.minInlineSize, 'the hit-area rule still applies').to.equal('36px');
  expect(control(padded!).getBoundingClientRect().width - control(plain!).getBoundingClientRect().width).to.be.closeTo(24, 0.5);
  expect(control(icon!).getBoundingClientRect().width, 'small padding stays inside the floor').to.equal(36);

  padded!.setAttribute('dir', 'rtl');
  padded!.style.setProperty('--lr-icon-button-padding-inline', '4px');
  const rtl = getComputedStyle(control(padded!));
  expect(rtl.paddingLeft).to.equal('4px');
  expect(rtl.paddingRight).to.equal('4px');
});

it('inherits --lr-icon-button-padding-inline from an ancestor', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-icon-button-padding-inline: 6px"><lr-icon-button aria-label="Unit"><span>km</span></lr-icon-button></div>
  `);
  const button = wrapper.querySelector('lr-icon-button')!.shadowRoot!.querySelector('button')!;
  expect(getComputedStyle(button).paddingInlineStart).to.equal('6px');
});

it('retunes the corner radius via --lr-icon-button-radius with no element-selector override', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  (el as HTMLElement).style.setProperty('--lr-icon-button-radius', '3px');
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
  expect(cs.borderRadius).to.equal('3px');
});

it('keeps the public radius inheritable and consumes a private host fallback', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-icon-button-radius: 17px">
      <lr-icon-button data-lr-theme-scope label="Close" style="--_lr-icon-button-radius-default: 11px; --lr-radius: 13px"></lr-icon-button>
    </div>
  `);
  const el = wrapper.querySelector<LyraIconButton>('lr-icon-button')!;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('button')!;
  expect(getComputedStyle(button).borderTopLeftRadius).to.equal('17px');
  wrapper.style.removeProperty('--lr-icon-button-radius');
  expect(getComputedStyle(button).borderTopLeftRadius).to.equal('11px');
  el.style.removeProperty('--_lr-icon-button-radius-default');
  expect(getComputedStyle(button).borderTopLeftRadius).to.equal('13px');
});

it('names the button from aria-label, then label, then the localized fallback', async () => {
  const both = await fixture(
    html`<lr-icon-button icon="close" aria-label="Dismiss" label="Close"></lr-icon-button>`,
  );
  expect(both.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Dismiss');

  const labelOnly = await fixture(html`<lr-icon-button icon="close" label="Close"></lr-icon-button>`);
  expect(labelOnly.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Close');

  const bare = await fixture(html`<lr-icon-button icon="close"></lr-icon-button>`);
  expect(bare.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Button');

  const slottedOnly = await fixture(html`
    <lr-icon-button label="Français"><lr-flag src=${TEST_FLAG_SRC} label="Français"></lr-flag></lr-icon-button>
  `);
  expect(slottedOnly.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Français');
});

it('localizes the fallback accessible name via .strings', async () => {
  const el = await fixture(html`<lr-icon-button icon="close"></lr-icon-button>`);
  expect(el.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Button');
  (el as unknown as { strings: Record<string, string> }).strings = { iconButtonLabel: 'Bouton' };
  await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  expect(el.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Bouton');
});

it('forwards host click() to the internal native button, not just a bare host-level click event', async () => {
  // HTMLElement.click() already dispatches a bubbling click event on the host with no override at
  // all -- that alone doesn't prove the internal <button part="button"> was actually activated, so
  // this asserts the internal button's own click handler ran instead of the host's generic default.
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`,
  );
  let internalClicks = 0;
  el.shadowRoot!.querySelector('button')!.addEventListener('click', () => internalClicks++);
  el.click();
  expect(internalClicks).to.equal(1);
});

it('reflects disabled synchronously on assignment, with no await', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  expect(el.hasAttribute('disabled')).to.be.false;
  // No `await`: the `disabled` setter must synchronously reflect the host attribute before any
  // same-tick native form API (e.g. a `<fieldset>` toggle) runs -- mirrors `<lr-button>`'s
  // identical test.
  (el as unknown as { disabled: boolean }).disabled = true;
  expect(el.hasAttribute('disabled'), 'the host attribute must be set synchronously').to.be.true;
  (el as unknown as { disabled: boolean }).disabled = false;
  expect(el.hasAttribute('disabled')).to.be.false;
});

it('never forwards host click() while disabled (native disabled button semantics)', async () => {
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="close" aria-label="Dismiss" disabled></lr-icon-button>`,
  );
  let calls = 0;
  el.addEventListener('click', () => calls++);
  el.click();
  expect(calls).to.equal(0);
});

it('paints both native button and anchor modes as disabled', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-icon-button icon="close" label="Dismiss" disabled></lr-icon-button>
      <lr-icon-button icon="close" label="Open" href="https://example.com" disabled></lr-icon-button>
    </div>
  `);
  const [buttonHost, anchorHost] = [...wrapper.querySelectorAll('lr-icon-button')] as LyraIconButton[];
  if (!buttonHost || !anchorHost) throw new Error('Both icon-button render modes were not rendered.');
  const expectedOpacity = getComputedStyle(buttonHost).getPropertyValue('--lr-opacity-disabled').trim();
  const buttonStyle = getComputedStyle(buttonHost.shadowRoot!.querySelector('button')!);
  const anchorStyle = getComputedStyle(anchorHost.shadowRoot!.querySelector('a')!);

  expect(buttonStyle.opacity).to.equal(expectedOpacity);
  expect(buttonStyle.cursor).to.equal('not-allowed');
  expect(anchorStyle.opacity).to.equal(expectedOpacity);
  expect(anchorStyle.cursor).to.equal('not-allowed');
});

it('is a pure icon action/link rather than a partial form submitter', async () => {
  const form = (await fixture(html`
    <form><lr-icon-button icon="close" aria-label="Dismiss" type="submit"></lr-icon-button></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-icon-button') as LyraIconButton;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits++;
  });

  expect(Array.from(form.elements)).to.not.include(el);
  expect((el as unknown as { type?: unknown }).type).to.be.undefined;
  el.click();
  expect(submits).to.equal(0);
});

for (const [name, style] of [
  ['canonical --lr-icon-button-bg', '--lr-icon-button-bg: rgb(1, 2, 3);'],
  ['deprecated --lr-icon-button-background', '--lr-icon-button-background: rgb(1, 2, 3);'],
  ['canonical over deprecated', '--lr-icon-button-bg: rgb(1, 2, 3); --lr-icon-button-background: rgb(9, 9, 9);'],
] as const) {
  it(`checks ${name} and --lr-icon-button-color on the native button`, async () => {
    const el = await fixture(html`
      <lr-icon-button
        icon="close"
        aria-label="Dismiss"
        style=${`${style} --lr-icon-button-color: rgb(7, 8, 9);`}
      ></lr-icon-button>
    `);
    const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
    expect(cs.backgroundColor === 'rgb(1, 2, 3)').to.equal(!name.startsWith('deprecated'));
    expect(cs.color).to.equal('rgb(7, 8, 9)');
  });
}

it('honours --lr-icon-button-border on the native button', async () => {
  const el = await fixture(html`
    <lr-icon-button
      icon="close"
      aria-label="Dismiss"
      style="--lr-icon-button-border: 2px solid rgb(10, 20, 30);"
    ></lr-icon-button>
  `);
  const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
  expect(cs.borderTopWidth).to.equal('2px');
  expect(cs.borderTopStyle).to.equal('solid');
  expect(cs.borderTopColor).to.equal('rgb(10, 20, 30)');
});

// :hover and :active DO have scriptable state here -- the runner drives a real pointer through
// test/wtr-mouse.ts -- so these assert what the button actually paints. They used to match the
// stylesheet text instead, which is precisely why the hover fallback could resolve to
// var(--lr-color-surface), i.e. the page background, and read as "no hover at all" on a default
// page for two majors with a green test.
/** The page surface, painted onto a throwaway node inside the button's own shadow root so it comes
 *  back as a normalised colour string comparable to a computed background-color. Never hardcode the
 *  hex: the palette is generated. */
function surfaceColor(el: Element): string {
  const probe = document.createElement('div');
  probe.style.background = 'var(--lr-color-surface)';
  el.shadowRoot!.appendChild(probe);
  const painted = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return painted;
}

/** Polls until `read()` returns something other than `from`, then returns it. `sendMouse` resolves
 *  when the synthesized command completes, which is NOT when the browser has processed the
 *  resulting pointer event -- and the button eases its background over --lr-transition-fast on top
 *  of that, so a synchronous read can catch either the resting colour or an intermediate blend.
 *  WebKit reported both the hovered and the pressed background as fully transparent here. */
async function settledBackground(button: HTMLElement, from: string, message: string): Promise<string> {
  let current = from;
  await waitUntil(() => {
    const next = getComputedStyle(button).backgroundColor;
    if (next === from) return false;
    const stable = next === current;
    current = next;
    return stable;
  }, message);
  return current;
}

it('declares a non-zero transition on the button paint so hover/press ease rather than snap', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  const computed = getComputedStyle(button);
  expect(computed.transitionDuration).to.not.equal('0s');
  expect(computed.transitionProperty).to.include('background-color');
  expect(computed.transitionProperty).to.include('border-color');
  expect(computed.transitionProperty).to.include('color');
});

it('leaves the resting button background transparent (unset-regression)', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  expect(getComputedStyle(button).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
});

it('hovers to a background that is visibly not the page surface it sits on', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  const surface = surfaceColor(el);
  const resting = getComputedStyle(button).backgroundColor;
  try {
    await hoverUntilMatched(button, 'the icon button is hovered');
    const hovered = await settledBackground(button, resting, 'the hover background settles');
    expect(hovered, 'hover vs page surface').to.not.equal(surface);
    expect(hovered, 'hover vs resting').to.not.equal(resting);
  } finally {
    await resetMouse();
  }
});

it('presses to a background stronger than -- and different from -- its hover', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  const resting = getComputedStyle(button).backgroundColor;
  try {
    await hoverUntilMatched(button, 'the icon button is hovered before the press');
    const hovered = await settledBackground(button, resting, 'the hover background settles');
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'), 'the physical pointer activates the button');
    const pressed = await settledBackground(button, hovered, 'the pressed background settles');
    expect(pressed, 'pressed vs hovered').to.not.equal(hovered);
    expect(pressed, 'pressed vs page surface').to.not.equal(surfaceColor(el));
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

for (const [name, backgrounds] of [
  ['canonical', '--lr-icon-button-hover-bg: rgb(1, 2, 3); --lr-icon-button-active-bg: rgb(10, 11, 12);'],
  [
    'deprecated',
    '--lr-icon-button-background-hover: rgb(1, 2, 3); --lr-icon-button-background-active: rgb(10, 11, 12);',
  ],
  [
    'canonical over deprecated',
    '--lr-icon-button-hover-bg: rgb(1, 2, 3); --lr-icon-button-active-bg: rgb(10, 11, 12); --lr-icon-button-background-hover: rgb(9, 9, 9); --lr-icon-button-background-active: rgb(8, 8, 8);',
  ],
] as const) {
  it(`honours the ${name} hover and press override tokens on the rendered button`, async () => {
    const el = await fixture(html`
      <lr-icon-button data-lr-theme-scope
        icon="close"
        aria-label="Dismiss"
        style=${`--lr-transition-fast: 0s; ${backgrounds} --lr-icon-button-hover-color: rgb(4, 5, 6); --lr-icon-button-hover-border: 2px solid rgb(7, 8, 9); --lr-icon-button-active-color: rgb(13, 14, 15); --lr-icon-button-active-border: 2px solid rgb(16, 17, 18);`}
      ></lr-icon-button>
    `);
    const button = el.shadowRoot!.querySelector('button')!;
    try {
      await hoverUntilMatched(button, 'icon button never received the pointer hover state');
      await waitUntil(
        () => (getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)') === !name.startsWith('deprecated'),
        'hover background override never rendered',
      );
      const hovered = getComputedStyle(button);
      expect(hovered.backgroundColor === 'rgb(1, 2, 3)').to.equal(!name.startsWith('deprecated'));
      expect(hovered.color).to.equal('rgb(4, 5, 6)');
      expect(hovered.borderTopColor).to.equal('rgb(7, 8, 9)');
      await sendMouse({ type: 'down' });
      await waitUntil(() => button.matches(':active'), 'icon button is pressed');
      await waitUntil(
        () => (getComputedStyle(button).backgroundColor === 'rgb(10, 11, 12)') === !name.startsWith('deprecated'),
        'press background override never rendered',
      );
      const pressed = getComputedStyle(button);
      expect(pressed.backgroundColor === 'rgb(10, 11, 12)').to.equal(!name.startsWith('deprecated'));
      expect(pressed.color).to.equal('rgb(13, 14, 15)');
      expect(pressed.borderTopColor).to.equal('rgb(16, 17, 18)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
}

it('falls the press tokens through to the hover ones when only those are set', async () => {
  const el = await fixture(html`
    <lr-icon-button data-lr-theme-scope
      icon="close"
      aria-label="Dismiss"
      style="--lr-transition-fast: 0s; --lr-icon-button-hover-color: rgb(4, 5, 6); --lr-icon-button-hover-border: 2px solid rgb(7, 8, 9);"
    ></lr-icon-button>
  `);
  const button = el.shadowRoot!.querySelector('button')!;
  try {
    await hoverUntilMatched(button, 'icon button never received the pointer hover state');
    await sendMouse({ type: 'down' });
    // Wait for :active itself, not just for the colour. The press is asserted to FALL BACK to the
    // hover overrides, so every value polled below is already rendered by the hover state -- a
    // colour-only poll passes the instant the pointer lands and never proves the press was
    // processed at all, let alone that it kept those values.
    await waitUntil(() => button.matches(':active'), 'the physical pointer activates the icon button');
    await waitUntil(
      () => getComputedStyle(button).color === 'rgb(4, 5, 6)',
      'press colour fallback to the hover override never rendered',
    );
    const pressed = getComputedStyle(button);
    expect(pressed.color).to.equal('rgb(4, 5, 6)');
    expect(pressed.borderTopColor).to.equal('rgb(7, 8, 9)');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('renders unset background/color exactly as before (unset-regression)', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
  // With every new tint token unset, the button keeps today's transparent background and no
  // rendered border -- the additive guarantee 6.2.0 rests on.
  expect(cs.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(cs.borderStyle).to.equal('none');
});

it('is accessible', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  await expect(el).to.be.accessible();
});

it('is accessible while disabled', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss" disabled></lr-icon-button>`);
  await expect(el).to.be.accessible();
});

it('is accessible with slotted content instead of a named glyph', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Français"><lr-flag src=${TEST_FLAG_SRC} label=""></lr-flag></lr-icon-button>
  `);
  expect(el.querySelector('lr-flag')!.shadowRoot!.querySelectorAll('img').length).to.equal(1);
  await expect(el).to.be.accessible();
});

it('blur() releases the native button it focused', async () => {
  const el = (await fixture(
    html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`,
  )) as LyraIconButton;
  await el.updateComplete;
  el.focus();
  expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('button'))).to.equal(true);
  el.blur();
  expect((el.shadowRoot!.activeElement) === null).to.equal(true);
});

describe('lr-icon-button — mapped Shoelace surface', () => {
  it('accepts name/library/src aliases and forwards them to the resolved lr-icon', async () => {
    const named = (await fixture(html`
      <lr-icon-button name="close" library="default" label="Dismiss"></lr-icon-button>
    `)) as LyraIconButton;
    const namedIcon = named.shadowRoot!.querySelector('lr-icon')!;
    expect(named.name).to.equal('close');
    expect(named.icon).to.equal('close');
    expect(named.library).to.equal('default');
    expect(namedIcon.getAttribute('name')).to.equal('close');
    expect(namedIcon.getAttribute('library')).to.equal('default');

    named.name = 'search';
    await named.updateComplete;
    expect(named.icon).to.equal('search');
    expect(named.shadowRoot!.querySelector('lr-icon')!.getAttribute('name')).to.equal('search');

    const sourced = (await fixture(html`
      <lr-icon-button src=${TEST_FLAG_SRC} label="Remote icon"></lr-icon-button>
    `)) as LyraIconButton;
    const sourcedIcon = sourced.shadowRoot!.querySelector('lr-icon')!;
    expect(sourced.src).to.equal(TEST_FLAG_SRC);
    expect(sourcedIcon.getAttribute('src')).to.equal(TEST_FLAG_SRC);
  });

  it('exports base and button from the same native control in button mode', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Dismiss"></lr-icon-button>
    `)) as LyraIconButton;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const button = el.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;
    expect(base.isSameNode(button)).to.be.true;
    expect(base.localName).to.equal('button');
  });

  it('renders safe href/target/download as a real anchor with a derived safe rel', async () => {
    const el = (await fixture(html`
      <lr-icon-button
        name="close"
        label="Download"
        href="https://example.com/icon.svg"
        target="_blank"
        download="icon.svg"
      ></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect((anchor) != null).to.equal(true);
    expect(anchor.getAttribute('href')).to.equal('https://example.com/icon.svg');
    expect(anchor.target).to.equal('_blank');
    expect(anchor.rel).to.equal('noopener noreferrer');
    expect(anchor.download).to.equal('icon.svg');
    await expect(el).to.be.accessible();
  });

  // `aria-pressed` is not in `role="link"`'s supported set -- only a button can be a toggle -- so
  // forwarding a host `aria-pressed` onto the anchor fails axe's `aria-allowed-attr`. Dropping
  // `href` when disabled also drops the implicit role, and `aria-label` is prohibited on the
  // generic element that leaves behind, so an explicit `role="link"` replaces it.
  it('never forwards aria-pressed onto the anchor, while aria-current (global) still reaches it', async () => {
    const el = (await fixture(html`
      <lr-icon-button
        name="close"
        label="Pin"
        href="https://example.com"
        aria-pressed="true"
        aria-current="page"
      ></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(anchor.hasAttribute('aria-pressed'), 'role="link" does not support aria-pressed').to.equal(false);
    expect(anchor.getAttribute('aria-current')).to.equal('page');
    await expect(el).to.be.accessible();
  });

  it('gives a disabled link icon-button an explicit role="link" and keeps its name legal', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Download" href="https://example.com" disabled></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(anchor.hasAttribute('href'), 'a disabled link icon-button must not carry href').to.equal(false);
    expect(anchor.getAttribute('role')).to.equal('link');
    expect(anchor.getAttribute('aria-label')).to.equal('Download');
    await expect(el).to.be.accessible();
  });

  it('leaves an enabled link icon-button on its native role, with no explicit role attribute', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Download" href="https://example.com"></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(anchor.hasAttribute('role')).to.equal(false);
  });

  it('accepts a settable rel, strips opener, and force-adds the guard whenever target is set', async () => {
    const withoutTarget = (await fixture(html`
      <lr-icon-button name="close" label="Profile" href="https://example.com" rel="nofollow me"></lr-icon-button>
    `)) as LyraIconButton;
    const withoutTargetAnchor = withoutTarget.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(withoutTarget.rel).to.equal('nofollow me');
    expect(withoutTargetAnchor.getAttribute('rel')).to.equal('nofollow me');

    const withTarget = (await fixture(html`
      <lr-icon-button name="close" label="Open" href="https://example.com" target="_blank" rel="opener nofollow"></lr-icon-button>
    `)) as LyraIconButton;
    const withTargetAnchor = withTarget.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    const rendered = withTargetAnchor.getAttribute('rel')!.split(' ');
    expect(rendered).to.not.include('opener');
    expect(rendered).to.include('nofollow');
    expect(rendered).to.include('noopener');
    expect(rendered).to.include('noreferrer');
  });

  it('preserves an empty download attribute and rejects non-downloadable schemes', async () => {
    const downloadable = (await fixture(html`
      <lr-icon-button
        name="close"
        label="Download"
        href="https://example.com/icon.svg"
        download
      ></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = downloadable.shadowRoot!.querySelector('a')!;
    expect(anchor.hasAttribute('download')).to.be.true;
    expect(anchor.getAttribute('download')).to.equal('');

    const mail = (await fixture(html`
      <lr-icon-button
        name="close"
        label="Email"
        href="mailto:hello@example.com"
        download
      ></lr-icon-button>
    `)) as LyraIconButton;
    expect(mail.shadowRoot!.querySelector('a') === null).to.be.true;
    expect(mail.shadowRoot!.querySelector('button')).to.exist;

    mail.download = undefined;
    await mail.updateComplete;
    expect(mail.shadowRoot!.querySelector('a')!.getAttribute('href')).to.equal(
      'mailto:hello@example.com',
    );
    expect(mail.shadowRoot!.querySelector('a')!.hasAttribute('download')).to.be.false;
  });

  it('stops downloading when the download attribute is removed', async () => {
    const mail = (await fixture(html`
      <lr-icon-button name="close" label="Email" href="mailto:hello@example.com" download></lr-icon-button>
    `)) as LyraIconButton;
    expect(mail.shadowRoot!.querySelector('a') === null).to.be.true;
    mail.removeAttribute('download');
    await mail.updateComplete;
    const anchor = mail.shadowRoot!.querySelector('a')!;
    expect(anchor.getAttribute('href')).to.equal('mailto:hello@example.com');
    expect(anchor.hasAttribute('download')).to.be.false;
  });

  it('renders tel: and sms: hrefs as anchors, but not as download targets', async () => {
    for (const href of ['tel:+40700000100', 'sms:+40700000100']) {
      const el = (await fixture(html`
        <lr-icon-button name="close" label="Call" href=${href}></lr-icon-button>
      `)) as LyraIconButton;
      expect(el.shadowRoot!.querySelector('[part~="base"]')!.localName, href).to.equal('a');
      expect(el.shadowRoot!.querySelector('a')!.getAttribute('href'), href).to.equal(href);
      el.download = '';
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part~="base"]')!.localName, href).to.equal('button');
    }
  });

  it('makes disabled link mode inert and restores its href when re-enabled', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Open" href="https://example.com" disabled></lr-icon-button>
    `)) as LyraIconButton;
    let clicks = 0;
    el.addEventListener('click', () => clicks++);
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(anchor.hasAttribute('href')).to.be.false;
    expect(anchor.getAttribute('aria-disabled')).to.equal('true');
    el.click();
    expect(clicks).to.equal(0);

    el.disabled = false;
    await el.updateComplete;
    expect(anchor.getAttribute('href')).to.equal('https://example.com');
    expect(anchor.getAttribute('aria-disabled')).to.equal('false');
    await expect(el).to.be.accessible();
  });

  it('falls back to the native button for an unsafe href', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Unsafe" href="javascript:alert(1)"></lr-icon-button>
    `)) as LyraIconButton;
    expect(el.shadowRoot!.querySelectorAll('a').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('button[part~="base"]').length).to.equal(1);
  });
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

it('forwards host aria-keyshortcuts through button/link changes and removal', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button aria-keyshortcuts="Control+B" label="Toggle">Toggle</lr-icon-button>`);
  const control = () => el.shadowRoot!.querySelector('button, a')!;
  expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.href = '/settings'; await el.updateComplete;
  expect(control().localName).to.equal('a'); expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.href = ''; await el.updateComplete;
  expect(control().localName).to.equal('button'); expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.removeAttribute('aria-keyshortcuts'); await el.updateComplete;
  expect(control().hasAttribute('aria-keyshortcuts')).to.equal(false);
});

it('lets slotted content that carries a name name the button, falling back only when it carries none', async () => {
  const named = await fixture<LyraIconButton>(html`<lr-icon-button><span>Close dialog</span></lr-icon-button>`);
  expect(named.control!.hasAttribute('aria-label')).to.equal(false);
  const labelled = await fixture<LyraIconButton>(
    html`<lr-icon-button><svg role="img" aria-label="Close" viewBox="0 0 1 1"></svg></lr-icon-button>`,
  );
  expect(labelled.control!.hasAttribute('aria-label')).to.equal(false);
  for (const content of [
    html`<svg aria-hidden="true" viewBox="0 0 1 1"></svg>`,
    html`<span hidden>Close</span>`,
  ]) {
    const unnamed = await fixture<LyraIconButton>(html`<lr-icon-button>${content}</lr-icon-button>`);
    expect(unnamed.control!.getAttribute('aria-label')).to.equal('Button');
  }
  const late = await fixture<LyraIconButton>(html`<lr-icon-button></lr-icon-button>`);
  expect(late.control!.getAttribute('aria-label')).to.equal('Button');
  const text = document.createElement('span');
  text.textContent = 'Later name';
  late.append(text);
  await waitUntil(() => !late.control!.hasAttribute('aria-label'), 'slotted text never named the button');
});

it('ignores unrendered style text and reads text a slotted shadow host renders when naming from content', async () => {
  if (!customElements.get('icon-button-name-chip')) {
    customElements.define('icon-button-name-chip', class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML = '<span><slot></slot></span><span aria-hidden="true"><slot name="hidden"></slot></span>';
      }
    });
  }
  const styled = await fixture<LyraIconButton>(html`<lr-icon-button><svg viewBox="0 0 24 24"><style>.a { fill: currentColor; }</style><path class="a" d="M4 4h16v16H4z"></path></svg></lr-icon-button>`);
  expect(styled.control!.getAttribute('aria-label')).to.equal('Button');
  const chip = await fixture<LyraIconButton>(html`<lr-icon-button><icon-button-name-chip>New</icon-button-name-chip></lr-icon-button>`);
  expect(chip.control!.hasAttribute('aria-label')).to.equal(false);
  const hiddenChip = await fixture<LyraIconButton>(html`<lr-icon-button><icon-button-name-chip><span slot="hidden">New</span></icon-button-name-chip></lr-icon-button>`);
  expect(hiddenChip.control!.getAttribute('aria-label')).to.equal('Button');
});

it('keeps an explicitly empty host aria-label rather than replacing it with the fallback', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button aria-label="" label="Close"><span>Close dialog</span></lr-icon-button>`);
  expect(el.control!.getAttribute('aria-label')).to.equal('');
});

it('renders the pressed property on the internal button, over a host aria-pressed attribute', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button icon="star" aria-label="Favorite" aria-pressed="false"></lr-icon-button>`);
  const control = () => el.shadowRoot!.querySelector('button')!;
  expect(el.pressed).to.equal(null);
  expect(control().getAttribute('aria-pressed')).to.equal('false');
  el.pressed = true;
  await el.updateComplete;
  expect(control().getAttribute('aria-pressed')).to.equal('true');
  expect(el.getAttribute('aria-pressed')).to.equal('false');
  el.pressed = 'mixed';
  await el.updateComplete;
  expect(control().getAttribute('aria-pressed')).to.equal('mixed');
  el.pressed = null;
  el.removeAttribute('aria-pressed');
  await el.updateComplete;
  expect(control().hasAttribute('aria-pressed')).to.equal(false);
});

it('renders an exact square at --lr-icon-button-size when the glyph fits, with no part rule', async () => {
  const el = await fixture<LyraIconButton>(html`
    <lr-icon-button label="Details" style="--lr-icon-button-size: 2rem"><span style="display:block;inline-size:12px;block-size:12px"></span></lr-icon-button>
  `);
  const rect = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!.getBoundingClientRect();
  expect([rect.width, rect.height]).to.deep.equal([32, 32]);
});

it('keeps the exact square when a wrapped inline glyph sits under a tall inherited line-height at 200% root size', async () => {
  const root = document.documentElement;
  const previous = root.style.fontSize;
  root.style.fontSize = '200%';
  try {
    const wrapper = await fixture<HTMLElement>(html`<div style="line-height: 1.6">
      <lr-icon-button label="Details" style="--lr-icon-button-size: 44px"><span><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M2 2h8v8H2z"></path></svg></span></lr-icon-button>
    </div>`);
    const el = wrapper.querySelector('lr-icon-button')!;
    const rect = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!.getBoundingClientRect();
    expect([rect.width, rect.height]).to.deep.equal([44, 44]);
  } finally {
    root.style.fontSize = previous;
  }
});

it('forwards flip and rotate to the nested lr-icon and leaves both unset by default', async () => {
  const plain = await fixture<LyraIconButton>(html`<lr-icon-button name="chevron-right" label="Next"></lr-icon-button>`);
  const plainIcon = plain.shadowRoot!.querySelector('lr-icon')!;
  expect([plainIcon.hasAttribute('flip'), plainIcon.hasAttribute('rotate')]).to.deep.equal([false, false]);
  const el = await fixture<LyraIconButton>(html`<lr-icon-button name="chevron-right" label="Next" flip="rtl" rotate="90"></lr-icon-button>`);
  const icon = el.shadowRoot!.querySelector('lr-icon') as HTMLElement & { flip?: string; rotate: number; updateComplete: Promise<unknown> };
  expect([icon.flip, icon.rotate]).to.deep.equal(['rtl', 90]);
  el.flip = 'x';
  el.rotate = 0;
  await el.updateComplete;
  await icon.updateComplete;
  expect([icon.flip, icon.rotate, icon.hasAttribute('rotate')]).to.deep.equal(['x', 0, false]);
});

it('mirrors a flip="rtl" chevron only under a right-to-left direction', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-icon-button name="chevron-right" label="Next" flip="rtl"></lr-icon-button>
    <div dir="rtl"><lr-icon-button name="chevron-right" label="Next" flip="rtl"></lr-icon-button></div>
  </div>`);
  const [ltr, rtl] = [...wrapper.querySelectorAll<LyraIconButton>('lr-icon-button')];
  const scale = async (button: LyraIconButton) => {
    const icon = button.shadowRoot!.querySelector('lr-icon') as HTMLElement & { updateComplete: Promise<unknown> };
    await icon.updateComplete;
    return new DOMMatrix(getComputedStyle(icon).transform === 'none' ? undefined : getComputedStyle(icon).transform).a;
  };
  expect(await scale(ltr!)).to.equal(1);
  expect(await scale(rtl!)).to.equal(-1);
});

describe('flip and rotate on slotted icon content', () => {
  const glyph = html`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>`;
  const wrapperOf = (button: LyraIconButton) => button.shadowRoot!.querySelector<HTMLElement>('.custom')!;
  const matrix = (node: Element) => {
    const transform = getComputedStyle(node).transform;
    const m = new DOMMatrix(transform === 'none' ? undefined : transform);
    return [m.a, m.b, m.c, m.d].map((value) => Math.round(value) + 0);
  };

  it('mirrors a slotted svg for flip="rtl" only under a right-to-left direction, following live changes', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <lr-icon-button label="Next" flip="rtl">${glyph}</lr-icon-button>
      <div dir="rtl"><lr-icon-button label="Next" flip="rtl">${glyph}</lr-icon-button></div>
    </div>`);
    const [ltr, rtl] = [...root.querySelectorAll<LyraIconButton>('lr-icon-button')];
    expect(matrix(wrapperOf(ltr!))).to.deep.equal([1, 0, 0, 1]);
    expect(matrix(wrapperOf(rtl!))).to.deep.equal([-1, 0, 0, 1]);
    // The slotted node itself carries no transform: the wrapping element mirrors it.
    expect(getComputedStyle(rtl!.querySelector('svg')!).transform).to.equal('none');
    root.setAttribute('dir', 'rtl');
    expect(matrix(wrapperOf(ltr!))).to.deep.equal([-1, 0, 0, 1]);
  });

  it('applies physical flips and rotation to a slotted lr-icon and to bare geometry', async () => {
    const root = await fixture<HTMLElement>(html`<div dir="rtl">
      <lr-icon-button label="Up" flip="x" rotate="90"><lr-icon name="chevron-right"></lr-icon></lr-icon-button>
      <lr-icon-button label="Down" flip="y"><path d="M9 6l6 6-6 6"></path></lr-icon-button>
    </div>`);
    const [slottedIcon, bare] = [...root.querySelectorAll<LyraIconButton>('lr-icon-button')];
    // rotate(90deg) then scale(-1, 1).
    expect(matrix(wrapperOf(slottedIcon!))).to.deep.equal([0, -1, -1, 0]);
    expect(matrix(slottedIcon!.querySelector('lr-icon')!)).to.deep.equal([1, 0, 0, 1]);
    await waitUntil(() => bare!.shadowRoot!.querySelector('[part="fallback"] path') !== null);
    const fallback = bare!.shadowRoot!.querySelector('[part="fallback"]')!;
    expect(fallback.parentNode === wrapperOf(bare!)).to.equal(true);
    expect(matrix(wrapperOf(bare!))).to.deep.equal([1, 0, 0, -1]);
    slottedIcon!.flip = undefined;
    slottedIcon!.rotate = 0;
    await slottedIcon!.updateComplete;
    expect([getComputedStyle(wrapperOf(slottedIcon!)).display, getComputedStyle(wrapperOf(slottedIcon!)).transform])
      .to.deep.equal(['contents', 'none']);
  });

  it('transforms a name-based glyph exactly once', async () => {
    const root = await fixture<HTMLElement>(html`<div dir="rtl">
      <lr-icon-button name="chevron-right" label="Next" flip="rtl" rotate="180"></lr-icon-button>
    </div>`);
    const button = root.querySelector<LyraIconButton>('lr-icon-button')!;
    const icon = button.shadowRoot!.querySelector('lr-icon') as HTMLElement & { updateComplete: Promise<unknown> };
    await icon.updateComplete;
    expect(icon.closest('.custom') === null).to.equal(true);
    // rotate(180deg) then scale(-1, 1), applied by lr-icon alone.
    expect(matrix(icon)).to.deep.equal([1, 0, 0, -1]);
    let ancestor: Node | null = icon.parentNode;
    while (ancestor && ancestor !== button.shadowRoot) {
      expect(getComputedStyle(ancestor as Element).transform).to.equal('none');
      ancestor = ancestor.parentNode;
    }
  });

  it('leaves slotted content untransformed and box-less when flip and rotate are unset', async () => {
    const root = await fixture<HTMLElement>(html`<div dir="rtl"><lr-icon-button label="Next">${glyph}</lr-icon-button></div>`);
    const button = root.querySelector<LyraIconButton>('lr-icon-button')!;
    const wrapper = wrapperOf(button);
    expect([wrapper.hasAttribute('data-flip'), wrapper.hasAttribute('data-rotate')]).to.deep.equal([false, false]);
    expect([getComputedStyle(wrapper).display, getComputedStyle(wrapper).transform]).to.deep.equal(['contents', 'none']);
    expect(getComputedStyle(button.querySelector('svg')!).transform).to.equal('none');
  });

  it('inherits a composing parent --_lr-icon-button-radius-default and skips disconnected initial slot collection', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="--_lr-icon-button-radius-default: 12px">
      <lr-icon-button label="Close" icon="close"></lr-icon-button>
    </div>`);
    const el = wrapper.querySelector<LyraIconButton>('lr-icon-button')!;
    await el.updateComplete;
    const control = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    expect(getComputedStyle(control).borderTopLeftRadius).to.equal('12px');

    const transient = document.createElement('lr-icon-button') as LyraIconButton;
    transient.label = 'Transient';
    transient.innerHTML = '<path d="M0 0h24v24"></path>';
    const seam = transient as unknown as { onSlotChangeFromSlot(slot: HTMLSlotElement): void };
    const original = seam.onSlotChangeFromSlot;
    let callsAfterDisconnect = 0;
    let disconnected = false;
    seam.onSlotChangeFromSlot = function (slot: HTMLSlotElement) {
      if (disconnected) callsAfterDisconnect += 1;
      return original.call(this, slot);
    };
    document.body.append(transient);
    await transient.updateComplete;
    disconnected = true;
    transient.remove();
    await Promise.resolve();
    expect(callsAfterDisconnect).to.equal(0);
  });
});

describe('lr-icon-button relationship, toolbar and disabled-link lifecycle', () => {
  const control = (el: LyraIconButton): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;

  for (const mode of ['button', 'link'] as const) {
    it(`never copies host aria-describedby IDREFs onto the internal ${mode}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <p id="icon-help">Removes the row</p>
        <lr-icon-button name="close" label="Remove" .href=${mode === 'link' ? 'https://example.com/' : undefined}
          aria-describedby="icon-missing"></lr-icon-button>
      </div>`);
      const el = wrapper.querySelector<LyraIconButton>('lr-icon-button')!;
      await el.updateComplete;
      expect(control(el).getAttribute('aria-describedby'), 'a dangling reference is not copied').to.equal(null);
      el.setAttribute('aria-describedby', 'icon-help');
      await el.updateComplete;
      const help = wrapper.querySelector('#icon-help')!;
      if ('ariaDescribedByElements' in control(el)) {
        expect(control(el).ariaDescribedByElements?.includes(help)).to.equal(true);
      }
      help.remove();
      el.setAttribute('aria-describedby', 'icon-gone');
      await el.updateComplete;
      expect(control(el).getAttribute('aria-describedby'), 'a removed target is not restored as a raw IDREF').to.equal(null);
    });
  }

  it('keeps a toolbar tabindex lease on the control that replaces it when link mode toggles', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Close"></lr-icon-button>`);
    const [action] = el.getToolbarActions();
    action!.setTabIndex(-1);
    const button = control(el);
    expect(button.getAttribute('tabindex')).to.equal('-1');
    el.href = 'https://example.com/';
    await el.updateComplete;
    const anchor = control(el);
    expect(anchor === button).to.equal(false);
    expect(anchor.getAttribute('tabindex'), 'the replacement stays out of the toolbar tab order').to.equal('-1');
    el.href = undefined;
    await el.updateComplete;
    expect(control(el).getAttribute('tabindex')).to.equal('-1');
    action!.releaseTabIndex!();
    expect(control(el).hasAttribute('tabindex'), 'release restores the untouched control').to.equal(false);
  });

  it('suspends a toolbar lease on a disabled link, which any tabindex would make focusable', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Open" href="https://example.com/"></lr-icon-button>`);
    const [action] = el.getToolbarActions();
    action!.setTabIndex(0);
    expect(control(el).getAttribute('tabindex')).to.equal('0');
    el.disabled = true;
    await el.updateComplete;
    control(el).focus();
    expect(el.shadowRoot!.activeElement === null, 'disabling drops the leased tab stop').to.equal(true);
    action!.setTabIndex(0);
    control(el).focus();
    expect(el.shadowRoot!.activeElement === null, 'a later toolbar write does not restore it').to.equal(true);
    expect(control(el).hasAttribute('tabindex')).to.equal(false);
    action!.setTabIndex(-1);
    el.disabled = false;
    await el.updateComplete;
    expect(control(el).getAttribute('tabindex'), 'enabling applies the last requested value').to.equal('-1');
    action!.releaseTabIndex!();
    expect(control(el).hasAttribute('tabindex')).to.equal(false);
  });

  it('keeps a disabled link unfocusable and swallows its clicks', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Open" href="https://example.com/" disabled></lr-icon-button>`);
    const anchor = control(el) as HTMLAnchorElement;
    const events: string[] = [];
    for (const type of ['click', 'focus']) el.addEventListener(type, () => events.push(type));
    expect(anchor.hasAttribute('tabindex')).to.equal(false);
    anchor.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    anchor.click();
    expect(events).to.deep.equal([]);
  });
});

for (const href of [undefined, '#target']) {
  it(`relays no focus from a rendered ${href ? 'link' : 'button'} disabled in the same task`, async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Close" .href=${href}></lr-icon-button>`);
    await el.updateComplete;
    let focuses = 0;
    el.addEventListener('focus', () => focuses++);
    await focusByKeyboard(el.control!);
    expect(focuses, 'enabled').to.equal(1);
    el.control!.blur();
    el.disabled = true;
    el.control!.focus();
    expect(el.shadowRoot!.activeElement === el.control, 'the control is still focusable').to.equal(true);
    expect(focuses).to.equal(1);
  });
}

describe('slotted content naming stays bounded and clobber-proof', () => {
  const name = (el: LyraIconButton) => el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label');

  it('survives 20,000 nested groups without a stack overflow and still falls back to the localized name', async function () {
    // Building 20,000 levels takes about 1.5 s in WebKit alone; leave room for a loaded runner.
    this.timeout(20_000);
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); };
    window.addEventListener('error', onError);
    try {
      // Unrendered, so the browser lays none of it out: only the name walk visits every level.
      const outer = document.createElement('span');
      outer.style.display = 'none';
      let parent: Element = outer;
      for (let level = 0; level < 20_000; level++) {
        const child = document.createElement('span');
        parent.append(child);
        parent = child;
      }
      parent.textContent = 'Deep name';
      const el = await fixture<LyraIconButton>(html`<lr-icon-button></lr-icon-button>`);
      el.append(outer);
      await waitUntil(() => el.shadowRoot!.querySelector('[part~="base"]') !== null);
      await aTimeout(0);
      await el.updateComplete;
      expect(errors.map(String)).to.deep.equal([]);
      // Text past the walk's depth bound never counts, so the control keeps a real name.
      expect(name(el)).to.equal('Button');
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  it('reads a slotted form whose controls shadow DOM properties without throwing', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button><form>
      <input name="getAttribute"><input name="localName"><input name="childNodes"><input name="hasAttribute">
      <input name="shadowRoot"><input name="nodeType"><input name="firstChild"><span>Save</span></form></lr-icon-button>`);
    await el.updateComplete;
    // The form's visible text names the control, so no generic fallback is added.
    expect(name(el)).to.equal(null);
  });

  it('reads past a slot element outside the HTML namespace to a later label', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button><svg><slot></slot></svg><span>Save</span></lr-icon-button>`);
    await el.updateComplete;
    expect(name(el)).to.equal(null);
  });
});
