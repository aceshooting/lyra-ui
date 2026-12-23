import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-zoomable-frame.js';
import type { LyraZoomableFrame } from '../../lr-zoomable-frame.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

it('titles the iframe from the property or the host aria-label', async () => {
  const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame src="about:blank" .strings=${{ zoomableFrameLabel: 'Frame' }}></lr-zoomable-frame>`);
  const frame = el.shadowRoot!.querySelector('iframe')!;
  el.accessibleLabel = 'Preview';
  await el.updateComplete;
  expect(frame.title).to.equal('Preview');
  expect(el.hasAttribute('aria-label')).to.equal(false);
  el.accessibleLabel = 'Updated preview';
  await el.updateComplete;
  expect(frame.title).to.equal('Updated preview');
  el.accessibleLabel = '';
  await el.updateComplete;
  expect(frame.title).to.equal('Frame');
  el.setAttribute('aria-label', 'Host purpose');
  await el.updateComplete;
  expect(frame.title).to.equal('Host purpose');
  // An iframe always needs a title, so an empty host label falls back.
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(frame.title).to.equal('Frame');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(frame.title).to.equal('Frame');
});

it('distinguishes zoom control focus from iframe entry, exit, public blur and reconnect', async () => {
  const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame srcdoc="<button>Inside</button>"></lr-zoomable-frame>`);
  const control = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in-button"]')!;
  const frame = el.shadowRoot!.querySelector('iframe')!;
  await waitUntil(() => Boolean(el.contentDocument?.querySelector('button')));
  const relays: string[] = [];
  // The native control focus events are composed but do not bubble; only the iframe relay does.
  el.addEventListener('focus', (event) => { if (event.bubbles) relays.push('focus'); });
  el.addEventListener('blur', (event) => { if (event.bubbles) relays.push('blur'); });
  control.focus();
  // wait-reason: asserting that focusing the zoom control does NOT enter the iframe
  await aTimeout(25);
  expect(el.shadowRoot!.activeElement === control).to.equal(true);
  expect(el.hasAttribute('data-frame-focused')).to.equal(false);
  expect(relays).to.deep.equal([]);
  el.blur();
  expect(el.shadowRoot!.activeElement === control).to.equal(true);
  el.focus();
  await waitUntil(() => el.hasAttribute('data-frame-focused'));
  expect(el.shadowRoot!.activeElement === frame).to.equal(true);
  expect(relays).to.deep.equal(['focus']);
  // Native Tab traversal needs the nested document to own focus, even when its button is
  // already activeElement. A native click establishes that browsing-context focus first.
  const frameDocument = el.contentDocument!;
  const innerButton = frameDocument.querySelector('button')!;
  try {
    await resetMouse();
    const frameBounds = frame.getBoundingClientRect();
    const buttonBounds = innerButton.getBoundingClientRect();
    await sendMouse({
      type: 'click',
      position: [
        Math.round(frameBounds.left + buttonBounds.left + buttonBounds.width / 2),
        Math.round(frameBounds.top + buttonBounds.top + buttonBounds.height / 2),
      ],
    });
    await waitUntil(
      () => frameDocument.hasFocus() && frameDocument.activeElement === innerButton,
      'The iframe button must own native focus before Tab',
    );
    await sendKeys({ press: 'Tab' });
    // Firefox 155 spends one Tab leaving the nested document for the iframe element itself.
    // wait-reason: let the engine's own Tab traversal settle before deciding it needs a second one
    await aTimeout(150);
    if (el.shadowRoot!.activeElement === frame && !frameDocument.hasFocus()) await sendKeys({ press: 'Tab' });
  } finally {
    await resetMouse();
  }
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'zoom-out-button', 'Tab should leave the iframe for its first zoom control');
  await waitUntil(() => !el.hasAttribute('data-frame-focused'));
  expect(relays).to.deep.equal(['focus', 'blur']);
  el.focus();
  el.blur();
  await waitUntil(() => !el.hasAttribute('data-frame-focused'));
  expect(relays).to.deep.equal(['focus', 'blur', 'focus', 'blur']);
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in-button"]')!.focus();
  // wait-reason: asserting that focusing the zoom control does NOT enter the iframe
  await aTimeout(25);
  expect(el.hasAttribute('data-frame-focused')).to.equal(false);
  expect(relays).to.deep.equal(['focus', 'blur', 'focus', 'blur']);
});

