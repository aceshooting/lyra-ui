import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-copy-button.js';
import type { LyraCopyButton } from '../../lr-copy-button.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';

function sinkElement(politeness: 'polite' | 'assertive'): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
}

/** The clipboard write is awaited before any feedback state is applied, so a click needs one
 *  macrotask (which drains every pending microtask first) plus the Lit update it schedules.
 *
 *  A status change also opens the internal lr-tooltip, whose popup fades in through a WAAPI
 *  animation (tooltip.class.ts's settleTransition()) rather than settling synchronously. Left
 *  alone, a caller asserting accessibility right after settle() samples the DOM mid-fade: axe's
 *  color-contrast check factors in the popup's current (transitional) opacity, so a
 *  partially-shown popup blends its text and background toward each other and reports a false
 *  "serious" violation -- exactly what intermittently failed WebKit's full-engine shard. Finishing
 *  the animation outright (rather than awaiting it) matches the idiom overlay.test.ts already uses
 *  for this same kind of popup animation. */
const settle = async (el: LyraCopyButton): Promise<void> => {
  await aTimeout(0);
  await el.updateComplete;
  const popup = tooltip(el).shadowRoot?.querySelector('[part~="popup"]');
  popup?.getAnimations().forEach((animation) => animation.finish());
  await el.updateComplete;
};

const baseButton = (el: LyraCopyButton): HTMLButtonElement =>
  el.shadowRoot!.querySelector('[part~="base"]') as HTMLButtonElement;

/** The node that actually PAINTS. `[part~="base"]` is the composed `<lr-icon-button>` host, which
 *  owns the part names, the accessible name and the activation API; the colour, the disabled
 *  dimming and the focus ring all live on the native control inside it. */
const paintedControl = (el: LyraCopyButton): HTMLElement =>
  baseButton(el).shadowRoot!.querySelector('[part~="button"]') as HTMLElement;

/** The composed control eases its colour over --lr-transition-fast, so a synchronous read right
 *  after the outcome lands catches an intermediate blend rather than the target. Poll for the
 *  exact value instead of asserting once. */
const waitForControlColor = async (el: LyraCopyButton, expected: string): Promise<void> => {
  await waitUntil(
    () => getComputedStyle(paintedControl(el)).color === expected,
    `the composed control settles on ${expected}`,
  );
};

const feedbackText = (el: LyraCopyButton): string =>
  (el.shadowRoot!.querySelector('[part="feedback"]') as HTMLElement).textContent!.trim();

type TooltipElement = HTMLElement & {
  disabled: boolean;
  hoist: boolean;
  open: boolean;
  placement: string;
  trigger: string;
  updateComplete: Promise<unknown>;
  show(): Promise<void>;
  hide(): Promise<void>;
};

const tooltip = (el: LyraCopyButton): TooltipElement => el.shadowRoot!.querySelector('lr-tooltip') as TooltipElement;

const tooltipText = (tip: TooltipElement): string => {
  const slot = tip.shadowRoot!.querySelector<HTMLSlotElement>('[part="body"] slot')!;
  return slot.assignedNodes({ flatten: true }).map((node) => node.textContent ?? '').join('').trim();
};

const partTokens = (el: Element): string[] => (el.getAttribute('part') ?? '').split(/\s+/).filter(Boolean);

/** Replaces `navigator.clipboard` for the duration of `run`, always restoring whatever descriptor
 *  was there before — a leaked stub bleeds into every later test file. */
const withClipboard = async (value: unknown, run: () => Promise<void>): Promise<void> => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
  try {
    await run();
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
};

describe('lazy copy values', () => {
  it('starts a promise-backed write during activation and suppresses duplicate requests', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'ClipboardItem');
    let complete!: (text: string) => void;
    const value = new Promise<string>(resolve => { complete = resolve; });
    const direct: string[] = [];
    let item: Promise<Blob> | undefined;
    let writes = 0;
    class PendingItem {
      constructor(readonly data: { 'text/plain': Promise<Blob> }) {}
    }
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: PendingItem });
    try {
      await withClipboard({
        write([entry]: PendingItem[]) {
          writes += 1;
          item = entry!.data['text/plain'];
          return item.then(() => undefined);
        },
        async writeText(text: string) { direct.push(text); },
      }, async () => {
        let calls = 0;
        const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" .valueProvider=${() => { calls += 1; return value; }}></lr-copy-button>`);
        const copied = oneEvent(el, 'lr-copy');
        el.click();
        expect(writes).to.equal(1);
        await el.updateComplete;
        expect(baseButton(el).getAttribute('aria-busy')).to.equal('true');
        el.click();
        expect(calls).to.equal(1);
        complete('Generated text');
        expect((await copied).detail).to.deep.equal({ ok: true, text: 'Generated text' });
        expect(await (await item!).text()).to.equal('Generated text');
        await el.updateComplete;
        expect(baseButton(el).getAttribute('aria-busy')).to.equal('false');
        expect(direct).to.deep.equal([]);
      });
    } finally {
      if (original) Object.defineProperty(window, 'ClipboardItem', original);
      else Reflect.deleteProperty(window, 'ClipboardItem');
    }
  });

  it('uses the existing value first and falls back to writeText for a resolved provider', async () => {
    const writes: string[] = [];
    await withClipboard({ async writeText(text: string) { writes.push(text); } }, async () => {
      let providerCalls = 0;
      const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" value="Assigned"></lr-copy-button>`);
      el.valueProvider = async () => { providerCalls += 1; return 'Generated'; };
      let copied = oneEvent(el, 'lr-copy');
      el.click();
      await copied;
      expect(providerCalls).to.equal(0);

      el.value = '';
      await el.updateComplete;
      copied = oneEvent(el, 'lr-copy');
      el.click();
      await copied;
      expect(providerCalls).to.equal(1);
      expect(writes).to.deep.equal(['Assigned', 'Generated']);
    });
  });

  it('falls back to writeText if the clipboard item constructor cannot accept promises', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'ClipboardItem');
    const writes: string[] = [];
    let itemWrites = 0;
    class BlobOnlyItem {
      constructor() { throw new TypeError('Promise-backed items are unavailable'); }
    }
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: BlobOnlyItem });
    try {
      await withClipboard({
        async write() { itemWrites += 1; },
        async writeText(text: string) { writes.push(text); },
      }, async () => {
        const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" .valueProvider=${async () => 'Fallback text'}></lr-copy-button>`);
        const copied = oneEvent(el, 'lr-copy');
        el.click();
        expect((await copied).detail).to.deep.equal({ ok: true, text: 'Fallback text' });
        expect(itemWrites).to.equal(0);
        expect(writes).to.deep.equal(['Fallback text']);
      });
    } finally {
      if (original) Object.defineProperty(window, 'ClipboardItem', original);
      else Reflect.deleteProperty(window, 'ClipboardItem');
    }
  });

  it('preserves the provider failure when the native write consumes a rejected representation', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'ClipboardItem');
    const failure = new DOMException('The provider rejected the request', 'NotAllowedError');
    const provider = () => Promise.reject(failure);
    const writes: string[] = [];
    class PendingItem {
      constructor(readonly data: { 'text/plain': Promise<Blob> }) {}
    }
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: PendingItem });
    try {
      await withClipboard({
        async write([item]: PendingItem[]) { await item!.data['text/plain']; },
        async writeText(text: string) { writes.push(text); },
      }, async () => {
        const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" .valueProvider=${provider}></lr-copy-button>`);
        const failed = oneEvent(el, 'lr-copy-error');
        el.click();
        const { detail } = await failed;
        expect(detail.reason).to.equal('failed');
        expect(detail.error === failure).to.equal(true);
        expect(writes).to.deep.equal([]);
      });
    } finally {
      if (original) Object.defineProperty(window, 'ClipboardItem', original);
      else Reflect.deleteProperty(window, 'ClipboardItem');
    }
  });

  it('reports synchronous provider errors without calling a clipboard method', async () => {
    const failure = new Error('The provider could not produce text');
    const provider = () => { throw failure; };
    let writes = 0;
    await withClipboard({
      async write() { writes += 1; },
      async writeText() { writes += 1; },
    }, async () => {
      const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" .valueProvider=${provider}></lr-copy-button>`);
      const failed = oneEvent(el, 'lr-copy-error');
      el.click();
      const { detail } = await failed;
      expect(detail.error === failure).to.equal(true);
      expect(detail.reason).to.equal('failed');
      expect(writes).to.equal(0);
    });
  });

  it('reports a rejected provider with the configured failure label', async () => {
    const failure = new Error('Provider failed');
    const writes: string[] = [];
    await withClipboard({ async writeText(text: string) { writes.push(text); } }, async () => {
      const provider = () => Promise.reject(failure);
      const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" error-label="Copy unavailable" .valueProvider=${provider}></lr-copy-button>`);
      const failed = oneEvent(el, 'lr-copy-error');
      el.click();
      const { detail } = await failed;
      expect(detail.reason).to.equal('failed');
      expect(detail.error === failure).to.equal(true);
      await el.updateComplete;
      expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy unavailable');
      expect(writes).to.deep.equal([]);
    });
  });

  it('reports a denied promise-backed write without retrying via writeText', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'ClipboardItem');
    const writes: string[] = [];
    let complete!: (text: string) => void;
    const value = new Promise<string>(resolve => { complete = resolve; });
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: class PendingItem {} });
    try {
      await withClipboard({
        async write() { throw new DOMException('Denied', 'NotAllowedError'); },
        async writeText(text: string) { writes.push(text); },
      }, async () => {
        const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" .valueProvider=${() => value}></lr-copy-button>`);
        const failed = oneEvent(el, 'lr-copy-error');
        el.click();
        expect((await failed).detail.reason).to.equal('denied');
        complete('Late text');
        await settle(el);
        expect(writes).to.deep.equal([]);
      });
    } finally {
      if (original) Object.defineProperty(window, 'ClipboardItem', original);
      else Reflect.deleteProperty(window, 'ClipboardItem');
    }
  });

  it('clears busy feedback and admits new work when an unsettled provider is replaced', async () => {
    const writes: string[] = [];
    await withClipboard({ async writeText(text: string) { writes.push(text); } }, async () => {
      const waiting = new Promise<string>(() => {});
      const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" .valueProvider=${() => waiting}></lr-copy-button>`);
      el.click();
      await el.updateComplete;
      expect(baseButton(el).getAttribute('aria-busy')).to.equal('true');

      el.valueProvider = () => 'Replacement';
      await el.updateComplete;
      expect(baseButton(el).getAttribute('aria-busy')).to.equal('false');
      const copied = oneEvent(el, 'lr-copy');
      el.click();
      expect((await copied).detail).to.deep.equal({ ok: true, text: 'Replacement' });
      expect(writes).to.deep.equal(['Replacement']);
    });
  });

  it('rejects a pending native representation when the provider is removed', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'ClipboardItem');
    let complete!: (text: string) => void;
    const value = new Promise<string>(resolve => { complete = resolve; });
    let representation: Promise<boolean> | undefined;
    class PendingItem {
      constructor(readonly data: { 'text/plain': Promise<Blob> }) {}
    }
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: PendingItem });
    try {
      await withClipboard({
        async write([item]: PendingItem[]) {
          const content = item!.data['text/plain'];
          representation = content.then(() => true, () => false);
          await content;
        },
      }, async () => {
        const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" .valueProvider=${() => value}></lr-copy-button>`);
        const events: string[] = [];
        el.addEventListener('lr-copy', () => events.push('copy'));
        el.addEventListener('lr-copy-error', () => events.push('error'));
        el.click();
        expect(representation !== undefined).to.equal(true);
        el.valueProvider = undefined;
        await el.updateComplete;
        complete('Obsolete text');
        expect(await representation).to.equal(false);
        await settle(el);
        expect(events).to.deep.equal([]);
      });
    } finally {
      if (original) Object.defineProperty(window, 'ClipboardItem', original);
      else Reflect.deleteProperty(window, 'ClipboardItem');
    }
  });

  it('discards a pending value when the active source changes', async () => {
    const writes: string[] = [];
    await withClipboard({ async writeText(text: string) { writes.push(text); } }, async () => {
      let complete!: (text: string) => void;
      const value = new Promise<string>(resolve => { complete = resolve; });
      const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" .valueProvider=${() => value}></lr-copy-button>`);
      el.click();
      el.value = 'New source';
      await el.updateComplete;
      complete('Obsolete source');
      await settle(el);
      expect(writes).to.deep.equal([]);
      expect(baseButton(el).getAttribute('aria-busy')).to.equal('false');
    });
  });
});

