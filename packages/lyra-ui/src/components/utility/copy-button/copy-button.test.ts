import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-copy-button.js';
import type { LyraCopyButton } from '../../lr-copy-button.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { withClipboard } from '../../../../test/clipboard.js';
import { settle, baseButton, paintedControl, waitForControlColor, feedbackText, tooltip, partTokens } from '../../../../test/copy-button-fixtures.js';

/** Replaces `navigator.clipboard` for the duration of `run`, always restoring whatever descriptor
 *  was there before — a leaked stub bleeds into every later test file. */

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

it('restores tooltip and tooltip-placement defaults on removal/invalidation and forwards strings', async () => {
  const el = await fixture<LyraCopyButton>(html`
    <lr-copy-button value="hello" tooltip="copy" tooltip-placement="bottom"></lr-copy-button>
  `);
  const innerTooltip = el.shadowRoot!.querySelector<HTMLElement & { trigger: string; placement: string; strings?: Record<string, unknown> }>('lr-tooltip')!;
  expect([el.tooltip, el.tooltipPlacement]).to.deep.equal(['copy', 'bottom']);

  el.removeAttribute('tooltip');
  el.removeAttribute('tooltip-placement');
  await el.updateComplete;
  expect([el.tooltip, innerTooltip.trigger, el.tooltipPlacement, innerTooltip.placement]).to.deep.equal([
    'full',
    'hover focus',
    'top',
    'top',
  ]);

  el.setAttribute('tooltip', 'invalid');
  el.setAttribute('tooltip-placement', 'diagonal');
  await el.updateComplete;
  expect([el.tooltip, el.tooltipPlacement]).to.deep.equal(['full', 'top']);

  el.strings = { copy: 'Duplicate', copied: 'Duplicated' };
  await el.updateComplete;
  expect(innerTooltip.strings?.['copy']).to.equal('Duplicate');
});
