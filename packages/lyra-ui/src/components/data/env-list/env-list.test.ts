import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-env-list.js';
import type { LyraEnvList } from '../../lr-env-list.js';
import { roundedCenterOf as centre } from '../../../../test/geometry.js';

describe('lr-env-list', () => {
  it('defaults to without-reveal=false and without-copy-button=false', async () => {
    const el = (await fixture(html`<lr-env-list></lr-env-list>`)) as LyraEnvList;
    expect(el.withoutReveal).to.be.false;
    expect(el.withoutCopyButton).to.be.false;
    expect(el.hasAttribute('without-reveal')).to.be.false;
    expect(el.hasAttribute('without-copy-button')).to.be.false;
  });

  it('clone-owns and freezes readonly entry snapshots while retaining valid partial input', async () => {
    const source = { name: 'A', value: 'one', secret: false };
    const entries = [source];
    const hostile = {} as { name?: string };
    Object.defineProperty(hostile, 'name', { get: () => { throw new Error('hostile name'); } });
    const el = await fixture<LyraEnvList>(html`<lr-env-list></lr-env-list>`);
    el.entries = [hostile, ...entries] as never;
    source.value = 'mutated';
    entries.push({ name: 'B', value: 'two', secret: false });
    await el.updateComplete;

    expect(el.entries).to.deep.equal([{ name: 'A', value: 'one', secret: false }]);
    expect(Object.isFrozen(el.entries)).to.be.true;
    expect(Object.isFrozen(el.entries[0]!)).to.be.true;
  });

  it('keeps the first unique nonempty name before rendering, reveal state, actions, and events', async () => {
    const el = await fixture<LyraEnvList>(html`<lr-env-list></lr-env-list>`);
    el.entries = [
      { name: '', value: 'blank' },
      { name: '   ', value: 'whitespace' },
      { name: 'TOKEN', value: 'first', secret: true },
      { name: 'TOKEN', value: 'later duplicate', secret: true },
      { name: 'MODE', value: 'production', secret: false },
    ];
    await el.updateComplete;

    expect(el.entries.map((entry) => [entry.name, entry.value])).to.deep.equal([
      ['TOKEN', 'first'],
      ['MODE', 'production'],
    ]);
    expect(el.shadowRoot!.querySelectorAll('[part="name"]').length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[part="value"]').length).to.equal(2);

    const revealEvent = oneEvent(el, 'lr-reveal-change');
    (el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLButtonElement).click();
    expect((await revealEvent as CustomEvent).detail).to.deep.equal({ envName: 'TOKEN', revealed: true });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent?.trim()).to.equal('first');
  });

  it('gives the reveal and copy buttons a :focus-visible outline (regression)', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secret1', secret: true }]}></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    const reveal = el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLElement;
    await focusByKeyboard(reveal);
    expect(getComputedStyle(reveal).outlineStyle).to.equal('solid');
    const copy = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLElement;
    await focusByKeyboard(copy);
    expect(getComputedStyle(copy).outlineStyle).to.equal('solid');
  });

  it('masks a value with a fixed eight-bullet run regardless of value length', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'x', secret: true }, { name: 'TOKEN', value: 'a-much-longer-secret-value', secret: true }]}></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    const values = [...el.shadowRoot!.querySelectorAll('[part="value"]')] as HTMLElement[];
    expect(values[0]!.querySelector('[aria-hidden="true"]')!.textContent).to.equal('•'.repeat(8));
    expect(values[1]!.querySelector('[aria-hidden="true"]')!.textContent).to.equal('•'.repeat(8));
    expect(values[0]!.dataset['masked']).to.equal('true');
  });

  it('exposes the localized hidden-value meaning as text and hides decorative mask glyphs', async () => {
    const el = (await fixture(
      html`<lr-env-list
        .entries=${[{ name: 'API_KEY', value: 'secret', secret: true }]}
        .strings=${{ envListValueHidden: 'Confidential value' }}
      ></lr-env-list>`,
    )) as LyraEnvList;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    const hiddenText = value.querySelector('.sr-only') as HTMLElement | null;
    const mask = value.querySelector('[aria-hidden="true"]') as HTMLElement | null;

    expect(value.querySelectorAll('[aria-label]').length).to.equal(0);
    expect(hiddenText?.textContent).to.equal('Confidential value');
    expect(mask?.textContent).to.equal('•'.repeat(8));
  });

  it('defaults secret to true when omitted', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'X', value: 'plainish' }]}></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="value"]') as HTMLElement).dataset['masked']).to.equal('true');
  });

  it('renders a non-secret value in plain text', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'NODE_ENV', value: 'production', secret: false }]}></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    expect(value.textContent!.trim()).to.equal('production');
    expect(value.dataset['masked']).to.equal('false');
  });

  it('reveal toggle flips masking and emits lr-reveal-change, keyed by name and surviving value-only updates', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secret1', secret: true }]}></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    const reveal = el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLButtonElement;
    const listener = oneEvent(el, 'lr-reveal-change');
    reveal.click();
    const event = (await listener) as CustomEvent<{ envName: string; revealed: boolean }>;
    expect(event.detail).to.deep.equal({ envName: 'API_KEY', revealed: true });
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="value"]') as HTMLElement).textContent!.trim()).to.equal('secret1');
    el.entries = [{ name: 'API_KEY', value: 'secret2', secret: true }];
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="value"]') as HTMLElement).textContent!.trim()).to.equal('secret2');
  });

  it('without-reveal renders no reveal button', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'X', value: 'y' }]} without-reveal></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="reveal-button"]').length).to.equal(0);
  });

  it('remasks revealed secrets when revealability is revoked', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secret', secret: true }]}></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="value"]') as HTMLElement).dataset['masked']).to.equal('false');

    el.withoutReveal = true;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="value"]') as HTMLElement).dataset['masked']).to.equal('true');
    expect(el.shadowRoot!.querySelectorAll('[part="reveal-button"]').length).to.equal(0);
  });

  it('forwards a host aria-label to the populated list and reacts to late changes', async () => {
    const el = (await fixture(
      html`<lr-env-list
        label="Environment"
        aria-label="Deployment variables"
        .entries=${[{ name: 'NODE_ENV', value: 'production', secret: false }]}
      ></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    const base = () => el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base().getAttribute('aria-label')).to.equal('Deployment variables');

    el.setAttribute('aria-label', 'Runtime variables');
    await el.updateComplete;
    expect(base().getAttribute('aria-label')).to.equal('Runtime variables');

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(base().getAttribute('aria-label')).to.equal('Environment');
  });

  it('treats an explicitly empty label as a real override, distinct from an omitted one', async () => {
    const explicit = (await fixture(
      html`<lr-env-list label="" .entries=${[{ name: 'NODE_ENV', value: 'production', secret: false }]}></lr-env-list>`,
    )) as LyraEnvList;
    await explicit.updateComplete;
    expect(explicit.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'NODE_ENV', value: 'production', secret: false }]}></lr-env-list>`,
    )) as LyraEnvList;
    await omitted.updateComplete;
    expect(omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Environment variables',
    );
  });

  it('forwards a host aria-label to an empty-state semantic owner', async () => {
    const el = (await fixture(
      html`<lr-env-list aria-label="Deployment variables"></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('Deployment variables');
  });

  it('omits both row buttons with the plain-HTML without-reveal and without-copy-button attributes', async () => {
    const el = (await fixture(
      html`<lr-env-list without-reveal without-copy-button></lr-env-list>`,
    )) as LyraEnvList;
    expect(el.withoutReveal).to.be.true;
    expect(el.withoutCopyButton).to.be.true;
    el.entries = [{ name: 'X', value: 'y', secret: true }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="reveal-button"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="copy-button"]').length).to.equal(0);
  });

  it('waits for clipboard fulfillment before announcing or emitting a frozen success', async () => {
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let resolveWrite!: () => void;
    const pending = new Promise<void>((resolve) => { resolveWrite = resolve; });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => pending },
    });
    try {
      const el = (await fixture(
        html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secretvalue', secret: true }]}></lr-env-list>`,
      )) as LyraEnvList;
      await el.updateComplete;
      let emitted = false;
      el.addEventListener('lr-copy', () => { emitted = true; });
      const listener = oneEvent(el, 'lr-copy');
      (el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
      await Promise.resolve();
      expect(emitted, 'intent must not be reported as clipboard success').to.be.false;
      expect(document.querySelector('[data-lr-live-region="polite"]')?.textContent ?? '').not.to.contain('Copied!');

      resolveWrite();
      const event = (await listener) as CustomEvent<{ readonly ok: true; readonly text: string }>;
      expect(event.detail).to.deep.equal({ ok: true, text: 'secretvalue' });
      expect(Object.isFrozen(event.detail)).to.be.true;
      expect(document.querySelector('[data-lr-live-region="polite"]')?.textContent ?? '').to.contain('Copied!');
    } finally {
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('lets the visible Copied text name the copy button while feedback shows, then restores the named label', async () => {
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
    try {
      const el = (await fixture(
        html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'v' }]}></lr-env-list>`,
      )) as LyraEnvList;
      const button = () => el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      expect(button().getAttribute('aria-label')).to.equal('Copy API_KEY');
      const listener = oneEvent(el, 'lr-copy');
      button().click();
      await listener;
      await waitUntil(() => button().dataset['copyState'] === 'copied');
      expect(button().hasAttribute('aria-label')).to.equal(false);
      expect(button().textContent!.trim()).to.equal('Copied!');
    } finally {
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('lets only the latest copy report feedback and drops a copy whose entry was replaced', async () => {
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const resolvers: Array<() => void> = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => new Promise<void>((resolve) => { resolvers.push(resolve); }) },
    });
    try {
      const el = (await fixture(
        html`<lr-env-list .entries=${[{ name: 'A', value: '1' }, { name: 'B', value: '2' }]}></lr-env-list>`,
      )) as LyraEnvList;
      const texts: string[] = [];
      el.addEventListener('lr-copy', (event) => texts.push((event as CustomEvent<{ text: string }>).detail.text));
      const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="copy-button"]');
      buttons[0]!.click();
      buttons[1]!.click();
      resolvers[0]!();
      resolvers[1]!();
      await waitUntil(() => texts.length > 0);
      await el.updateComplete;
      expect(texts).to.deep.equal(['2']);

      buttons[0]!.click();
      el.entries = [{ name: 'C', value: '3' }];
      await el.updateComplete;
      resolvers[2]!();
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(texts).to.deep.equal(['2']);
    } finally {
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('localizes clipboard rejection and emits only typed failure outcomes', async () => {
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const error = new Error('platform secret must not be rendered');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw error; } },
    });
    try {
      const el = (await fixture(
        html`<lr-env-list
          .strings=${{ copyFailed: 'Unable to place value on clipboard' }}
          .entries=${[{ name: 'TOKEN', value: 'secretvalue', secret: true }]}
        ></lr-env-list>`,
      )) as LyraEnvList;
      await el.updateComplete;
      let succeeded = false;
      el.addEventListener('lr-copy', () => { succeeded = true; });
      const compatibility = oneEvent(el, 'lr-error');
      const failure = oneEvent(el, 'lr-copy-error');
      (el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
      const [, failureEvent] = await Promise.all([compatibility, failure]) as [Event, CustomEvent<{
        readonly ok: false;
        readonly text: string;
        readonly reason: string;
        readonly error: unknown;
      }>];

      expect(succeeded).to.be.false;
      expect(failureEvent.detail).to.deep.equal({
        ok: false,
        text: 'secretvalue',
        reason: 'failed',
        error,
      });
      expect(Object.isFrozen(failureEvent.detail)).to.be.true;
      const announcement = document.querySelector('[data-lr-live-region="polite"]')?.textContent ?? '';
      expect(announcement).to.contain('Unable to place value on clipboard');
      expect(announcement).not.to.contain(error.message);
    } finally {
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('uses the adopted owner clipboard and fails closed in an ownerless document', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const inertDocument = document.implementation.createHTMLDocument('ownerless');
    const ambientDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    const destinationDescriptor = Object.getOwnPropertyDescriptor(frameWindow.navigator, 'clipboard');
    const ambientWrites: string[] = [];
    const destinationWrites: string[] = [];
    let el: LyraEnvList | undefined;

    try {
      Object.defineProperty(window.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => ambientWrites.push(text) },
      });
      Object.defineProperty(frameWindow.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => destinationWrites.push(text) },
      });
      el = (await fixture(
        html`<lr-env-list .entries=${[{ name: 'TOKEN', value: 'owner-secret', secret: true }]}></lr-env-list>`,
      )) as LyraEnvList;
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      button.click();
      expect(destinationWrites).to.deep.equal(['owner-secret']);
      expect(ambientWrites).to.deep.equal([]);

      el.remove();
      inertDocument.body.append(inertDocument.adoptNode(el));
      button.click();
      expect(ambientWrites, 'an ownerless secret list must not fall back to the ambient clipboard').to.deep.equal([]);
    } finally {
      if (el && el.ownerDocument !== document) document.adoptNode(el);
      el?.remove();
      if (ambientDescriptor) Object.defineProperty(window.navigator, 'clipboard', ambientDescriptor);
      else Reflect.deleteProperty(window.navigator, 'clipboard');
      if (destinationDescriptor) Object.defineProperty(frameWindow.navigator, 'clipboard', destinationDescriptor);
      else Reflect.deleteProperty(frameWindow.navigator, 'clipboard');
      frame.remove();
    }
  });

  it('neither writes the secret nor reports an outcome once the list has left the document', async () => {
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writes: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { writes.push(text); } },
    });
    try {
      const el = (await fixture(
        html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secretvalue', secret: true }]}></lr-env-list>`,
      )) as LyraEnvList;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      const outcomes: string[] = [];
      for (const name of ['lr-copy', 'lr-copy-error']) el.addEventListener(name, () => outcomes.push(name));
      el.remove();
      button.click();
      await el.updateComplete;
      await Promise.resolve();
      expect(writes, 'a detached list has no owner window to copy through').to.deep.equal([]);
      expect(outcomes).to.deep.equal([]);
    } finally {
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('prunes reveal state for names no longer present', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'A', value: '1', secret: true }]}></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLButtonElement).click();
    el.entries = [{ name: 'B', value: '2', secret: true }, { name: 'A', value: '1', secret: true }];
    await el.updateComplete;
    // A new entry named "A" after "B" got re-added -- pruned reveal state means it's masked again.
    const values = [...el.shadowRoot!.querySelectorAll('[part="value"]')] as HTMLElement[];
    expect(values[1]!.dataset['masked']).to.equal('true');
  });

  it('renders lr-empty when entries is empty', async () => {
    const el = (await fixture(html`<lr-env-list></lr-env-list>`)) as LyraEnvList;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-empty')).to.exist;
  });

  it('is accessible with masked and revealed entries', async () => {
    const el = (await fixture(
      html`<lr-env-list .entries=${[{ name: 'A', value: '1', secret: true }, { name: 'B', value: '2', secret: false }]}></lr-env-list>`,
    )) as LyraEnvList;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  describe('--lr-env-list-reveal-active-bg / -border', () => {
    const pressedFixture = async (): Promise<LyraEnvList> => {
      const el = (await fixture(
        html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secret', secret: true }]}></lr-env-list>`,
      )) as LyraEnvList;
      await el.updateComplete;
      (el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLButtonElement).click();
      await el.updateComplete;
      return el;
    };

    it('retints the pressed reveal button background and border via the cssprops', async () => {
      const el = await pressedFixture();
      el.style.setProperty('--lr-env-list-reveal-active-bg', 'rgb(10, 20, 30)');
      el.style.setProperty('--lr-env-list-reveal-active-border-color', 'rgb(40, 50, 60)');
      const btn = el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLElement;
      expect(getComputedStyle(btn).backgroundColor).to.equal('rgb(10, 20, 30)');
      expect(getComputedStyle(btn).borderTopColor).to.equal('rgb(40, 50, 60)');
    });

    it('renders byte-identically to the token defaults when unset', async () => {
      const el = await pressedFixture();
      const btn = el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLElement;
      const bg = getComputedStyle(btn).backgroundColor;
      const border = getComputedStyle(btn).borderTopColor;
      el.style.setProperty('--lr-env-list-reveal-active-bg', 'var(--lr-color-brand-quiet)');
      el.style.setProperty('--lr-env-list-reveal-active-border-color', 'var(--lr-color-brand)');
      expect(getComputedStyle(btn).backgroundColor).to.equal(bg);
      expect(getComputedStyle(btn).borderTopColor).to.equal(border);
    });
  });

  it('renders the reveal-button and copy-button hover state', async () => {
    const el = await fixture<LyraEnvList>(html`
      <lr-env-list
        style="--lr-color-brand-quiet: rgb(1, 2, 3)"
        .entries=${[{ name: 'API_KEY', value: 'secret', secret: true }]}
      ></lr-env-list>
    `);
    const buttons = [
      el.shadowRoot!.querySelector<HTMLElement>('[part="reveal-button"]')!,
      el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!,
    ];

    for (const button of buttons) {
      const rect = button.getBoundingClientRect();
      try {
        await sendMouse({
          type: 'move',
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        await waitUntil(
          () => getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)',
          `${button.getAttribute('part')} never painted its hover background`,
        );
      } finally {
        await resetMouse();
      }
    }
  });

  it('fully resets native button foreground and chrome for an explicit dark theme', async () => {
    const el = await fixture<LyraEnvList>(html`
      <lr-env-list data-lr-theme-scope
        style="color-scheme:dark; --lr-color-text:rgb(240, 241, 242); --lr-color-border:rgb(80, 81, 82)"
        .entries=${[{ name: 'A', value: 'one' }]}
      ></lr-env-list>
    `);
    const reveal = el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLButtonElement;
    const copy = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
    for (const button of [reveal, copy]) {
      const computed = getComputedStyle(button);
      expect(computed.color).to.equal('rgb(240, 241, 242)');
      expect(computed.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
      expect(computed.borderTopColor).to.equal('rgb(80, 81, 82)');
      expect(computed.fontFamily).to.equal(getComputedStyle(el).fontFamily);
    }
  });

  it('contains long unbroken names, revealed values, and action labels in a 320px allocation', async () => {
    const token = `ENV_${'IDENTIFIER'.repeat(40)}`;
    const wrapper = (await fixture(html`
      <div style="inline-size: 320px; max-inline-size: 320px;">
        <lr-env-list .entries=${[{ name: token, value: token, secret: true }]}></lr-env-list>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-env-list') as LyraEnvList;
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLButtonElement).click();
    await el.updateComplete;

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(Math.ceil(base.getBoundingClientRect().width) + 1);
    for (const part of ['name', 'value-cell', 'value', 'reveal-button', 'copy-button']) {
      const node = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
      expect(node.scrollWidth, part).to.be.at.most(Math.ceil(node.getBoundingClientRect().width) + 1);
    }
  });
});

it('renders the masked-value announcement visually hidden, not as visible text', async () => {
  // Without the shared `srOnly` sheet adopted into this shadow root, "Value hidden" painted as
  // ordinary text right beside the mask glyphs.
  const el = (await fixture(
    html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secret1', secret: true }]}></lr-env-list>`,
  )) as LyraEnvList;
  await el.updateComplete;

  const marker = el.shadowRoot!.querySelector('.sr-only') as HTMLElement;
  const rect = marker.getBoundingClientRect();
  expect(rect.width, 'sr-only marker width').to.be.at.most(1);
  expect(rect.height, 'sr-only marker height').to.be.at.most(1);
});

describe('explicitly empty host aria-label', () => {
  it('keeps the list explicitly unnamed instead of falling back to the label property', async () => {
    const entries = [{ name: 'NODE_ENV', value: 'production', secret: false }];
    const explicit = (await fixture(
      html`<lr-env-list label="Environment" aria-label="" .entries=${entries}></lr-env-list>`,
    )) as LyraEnvList;
    await explicit.updateComplete;
    const base = explicit.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('aria-label')).to.equal(true);
    expect(base.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(
      html`<lr-env-list label="Environment" .entries=${entries}></lr-env-list>`,
    )) as LyraEnvList;
    await omitted.updateComplete;
    expect(omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Environment');
  });
});

it('keeps a hover tint on a revealed toggle, not only on the hidden ones', async () => {
  const el = (await fixture(html`
    <lr-env-list .entries=${[
      { name: 'TOKEN_A', value: 'aaa', secret: true },
      { name: 'TOKEN_B', value: 'bbb', secret: true },
    ]}></lr-env-list>
  `)) as LyraEnvList;
  await el.updateComplete;
  const buttons = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="reveal-button"]'));
  expect(buttons).to.have.lengthOf(2);
  buttons[0]!.click();
  await el.updateComplete;
  const [revealed, hidden] = buttons as [HTMLElement, HTMLElement];
  await resetMouse();
  const revealedRest = getComputedStyle(revealed).backgroundColor;
  const hiddenRest = getComputedStyle(hidden).backgroundColor;
  try {
    await sendMouse({ type: 'move', position: centre(hidden) });
    await waitUntil(
      () => getComputedStyle(hidden).backgroundColor !== hiddenRest,
      'a hidden-value reveal toggle never picked up a hover tint',
    );
    await sendMouse({ type: 'move', position: centre(revealed) });
    await waitUntil(
      () => getComputedStyle(revealed).backgroundColor !== revealedRest,
      'the revealed toggle stayed on its pressed fill under the pointer -- and since that fill is ' +
        'the same brand-quiet the hover uses, it reads exactly like a hovered hidden row',
    );
  } finally {
    await resetMouse();
  }
});

it('reads its reveal/copy button border widths from --lr-border-width-thin, not the generic --lr-size-1px scale (regression: theming purpose)', async () => {
  const el = (await fixture(html`
    <lr-env-list data-lr-theme-scope
      .entries=${[{ name: 'API_KEY', value: 'secret1', secret: true }]}
      style="--lr-theme-border-width-thin: 11px; --lr-theme-size-1px: 21px;"
    ></lr-env-list>
  `)) as LyraEnvList;
  await el.updateComplete;
  const reveal = el.shadowRoot!.querySelector('[part="reveal-button"]') as HTMLElement;
  const copy = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLElement;
  // A consumer retuning the documented --lr-theme-border-width-thin input must move these
  // borders; retuning the unrelated --lr-theme-size-1px sizing scale must not.
  expect(getComputedStyle(reveal).borderTopWidth).to.equal('11px');
  expect(getComputedStyle(copy).borderTopWidth).to.equal('11px');
});

it('treats re-assigning the same entries array as no change', async () => {
  const entries = [{ name: 'API_KEY', value: 'secret', secret: true }];
  const el = await fixture<LyraEnvList>(html`<lr-env-list .entries=${entries}></lr-env-list>`);
  el.entries = entries;
  expect(el.isUpdatePending).to.equal(false);
});

it('names the reveal toggle by its action and carries no pressed state', async () => {
  const el = await fixture<LyraEnvList>(html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secret', secret: true }]}></lr-env-list>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reveal-button"]')!;
  const before = button.textContent!.trim();
  button.click();
  await el.updateComplete;
  expect([before, button.textContent!.trim(), button.hasAttribute('aria-pressed')]).to.deep.equal(['Reveal API_KEY', 'Hide API_KEY', false]);
});

it('deepens a masked reveal button while it is pressed', async () => {
  const el = await fixture<LyraEnvList>(html`<lr-env-list data-lr-theme-scope style="--lr-transition-fast: 0s" .entries=${[{ name: 'API_KEY', value: 'secret', secret: true }]}></lr-env-list>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reveal-button"]')!;
  const rect = button.getBoundingClientRect();
  try {
    await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
    await waitUntil(() => button.matches(':hover'));
    const hover = getComputedStyle(button).backgroundColor;
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'));
    expect(getComputedStyle(button).backgroundColor).to.not.equal(hover);
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('does not schedule an update when the same entries array is re-assigned', async () => {
  const entries = [{ name: 'A', value: '1' }];
  const el = await fixture<LyraEnvList>(html`<lr-env-list .entries=${entries}></lr-env-list>`);
  el.entries = entries;
  expect(el.isUpdatePending).to.equal(false);
});

describe('.strings overrides (every localize() key)', () => {
  // Every key <lr-env-list> passes to this.localize() gets a distinctive marker (placeholders kept),
  // and each one is proven to reach the rendered DOM or the announcement sink.
  const STRINGS = {
    envListLabel: 'LIST-MARKER',
    noData: 'EMPTY-MARKER',
    envListValueHidden: 'HIDDEN-MARKER',
    envListReveal: 'REVEAL[{name}]',
    envListHide: 'HIDE[{name}]',
    envListCopy: 'COPY-NAME[{name}]',
    copy: 'COPY-MARKER',
    copied: 'COPIED-MARKER',
    copyFailed: 'COPY-FAILED-MARKER',
    envListLimit: 'LIMIT[{count}|{omitted}]',
  };
  const politeText = () => document.querySelector('[data-lr-live-region="polite"]')?.textContent ?? '';

  it('routes the label, empty, hidden, reveal/hide, copy and limit keys to the rendered DOM', async () => {
    const empty = await fixture<LyraEnvList>(html`<lr-env-list .strings=${STRINGS}></lr-env-list>`);
    expect(empty.shadowRoot!.querySelector('lr-empty')!.getAttribute('heading')).to.equal('EMPTY-MARKER');
    expect(empty.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('LIST-MARKER');

    const el = await fixture<LyraEnvList>(
      html`<lr-env-list .strings=${STRINGS} .entries=${[{ name: 'API_KEY', value: 'v' }]}></lr-env-list>`,
    );
    const root = el.shadowRoot!;
    expect(root.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('LIST-MARKER');
    expect(root.querySelector('[part="value"] .sr-only')!.textContent!.trim()).to.equal('HIDDEN-MARKER');
    const reveal = root.querySelector<HTMLButtonElement>('[part="reveal-button"]')!;
    expect(reveal.textContent!.trim()).to.equal('REVEAL[API_KEY]');
    reveal.click();
    await el.updateComplete;
    expect(reveal.textContent!.trim()).to.equal('HIDE[API_KEY]');
    const copy = root.querySelector('[part="copy-button"]')!;
    expect(copy.getAttribute('aria-label')).to.equal('COPY-NAME[API_KEY]');
    expect(copy.textContent!.trim()).to.equal('COPY-MARKER');

    const many = Array.from({ length: 10_002 }, (_, i) => ({ name: `K${i}`, value: 'v' }));
    const limited = await fixture<LyraEnvList>(html`<lr-env-list .strings=${STRINGS} .entries=${many}></lr-env-list>`);
    expect(limited.shadowRoot!.querySelector('[part="limit"]')!.textContent!.trim()).to.equal('LIMIT[500|9,502]');
  });

  for (const ok of [true, false]) {
    it(`routes the ${ok ? 'copied' : 'copyFailed'} key to the button and the announcement sink`, async () => {
      const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async () => { if (!ok) throw new Error('denied'); } },
      });
      try {
        const el = await fixture<LyraEnvList>(
          html`<lr-env-list .strings=${STRINGS} .entries=${[{ name: 'API_KEY', value: 'v' }]}></lr-env-list>`,
        );
        const marker = ok ? 'COPIED-MARKER' : 'COPY-FAILED-MARKER';
        const settled = oneEvent(el, ok ? 'lr-copy' : 'lr-copy-error');
        el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!.click();
        await settled;
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="copy-button"]')!.textContent!.trim()).to.equal(marker);
        await waitUntil(() => politeText().includes(marker), 'copy outcome never announced');
      } finally {
        if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
        else Reflect.deleteProperty(navigator, 'clipboard');
      }
    });
  }
});

describe('lr-env-list fail-closed secret, action guards, and atomic snapshots', () => {
  it('fails closed to masked for non-boolean secret values while keeping explicit false unmasked', async () => {
    const el = await fixture<LyraEnvList>(html`<lr-env-list></lr-env-list>`);
    el.entries = [
      { name: 'NULL_SECRET', value: 's1', secret: null },
      { name: 'EMPTY_SECRET', value: 's2', secret: '' },
      { name: 'ZERO_SECRET', value: 's3', secret: 0 },
      { name: 'NAN_SECRET', value: 's4', secret: Number.NaN },
      { name: 'PLAIN_VAR', value: 'visible', secret: false },
    ] as unknown as LyraEnvList['entries'];
    await el.updateComplete;

    expect(el.entries).to.deep.equal([
      { name: 'NULL_SECRET', value: 's1' },
      { name: 'EMPTY_SECRET', value: 's2' },
      { name: 'ZERO_SECRET', value: 's3' },
      { name: 'NAN_SECRET', value: 's4' },
      { name: 'PLAIN_VAR', value: 'visible', secret: false },
    ]);
    const values = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="value"]'));
    expect(values.map((node) => node.dataset['masked'])).to.deep.equal(['true', 'true', 'true', 'true', 'false']);
    expect(el.shadowRoot!.querySelectorAll('[part="reveal-button"]').length).to.equal(4);
    expect(values[4]!.textContent!.trim()).to.equal('visible');
  });

  it('guards reveal toggles against withoutReveal, disconnect, and stale entries', async () => {
    const el = await fixture<LyraEnvList>(
      html`<lr-env-list .entries=${[{ name: 'API_KEY', value: 'secret1', secret: true }]}></lr-env-list>`,
    );
    await el.updateComplete;
    const events: Array<{ envName: string; revealed: boolean }> = [];
    el.addEventListener('lr-reveal-change', (event) => {
      events.push((event as CustomEvent<{ envName: string; revealed: boolean }>).detail);
    });

    const revealButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reveal-button"]')!;
    el.withoutReveal = true;
    revealButton.click();
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!.dataset['masked']).to.equal('true');

    el.withoutReveal = false;
    await el.updateComplete;
    const staleButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reveal-button"]')!;
    el.entries = [{ name: 'API_KEY', value: 'secret1', secret: false }];
    staleButton.click();
    await el.updateComplete;
    expect(events).to.deep.equal([]);

    el.entries = [{ name: 'API_KEY', value: 'secret1', secret: true }];
    await el.updateComplete;
    const detachedButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reveal-button"]')!;
    el.remove();
    detachedButton.click();
    expect(events).to.deep.equal([]);
  });

  it('guards copy actions against withoutCopyButton, stale entries, capability-read mutations, and clears feedback', async () => {
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writes: string[] = [];
    let mutateOnRead: (() => void) | undefined;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get() {
        mutateOnRead?.();
        return {
          writeText: async (text: string) => {
            writes.push(text);
          },
        };
      },
    });
    try {
      const el = await fixture<LyraEnvList>(
        html`<lr-env-list .entries=${[{ name: 'TOKEN', value: 'v1', secret: true }]}></lr-env-list>`,
      );
      await el.updateComplete;
      const outcomes: string[] = [];
      for (const type of ['lr-copy', 'lr-copy-error']) el.addEventListener(type, () => outcomes.push(type));

      const copyButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
      el.withoutCopyButton = true;
      copyButton.click();
      await Promise.resolve();
      await el.updateComplete;
      expect(writes).to.deep.equal([]);
      expect(outcomes).to.deep.equal([]);

      el.withoutCopyButton = false;
      await el.updateComplete;
      const staleCopy = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
      el.entries = [{ name: 'TOKEN', value: 'v2', secret: true }];
      staleCopy.click();
      await Promise.resolve();
      await el.updateComplete;
      expect(writes).to.deep.equal([]);
      expect(outcomes).to.deep.equal([]);

      const activeCopy = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
      mutateOnRead = () => {
        el.withoutCopyButton = true;
      };
      activeCopy.click();
      await Promise.resolve();
      await el.updateComplete;
      mutateOnRead = undefined;
      expect(writes).to.deep.equal([]);
      expect(outcomes).to.deep.equal([]);

      el.withoutCopyButton = false;
      await el.updateComplete;
      const liveCopy = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
      const copied = oneEvent(el, 'lr-copy');
      liveCopy.click();
      await copied;
      await waitUntil(() => el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')?.dataset['copyState'] === 'copied');
      el.withoutCopyButton = true;
      await el.updateComplete;
      el.withoutCopyButton = false;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!.dataset['copyState']).to.equal(undefined);
    } finally {
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('reports unsupported copy failure in an ownerless connected document', async () => {
    const inertDocument = document.implementation.createHTMLDocument('ownerless');
    const el = await fixture<LyraEnvList>(
      html`<lr-env-list .entries=${[{ name: 'TOKEN', value: 'v1', secret: true }]}></lr-env-list>`,
    );
    await el.updateComplete;
    try {
      inertDocument.body.append(inertDocument.adoptNode(el));
      const failure = oneEvent(el, 'lr-copy-error');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!.click();
      const event = (await failure) as CustomEvent<{ readonly ok: false; readonly reason: string }>;
      expect(event.detail.ok).to.equal(false);
      expect(event.detail.reason).to.equal('unsupported');
    } finally {
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
    }
  });

  it('keeps entries and omitted limit notice atomic when a proxy replaces entries reentrantly', async () => {
    const el = await fixture<LyraEnvList>(html`<lr-env-list></lr-env-list>`);
    const replacement = [{ name: 'FRESH', value: 'live', secret: false }];
    const oversized = new Array<unknown>(10_005);
    oversized[0] = { name: 'STALE', value: 'old', secret: false };
    const reentrant = new Proxy(oversized, {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') el.entries = replacement;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });

    el.entries = reentrant as unknown as LyraEnvList['entries'];
    await el.updateComplete;

    expect(el.entries).to.deep.equal([{ name: 'FRESH', value: 'live', secret: false }]);
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
    el.entries = el.entries;
    expect(el.isUpdatePending).to.equal(false);
  });

  it('distinguishes hovered, active, and revealed buttons under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await fixture<LyraEnvList>(html`
        <lr-env-list
          style="--lr-transition-interactive: none"
          .entries=${[{ name: 'API_KEY', value: 'secret', secret: true }]}
        ></lr-env-list>
      `);
      const reveal = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reveal-button"]')!;
      const copy = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
      const restBg = getComputedStyle(reveal).backgroundColor;

      await hoverUntilMatched(copy, 'copy button did not enter :hover');
      const hoverWidth = Number.parseFloat(getComputedStyle(copy).outlineWidth);
      expect(getComputedStyle(copy).outlineStyle).to.equal('solid');
      expect(hoverWidth).to.be.greaterThan(0);

      await sendMouse({ type: 'down' });
      await waitUntil(() => copy.matches(':active'));
      expect(Number.parseFloat(getComputedStyle(copy).outlineWidth)).to.be.greaterThan(hoverWidth);
      await sendMouse({ type: 'up' });
      await resetMouse();

      reveal.click();
      await el.updateComplete;
      expect(getComputedStyle(reveal).backgroundColor).to.not.equal(restBg);
      await hoverUntilMatched(reveal, 'revealed button did not enter :hover');
      expect(getComputedStyle(reveal).outlineStyle).to.equal('solid');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
