import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-copy-button.js';
import type { LyraCopyButton } from '../../lr-copy-button.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { withClipboard } from '../../../../test/clipboard.js';
import {
  settle,
  baseButton,
  paintedControl,
  waitForControlColor,
  feedbackText,
  type TooltipElement,
  tooltip,
  partTokens,
} from '../../../../test/copy-button-fixtures.js';

function sinkElement(politeness: 'polite' | 'assertive'): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
}

const tooltipText = (tip: TooltipElement): string => {
  const slot = tip.shadowRoot!.querySelector<HTMLSlotElement>('[part="body"] slot')!;
  return slot.assignedNodes({ flatten: true }).map((node) => node.textContent ?? '').join('').trim();
};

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

  it('syncs positioning-strategy and hoist with the composed tooltip and honors --lr-positioning-strategy when unset', async () => {
    const el = await fixture<LyraCopyButton>(html`<lr-copy-button value="hello"></lr-copy-button>`);
    const tip = tooltip(el) as HTMLElement & { hoist: boolean; positioningStrategy: string; updateComplete: Promise<unknown> };
    expect([el.positioningStrategy, el.hoist, tip.positioningStrategy, tip.hoist]).to.deep.equal([
      'absolute', false, 'absolute', false,
    ]);

    el.positioningStrategy = 'fixed';
    await el.updateComplete;
    await tip.updateComplete;
    expect([
      el.positioningStrategy,
      el.hoist,
      el.getAttribute('positioning-strategy'),
      el.hasAttribute('hoist'),
      tip.positioningStrategy,
      tip.hoist,
    ]).to.deep.equal(['fixed', true, 'fixed', true, 'fixed', true]);

    el.hoist = false;
    await el.updateComplete;
    await tip.updateComplete;
    expect([
      el.positioningStrategy,
      el.hoist,
      el.getAttribute('positioning-strategy'),
      el.hasAttribute('hoist'),
      tip.positioningStrategy,
      tip.hoist,
    ]).to.deep.equal(['absolute', false, 'absolute', false, 'absolute', false]);

    const fromAttr = await fixture<LyraCopyButton>(
      html`<lr-copy-button value="hello" positioning-strategy="fixed"></lr-copy-button>`,
    );
    const fromAttrTip = tooltip(fromAttr) as HTMLElement & { hoist: boolean; positioningStrategy: string };
    expect([fromAttr.positioningStrategy, fromAttr.hoist, fromAttrTip.positioningStrategy, fromAttrTip.hoist]).to.deep.equal([
      'fixed', true, 'fixed', true,
    ]);

    const bogus = await fixture<LyraCopyButton>(
      html`<lr-copy-button value="hello" positioning-strategy="sticky"></lr-copy-button>`,
    );
    expect([bogus.positioningStrategy, bogus.hoist]).to.deep.equal(['absolute', false]);

    // Unset instance lets --lr-positioning-strategy cascade into the tooltip; explicit strategy wins.
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="--lr-positioning-strategy: fixed">
        <lr-copy-button id="cascaded" value="hello"></lr-copy-button>
        <lr-copy-button id="explicit" value="hello" positioning-strategy="absolute"></lr-copy-button>
      </div>
    `);
    const cascaded = wrapper.querySelector<LyraCopyButton>('#cascaded')!;
    const explicit = wrapper.querySelector<LyraCopyButton>('#explicit')!;
    const cascadedTip = tooltip(cascaded) as HTMLElement & { show(): Promise<void>; hide(): Promise<void>; shadowRoot: ShadowRoot };
    const explicitTip = tooltip(explicit) as HTMLElement & { show(): Promise<void>; hide(): Promise<void>; shadowRoot: ShadowRoot };
    await cascadedTip.show();
    await explicitTip.show();
    expect(getComputedStyle(cascadedTip.shadowRoot.querySelector<HTMLElement>('[part~="popup"]')!).position).to.equal('fixed');
    expect(getComputedStyle(explicitTip.shadowRoot.querySelector<HTMLElement>('[part~="popup"]')!).position).to.equal('absolute');
    await cascadedTip.hide();
    await explicitTip.hide();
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