it('emits lr-zoom-change for zoomIn()/zoomOut() but not for zoom assignments', async () => {
  const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame zoom-levels="50% 100% 150%"></lr-zoomable-frame>`);
  const zooms: string[] = [];
  el.addEventListener('lr-zoom-change', event => zooms.push(`${event.detail.zoom}/${el.getAttribute('zoom')}`));
  el.zoom = 0.5;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in-button"]')!.click();
  await el.updateComplete;
  el.zoomOut();
  await el.updateComplete;
  expect(zooms).to.deep.equal(['1/1', '0.5/0.5']);
  el.zoomIn();
  el.zoom = 1.5;
  await el.updateComplete;
  expect(zooms).to.deep.equal(['1/1', '0.5/0.5']);
});

it('observes no theme while theme sync is off', async () => {
  let themeObservers = 0;
  const observe = MutationObserver.prototype.observe;
  MutationObserver.prototype.observe = function (target: Node, options?: MutationObserverInit) {
    if (target === document.documentElement && options?.attributeFilter?.join() === 'data-lr-theme') {
      themeObservers += 1;
    }
    return observe.call(this, target, options);
  };
  try {
    await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame></lr-zoomable-frame>`);
  } finally {
    MutationObserver.prototype.observe = observe;
  }
  expect(themeObservers).to.equal(0);
});

it('shares one set of owner-document focus listeners across frames', async () => {
  let focusinListeners = 0;
  const add = document.addEventListener;
  document.addEventListener = function (this: Document, type: string, ...rest: unknown[]) {
    if (type === 'focusin') focusinListeners += 1;
    return (add as (...args: unknown[]) => void).call(this, type, ...rest);
  } as typeof document.addEventListener;
  try {
    await fixture(html`<div><lr-zoomable-frame></lr-zoomable-frame><lr-zoomable-frame></lr-zoomable-frame><lr-zoomable-frame></lr-zoomable-frame></div>`);
  } finally {
    document.addEventListener = add;
  }
  expect(focusinListeners).to.be.at.most(1);
});

it('stops observing the theme once theme sync is turned off', async () => {
  const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame with-theme-sync></lr-zoomable-frame>`);
  expect(Reflect.get(el, 'themeWatcher')).to.not.equal(undefined);
  el.withThemeSync = false;
  await el.updateComplete;
  expect(Reflect.get(el, 'themeWatcher')).to.equal(undefined);
});

it('projects a host description onto the iframe', async function () {
  if (!('ariaDescribedByElements' in HTMLElement.prototype)) this.skip();
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="zf-help">Preview help</p>
    <lr-zoomable-frame src="about:blank" aria-describedby="zf-help"></lr-zoomable-frame>
  </div>`);
  const frame = wrapper.querySelector<LyraZoomableFrame>('lr-zoomable-frame')!.shadowRoot!.querySelector<HTMLElement>('iframe')!;
  const help = wrapper.querySelector<HTMLElement>('#zf-help')!;
  expect(
    frame.ariaDescribedByElements?.includes(help) === true ||
    (frame.getAttribute('aria-describedby')?.split(/\s+/).includes('zf-help') ?? false),
  ).to.equal(true);
});

it('applies shared icon action tokens to the native toolbar control', async () => {
  const el = await fixture<HTMLElement>(html`<lr-zoomable-frame style="--lr-icon-button-border: 3px solid rgb(11, 22, 33); --lr-icon-button-bg: rgb(21, 31, 41); --lr-icon-button-radius: 9px"></lr-zoomable-frame>`);
  const style = getComputedStyle(el.shadowRoot!.querySelector('[part="zoom-in-button"]')!);
  expect(style.borderTopColor).to.equal('rgb(11, 22, 33)');
  expect(style.borderTopWidth).to.equal('3px');
  expect(style.backgroundColor).to.equal('rgb(21, 31, 41)');
  expect(style.borderTopLeftRadius).to.equal('9px');
});

it('does not impose a twenty-rem floor on a shrink-to-fit iframe wrapper', async () => {
  const outer = await fixture<HTMLElement>(html`<div style="display:inline-block">
    <lr-zoomable-frame style="block-size:90px;inline-size:auto"></lr-zoomable-frame>
  </div>`);
  const frame = outer.querySelector('lr-zoomable-frame')!;
  expect(getComputedStyle(frame).containerType).to.equal('normal');
  expect(outer.getBoundingClientRect().width).to.be.lessThan(200);
});