describe('lr-copy-button', () => {
  // The real Clipboard API rejects under an untrusted (scripted) click in a headless browser, so
  // every success-path test would otherwise depend on the runner's focus/permission state. Each
  // test starts from a clipboard that resolves; the ones exercising failure override it locally.
  let writes: string[] = [];
  let originalClipboard: PropertyDescriptor | undefined;

  beforeEach(() => {
    originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    writes = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text: string) => {
          writes.push(text);
          return Promise.resolve();
        },
      },
      configurable: true,
    });
  });

  afterEach(() => {
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('defaults to an empty value and the resting "Copy" label', async () => {
    const el = (await fixture(html`<lr-copy-button></lr-copy-button>`)) as LyraCopyButton;
    expect(el.value).to.equal('');
    expect(el.copyLabel).to.equal(undefined);
    expect(el.successLabel).to.equal(undefined);
    expect(el.errorLabel).to.equal(undefined);
    expect(el.from).to.equal('');
    expect(el.tooltip).to.equal('full');
    expect(el.tooltipPlacement).to.equal('top');
    expect(el.hoist).to.be.false;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
    expect(partTokens(baseButton(el))).to.include.members(['base', 'button']);
    expect(el.shadowRoot!.querySelectorAll('[part="copy-icon"]').length).to.equal(1);
    expect(feedbackText(el)).to.equal('');

    const tip = tooltip(el);
    expect(tooltipText(tip)).to.equal('Copy');
    expect(tip.trigger).to.equal('hover focus');
    expect(tip.placement).to.equal('top');
    expect(tip.hoist).to.be.false;
    expect(tip.open).to.be.false;
    expect(tip.part.contains('copy-button')).to.equal(true);
    expect(tip.getAttribute('exportparts')).to.equal(
      'base:tooltip__base, base__popup:tooltip__base__popup, base__arrow:tooltip__base__arrow, body:tooltip__body',
    );
  });

  it('keeps the markup role fallback when Lit SSR marked it as an internals mirror', async () => {
    const el = (await fixture(html`<lr-copy-button role="group" hydrate-internals-role="group"></lr-copy-button>`)) as LyraCopyButton;
    expect(el.getAttribute('role')).to.equal('group');
    expect(el.hasAttribute('hydrate-internals-role')).to.equal(false);
  });

  it('uses localized copy labels only when omitted and preserves explicit empty labels', async () => {
    const omitted = (await fixture(html`<lr-copy-button></lr-copy-button>`)) as LyraCopyButton;
    expect(omitted.copyLabel).to.equal(undefined);
    expect(baseButton(omitted).getAttribute('aria-label')).to.equal('Copy');

    const resting = (await fixture(html`<lr-copy-button copy-label=""></lr-copy-button>`)) as LyraCopyButton;
    expect(resting.copyLabel).to.equal('');
    expect(baseButton(resting).getAttribute('aria-label')).to.equal('');
    expect(tooltipText(tooltip(resting))).to.equal('');

    const success = (await fixture(
      html`<lr-copy-button success-label="" value="hello"></lr-copy-button>`,
    )) as LyraCopyButton;
    baseButton(success).click();
    await settle(success);
    expect(baseButton(success).getAttribute('aria-label')).to.equal('');
    expect(feedbackText(success)).to.equal('');
    expect(getComputedStyle(paintedControl(success)).visibility, 'empty feedback keeps the copy trigger visible').to.equal('visible');
    expect(tooltip(success).disabled).to.be.true;
    expect(tooltip(success).open).to.be.false;

    await withClipboard(
      { writeText: () => Promise.reject(new Error('denied')) },
      async () => {
        const failure = (await fixture(
          html`<lr-copy-button error-label="" value="hello"></lr-copy-button>`,
        )) as LyraCopyButton;
        baseButton(failure).click();
        await settle(failure);
        expect(failure.errorLabel).to.equal('');
        expect(baseButton(failure).getAttribute('aria-label')).to.equal('');
        expect(feedbackText(failure)).to.equal('');
        expect(getComputedStyle(paintedControl(failure)).visibility, 'empty feedback keeps the copy trigger visible').to.equal('visible');
        expect(tooltip(failure).disabled).to.be.true;
        expect(tooltip(failure).open).to.be.false;
      },
    );
  });

  it('uses public copy/success labels for the accessible name, tooltip, and feedback', async () => {
    const el = (await fixture(html`
      <lr-copy-button
        value="hello"
        copy-label="Copy token"
        success-label="Token copied"
        feedback-duration="10000"
      ></lr-copy-button>
    `)) as LyraCopyButton;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy token');
    expect(tooltipText(tooltip(el))).to.equal('Copy token');

    baseButton(el).click();
    await settle(el);
    await tooltip(el).updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Token copied');
    expect(feedbackText(el)).to.equal('Token copied');
    expect(tooltipText(tooltip(el))).to.equal('Token copied');
    expect(tooltip(el).open).to.be.true;
  });

  it('opens the full resting tooltip from built-in-button focus and closes it on blur', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello" copy-label="Copy greeting"></lr-copy-button>
    `)) as LyraCopyButton;
    const tip = tooltip(el);
    await focusByKeyboard(baseButton(el));
    await waitUntil(() => tip.open, 'tooltip opened from keyboard focus', { timeout: 2000 });
    await tip.updateComplete;
    expect(tip.open).to.be.true;
    expect(tooltipText(tip)).to.equal('Copy greeting');

    baseButton(el).blur();
    await waitUntil(() => !tip.open, 'tooltip closed on blur', { timeout: 2000 });
    await tip.updateComplete;
    expect(tip.open).to.be.false;
  });

  it('keeps the resting tooltip closed but describes the button on pointer-then-script focus', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello" copy-label="Copy greeting"></lr-copy-button>
    `)) as LyraCopyButton;
    const tip = tooltip(el);
    const button = baseButton(el) as HTMLElement & { ariaDescribedByElements?: Element[] | null };
    const proxy = tip.querySelector('[data-lyra-tooltip-description]')!;
    const described = (): boolean =>
      (button.ariaDescribedByElements ?? []).includes(proxy)
      || (button.getAttribute('aria-describedby') ?? '').split(/\s+/).includes(proxy.id);

    await focusAfterPointer(button);
    // wait-reason: negative assertion, the tooltip must not open after pointer-then-script focus once its show delay has elapsed
    await aTimeout(250);
    await tip.updateComplete;
    expect(tip.open, 'pointer-then-script focus does not open').to.be.false;
    expect(described(), 'focus of any kind describes the button').to.equal(true);
    button.blur();
    await tip.updateComplete;
    expect(described()).to.equal(false);
  });

  it('contains every nested tooltip lifecycle event inside the copy-button boundary', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello"></lr-copy-button>
    `)) as LyraCopyButton;
    const tip = tooltip(el);
    const leaked: string[] = [];
    for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
      el.addEventListener(type, (event) => {
        leaked.push(type);
        if (event.cancelable) event.preventDefault();
      });
    }

    await tip.show();
    expect(tip.open).to.equal(true);
    await tip.hide();
    expect(tip.open).to.equal(false);
    expect(leaked).to.deep.equal([]);
  });

  it('copies textContent, an attribute, or a property from the element named by from', async () => {
    const wrapper = await fixture(html`
      <div>
        <span id="copy-source-text">source text</span>
        <span id="copy-source-attribute" data-copy="attribute text"></span>
        <input id="copy-source-property" .value=${'property text'} />
        <lr-copy-button from="copy-source-text" value="ignored"></lr-copy-button>
        <lr-copy-button from="copy-source-attribute[data-copy]"></lr-copy-button>
        <lr-copy-button from="copy-source-property.value"></lr-copy-button>
      </div>
    `);
    const buttons = [...wrapper.querySelectorAll('lr-copy-button')] as LyraCopyButton[];
    for (const button of buttons) {
      baseButton(button).click();
      await settle(button);
    }
    expect(writes).to.deep.equal(['source text', 'attribute text', 'property text']);
  });

  it('copies the text of an element whose id contains a dot', async () => {
    const wrapper = await fixture(html`
      <div>
        <span id="my.section">dotted source</span>
        <lr-copy-button from="my.section"></lr-copy-button>
      </div>
    `);
    const button = wrapper.querySelector('lr-copy-button') as LyraCopyButton;
    baseButton(button).click();
    await settle(button);
    expect(writes).to.deep.equal(['dotted source']);
  });

  it('describes and names the inner button from the host aria-describedby and aria-labelledby', async () => {
    const wrapper = await fixture(html`
      <div>
        <span id="copy-help">Copies the key</span>
        <span id="copy-name">Key copier</span>
        <lr-copy-button value="x" aria-describedby="copy-help" aria-labelledby="copy-name"></lr-copy-button>
      </div>
    `);
    const button = wrapper.querySelector('lr-copy-button') as LyraCopyButton;
    await settle(button);
    await waitUntil(() => (paintedControl(button) as HTMLButtonElement).ariaDescribedByElements?.length);
    const inner = paintedControl(button) as HTMLButtonElement;
    expect(inner.ariaDescribedByElements!.map((node) => node.id)).to.include('copy-help');
    expect(inner.ariaLabelledByElements!.map((node) => node.id)).to.deep.equal(['copy-name']);
  });

  it('prefers a shadow-local source and otherwise falls back to the owner document', async () => {
    const documentSource = document.createElement('span');
    documentSource.id = 'copy-boundary-source';
    documentSource.textContent = 'document source';
    document.body.append(documentSource);
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const el = document.createElement('lr-copy-button') as LyraCopyButton;
    el.from = 'copy-boundary-source';
    shadow.append(el);
    document.body.append(host);
    try {
      await el.updateComplete;
      baseButton(el).click();
      await settle(el);
      expect(writes).to.deep.equal(['document source']);

      const localSource = document.createElement('span');
      localSource.id = documentSource.id;
      localSource.textContent = 'shadow source';
      shadow.prepend(localSource);
      baseButton(el).click();
      await settle(el);
      expect(writes).to.deep.equal(['document source', 'shadow source']);
    } finally {
      host.remove();
      documentSource.remove();
    }
  });

  it('uses foreign shadow content, the owner clipboard, and the exact owner feedback timer', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const host = frameDocument.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const source = frameDocument.createElement('span');
    source.id = 'foreign-copy-source';
    source.textContent = 'foreign source text';
    const el = (await fixture(html`
      <lr-copy-button from="foreign-copy-source" feedback-duration="60000"></lr-copy-button>
    `)) as LyraCopyButton;
    const trigger = frameDocument.createElement('button');
    trigger.textContent = 'Copy foreign source';
    el.append(trigger);
    await el.updateComplete;

    const mainClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const frameClipboard = Object.getOwnPropertyDescriptor(frameWindow.navigator, 'clipboard');
    const nativeSetTimeout = frameWindow.setTimeout.bind(frameWindow);
    const nativeClearTimeout = frameWindow.clearTimeout.bind(frameWindow);
    const cancelled: number[] = [];
    let feedbackHandle: number | undefined;
    let feedbackCallback: (() => void) | undefined;
    let mainWrites = 0;
    const frameWrites: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => {
          mainWrites++;
          return Promise.resolve();
        },
      },
    });
    Object.defineProperty(frameWindow.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          frameWrites.push(text);
          return Promise.resolve();
        },
      },
    });
    frameWindow.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      const handle = nativeSetTimeout(handler, timeout, ...args);
      if (timeout === el.feedbackDuration) {
        feedbackHandle = handle;
        if (typeof handler === 'function') feedbackCallback = () => handler(...args);
      }
      return handle;
    }) as typeof frameWindow.setTimeout;
    frameWindow.clearTimeout = ((handle?: number) => {
      if (handle !== undefined) cancelled.push(handle);
      nativeClearTimeout(handle);
    }) as typeof frameWindow.clearTimeout;

    try {
      frameDocument.body.append(host);
      shadow.append(source, frameDocument.adoptNode(el));
      await el.updateComplete;
      await aTimeout(0);
      trigger.click();
      await settle(el);

      expect(mainWrites).to.equal(0);
      expect(frameWrites).to.deep.equal(['foreign source text']);
      expect(feedbackHandle).to.be.a('number');

      document.body.append(document.adoptNode(el));
      expect(cancelled).to.include(feedbackHandle!);
      await el.updateComplete;
      expect(feedbackText(el)).to.equal('');

      el.from = '';
      el.value = 'new owner text';
      await el.updateComplete;
      trigger.click();
      await settle(el);
      expect(feedbackText(el)).to.equal('Copied!');
      feedbackCallback?.();
      await el.updateComplete;
      expect(feedbackText(el), 'the retired iframe callback cannot clear current feedback').to.equal('Copied!');
    } finally {
      if (feedbackHandle !== undefined) nativeClearTimeout(feedbackHandle);
      el.remove();
      host.remove();
      frameWindow.setTimeout = nativeSetTimeout;
      frameWindow.clearTimeout = nativeClearTimeout;
      if (mainClipboard) Object.defineProperty(navigator, 'clipboard', mainClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
      if (frameClipboard) Object.defineProperty(frameWindow.navigator, 'clipboard', frameClipboard);
      else Reflect.deleteProperty(frameWindow.navigator, 'clipboard');
      frame.remove();
    }
  });

  it('classifies a rejection from the adopted owner realm and never calls the ambient clipboard', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const mainClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const frameClipboard = Object.getOwnPropertyDescriptor(frameWindow.navigator, 'clipboard');
    let mainWrites = 0;
    let frameWrites = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => {
          mainWrites++;
          return Promise.reject(new Error('wrong realm'));
        },
      },
    });
    Object.defineProperty(frameWindow.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => {
          frameWrites++;
          return Promise.reject(new frameWindow.DOMException('Denied', 'NotAllowedError'));
        },
      },
    });
    const el = (await fixture(html`<lr-copy-button value="owner text"></lr-copy-button>`)) as LyraCopyButton;

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      const failed = oneEvent(el, 'lr-copy-error');
      baseButton(el).click();
      const event = await failed;
      expect(event.detail.reason).to.equal('denied');
      expect(mainWrites).to.equal(0);
      expect(frameWrites).to.equal(1);
    } finally {
      el.remove();
      if (mainClipboard) Object.defineProperty(navigator, 'clipboard', mainClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
      if (frameClipboard) Object.defineProperty(frameWindow.navigator, 'clipboard', frameClipboard);
      else Reflect.deleteProperty(frameWindow.navigator, 'clipboard');
      frame.remove();
    }
  });

  it('does not reach the ambient clipboard while disconnected in an ownerless document', async () => {
    const ownerlessDocument = document.implementation.createHTMLDocument('ownerless');
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let writes = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => {
          writes++;
          return Promise.resolve();
        },
      },
    });
    const el = (await fixture(html`<lr-copy-button value="ownerless"></lr-copy-button>`)) as LyraCopyButton;
    const button = baseButton(el);
    try {
      el.remove();
      ownerlessDocument.adoptNode(el);
      button.click();
      await Promise.resolve();
      expect(writes).to.equal(0);

      document.body.append(document.adoptNode(el));
      await el.updateComplete;
      expect(feedbackText(el)).to.equal('');
    } finally {
      el.remove();
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('treats a missing from target as an error and never falls back to value', async () => {
    const el = (await fixture(html`
      <lr-copy-button from="missing-copy-source" value="must not copy"></lr-copy-button>
    `)) as LyraCopyButton;
    const mappedError = oneEvent(el, 'lr-error');
    const detailedError = oneEvent(el, 'lr-copy-error');
    baseButton(el).click();
    const [event, detailed] = await Promise.all([mappedError, detailedError]);
    await settle(el);

    expect(event instanceof CustomEvent).to.be.true;
    expect(event.detail == null).to.be.true;
    expect(event.bubbles).to.be.true;
    expect(event.composed).to.be.true;
    expect(event.cancelable).to.be.false;
    expect(detailed.detail.reason).to.equal('failed');
    expect(writes).to.deep.equal([]);
    expect(partTokens(baseButton(el))).to.include('base-error');
  });

  it('treats an empty resolved value as an error without calling the Clipboard API', async () => {
    const el = (await fixture(html`<lr-copy-button></lr-copy-button>`)) as LyraCopyButton;
    const mappedError = oneEvent(el, 'lr-error');
    baseButton(el).click();
    await mappedError;
    await settle(el);
    expect(writes).to.deep.equal([]);
    expect(partTokens(baseButton(el))).to.include('base-error');
  });

  for (const expression of ['[data-copy]', 'copy-source[ ]', 'copy-source.', 'copy-source[missing]']) {
    it(`fails closed for the malformed or empty source expression ${expression}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <span id="copy-source">Source text</span>
          <lr-copy-button from=${expression}></lr-copy-button>
        </div>
      `);
      const el = wrapper.querySelector('lr-copy-button') as LyraCopyButton;
      const failed = oneEvent(el, 'lr-copy-error');

      baseButton(el).click();
      const event = await failed;
      expect(event.detail.reason).to.equal('failed');
      expect(writes).to.deep.equal([]);
    });
  }

  it('configures full, copy-only, and disabled tooltip modes with placement and hoisting', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello" tooltip="copy" tooltip-placement="right" hoist></lr-copy-button>
    `)) as LyraCopyButton;
    let tip = tooltip(el);
    expect(tip.trigger).to.equal('manual');
    expect(tip.placement).to.equal('right');
    expect(tip.hoist).to.be.true;
    expect(tip.disabled).to.be.false;

    baseButton(el).click();
    await settle(el);
    await tip.updateComplete;
    expect(tip.open).to.be.true;

    el.tooltip = 'none';
    await el.updateComplete;
    tip = tooltip(el);
    await tip.updateComplete;
    expect(tip.trigger).to.equal('manual');
    expect(tip.disabled).to.be.true;
    expect(tip.open).to.be.false;
  });

  it('renders copy, success, and error icon slots in their corresponding states', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello" feedback-duration="10000">
        <span slot="copy-icon">C</span>
        <span slot="success-icon">S</span>
        <span slot="error-icon">E</span>
      </lr-copy-button>
    `)) as LyraCopyButton;
    const copySlot = el.shadowRoot!.querySelector('slot[name="copy-icon"]') as HTMLSlotElement;
    expect(copySlot.assignedElements()[0]!.textContent!.trim()).to.equal('C');
    expect(el.shadowRoot!.querySelectorAll('[part="success-icon"]').length).to.equal(0);

    baseButton(el).click();
    await settle(el);
    const successSlot = el.shadowRoot!.querySelector('slot[name="success-icon"]') as HTMLSlotElement;
    expect(successSlot.assignedElements()[0]!.textContent!.trim()).to.equal('S');
    expect(el.shadowRoot!.querySelectorAll('[part="copy-icon"]').length).to.equal(0);
  });

  it('uses default slot content as a custom trigger while retaining click/focus forwarding', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="custom trigger">
        <button id="custom-copy-trigger" type="button">Copy custom value</button>
      </lr-copy-button>
    `)) as LyraCopyButton;
    await aTimeout(0);
    await el.updateComplete;
    const trigger = el.querySelector('#custom-copy-trigger') as HTMLButtonElement;
    expect(el.shadowRoot!.querySelectorAll('[part~="button"]').length).to.equal(0);

    el.focus();
    expect(document.activeElement === trigger).to.be.true;
    el.blur();
    expect(document.activeElement === trigger).to.be.false;

    const copied = oneEvent(el, 'lr-copy');
    el.click();
    await copied;
    expect(writes).to.deep.equal(['custom trigger']);
  });

  describe('collecting an already-slotted custom trigger without relying on the initial slotchange', () => {
    it('hides the built-in button and forwards activation to the custom trigger when the initial slotchange is suppressed (simulating happy-dom)', async () => {
      // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
      // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
      // happy-dom condition deterministically here, swallow that one event with a capture-phase
      // listener on the render root: capture-phase fires on the way down to the <slot> itself,
      // before the slot's own bubble-phase `@slotchange` binding (`onDefaultSlotChange`) ever sees it.
      const trigger = document.createElement('button');
      trigger.id = 'custom-copy-trigger';
      trigger.type = 'button';
      trigger.textContent = 'Copy custom value';
      const el = document.createElement('lr-copy-button') as LyraCopyButton;
      el.value = 'custom trigger value';
      el.append(trigger);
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
        { capture: true, once: true }
      );
      try {
        await el.updateComplete;
        // Give a real initial slotchange (queued around slot assignment) time to arrive and be
        // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
        await waitUntil(() => intercepted > 0, 'initial slotchange arrived');
        expect(
          intercepted,
          "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
        ).to.equal(1);
        expect(
          el.shadowRoot!.querySelectorAll('[part~="button"]').length,
          "firstUpdated() collected the already-slotted custom trigger, so the built-in icon-button never rendered, with no slotchange ever reaching the component's own listener"
        ).to.equal(0);
        const copied = oneEvent(el, 'lr-copy');
        el.click();
        await copied;
        expect(writes).to.deep.equal(['custom trigger value']);
      } finally {
        el.remove();
      }
    });

    it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not double-apply or re-notify', async () => {
      // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
      // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
      // second (real) firing actually happened, so this test exercises the double-invocation path
      // it claims to, rather than accidentally passing because the browser only fired the event
      // once (or fixture timing let `firstUpdated()` win a race that never actually repeats).
      const trigger = document.createElement('button');
      trigger.id = 'custom-copy-trigger';
      trigger.type = 'button';
      trigger.textContent = 'Copy custom value';
      const el = document.createElement('lr-copy-button') as LyraCopyButton;
      el.value = 'custom trigger value';
      el.append(trigger);
      let toolbarActionsChanges = 0;
      el.addEventListener('lr-toolbar-actions-change', () => toolbarActionsChanges++);
      document.body.append(el);
      let realSlotchangeCount = 0;
      el.renderRoot!.addEventListener(
        'slotchange',
        () => realSlotchangeCount++,
        { capture: true }
      );
      try {
        await el.updateComplete;
        await waitUntil(() => realSlotchangeCount > 0, 'initial slotchange arrived');
        expect(
          realSlotchangeCount,
          'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
        ).to.be.greaterThan(0);
        // Same outcome as the suppressed-event test above: exactly one custom trigger recognized,
        // no duplicated built-in button. Two -- not three -- `lr-toolbar-actions-change` events are
        // expected: `updated()` always emits once on the very first render (every declared
        // property, including `disabled`, counts as "changed" on that first update, independent of
        // any custom trigger), plus once more when `hasCustomTrigger` actually flips false -> true.
        // A THIRD would mean the duplicate collection call over the same unchanged assignment
        // landed its own manual emit on top of those two -- exactly the double-invocation defect
        // `lastObservedTrigger`'s identity check exists to prevent.
        expect(el.shadowRoot!.querySelectorAll('[part~="button"]').length).to.equal(0);
        expect(
          toolbarActionsChanges,
          'no third lr-toolbar-actions-change from the duplicate collection call over an unchanged assignment'
        ).to.equal(2);
        const copied = oneEvent(el, 'lr-copy');
        el.click();
        await copied;
        expect(writes).to.deep.equal(['custom trigger value']);
      } finally {
        el.remove();
      }
    });
  });

  it('exposes one stable logical copy action backed by the active trigger', async () => {
    const el = (await fixture(html`<lr-copy-button value="toolbar"></lr-copy-button>`)) as LyraCopyButton;
    const button = baseButton(el);
    const [action] = el.getToolbarActions();

    expect(action).to.equal(el.getToolbarActions()[0]);
    expect(action!.id).to.equal('copy');
    expect(action!.disabled).to.be.false;
    expect(action!.matchesEventPath([button])).to.be.true;
    expect(action!.matchesEventPath([el])).to.be.false;

    action!.setTabIndex(-1);
    expect(button.tabIndex).to.equal(-1);
    action!.setTabIndex(0);
    action!.focus();
    expect(el.shadowRoot!.activeElement === button).to.be.true;

    const changed = oneEvent(el, 'lr-toolbar-actions-change');
    el.disabled = true;
    const event = await changed;
    expect(event.bubbles).to.be.true;
    expect(event.composed).to.be.true;
    expect(action!.disabled).to.be.true;
  });

