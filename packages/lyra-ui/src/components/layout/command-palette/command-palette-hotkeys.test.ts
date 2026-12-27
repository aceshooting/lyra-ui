import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-command-palette.js';
import '../../lr-dialog.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';

expectLocaleFallback('tr', ['clear', 'commandPaletteLabel', 'commandPalettePlaceholder', 'commandPaletteResults', 'commandPaletteResultCount']);

it("supports an explicit ctrl hotkey without requiring the platform mod key", async () => {
  const el = (await fixture(
    html`<lr-command-palette hotkey="ctrl+p"></lr-command-palette>`
  )) as LyraCommandPalette;
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "p",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it("lets a bare-key hotkey type into text fields and ignores it in a hidden subtree", async () => {
  const wrapper = await fixture<HTMLDivElement>(
    html`<div><input aria-label="Search" /><lr-command-palette hotkey="/"></lr-command-palette></div>`
  );
  const el = wrapper.querySelector("lr-command-palette") as LyraCommandPalette;
  const input = wrapper.querySelector("input")!;
  const press = (target: EventTarget): KeyboardEvent => {
    const event = new KeyboardEvent("keydown", { key: "/", bubbles: true, composed: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };
  const typed = press(input);
  await el.updateComplete;
  expect(typed.defaultPrevented).to.equal(false);
  expect(el.open).to.equal(false);

  wrapper.hidden = true;
  const hiddenPress = press(document.body);
  await el.updateComplete;
  expect(hiddenPress.defaultPrevented).to.equal(false);
  expect(el.open).to.equal(false);

  wrapper.hidden = false;
  const page = press(document.body);
  await el.updateComplete;
  expect(page.defaultPrevented).to.equal(true);
  expect(el.open).to.equal(true);
  el.open = false;
  await el.updateComplete;
});

it("binds its global shortcut to the adopted owner window", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const frameDocument = frame.contentDocument!;
  const NativeResizeObserver = frameWindow.ResizeObserver;
  const resizeDescriptor = Object.getOwnPropertyDescriptor(frameWindow, "ResizeObserver");
  const styleDescriptor = Object.getOwnPropertyDescriptor(frameWindow, "getComputedStyle");
  let constructions = 0;
  let hostStyleReads = 0;
  const observed: Element[] = [];
  class TrackingResizeObserver extends NativeResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      constructions += 1;
    }
    override observe(target: Element, options?: ResizeObserverOptions): void {
      observed.push(target);
      super.observe(target, options);
    }
  }
  Object.defineProperty(frameWindow, "ResizeObserver", {
    configurable: true,
    value: TrackingResizeObserver,
  });
  const nativeGetComputedStyle = frameWindow.getComputedStyle.bind(frameWindow);
  const el = document.createElement("lr-command-palette") as LyraCommandPalette;
  el.hotkey = "ctrl+p";
  Object.defineProperty(frameWindow, "getComputedStyle", {
    configurable: true,
    value: (element: Element, pseudo?: string | null) => {
      if (element === el) hostStyleReads += 1;
      return nativeGetComputedStyle(element, pseudo);
    },
  });

  try {
    document.body.append(el);
    await el.updateComplete;
    el.openPalette();
    await el.updateComplete;
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    await Promise.resolve();
    const list = el.shadowRoot!.querySelector('[part="list"]')!;
    expect(constructions).to.be.greaterThan(0);
    expect(observed.includes(list)).to.be.true;
    expect(hostStyleReads).to.be.greaterThan(0);
    const hotkey = new frameWindow.KeyboardEvent("keydown", {
      key: "p",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    frameWindow.dispatchEvent(hotkey);
    await el.updateComplete;
    expect(el.open).to.be.true;
    expect(hotkey.defaultPrevented).to.be.true;
  } finally {
    el.remove();
    if (resizeDescriptor) Object.defineProperty(frameWindow, "ResizeObserver", resizeDescriptor);
    if (styleDescriptor) Object.defineProperty(frameWindow, "getComputedStyle", styleDescriptor);
    frame.remove();
  }
});

it("does not match the default mod+k shortcut when an extra Shift modifier is held", async () => {
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  const modInit: KeyboardEventInit = {
    key: "k",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  };
  if (navigator.platform.includes("Mac")) modInit.metaKey = true;
  else modInit.ctrlKey = true;
  window.dispatchEvent(new KeyboardEvent("keydown", modInit));
  await el.updateComplete;
  expect(el.open).to.be.false;
  const plainInit: KeyboardEventInit = {
    key: "k",
    bubbles: true,
    cancelable: true,
  };
  if (navigator.platform.includes("Mac")) plainInit.metaKey = true;
  else plainInit.ctrlKey = true;
  window.dispatchEvent(new KeyboardEvent("keydown", plainInit));
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it('resolves mod+k from Client Hints when navigator.platform is reduced', async () => {
  const platformDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'platform'
  );
  const userAgentDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'userAgent'
  );
  const userAgentDataDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'userAgentData'
  );
  Object.defineProperty(navigator, 'userAgentData', {
    configurable: true,
    value: { platform: 'macOS' },
  });
  Object.defineProperty(navigator, 'platform', {
    configurable: true,
    value: '',
  });
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: 'Reduced User Agent',
  });

  let el: LyraCommandPalette | undefined;
  try {
    el = (await fixture(
      html`<lr-command-palette></lr-command-palette>`
    )) as LyraCommandPalette;
    await el.updateComplete;
    const chord = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(chord);
    await el.updateComplete;

    expect(chord.defaultPrevented).to.be.true;
    expect(el.open).to.be.true;
  } finally {
    el?.remove();
    if (platformDescriptor)
      Object.defineProperty(navigator, 'platform', platformDescriptor);
    else Reflect.deleteProperty(navigator, 'platform');
    if (userAgentDescriptor)
      Object.defineProperty(navigator, 'userAgent', userAgentDescriptor);
    else Reflect.deleteProperty(navigator, 'userAgent');
    if (userAgentDataDescriptor)
      Object.defineProperty(navigator, 'userAgentData', userAgentDataDescriptor);
    else Reflect.deleteProperty(navigator, 'userAgentData');
  }
});