it('closes the host focus pair when a navigation change replaces a frame the engine kept focused', async () => {
  const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame sandbox="allow-same-origin" srcdoc="<p>One</p>"></lr-zoomable-frame>`);
  await waitUntil(() => Boolean(el.contentDocument?.body), 'the inline document loads');
  const relays: string[] = [];
  el.addEventListener('focus', (event) => { if (event.bubbles) relays.push('focus'); });
  el.addEventListener('blur', (event) => { if (event.bubbles) relays.push('blur'); });
  el.focus();
  await waitUntil(() => relays.includes('focus'), 'the frame takes focus');
  const frame = el.shadowRoot!.querySelector('iframe')!;
  // An engine can leave the outgoing iframe focused after its own blur() and its window's.
  Object.defineProperty(frame, 'blur', { configurable: true, value: () => undefined });
  Object.defineProperty(frame.contentWindow!, 'blur', { configurable: true, value: () => undefined });
  el.srcdoc = '<p>Two</p>';
  await el.updateComplete;
  expect(relays).to.deep.equal(['focus', 'blur']);
  el.focus();
  await waitUntil(() => relays.length === 3, 'the replacement frame relays its own focus');
  expect(relays).to.deep.equal(['focus', 'blur', 'focus']);
});

it('syncs every observed Lyra theme attribute into a same-origin frame and restores it on opt-out', async () => {
  const root = document.documentElement;
  const previous = root.getAttribute('data-lr-mode');
  root.setAttribute('data-lr-mode', 'dark');
  try {
    const el = await fixture<LyraZoomableFrame>(html`
      <lr-zoomable-frame with-theme-sync sandbox="allow-same-origin" srcdoc="<p>Preview</p>"></lr-zoomable-frame>
    `);
    await waitUntil(
      () => el.contentDocument?.documentElement?.getAttribute('data-lr-mode') === 'dark',
      'the mode attribute reaches the framed document',
    );
    el.withThemeSync = false;
    await el.updateComplete;
    expect(el.contentDocument?.documentElement.getAttribute('data-lr-mode')).to.equal(null);
  } finally {
    if (previous === null) root.removeAttribute('data-lr-mode');
    else root.setAttribute('data-lr-mode', previous);
  }
});

it('drops a pending zoom-change emission on disconnect and reuses bound control and iframe listeners across renders', async () => {
  const el = await fixture<LyraZoomableFrame>(html`
    <lr-zoomable-frame zoom-levels="50% 100% 150%" srcdoc="<p>Loaded</p>"></lr-zoomable-frame>
  `);
  const parent = el.parentElement!;
  let zooms = 0;
  el.addEventListener('lr-zoom-change', () => { zooms += 1; });
  el.zoomIn();
  el.remove();
  await el.updateComplete;
  expect(zooms, 'disconnect clears pending zoom-change emission').to.equal(0);
  parent.append(el);
  await el.updateComplete;
  expect(zooms, 'reconnect does not replay a cancelled zoom-change').to.equal(0);

  const iframe = el.shadowRoot!.querySelector('iframe')!;
  const zoomInButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in-button"]')!;
  const zoomOutButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-out-button"]')!;
  const add = EventTarget.prototype.addEventListener;
  let rebinds = 0;
  EventTarget.prototype.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    if (this === iframe && (type === 'load' || type === 'error')) rebinds += 1;
    if ((this === zoomInButton || this === zoomOutButton) && type === 'click') rebinds += 1;
    return add.call(this, type, listener, options);
  };
  try {
    el.zoom = 0.5;
    await el.updateComplete;
    el.zoom = 1.5;
    await el.updateComplete;
    expect(rebinds, 'zoom updates reuse bound listeners without rebinding').to.equal(0);
  } finally {
    EventTarget.prototype.addEventListener = add;
  }

  let loads = 0;
  el.addEventListener('load', () => { loads += 1; });
  iframe.dispatchEvent(new Event('load'));
  expect(loads, 'current iframe load relays via its stored metadata').to.equal(1);
});

it('closes an owed host focus when interaction is withdrawn after focus already left', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-zoomable-frame srcdoc="<p>x</p>"></lr-zoomable-frame><button>Outside</button></div>`);
  const el = wrapper.querySelector('lr-zoomable-frame')!;
  const outside = wrapper.querySelector('button')!;
  await el.updateComplete;
  const relays: string[] = [];
  el.addEventListener('focus', (event) => { if (event.bubbles) relays.push('focus'); });
  el.addEventListener('blur', (event) => { if (event.bubbles) relays.push('blur'); });
  el.focus();
  expect(relays).to.deep.equal(['focus']);
  // Focus leaves without any boundary event reaching the frame or its document hub.
  const swallow = (event: Event): void => { event.stopImmediatePropagation(); };
  window.addEventListener('focusout', swallow, true);
  try { outside.focus(); } finally { window.removeEventListener('focusout', swallow, true); }
  el.withoutInteraction = true;
  await el.updateComplete;
  expect(el.hasAttribute('data-frame-focused')).to.equal(false);
  expect(relays).to.deep.equal(['focus', 'blur']);
  el.withoutInteraction = false;
  await el.updateComplete;
  el.focus();
  expect(relays).to.deep.equal(['focus', 'blur', 'focus']);
  el.blur();
});

it('renders a non-string srcdoc property as an empty inline document', async () => {
  const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame srcdoc="<p>x</p>"></lr-zoomable-frame>`);
  for (const value of [10n, Symbol('doc'), { toJSON() { throw new Error('hostile'); } }, null]) {
    Reflect.set(el, 'srcdoc', value);
    let failed = false;
    try { await el.updateComplete; } catch { failed = true; }
    expect(failed, String(typeof value)).to.equal(false);
    expect(el.shadowRoot!.querySelector('iframe')!.getAttribute('srcdoc'), String(typeof value)).to.equal('');
  }
});