it('compare-restores the trigger tabindex when a parent toolbar releases its action lease', async () => {
    const el = (await fixture(html`<lr-copy-button value="toolbar"></lr-copy-button>`)) as LyraCopyButton;
    const button = baseButton(el);
    const action = el.getToolbarActions()[0]! as LyraToolbarAction;
    expect(button.hasAttribute('tabindex')).to.be.false;

    action.setTabIndex(-1);
    action.releaseTabIndex?.();

  expect(button.hasAttribute('tabindex')).to.be.false;
});

it('keeps a consumer tabindex takeover when the consumer later writes the leased value back', async () => {
  const el = (await fixture(html`<lr-copy-button value="toolbar"></lr-copy-button>`)) as LyraCopyButton;
  const action = el.getToolbarActions()[0]! as LyraToolbarAction;
  const trigger = document.createElement('button');
  trigger.textContent = 'Copy';
  el.append(trigger);
  await el.updateComplete;
  action.setTabIndex(-1);
  expect(trigger.getAttribute('tabindex')).to.equal('-1');
  trigger.tabIndex = 2;
  action.setTabIndex(0);
  trigger.tabIndex = -1;
  action.releaseTabIndex?.();
  expect(trigger.getAttribute('tabindex')).to.equal('-1');
});

it('restores each copy trigger baseline across replacement and preserves a consumer takeover', async () => {
  const el = (await fixture(html`<lr-copy-button value="toolbar"></lr-copy-button>`)) as LyraCopyButton;
  const action = el.getToolbarActions()[0]! as LyraToolbarAction;
  const builtIn = baseButton(el);
  builtIn.setAttribute('tabindex', '7');
  action.setTabIndex(-1);

  const trigger = document.createElement('button');
  trigger.setAttribute('tabindex', '9');
  trigger.textContent = 'Copy';
  el.append(trigger);
  await el.updateComplete;
  action.setTabIndex(0);
  expect(builtIn.getAttribute('tabindex')).to.equal('7');

  trigger.setAttribute('tabindex', '5');
  action.releaseTabIndex?.();
  expect(trigger.getAttribute('tabindex')).to.equal('5');

  action.setTabIndex(-1);
  el.remove();
  expect(trigger.getAttribute('tabindex')).to.equal('5');
});

  it('keeps the logical copy action stable when a custom trigger replaces the built-in button', async () => {
    const el = (await fixture(html`<lr-copy-button value="toolbar"></lr-copy-button>`)) as LyraCopyButton;
    const action = el.getToolbarActions()[0]!;
    const changed = oneEvent(el, 'lr-toolbar-actions-change');
    const trigger = document.createElement('button');
    trigger.textContent = 'Copy toolbar value';
    el.append(trigger);
    await changed;
    await el.updateComplete;

    expect(el.getToolbarActions()[0]).to.equal(action);
    expect(action.matchesEventPath([trigger])).to.be.true;
    action.setTabIndex(-1);
    expect(trigger.tabIndex).to.equal(-1);
    action.focus();
    expect(document.activeElement === trigger).to.be.true;
  });

  it('publishes the success custom state and applies --success-color', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello" feedback-duration="10000" style="--success-color: rgb(1, 120, 45)"></lr-copy-button>
    `)) as LyraCopyButton;
    baseButton(el).click();
    await settle(el);
    await waitForControlColor(el, 'rgb(1, 120, 45)');
    try {
      expect(el.matches(':state(success)')).to.be.true;
      expect(el.matches(':state(error)')).to.be.false;
    } catch {
      // CustomStateSet is an optional styling hook in older test engines.
    }
  });

  it('fires lr-copy with the current value and writes it to the clipboard on click', async () => {
    const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
    const listener = oneEvent(el, 'lr-copy');
    baseButton(el).click();
    const { detail } = await listener;
    expect(detail).to.deep.equal({ ok: true, text: 'hello' });
    expect(Object.isFrozen(detail)).to.be.true;
    expect(writes).to.deep.equal(['hello']);
  });

  it('confirms with the success icon and label only once the write resolves', async () => {
    const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
    baseButton(el).click();
    await settle(el);
    const button = baseButton(el);
    expect(button.getAttribute('aria-label')).to.equal('Copied!');
    expect(partTokens(button)).to.include.members(['base', 'button', 'base-success']);
    expect(el.shadowRoot!.querySelectorAll('[part="success-icon"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="error-icon"]').length).to.equal(0);
    expect(feedbackText(el)).to.equal('Copied!');
    expect(sinkTexts('polite')).to.deep.equal(['Copied!']);
    const feedback = el.shadowRoot!.querySelector('[part="feedback"]') as HTMLElement;
    // The retained part is a styling/inspection mirror only -- a live region inside a shadow root
    // is not reliably announced, and leaving it live would double-announce where it *is* honored.
    expect(feedback.getAttribute('role')).to.equal(null);
    expect(feedback.getAttribute('aria-hidden')).to.equal('true');
  });

  it('announces a second identical copy again instead of silently rewriting one text node', async () => {
    const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
    expect(sinkTexts('polite'), 'mounting must not announce a resting state').to.deep.equal([]);
    baseButton(el).click();
    await settle(el);
    baseButton(el).click();
    await settle(el);
    expect(
      sinkTexts('polite'),
      'an identical repeat must be a second addition so assistive tech reads it again',
    ).to.deep.equal(['Copied!', 'Copied!']);
  });

  it('ref-counts the shared sink away once the last copy button disconnects', async () => {
    const first = (await fixture(html`<lr-copy-button value="a"></lr-copy-button>`)) as LyraCopyButton;
    const second = (await fixture(html`<lr-copy-button value="b"></lr-copy-button>`)) as LyraCopyButton;
    expect(sinkElement('polite') !== null, 'a connected copy button holds the sink').to.be.true;
    first.remove();
    expect(sinkElement('polite') !== null, 'a still-connected copy button keeps it mounted').to.be.true;
    second.remove();
    expect(sinkElement('polite') === null, 'the last disconnect unmounts it').to.be.true;
  });

  it('reverts the copied confirmation after the default duration', async () => {
    const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
    baseButton(el).click();
    await settle(el);
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copied!');
    await waitUntil(() => baseButton(el).getAttribute('aria-label') === 'Copy', 'confirmation reverted', { timeout: 4000 });
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
    expect(feedbackText(el)).to.equal('');
  });

  it('forwards a host aria-label to the internal semantic button', async () => {
    const el = (await fixture(html`
      <lr-copy-button aria-label="Copy API key" value="secret"></lr-copy-button>
    `)) as LyraCopyButton;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy API key');

    await tooltip(el).hide();
    const shown = oneEvent(tooltip(el), 'lr-after-show');
    baseButton(el).click();
    await settle(el);
    await shown;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy API key');
    // The custom name is fixed, so the live region is the only channel left to announce the
    // outcome — it must still carry it.
    expect(feedbackText(el)).to.equal('Copied!');
    const popup = tooltip(el).shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    expect(tooltip(el).open).to.equal(true);
    expect(getComputedStyle(popup).opacity).to.equal('1');
    await expect(el).to.be.accessible();
  });

  it('keeps the icon-only button named when the host aria-label is empty or blank', async () => {
    const el = (await fixture(html`
      <lr-copy-button aria-label="" value="secret"></lr-copy-button>
    `)) as LyraCopyButton;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
    await expect(el).to.be.accessible();

    el.setAttribute('aria-label', '   ');
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
    await expect(el).to.be.accessible();

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
  });

  it('disables the internal button and suppresses activation', async () => {
    const el = (await fixture(html` <lr-copy-button disabled value="secret"></lr-copy-button> `)) as LyraCopyButton;
    const button = baseButton(el);
    let copies = 0;
    let failures = 0;
    el.addEventListener('lr-copy', () => copies++);
    el.addEventListener('lr-copy-error', () => failures++);

    button.click();
    await settle(el);
    expect(el.disabled).to.be.true;
    expect(button.disabled).to.be.true;
    expect(copies).to.equal(0);
    expect(failures).to.equal(0);
    expect(writes).to.deep.equal([]);
  });

  it('forwards focus() and blur() to the internal button', async () => {
    const el = (await fixture(html`<lr-copy-button></lr-copy-button>`)) as LyraCopyButton;
    const button = baseButton(el);

    el.focus();
    expect(el.shadowRoot!.activeElement === button).to.be.true;
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('forwards host click() to the internal button and respects disabled state', async () => {
    const el = (await fixture(html`<lr-copy-button value="host"></lr-copy-button>`)) as LyraCopyButton;
    let copies = 0;
    el.addEventListener('lr-copy', () => copies++);

    const copied = oneEvent(el, 'lr-copy');
    el.click();
    await copied;
    expect(copies).to.equal(1);

    el.disabled = true;
    await el.updateComplete;
    el.click();
    expect(copies).to.equal(1);
  });

  it('clears copied feedback state on disconnect so reconnect starts at Copy', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello" feedback-duration="10000"></lr-copy-button>
    `)) as LyraCopyButton;
    const parent = el.parentElement!;
    baseButton(el).click();
    await settle(el);
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copied!');

    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
    expect(partTokens(baseButton(el))).to.include.members(['base', 'button']);
    expect(partTokens(baseButton(el))).to.not.include('base-success');
  });

  it('clears copied feedback immediately when the source value changes', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="old" feedback-duration="10000"></lr-copy-button>
    `)) as LyraCopyButton;
    baseButton(el).click();
    await settle(el);
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copied!');

    el.value = 'new';
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
    expect(feedbackText(el)).to.equal('');
  });

  it('uses string overrides for both resting and confirmation labels', async () => {
    const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
    el.strings = { copy: 'Copier', copied: 'Copié' };
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copier');

    baseButton(el).click();
    await settle(el);
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copié');
    expect(feedbackText(el)).to.equal('Copié');
  });

  it('defaults feedback-duration to 1000 ms, the shared Web Awesome and Shoelace default', async () => {
    const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
    expect(el.feedbackDuration).to.equal(1000);
    expect(el.hasAttribute('feedback-duration')).to.equal(false);
    const delays: number[] = [];
    const original = window.setTimeout;
    const browserSetTimeout = original as unknown as (handler: TimerHandler, delay?: number, ...args: unknown[]) => number;
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
      delays.push(Number(delay ?? 0));
      return browserSetTimeout.call(window, handler, delay, ...args);
    }) as unknown as typeof window.setTimeout;
    try {
      baseButton(el).click();
      await settle(el);
    } finally {
      window.setTimeout = original;
    }
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copied!');
    expect(delays).to.include(1000);
    expect(delays).not.to.include(1500);
  });

  it('supports a configurable feedback duration', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello" feedback-duration="20"></lr-copy-button>
    `)) as LyraCopyButton;
    expect(el.feedbackDuration).to.equal(20);
    baseButton(el).click();
    await settle(el);
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copied!');

    await waitUntil(() => baseButton(el).getAttribute('aria-label') === 'Copy', 'confirmation reverted', { timeout: 2000 });
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
  });

  it('falls back to the default feedback duration for a non-finite/negative value instead of leaving the confirmation state stuck', async () => {
    const el = (await fixture(html`
      <lr-copy-button value="hello" feedback-duration="NaN"></lr-copy-button>
    `)) as LyraCopyButton;
    baseButton(el).click();
    await settle(el);
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copied!');

    // NaN self-heals to the 1000ms default feedback duration, not 0/never -- a short wait must
    // NOT have already reverted it.
    // wait-reason: negative assertion, a NaN duration self-heals to 1000ms so a short wait must not have reverted the confirmation
    await aTimeout(50);
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copied!');

    el.feedbackDuration = -20;
    baseButton(el).click();
    await settle(el);
    // A negative duration clamps to 0, reverting on the very next tick.
    await waitUntil(() => baseButton(el).getAttribute('aria-label') === 'Copy', 'confirmation reverted', { timeout: 2000 });
    await el.updateComplete;
    expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy');
  });

  it('is accessible', async () => {
    const el = await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`);
    await expect(el).to.be.accessible();
  });

  it('dims the disabled button via the shared --lr-opacity-disabled token', async () => {
    const el = (await fixture(html`<lr-copy-button disabled value="hello"></lr-copy-button>`)) as LyraCopyButton;
    // Regression: the rule previously referenced the non-existent
    // --lr-disabled-opacity (reversed word order), which left the
    // invalid opacity declaration at its initial value (1) instead of the
    // shared 0.5 dimming used by every other disabled control.
    expect(getComputedStyle(paintedControl(el)).opacity).to.equal('0.5');
  });
});

describe('lr-copy-button clipboard failure', () => {
  const rejectingClipboard = (error: unknown) => ({
    writeText: () => Promise.reject(error),
  });

  it('enters the error state instead of reporting success when the write rejects', async () => {
    await withClipboard(rejectingClipboard(new DOMException('Denied', 'NotAllowedError')), async () => {
      const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
      baseButton(el).click();
      await settle(el);
      const button = baseButton(el);
      expect(partTokens(button)).to.include.members(['base', 'button', 'base-error']);
      expect(el.shadowRoot!.querySelectorAll('[part="error-icon"]').length).to.equal(1);
      expect(el.shadowRoot!.querySelectorAll('[part="success-icon"]').length).to.equal(0);
      // The `copyFailed` message key is pending in DEFAULT_STRINGS ('Copy failed'); asserting it
      // is merely distinct from both resting and success copy keeps this test honest either way.
      const label = button.getAttribute('aria-label') ?? '';
      expect(label).to.not.equal('Copy');
      expect(label).to.not.equal('Copied!');
      expect(label.length).to.be.greaterThan(0);
      expect(feedbackText(el)).to.equal(label);
    });
  });

  it('emits lr-copy-error with the rejection reason and the original error', async () => {
    const error = new DOMException('Document is not focused', 'NotAllowedError');
    await withClipboard(rejectingClipboard(error), async () => {
      const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
      const failed = oneEvent(el, 'lr-copy-error');
      baseButton(el).click();
      const event = await failed;
      expect(event.detail.ok).to.be.false;
      expect(event.detail.text).to.equal('hello');
      expect(event.detail.reason).to.equal('denied');
      expect(event.detail.error === error).to.be.true;
      expect(Object.isFrozen(event.detail)).to.be.true;
      expect(event.bubbles).to.be.true;
      expect(event.composed).to.be.true;
    });
  });

  it('also emits the mapped lr-error event and uses error-label/--error-color', async () => {
    await withClipboard(rejectingClipboard(new Error('boom')), async () => {
      const el = (await fixture(html`
        <lr-copy-button value="hello" error-label="Could not copy token" style="--error-color: rgb(190, 10, 20)"
          ><span slot="error-icon">E</span></lr-copy-button
        >
      `)) as LyraCopyButton;
      const mappedError = oneEvent(el, 'lr-error');
      baseButton(el).click();
      const event = await mappedError;
      await settle(el);
      expect(event.detail == null).to.be.true;
      expect(event.bubbles).to.be.true;
      expect(event.composed).to.be.true;
      expect(event.cancelable).to.be.false;
      expect(baseButton(el).getAttribute('aria-label')).to.equal('Could not copy token');
      expect(feedbackText(el)).to.equal('Could not copy token');
      const errorSlot = el.shadowRoot!.querySelector('slot[name="error-icon"]') as HTMLSlotElement;
      expect(errorSlot.assignedElements()[0]!.textContent!.trim()).to.equal('E');
      await waitForControlColor(el, 'rgb(190, 10, 20)');
      try {
        expect(el.matches(':state(error)')).to.be.true;
        expect(el.matches(':state(success)')).to.be.false;
      } catch {
        // CustomStateSet is an optional styling hook in older test engines.
      }
    });
  });

  it('reports an unknown rejection as reason "failed"', async () => {
    await withClipboard(rejectingClipboard(new Error('boom')), async () => {
      const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
      const failed = oneEvent(el, 'lr-copy-error');
      baseButton(el).click();
      const event = await failed;
      expect(event.detail.reason).to.equal('failed');
    });
  });

  it('reports a missing Clipboard API as reason "unsupported" and never shows success', async () => {
    await withClipboard(undefined, async () => {
      const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
      const failed = oneEvent(el, 'lr-copy-error');
      baseButton(el).click();
      const event = await failed;
      expect(event.detail.reason).to.equal('unsupported');
      await settle(el);
      expect(partTokens(baseButton(el))).to.include.members(['base', 'button', 'base-error']);
      expect(el.shadowRoot!.querySelectorAll('[part="success-icon"]').length).to.equal(0);
    });
  });

  it('survives a clipboard implementation that throws synchronously', async () => {
    await withClipboard(
      {
        writeText: () => {
          throw new DOMException('Blocked', 'SecurityError');
        },
      },
      async () => {
        const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
        const failed = oneEvent(el, 'lr-copy-error');
        baseButton(el).click();
        const event = await failed;
        expect(event.detail.reason).to.equal('denied');
        await settle(el);
        expect(partTokens(baseButton(el))).to.include.members(['base', 'button', 'base-error']);
      },
    );
  });

  it('does not emit the success-only lr-copy event when clipboard writing fails', async () => {
    await withClipboard(rejectingClipboard(new Error('boom')), async () => {
      const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
      let copies = 0;
      el.addEventListener('lr-copy', () => copies++);
      const failed = oneEvent(el, 'lr-copy-error');
      baseButton(el).click();
      await failed;
      expect(copies).to.equal(0);
    });
  });

  it('reverts the error state after the feedback duration', async () => {
    await withClipboard(rejectingClipboard(new Error('boom')), async () => {
      const el = (await fixture(html`
        <lr-copy-button value="hello" feedback-duration="20"></lr-copy-button>
      `)) as LyraCopyButton;
      baseButton(el).click();
      await settle(el);
      expect(partTokens(baseButton(el))).to.include.members(['base', 'button', 'base-error']);

      await waitUntil(() => !partTokens(baseButton(el)).includes('base-error'), 'error state reverted', { timeout: 2000 });
      await el.updateComplete;
      expect(partTokens(baseButton(el))).to.include.members(['base', 'button']);
      expect(partTokens(baseButton(el))).to.not.include('base-error');
      expect(el.shadowRoot!.querySelectorAll('[part="copy-icon"]').length).to.equal(1);
      expect(feedbackText(el)).to.equal('');
    });
  });

  it('clears the error state on a value change and on disconnect', async () => {
    await withClipboard(rejectingClipboard(new Error('boom')), async () => {
      const el = (await fixture(html`
        <lr-copy-button value="old" feedback-duration="10000"></lr-copy-button>
      `)) as LyraCopyButton;
      baseButton(el).click();
      await settle(el);
      expect(partTokens(baseButton(el))).to.include.members(['base', 'button', 'base-error']);

      el.value = 'new';
      await el.updateComplete;
      expect(partTokens(baseButton(el))).to.include.members(['base', 'button']);
      expect(partTokens(baseButton(el))).to.not.include('base-error');

      baseButton(el).click();
      await settle(el);
      expect(partTokens(baseButton(el))).to.include.members(['base', 'button', 'base-error']);
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
      await el.updateComplete;
      expect(partTokens(baseButton(el))).to.include.members(['base', 'button']);
      expect(partTokens(baseButton(el))).to.not.include('base-error');
    });
  });

  it('never applies a stale outcome after the value changed mid-write', async () => {
    let settleWrite: (() => void) | undefined;
    await withClipboard(
      {
        writeText: () =>
          new Promise<void>((_resolve, reject) => {
            settleWrite = () => reject(new Error('boom'));
          }),
      },
      async () => {
        const el = (await fixture(html`
          <lr-copy-button value="old" feedback-duration="10000"></lr-copy-button>
        `)) as LyraCopyButton;
        let failures = 0;
        el.addEventListener('lr-copy-error', () => failures++);
        baseButton(el).click();
        el.value = 'new';
        await el.updateComplete;
        settleWrite!();
        await settle(el);
        expect(partTokens(baseButton(el))).to.include.members(['base', 'button']);
        expect(partTokens(baseButton(el))).to.not.include('base-error');
        expect(failures).to.equal(0);
      },
    );
  });

  it('routes the error label through a string override', async () => {
    await withClipboard(rejectingClipboard(new Error('boom')), async () => {
      const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
      el.strings = { copyFailed: 'Échec de la copie' };
      await el.updateComplete;
      baseButton(el).click();
      await settle(el);
      expect(baseButton(el).getAttribute('aria-label')).to.equal('Échec de la copie');
      expect(feedbackText(el)).to.equal('Échec de la copie');
    });
  });

  it('signals the error with more than colour, and stays accessible', async () => {
    await withClipboard(rejectingClipboard(new Error('boom')), async () => {
      const resting = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
      const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
      const restingIcon = el.shadowRoot!.querySelector('[part="copy-icon"]')!.innerHTML;
      const restingLabel = baseButton(el).getAttribute('aria-label');
      await tooltip(el).hide();
      const shown = oneEvent(tooltip(el), 'lr-after-show');
      baseButton(el).click();
      await settle(el);
      await shown;
      const errorIcon = el.shadowRoot!.querySelector('[part="error-icon"]')!;
      // Non-colour channels: a different glyph, a different accessible name, and a live-region
      // announcement. Colour is only the fourth signal.
      expect(errorIcon.innerHTML).to.not.equal(restingIcon);
      expect(errorIcon.getAttribute('aria-hidden')).to.equal('true');
      expect(baseButton(el).getAttribute('aria-label')).to.not.equal(restingLabel);
      expect(feedbackText(el).length).to.be.greaterThan(0);
      await waitUntil(
        () =>
          getComputedStyle(paintedControl(el)).color !==
          getComputedStyle(paintedControl(resting)).color,
        'the failure colour differs from the resting one',
      );
      const popup = tooltip(el).shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      expect(tooltip(el).open).to.equal(true);
      expect(getComputedStyle(popup).opacity).to.equal('1');
      await expect(el).to.be.accessible();
    });
  });
});

describe('dense-row hit-area override and its coarse-pointer safety net', () => {
  it('renders the ordinary 36px floor with no override', async () => {
    const el = (await fixture(html`<lr-copy-button value="hello"></lr-copy-button>`)) as LyraCopyButton;
    expect(paintedControl(el).getBoundingClientRect().width).to.equal(36);
    expect(paintedControl(el).getBoundingClientRect().height).to.equal(36);
  });

  it('shrinks below the ordinary floor when an ancestor lowers --lr-theme-icon-button-size, for a dense row', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-theme-icon-button-size: 1.5rem">
        <lr-copy-button value="hello"></lr-copy-button>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-copy-button') as LyraCopyButton;
    expect(paintedControl(el).getBoundingClientRect().width).to.equal(24);
    expect(paintedControl(el).getBoundingClientRect().height).to.equal(24);
  });

  for (const part of ['base-control', 'base__control']) {
    it(`styles the nested native control through the ${part} part selector`, async () => {
      const style = document.createElement('style');
      style.textContent = `lr-copy-button.dense::part(${part}) { border-color: rgb(1, 2, 3); border-style: solid; }`;
      document.head.append(style);
      try {
        const el = (await fixture(
          html`<lr-copy-button class="dense" value="hello"></lr-copy-button>`,
        )) as LyraCopyButton;
        const color = getComputedStyle(paintedControl(el)).borderTopColor;
        if (part === 'base-control') expect(color).to.equal('rgb(1, 2, 3)');
        else expect(color).to.not.equal('rgb(1, 2, 3)');
      } finally {
        style.remove();
      }
    });
  }

  it('grows a dense row back to the platform touch-target floor under a coarse pointer', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-theme-icon-button-size: 1.5rem">
        <lr-copy-button value="hello"></lr-copy-button>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-copy-button') as LyraCopyButton;
    expect(paintedControl(el).getBoundingClientRect().width, 'shrunk on a fine pointer').to.equal(24);
    const restore = forceCoarsePointer(baseButton(el));
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(paintedControl(el).getBoundingClientRect().width, 'grown back under a coarse pointer').to.equal(44);
      expect(paintedControl(el).getBoundingClientRect().height, 'grown back under a coarse pointer').to.equal(44);
    } finally {
      restore();
    }
  });
});


it('keeps an authored custom-trigger tabindex when a toolbar writes again during its lease', async () => {
  const el = await fixture<LyraCopyButton>(html`<lr-copy-button value="leased"><button tabindex="7">Copy</button></lr-copy-button>`);
  await waitUntil(() => el.getToolbarActions()[0]?.matchesEventPath([el.querySelector('button')!]) === true);
  const trigger = el.querySelector<HTMLButtonElement>('button')!;
  const action = el.getToolbarActions()[0]!;
  action.setTabIndex(-1);
  expect(trigger.tabIndex).to.equal(-1);
  trigger.setAttribute('tabindex', '5');
  action.setTabIndex(0);
  expect(trigger.getAttribute('tabindex')).to.equal('5');
  action.setTabIndex(-1);
  expect(trigger.getAttribute('tabindex')).to.equal('5');
  action.releaseTabIndex?.();
  expect(trigger.getAttribute('tabindex')).to.equal('5');
});

it('releases a removed custom trigger before its slotchange and leases its replacement normally', async () => {
  const el = await fixture<LyraCopyButton>(html`<lr-copy-button value="leased"><button tabindex="7">Copy</button></lr-copy-button>`);
  const trigger = el.querySelector<HTMLButtonElement>('button')!;
  await waitUntil(() => el.getToolbarActions()[0]?.matchesEventPath([trigger]) === true);
  const action = el.getToolbarActions()[0]!;
  action.setTabIndex(-1);
  trigger.remove();
  action.setTabIndex(0);
  expect(trigger.getAttribute('tabindex')).to.equal('7');
  expect(action.disabled).to.equal(true);
  const replacement = document.createElement('button');
  replacement.textContent = 'Replacement copy';
  replacement.setAttribute('tabindex', '9');
  el.append(replacement);
  await waitUntil(() => action.matchesEventPath([replacement]));
  action.setTabIndex(0);
  expect(replacement.tabIndex).to.equal(0);
  action.releaseTabIndex?.();
  expect(replacement.getAttribute('tabindex')).to.equal('9');
});

it('uses localized copy feedback labels for whitespace-only overrides', async () => {
  const el = await fixture<LyraCopyButton>(html`<lr-copy-button copy-label="  " success-label="  " error-label="  "
    .strings=${{ copy: 'Copy text', copied: 'Done', copyFailed: 'Could not copy' }}></lr-copy-button>`);
  expect(baseButton(el).getAttribute('aria-label')).to.equal('Copy text');
  el.click();
  await waitUntil(() => baseButton(el).getAttribute('aria-label') === 'Could not copy');
});

it('stops the failed copy after an error listener disconnects the button', async () => {
  const el = await fixture<LyraCopyButton>(html`<lr-copy-button></lr-copy-button>`);
  const events: string[] = [];
  el.addEventListener('lr-error', () => { events.push('error'); el.remove(); });
  el.addEventListener('lr-copy-error', () => events.push('copy-error'));
  el.click();
  await el.updateComplete;
  expect(events).to.deep.equal(['error']);
});

it('distinguishes an error bubbling from a slotted icon from a failed copy', async () => {
  const el = await fixture<LyraCopyButton>(html`<lr-copy-button><span slot="copy-icon"></span></lr-copy-button>`);
  const origins: boolean[] = [];
  let failures = 0;
  el.addEventListener('lr-error', event => origins.push(event.composedPath()[0] === el));
  el.addEventListener('lr-copy-error', () => { failures++; });
  el.firstElementChild!.dispatchEvent(new CustomEvent('lr-error', { bubbles: true, composed: true }));
  el.click();
  expect(origins).to.deep.equal([false, true]);
  expect(failures).to.equal(1);
});

it('keeps descriptions on the current trigger when a retired icon button finishes updating', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><span id="current-help">Help</span>
    <lr-copy-button aria-describedby="current-help"></lr-copy-button></div>`);
  const host = wrapper.querySelector<LyraCopyButton>('lr-copy-button')!;
  await settle(host);
  const old = baseButton(host);
  let finish!: (value: boolean) => void;
  Object.defineProperty(old, 'updateComplete', { configurable: true, value: new Promise<boolean>(r => { finish = r; }) });
  host.copyLabel = 'First';
  await host.updateComplete;
  const custom = document.createElement('button');
  host.append(custom);
  await waitUntil(() => !old.isConnected);
  custom.remove();
  await waitUntil(() => Boolean(host.shadowRoot!.querySelector('[part~="base"]')));
  const current = paintedControl(host) as HTMLButtonElement;
  await waitUntil(() => current.ariaDescribedByElements?.[0]?.id === 'current-help');
  finish(true);
  await Promise.resolve();
  expect(current.ariaDescribedByElements?.map(node => node.id)).to.deep.equal(['current-help']);
});

