import { elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../lyra-ui/test/announcements.js';
import { expectLocaleFallback } from '../../../lyra-ui/test/expected-locale-fallbacks.js';
import { enterForcedColors, setForcedColors } from '../../../lyra-ui/test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../lyra-ui/test/wtr-mouse.js';
import { LYRA_DEFAULT_STRINGS } from '@aceshooting/lyra-ui/localization.js';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { HistorySummary } from '@aceshooting/lyra-live/history.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { LYRA_LIVE_STRINGS } from '@aceshooting/lyra-live/localization.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { JsonValue, LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, doneEvent, fakeTransport, gate, loadDeferredParts, memoryStore, providerFetch, sendAndWait, serverConfig, submit, textStream, toolStream, transcript, waitFor } from './fake-transport.js';

const NAMESPACE = 'lyra-live-reliability';
const MODELS = [{ id: 'model-a', label: 'Model A' }];
const EXPECTED_LOCALE_KEYS = [...Object.keys(LYRA_LIVE_STRINGS), ...Object.keys(LYRA_DEFAULT_STRINGS)];
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;

describe('lr-live-chat reliability, i18n, focus, and forced-colors', () => {
  before(loadDeferredParts);
  afterEach(async () => {
    createKeyStorage({ namespace: NAMESPACE }).forget('openai');
    await resetMouse();
    await setForcedColors('none').catch(() => undefined);
  });

  it('announces liveReplyComplete instead of raw chatCompleteAnnounce on empty non-dashboard replies', async () => {
    const transport = fakeTransport({
      config: serverConfig(MODELS),
      turns: [[doneEvent('Q', '')]],
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await elementUpdated(element);
    await sendAndWait(element, 'Q');
    await waitUntil(() => sinkTexts().length > 0, 'announcement emitted');
    expect(sinkTexts()).to.not.include('chatCompleteAnnounce');
    expect(sinkTexts()).to.include('Response complete');
  });

  it('formats multi-tool steps with locale list formatting and parameterizes cut-reply announcements', async () => {
    expectLocaleFallback('ja', EXPECTED_LOCALE_KEYS);
    const transport = fakeTransport({
      config: serverConfig(MODELS),
      turns: [[
        { type: 'tool', id: 'c1', name: 'sales', state: 'running' },
        { type: 'tool', id: 'c1', name: 'sales', state: 'done' },
        { type: 'tool', id: 'c2', name: 'users', state: 'running' },
        { type: 'tool', id: 'c2', name: 'users', state: 'done' },
        { type: 'text', text: 'Partial' },
        { ...doneEvent('Q', 'Partial'), stopReason: 'max-tokens' },
      ]],
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat lang="ja" mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    element.strings = { liveReplyWithNotice: '{reply} / {notice}', liveReplyCut: 'Cut' };
    await elementUpdated(element);
    await sendAndWait(element, 'Q');
    await elementUpdated(element);
    const summary = shadow(element, '[part~="steps"]')?.getAttribute('summary') ?? '';
    expect(summary).to.not.include('sales, users');
    expect(summary).to.include('、');
    await waitUntil(() => sinkTexts().includes('Partial / Cut'), 'parameterized cut announcement');
  });

  it('forwards .strings to composed children, wires liveSend/liveStop/liveHistoryClose, and passes cancelLabel to confirm()', async () => {
    const items: HistorySummary[] = [{ conversationId: 'conv123456', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', firstPrompt: 'One', turns: 1 }];
    const store = memoryStore();
    store.list = async () => items;
    const transport = fakeTransport({
      config: serverConfig(MODELS),
      turns: [[{ type: 'text', text: 'Answer' }, doneEvent('Question', 'Answer')]],
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport} .history=${store}></lr-live-chat>`);
    element.strings = {
      liveSend: 'Ask now',
      liveStop: 'Halt',
      liveHistoryClose: 'Dismiss history',
      copy: 'Copier',
      cancel: 'Annuler',
    };
    await elementUpdated(element);
    await sendAndWait(element, 'Question');
    await elementUpdated(element);

    const composer = composerOf(element) as HTMLElement & { updateComplete: Promise<unknown>; strings?: Record<string, unknown> };
    await composer.updateComplete;
    expect(composer.strings?.['sendMessage']).to.equal('Ask now');
    expect(composer.strings?.['stopGenerating']).to.equal('Halt');

    const copyButton = element.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown>; strings?: Record<string, unknown> }>('lr-chat-message[message-role="user"] > lr-copy-button')!;
    await copyButton.updateComplete;
    expect(copyButton.strings?.['copy']).to.equal('Copier');

    shadow(element, '[data-action="history"]')!.click();
    await waitFor(element, '[data-delete="conv123456"]');
    const historyDialog = shadow(element, '[part~="history"]') as HTMLElement & { updateComplete: Promise<unknown>; strings?: Record<string, unknown> };
    await historyDialog.updateComplete;
    expect(historyDialog.strings?.['close']).to.equal('Dismiss history');

    shadow(element, '[data-delete="conv123456"]')!.click();
    await waitUntil(() => document.querySelector('[data-lr-confirm-action="cancel"]') !== null, 'confirm dialog shown', { timeout: 3000 });
    const cancelText = document.querySelector('[data-lr-confirm-action="cancel"]')?.textContent?.trim();
    expect(cancelText).to.equal('Annuler');
    document.querySelector<HTMLElement>('[data-lr-confirm-action="cancel"]')!.click();
    await waitUntil(() => document.querySelector('[data-lr-confirm-action]') === null, 'confirm closed', { timeout: 3000 });

    // Explicit composer/dialog keys override default liveSend/liveHistoryClose when supplied.
    element.strings = { sendMessage: 'Envoyer', close: 'Fermer' };
    await elementUpdated(element);
    await composer.updateComplete;
    await historyDialog.updateComplete;
    expect(composer.strings?.['sendMessage']).to.equal('Envoyer');
    expect(historyDialog.strings?.['close']).to.equal('Fermer');
  });

  it('contains native copy, cut, and copy-button lr-error events inside the element', async () => {
    const transport = fakeTransport({
      config: serverConfig(MODELS),
      turns: [[{ type: 'text', text: 'Secret reply' }, doneEvent('Secret prompt', 'Secret reply')]],
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await elementUpdated(element);
    await sendAndWait(element, 'Secret prompt');
    await elementUpdated(element);

    const leaked: string[] = [];
    const onLeaked = (event: Event): void => { leaked.push(event.type); };
    for (const type of ['copy', 'cut', 'lr-error']) document.addEventListener(type, onLeaked);
    try {
      const composer = composerOf(element);
      const copyButton = element.shadowRoot!.querySelector<HTMLElement>('lr-chat-message[message-role="user"] > lr-copy-button')!;
      composer.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, composed: true }));
      composer.dispatchEvent(new ClipboardEvent('cut', { bubbles: true, composed: true }));
      copyButton.dispatchEvent(new CustomEvent('lr-error', { bubbles: true, composed: true }));
    } finally {
      for (const type of ['copy', 'cut', 'lr-error']) document.removeEventListener(type, onLeaked);
    }
    expect(leaked).to.deep.equal([]);
  });

  it('survives hostile caller props, throwing callbacks, circular quickTools, prototype error codes, and malformed dashboard events', async () => {
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    const transport = fakeTransport({
      config: serverConfig(MODELS),
      turns: [
        [{ type: 'dashboard', title: 'Bad', view: { version: '1' } as unknown as JsonValue }, { type: 'text', text: 'Recovered' }, doneEvent('Q', 'Recovered')],
        [{ type: 'error', code: 'constructor' as unknown as 'failed' }],
      ],
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    element.modes = null as unknown as [];
    element.examples = null as unknown as [];
    element.exportFormats = null as unknown as [];
    element.viewOptions = null as unknown as {};
    element.toolLabel = () => { throw new Error('label boom'); };
    element.errorText = () => { throw new Error('errorText boom'); };
    element.quickTools = null as unknown as [];
    await elementUpdated(element);
    element.quickTools = [{ name: 'inspect', input: circular as unknown as null }];
    await elementUpdated(element);

    // Malformed dashboard missing `root` must not crash countNodes or break the turn.
    await sendAndWait(element, 'Q');
    await elementUpdated(element);
    expect(element.shadowRoot?.textContent ?? '').to.include('Recovered');

    // Circular quickTool input must not throw synchronously.
    const quickChip = element.shadowRoot!.querySelector<HTMLElement>('.quick-tools')!;
    for (let press = 0; press < 2; press += 1) quickChip.dispatchEvent(new CustomEvent('lr-suggestion-select', { detail: { suggestionId: 'tool-0' }, bubbles: true, composed: true }));
    await elementUpdated(element);

    // Prototype key error code `'constructor'` must render localized fallback, never blank.
    await submit(element, 'Second');
    await waitFor(element, '[part~="error"]');
    const errorText = shadow(element, '[part~="error"] p')?.textContent?.trim() ?? '';
    expect(errorText.length).to.be.greaterThan(0);
    expect(errorText).to.include('Something went wrong');
  });

  it('does not emit lr-live-error on disconnect mid-turn, guards concurrent retry(), and ignores confirmed delete after disconnect', async () => {
    let releaseTurn!: () => void;
    const slowTurn = new Promise<void>(resolve => { releaseTurn = resolve; });
    const errors: string[] = [];
    const transport = {
      mode: 'server' as const,
      async config() { return serverConfig(MODELS); },
      async *send(_req: unknown, signal: AbortSignal): AsyncIterable<LiveWireEvent> {
        yield { type: 'start', conversationId: 'conv12345678' };
        await new Promise<void>(resolve => {
          signal.addEventListener('abort', () => resolve(), { once: true });
          void slowTurn.then(resolve);
        });
      },
    };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    element.addEventListener('lr-live-error', e => errors.push((e as CustomEvent<{ code: string }>).detail.code));
    await elementUpdated(element);
    await submit(element, 'In flight');
    await waitUntil(() => element.shadowRoot?.querySelector('lr-chat-message[message-role="assistant"]') !== null, 'turn started');
    element.remove();
    releaseTurn();
    await new Promise(resolve => setTimeout(resolve, 60));
    expect(errors).to.deep.equal([]);

    // Concurrent retry() race while unauthorized.
    let configCalls = 0;
    let sendCalls = 0;
    let resolveSecondConfig!: (value: ReturnType<typeof serverConfig>) => void;
    const authTransport = {
      mode: 'server' as const,
      async config(signal: AbortSignal) {
        configCalls += 1;
        if (configCalls === 1) throw Object.assign(new Error('401'), { code: 'unauthorized' });
        if (configCalls === 2) {
          return await new Promise<ReturnType<typeof serverConfig>>((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { code: 'aborted' })), { once: true });
          });
        }
        return await new Promise<ReturnType<typeof serverConfig>>(resolve => { resolveSecondConfig = resolve; });
      },
      async *send(): AsyncIterable<LiveWireEvent> {
        sendCalls += 1;
        yield { type: 'text', text: 'Done' };
        yield doneEvent('Retry me', 'Done');
      },
    };
    const authEl = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${authTransport}></lr-live-chat>`);
    await waitUntil(() => configCalls === 1, 'initial 401 config');
    await submit(authEl, 'Retry me');
    // Force a pending prompt by triggering retry twice back-to-back.
    authEl.retry();
    await waitUntil(() => configCalls === 2, 'first retry config in flight');
    authEl.retry();
    await waitUntil(() => configCalls === 3, 'second retry config in flight');
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(sendCalls).to.equal(0);
    resolveSecondConfig(serverConfig(MODELS));
    await waitUntil(() => transcript(authEl).includes('Done'), 'the question is answered');
    await new Promise(resolve => setTimeout(resolve, 40));
    expect([configCalls, sendCalls, transcript(authEl)]).to.deep.equal([3, 1, ['Retry me', 'Done']]);

    // History delete confirmation after disconnect must not delete from store.
    let deleted = 0;
    const store = memoryStore();
    store.list = async () => [{ conversationId: 'conv999999', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', firstPrompt: 'Keep', turns: 1 }];
    store.delete = async () => { deleted += 1; };
    const histEl = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${fakeTransport({ config: serverConfig(MODELS), turns: [] })} .history=${store}></lr-live-chat>`);
    await elementUpdated(histEl);
    shadow(histEl, '[data-action="history"]')!.click();
    await waitFor(histEl, '[data-delete="conv999999"]');
    shadow(histEl, '[data-delete="conv999999"]')!.click();
    await waitUntil(() => document.querySelector('[data-lr-confirm-action="confirm"]') !== null, 'confirm open', { timeout: 3000 });
    histEl.remove();
    document.querySelector<HTMLElement>('[data-lr-confirm-action="confirm"]')!.click();
    await waitUntil(() => document.querySelector('[data-lr-confirm-action]') === null, 'confirm closed', { timeout: 3000 });
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(deleted).to.equal(0);
  });

  it('prevents default synchronously on Enter in the API key field while saving the key', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .fetch=${providerFetch([textStream('Hi.')])}></lr-live-chat>`);
    await waitFor(element, '[data-control="key"]');
    await waitUntil(() => element.shadowRoot?.activeElement?.getAttribute('data-control') === 'key', 'key field focused', { timeout: 5000 });
    let preventedOnEnter: boolean | undefined;
    const observe = (event: KeyboardEvent): void => {
      if (event.key === 'Enter') preventedOnEnter = event.defaultPrevented;
    };
    document.addEventListener('keydown', observe);
    try {
      await sendKeys({ type: 'test-sync-enter-key' });
      await sendKeys({ press: 'Enter' });
      await waitFor(element, '[data-control="forget"]');
    } finally {
      document.removeEventListener('keydown', observe);
    }
    expect(preventedOnEnter).to.equal(true);
    expect(createKeyStorage({ namespace: NAMESPACE }).get('openai')).to.equal('test-sync-enter-key');
  });

  it('forwards host aria-label and normalizes reflected mode attribute and property', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat aria-label="Billing assistant" mode="bogus"></lr-live-chat>`);
    await elementUpdated(element);
    expect(shadow(element, '.base')?.getAttribute('aria-label')).to.equal('Billing assistant');
    expect(element.mode).to.equal('scripted');
    expect(element.getAttribute('mode')).to.equal('scripted');

    element.mode = 'server';
    await elementUpdated(element);
    expect(element.getAttribute('mode')).to.equal('server');

    element.mode = 'not-a-mode' as unknown as 'scripted';
    await elementUpdated(element);
    expect(element.mode).to.equal('scripted');
    expect(element.getAttribute('mode')).to.equal('scripted');

    element.removeAttribute('mode');
    await elementUpdated(element);
    expect(element.mode).to.equal('scripted');

    element.setAttribute('aria-label', '');
    await elementUpdated(element);
    expect(shadow(element, '.base')?.getAttribute('aria-label')).to.equal('');

    element.setAttribute('aria-label', '   ');
    await elementUpdated(element);
    expect(shadow(element, '.base')?.getAttribute('aria-label')).to.equal('Dashboard chat');
  });

  it('renders forced-colors attention and hover outlines on settings[data-attention] and history-open', async () => {
    if (!(await enterForcedColors())) return;
    const store = memoryStore();
    store.list = async () => [{ conversationId: 'convfc00001', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'byok', provider: 'openai', model: 'gpt-4o', firstPrompt: 'Sales', turns: 1 }];
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .history=${store} .fetch=${providerFetch([textStream('Hi.')])}></lr-live-chat>`);
    await waitFor(element, '[data-action="settings"][data-attention]');
    const settingsBtn = shadow(element, '[data-action="settings"][data-attention]')!;
    expect(getComputedStyle(settingsBtn).outlineStyle).to.not.equal('none');

    // Close settings dialog and open history dialog to inspect history-open hover outline.
    const settingsDialog = shadow(element, '[part~="settings-dialog"]') as HTMLElement & { open: boolean };
    settingsDialog.open = false;
    await elementUpdated(element);
    shadow(element, '[data-action="history"]')!.click();
    await waitFor(element, '[part~="history-open"]');
    const openBtn = shadow(element, '[part~="history-open"]')!;
    const box = openBtn.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)] });
    await waitUntil(() => getComputedStyle(openBtn).outlineStyle !== 'none', 'history-open shows forced-colors hover outline', { timeout: 3000 });
  });

  it('formats history dates safely under non-BCP-47 custom locales without throwing RangeError', async () => {
    expectLocaleFallback('x-custom', EXPECTED_LOCALE_KEYS);
    const store = memoryStore();
    store.list = async () => [{ conversationId: 'convloc0001', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', firstPrompt: 'Locale test', turns: 1 }];
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat locale="x-custom" mode="server" .catalog=${initialCatalog} .transport=${fakeTransport({ config: serverConfig(MODELS), turns: [] })} .history=${store}></lr-live-chat>`);
    await elementUpdated(element);
    shadow(element, '[data-action="history"]')!.click();
    await waitFor(element, '[part~="history-open"] .history-meta');
    const meta = shadow(element, '[part~="history-open"] .history-meta')?.textContent ?? '';
    expect(meta).to.include('fake');
    expect(meta.trim().length).to.be.greaterThan(5);
  });

  it('applies --lr-font-mono, RTL bidi isolation, aria-describedby on delete buttons, and scoped dir/locale on confirm()', async () => {
    expectLocaleFallback('ar', EXPECTED_LOCALE_KEYS);
    createKeyStorage({ namespace: NAMESPACE }).set('openai', 'test-key-not-real', false);
    const danger = defineTool({
      name: 'publish_report',
      description: 'Publish.',
      inputSchema: { type: 'object', properties: { target: { type: 'string' } } },
      requiresApproval: true,
      run: async () => 'ok',
    });
    const store = memoryStore();
    store.list = async () => [{ conversationId: 'conv-rtl-001', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'byok', provider: 'openai', model: 'model-a', firstPrompt: 'Sales Q4', turns: 1 }];
    const element = await fixture<LyraLiveChatElement>(html`
      <lr-live-chat dir="rtl" lang="ar" mode="browser" storage-namespace=${NAMESPACE}
        .providers=${['openai']} .catalog=${initialCatalog} .tools=${[danger]} .history=${store}
        .fetch=${providerFetch([toolStream('publish_report', { target: 'prod' }), textStream('Done.')])}></lr-live-chat>
    `);
    element.style.setProperty('--lr-font-mono', "'CustomMonoTest', monospace");
    await waitFor(element, '[data-control="model"]');

    // Approval args use --lr-font-mono, dir="ltr", and unicode-bidi: isolate.
    await submit(element, 'Publish');
    await waitFor(element, '.approval-args');
    const argsEl = shadow(element, '.approval-args')!;
    expect(argsEl.getAttribute('dir')).to.equal('ltr');
    expect(getComputedStyle(argsEl).fontFamily).to.include('CustomMonoTest');
    expect(getComputedStyle(argsEl).unicodeBidi).to.equal('isolate');
    element.stop();
    await elementUpdated(element);

    // History row prompt has dir="auto" and [data-delete] links via aria-describedby.
    shadow(element, '[data-action="history"]')!.click();
    await waitFor(element, '[data-delete="conv-rtl-001"]');
    const promptEl = shadow(element, '.history-prompt')!;
    const deleteBtn = shadow(element, '[data-delete="conv-rtl-001"]')!;
    expect(promptEl.getAttribute('dir')).to.equal('auto');
    expect(promptEl.id.length).to.be.greaterThan(0);
    expect(deleteBtn.getAttribute('aria-describedby')).to.equal(promptEl.id);

    // Scoped dir/lang on <lr-live-chat> forward onto the transient confirm() dialog.
    deleteBtn.click();
    await waitUntil(() => document.querySelector('[data-lr-confirm-action="cancel"]') !== null, 'confirm dialog shown', { timeout: 3000 });
    const confirmDialog = document.querySelector('[data-lr-confirm-action="cancel"]')!.closest('lr-dialog')!;
    expect(confirmDialog.getAttribute('dir')).to.equal('rtl');
    expect(confirmDialog.getAttribute('lang')).to.equal('ar');
    document.querySelector<HTMLElement>('[data-lr-confirm-action="cancel"]')!.click();
    await waitUntil(() => document.querySelector('[data-lr-confirm-action]') === null, 'confirm closed', { timeout: 3000 });
  });

  it('draws visible borders on auth-prompt, error, and provisional banners under forced-colors', async () => {
    if (!(await enterForcedColors())) return;
    const authTransport = fakeTransport({ turns: [] });
    authTransport.config = async () => { throw Object.assign(new Error('401'), { code: 'unauthorized' }); };
    const authEl = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${authTransport}></lr-live-chat>`);
    await waitFor(authEl, '[data-action="sign-in-cancel"]');
    shadow(authEl, '[data-action="sign-in-cancel"]')!.click();
    await waitFor(authEl, '[part~="auth-prompt"]');
    expect(getComputedStyle(shadow(authEl, '[part~="auth-prompt"]')!).borderTopStyle).to.not.equal('none');

    const hold = gate();
    const provisionalView = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'lyra-live', revision: 1, root: { id: 'r', type: 'text', text: 'Draft' } };
    const errEl = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${{
      mode: 'server' as const,
      async config() { return serverConfig(MODELS); },
      async *send(): AsyncIterable<LiveWireEvent> {
        yield { type: 'dashboard', title: 'Draft', view: provisionalView, provisional: true };
        await hold.opened;
        yield { type: 'error', code: 'provider-unavailable' };
      },
    }}></lr-live-chat>`);
    await submit(errEl, 'Test');
    await waitFor(errEl, '[part~="provisional"]');
    expect(getComputedStyle(shadow(errEl, '[part~="provisional"]')!).borderTopStyle).to.not.equal('none');
    hold.open();
    await waitFor(errEl, '[part~="error"]');
    expect(getComputedStyle(shadow(errEl, '[part~="error"]')!).borderTopStyle).to.not.equal('none');
  });
});