it('falls back to the user agent for mod+k when newer platform hints are empty', async () => {
  const platformDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'platform'
  );
  const userAgentDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'userAgent'
  );
  const userAgentDataDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'userAgentData'
  );
  Object.defineProperty(navigator, 'userAgentData', {
    configurable: true,
    value: { platform: '' },
  });
  Object.defineProperty(navigator, 'platform', {
    configurable: true,
    value: '',
  });
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  });

  let el: LyraCommandPalette | undefined;
  try {
    el = (await fixture(
      html`<lr-command-palette></lr-command-palette>`
    )) as LyraCommandPalette;
    await el.updateComplete;
    const chord = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(chord);
    await el.updateComplete;

    expect(chord.defaultPrevented).to.be.true;
    expect(el.open).to.be.true;
  } finally {
    el?.remove();
    if (platformDescriptor)
      Object.defineProperty(navigator, 'platform', platformDescriptor);
    else Reflect.deleteProperty(navigator, 'platform');
    if (userAgentDescriptor)
      Object.defineProperty(navigator, 'userAgent', userAgentDescriptor);
    else Reflect.deleteProperty(navigator, 'userAgent');
    if (userAgentDataDescriptor)
      Object.defineProperty(navigator, 'userAgentData', userAgentDataDescriptor);
    else Reflect.deleteProperty(navigator, 'userAgentData');
  }
});

it("ignores repeated hotkeys and gives one last-connected palette ownership", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-command-palette></lr-command-palette>
      <lr-command-palette></lr-command-palette>
    </div>
  `);
  const [first, second] = [...wrapper.querySelectorAll("lr-command-palette")] as LyraCommandPalette[];
  const chord: KeyboardEventInit = { key: "k", bubbles: true, cancelable: true };
  if (navigator.platform.includes("Mac")) chord.metaKey = true;
  else chord.ctrlKey = true;

  window.dispatchEvent(new KeyboardEvent("keydown", { ...chord, repeat: true }));
  await Promise.all([first!.updateComplete, second!.updateComplete]);
  expect(first!.open).to.be.false;
  expect(second!.open).to.be.false;

  window.dispatchEvent(new KeyboardEvent("keydown", chord));
  await Promise.all([first!.updateComplete, second!.updateComplete]);
  expect(first!.open).to.be.false;
  expect(second!.open).to.be.true;

  second!.close();
  await second!.updateComplete;
  second!.remove();
  window.dispatchEvent(new KeyboardEvent("keydown", chord));
  await first!.updateComplete;
  expect(first!.open).to.be.true;
});

it('switches off with an empty hotkey, restores the default on removal and ignores key-less autofill keydown events', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette hotkey="mod+k"></lr-command-palette>`);
  const errors: string[] = []; const record = (event: ErrorEvent) => errors.push(event.message);
  window.addEventListener('error', record);
  try {
    window.dispatchEvent(new Event('keydown'));
    const press = () => { for (const init of [{ ctrlKey: true }, { metaKey: true }]) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ...init })); };
    el.setAttribute('hotkey', ''); await el.updateComplete;
    press();
    expect(el.open, 'an empty hotkey is off').to.equal(false);
    el.removeAttribute('hotkey'); await el.updateComplete;
    expect(el.hotkey).to.equal('mod+k');
    press();
    expect(el.open, 'the default is back').to.equal(true); expect(errors).to.deep.equal([]);
  } finally { window.removeEventListener('error', record); }
});

it('matches a non-Latin shortcut through its physical letter code', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette hotkey="ctrl+k"></lr-command-palette>`);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'л', code: 'KeyK', ctrlKey: true }));
  await el.updateComplete; expect(el.open).to.equal(true);
});