it('projects host descriptions onto the inner button again after a move', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><span id="moved-help">Copies the key</span>
    <lr-copy-button value="x" aria-describedby="moved-help"></lr-copy-button></div>`);
  const host = wrapper.querySelector<LyraCopyButton>('lr-copy-button')!;
  await settle(host);
  const described = (): string[] =>
    ((paintedControl(host) as HTMLButtonElement).ariaDescribedByElements ?? []).map(node => node.id);
  await waitUntil(() => described().includes('moved-help'), 'the host description reaches the inner button');
  // The tooltip is a flex item of the inline-flex host, so its inline-flex is blockified to flex
  // (an unstyled tooltip would read block).
  expect(getComputedStyle(tooltip(host)).display).to.equal('flex');
  host.remove();
  wrapper.append(host);
  await waitUntil(() => described().includes('moved-help'), 'the description is projected again after the move');
});

it('releases host relationship leases on adoption and ignores stale sync completions', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><span id="adopt-help">Copies the token</span>
    <lr-copy-button value="x" aria-describedby="adopt-help"></lr-copy-button></div>`);
  const host = wrapper.querySelector<LyraCopyButton>('lr-copy-button')!;
  await settle(host);
  const described = (): string[] =>
    ((paintedControl(host) as HTMLButtonElement).ariaDescribedByElements ?? []).map(node => node.id);
  await waitUntil(() => described().includes('adopt-help'), 'initial host description projected');

  const iconButton = baseButton(host);
  let finishSync!: (value: boolean) => void;
  const originalUpdateComplete = Object.getOwnPropertyDescriptor(iconButton, 'updateComplete');
  Object.defineProperty(iconButton, 'updateComplete', {
    configurable: true,
    value: new Promise<boolean>(resolve => { finishSync = resolve; }),
  });
  try {
    host.copyLabel = 'Copy token';
    await host.updateComplete;
    host.adoptedCallback();
    expect(described()).to.deep.equal([]);

    finishSync(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(described()).to.deep.equal([]);
  } finally {
    if (originalUpdateComplete) Object.defineProperty(iconButton, 'updateComplete', originalUpdateComplete);
    else delete (iconButton as unknown as Record<string, unknown>)['updateComplete'];
  }

  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const frameDoc = frame.contentDocument!;
    const frameHelp = frameDoc.createElement('span');
    frameHelp.id = 'adopt-help';
    frameHelp.textContent = 'Frame help';
    frameDoc.body.append(frameHelp);
    frameDoc.body.append(frameDoc.adoptNode(host));
    await waitUntil(
      () => (paintedControl(host) as HTMLButtonElement).ariaDescribedByElements?.[0] === frameHelp,
      'adopted host projects description from the new document',
    );
  } finally {
    host.remove();
    frame.remove();
  }
});

