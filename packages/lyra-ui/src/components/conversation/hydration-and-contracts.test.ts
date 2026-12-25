import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../test/expected-dev-warnings.js';
import type { LyraChatComposer } from './chat-composer/chat-composer.class.js';
import type { LyraConversationItem } from './conversation-item/conversation-item.class.js';
import type { LyraGenerationMetrics } from './generation-metrics/generation-metrics.class.js';
import type { LyraPromptInput } from './prompt-input/prompt-input.class.js';
import type { LyraThreadList } from './thread-list/thread-list.class.js';
import '../lr-branch-picker.js';
import '../lr-chat-composer.js';
import '../lr-conversation-item.js';
import '../lr-generation-metrics.js';
import '../lr-message-actions.js';
import '../lr-model-settings-panel.js';
import '../lr-prompt-input.js';
import '../lr-push-to-talk.js';
import '../lr-realtime-session.js';
import '../lr-suggestion-chips.js';
import '../lr-thread-list.js';

/** Mounts `markup` as a server-rendered element: its declarative shadow root holds `shadow`. */
async function hydrating<T extends HTMLElement>(name: string, attributes: string, shadow: string): Promise<T> {
  // These fixtures carry server markup without the hydration support, which re-renders it.
  expectDevWarning('lyra-hydration:unpatched');
  const wrap = await fixture<HTMLDivElement>(html`<div></div>`);
  wrap.setHTMLUnsafe(`<${name} ${attributes}><template shadowrootmode="open">${shadow}</template></${name}>`);
  return wrap.firstElementChild as T;
}

describe('hydrating clock-dependent text', () => {
  it('lr-conversation-item shows the server timestamp first, then its own', async () => {
    const item = await hydrating<LyraConversationItem>('lr-conversation-item', 'label="Chat"',
      '<time part="timestamp">server text</time>');
    item.timestamp = Date.UTC(2020, 0, 2, 3, 4);
    const seen: string[] = [];
    const record = () => {
      const text = item.shadowRoot!.querySelector('[part="timestamp"]')?.textContent?.trim();
      if (text && seen.at(-1) !== text) seen.push(text);
    };
    const observer = new MutationObserver(record);
    observer.observe(item.shadowRoot!, { subtree: true, childList: true, characterData: true });
    try {
      await waitUntil(() => seen.length >= 2, `the timestamp showed only ${JSON.stringify(seen)}`);
    } finally {
      observer.disconnect();
    }
    expect(seen[0]).to.equal('server text');
    expect(seen[1]).to.not.equal('server text');
  });

  it('lr-generation-metrics reads zero until hydration completes', async () => {
    const metrics = await hydrating<LyraGenerationMetrics>('lr-generation-metrics',
      `status="running" started-at="${Date.now() - 65_000}"`, '');
    await metrics.updateComplete;
    const elapsed = () => metrics.shadowRoot!.querySelector('[part="elapsed"]')!.textContent!;
    expect(elapsed()).to.match(/^0(\.0)?s$/);
    await waitUntil(() => /1m/.test(elapsed()), 'the elapsed time never caught up');
  });

  it('lr-thread-list lists threads without date groups until hydration completes', async () => {
    const list = await hydrating<LyraThreadList>('lr-thread-list', '', '');
    list.threads = [{ id: 'a', title: 'A', timestamp: Date.now() }];
    await list.updateComplete;
    const headings = () => list.shadowRoot!.querySelector('lr-virtual-list')!.items
      .filter((item) => (item as { kind: string }).kind === 'group').length;
    expect(headings()).to.equal(0);
    await waitUntil(() => headings() === 1, 'the date group never appeared');
  });
});

describe('prompt suggestions', () => {
  it('renders the suggestion popup only when suggestions are configured', async () => {
    const prompt = await fixture<LyraPromptInput>(html`<lr-prompt-input></lr-prompt-input>`);
    expect(prompt.shadowRoot!.querySelector('lr-mention-popover') === null).to.equal(true);
    expect(customElements.get('lr-mention-popover') === undefined, 'no popover is loaded before suggestions exist').to.equal(true);
    prompt.mentionItems = [{ suggestionId: 'ada', label: 'Ada' }];
    await prompt.updateComplete;
    const popover = prompt.shadowRoot!.querySelector('lr-mention-popover')!;
    expect(customElements.get('lr-mention-popover')).to.not.equal(undefined);
    expect(popover.matches(':defined')).to.equal(true);
  });
});

describe('composer validity while barred', () => {
  it('drops aria-invalid while read-only and restores it when editable', async () => {
    const composer = await fixture<LyraChatComposer>(html`<lr-chat-composer required></lr-chat-composer>`);
    const input = composer.shadowRoot!.querySelector('textarea')!;
    composer.setCustomValidity('bad');
    composer.reportValidity();
    composer.requestUpdate();
    await composer.updateComplete;
    expect(input.getAttribute('aria-invalid')).to.equal('true');
    composer.readonly = true;
    await composer.updateComplete;
    expect(input.getAttribute('aria-invalid')).to.equal('false');
    composer.readonly = false;
    await composer.updateComplete;
    expect(input.getAttribute('aria-invalid')).to.equal('true');
  });
});

describe('host names', () => {
  for (const [name, setup, selector] of [
    ['lr-push-to-talk', '', '[part="trigger"]'],
    ['lr-branch-picker', 'count="3"', '[part="base"]'],
    ['lr-suggestion-chips', '', '[part="base"]'],
  ] as const) {
    it(`${name} ignores a whitespace-only host aria-label`, async () => {
      const el = await fixture<HTMLElement & { updateComplete: Promise<boolean>; suggestions?: unknown }>(
        `<${name} ${setup} aria-label="   "></${name}>`);
      if (name === 'lr-suggestion-chips') el.suggestions = [{ suggestionId: 'one', label: 'One' }];
      await el.updateComplete;
      const label = el.shadowRoot!.querySelector(selector)!.getAttribute('aria-label');
      expect(label?.trim()).to.not.equal('');
    });
  }
});

describe('strings forwarding', () => {
  for (const [name, setup, child] of [
    ['lr-prompt-input', (el: { modelCatalog: unknown }) => { el.modelCatalog = [{ id: 'm', label: 'M' }]; }, 'lr-model-select'],
    ['lr-prompt-input', () => undefined, 'lr-chat-composer'],
    ['lr-model-settings-panel', () => undefined, 'lr-slider'],
    ['lr-realtime-session', () => undefined, 'lr-push-to-talk'],
  ] as const) {
    it(`${name} hands its overrides to its ${child}`, async () => {
      const el = await fixture<HTMLElement & { strings: object; updateComplete: Promise<boolean> }>(`<${name}></${name}>`);
      setup(el as never);
      el.strings = { copy: 'Kopie' };
      await el.updateComplete;
      const nested = el.shadowRoot!.querySelector(child) as unknown as { strings: { copy?: string } } | null;
      expect(nested, `no ${child} rendered`).to.not.equal(null);
      expect(nested!.strings.copy).to.equal('Kopie');
    });
  }
});