it('drops the outcome of a write that settles after the button was disabled', async () => {
  let finishWrite!: () => void;
  await withClipboard({ writeText: () => new Promise<void>(resolve => { finishWrite = resolve; }) }, async () => {
    const el = await fixture<LyraCopyButton>(html`<lr-copy-button value="secret"></lr-copy-button>`);
    const events: string[] = [];
    for (const name of ['lr-copy', 'lr-error', 'lr-copy-error']) el.addEventListener(name, () => events.push(name));
    baseButton(el).click();
    el.disabled = true;
    await el.updateComplete;
    finishWrite();
    await settle(el);
    expect(events).to.deep.equal([]);
    expect(partTokens(baseButton(el))).to.not.include('base-success');
    expect(feedbackText(el)).to.equal('');
  });
});

it('stops the pending spinner animation under prefers-reduced-motion: reduce', async () => {
  await withClipboard({ async writeText() {} }, async () => {
    const waiting = new Promise<string>(() => {});
    const el = await fixture<LyraCopyButton>(
      html`<lr-copy-button tooltip="none" .valueProvider=${() => waiting}></lr-copy-button>`,
    );
    el.click();
    await el.updateComplete;
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('[part="copy-icon"][data-pending] > svg')!;
    expect(svg !== null).to.equal(true);
    expect(getComputedStyle(svg).animationName).to.equal('lr-copy-button-spin');
    try {
      await setReducedMotion('reduce');
      await waitUntil(
        () => getComputedStyle(svg).animationName === 'none',
        'reduced motion stops the pending spinner animation',
      );
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});
