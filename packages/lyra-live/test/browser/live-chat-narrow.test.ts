/** A chat too narrow for two columns: one pane at a time, and the composer always at the bottom. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { HistoryRecord, HistorySummary } from '@aceshooting/lyra-live/history.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import '../../../lyra-ui/dist/translations/ar.js';
import '../../../lyra-ui/dist/translations/de.js';
import '../../../lyra-ui/dist/translations/fi.js';
import '../../../lyra-ui/dist/translations/fr.js';
import '../../../lyra-ui/dist/translations/pt-BR.js';
import { composerOf, doneEvent, fakeTransport, loadDeferredParts, memoryStore, sendAndWait, serverConfig, settle, submit, waitFor } from './fake-transport.js';

type Switch = HTMLElement & { value: string; updateComplete: Promise<unknown> };

const board = (title: string, text = title): LiveWireEvent => ({ type: 'dashboard', title, view: { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'lyra-live', revision: 1, root: { id: 'root', type: 'text', text } } }) as LiveWireEvent;
const answer = (prompt: string, title?: string): LiveWireEvent[] => [...(title ? [board(title)] : []), { type: 'text', text: `Answer to ${prompt}` }, doneEvent(prompt, 'Answer')];
const find = <T extends HTMLElement = HTMLElement>(element: LyraLiveChatElement, selector: string): T | null => element.shadowRoot!.querySelector<T>(selector);
const seen = (element: LyraLiveChatElement, selector: string): boolean => find(element, selector)?.checkVisibility({ visibilityProperty: true }) ?? false;
const panes = (element: LyraLiveChatElement) => ({ chat: seen(element, '.viewport'), dashboard: seen(element, '.canvas'), composer: seen(element, '[part~="composer"]') });
const pick = async (element: LyraLiveChatElement, value: string): Promise<void> => {
  const control = find<Switch>(element, '[data-control="pane"]')!;
  await control.updateComplete;
  control.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')[value === 'chat' ? 0 : 1]!.click();
  await elementUpdated(element);
};

async function phone(turns: LiveWireEvent[][], props: Partial<LyraLiveChatElement> = {}, dir = 'ltr'): Promise<LyraLiveChatElement> {
  const wrapper = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 320px"><lr-live-chat mode="server" style="block-size: 640px" .catalog=${initialCatalog} .transport=${fakeTransport({ turns })}></lr-live-chat></div>`);
  const element = wrapper.firstElementChild as LyraLiveChatElement;
  Object.assign(element, props);
  await elementUpdated(element);
  await waitUntil(() => find(element, '.base')!.hasAttribute('data-pane') || props.narrowLayout === 'stacked', 'the chat is narrow');
  await elementUpdated(element);
  await settle(2);
  return element;
}

/** How far the composer ends above the bottom of the element. */
const below = (element: LyraLiveChatElement): number => element.getBoundingClientRect().bottom - composerOf(element).getBoundingClientRect().bottom;

describe('lr-live-chat in a narrow page', () => {
  before(loadDeferredParts);

  for (const [count, title] of [[0, undefined], [1, undefined], [1, 'Sales'], [40, undefined], [40, 'Sales']] as const) {
    it(`ends with the composer after ${count} messages ${title ? 'with' : 'without'} a dashboard, also with a long draft`, async function () {
      this.timeout(20_000);
      const element = await phone(Array.from({ length: count / 2 + 1 }, (_, index) => answer(`Q${index}`, index === 0 ? title : undefined)));
      for (let index = 0; index < count / 2; index += 1) await sendAndWait(element, `Q${index}`);
      expect(panes(element)).to.deep.equal({ chat: true, dashboard: false, composer: true });
      expect(find(element, '[data-control="pane"]') !== null).to.equal(title !== undefined);
      expect(below(element)).to.be.closeTo(0, 1);
      const base = find(element, '.base')!;
      expect(base.scrollHeight).to.be.at.most(base.clientHeight + 1);

      const composer = composerOf(element);
      const height = composer.offsetHeight;
      composer.value = 'one\ntwo\nthree\nfour\nfive';
      await elementUpdated(composer);
      await waitUntil(() => composer.offsetHeight > height, 'the composer grows');
      expect(below(element)).to.be.closeTo(0, 1);
      if (count) {
        const last = [...element.shadowRoot!.querySelectorAll('[data-turn]')].at(-1)!;
        await waitUntil(() => last.getBoundingClientRect().bottom <= composer.getBoundingClientRect().top + 1, 'the newest message stays visible');
      }
      if (title) {
        await pick(element, 'dashboard');
        expect(panes(element)).to.deep.equal({ chat: false, dashboard: true, composer: true });
        expect(below(element)).to.be.closeTo(0, 1);
      }
    });
  }

  it('marks a new dashboard without a change of the pane, and opens it from its answer', async () => {
    const element = await phone([answer('Q', 'Sales'), answer('Q2', 'Costs'), answer('Q3')]);
    await sendAndWait(element, 'Q');
    const dashboard = (): HTMLElement => find(element, '[data-control="pane"]')!.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')[1]!;
    await find<Switch>(element, '[data-control="pane"]')!.updateComplete;
    expect(dashboard().getAttribute('aria-label')).to.equal('Live Dashboard Dashboard updated: Sales');
    await expect(element).to.be.accessible();

    await focusByKeyboard(find(element, '[data-action="open-dashboard"]')!);
    await sendAndWait(element, 'Q2');
    expect(element.shadowRoot!.querySelectorAll('[part~="dashboard-card"]').length).to.equal(1);
    await waitUntil(() => element.shadowRoot!.activeElement === find(element, '[data-action="open-dashboard"]'), 'the button of the new card has the focus');
    expect(find(element, '[part~="dashboard-card"] .dashboard-title')?.textContent).to.equal('Costs');
    expect(find(element, '[data-action="open-dashboard"]')?.textContent?.trim()).to.equal('Open Live Dashboard');
    find(element, '[data-action="open-dashboard"]')!.click();
    await waitUntil(() => element.shadowRoot!.activeElement === find(element, '.canvas-title'), 'the heading of the dashboard has focus');
    await find<Switch>(element, '[data-control="pane"]')!.updateComplete;
    expect([find<Switch>(element, '[data-control="pane"]')!.value, dashboard().getAttribute('aria-label')]).to.deep.equal(['dashboard', null]);
    // The colors of the segments have arrived.
    for (const animation of find(element, '[data-control="pane"]')!.shadowRoot!.getAnimations()) animation.finish();
    await expect(element).to.be.accessible();

    // The answer to a question from here appears in the conversation.
    find(element, '.canvas-title')!.focus();
    await sendAndWait(element, 'Q3');
    expect(panes(element)).to.deep.equal({ chat: true, dashboard: false, composer: true });
    await waitUntil(() => element.shadowRoot!.activeElement === find(element, '[data-control="pane"]'), 'the focus leaves the covered dashboard');
  });

  it('shows a conversation opened from the history, and marks its dashboard', async () => {
    const stored = { conversationId: 'stored-1', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z', firstPrompt: 'Stored', turns: 1, mode: 'hosted', provider: 'fake', model: 'model-a' };
    const { title, view } = board('Costs') as unknown as { title: string; view: unknown };
    const record = { ...stored, id: 'r', prompt: 'Stored', reply: 'Earlier answer', dashboards: [{ title, view }], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'provider' };
    const element = await phone([answer('Q', 'Sales')], { history: memoryStore([stored as unknown as HistorySummary], [record as unknown as HistoryRecord]) });
    await sendAndWait(element, 'Q');
    await pick(element, 'dashboard');
    find(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: { value: 'history' } } }));
    await waitFor(element, '[part~="history-open"]');
    find(element, '[part~="history-open"]')!.click();
    await waitUntil(() => find(element, '.dashboard-title')?.textContent === 'Costs', 'the stored conversation shows');
    expect(panes(element)).to.deep.equal({ chat: true, dashboard: false, composer: true });
    expect(find<HTMLElement & { items: { ariaLabel?: string }[] }>(element, '[data-control="pane"]')!.items[1]!.ariaLabel).to.contain('Costs');
  });

  it('shows the conversation when a scripted chat starts over with a dashboard', async () => {
    const first = board('Start') as unknown as { view: unknown };
    const restart = async (): Promise<unknown> => ({ ok: true, reply: '', title: 'Start', view: first.view });
    const transport = Object.assign(fakeTransport({ mode: 'scripted', turns: [answer('Q', 'Sales')] }), { choices: () => [], canGoBack: () => true, back: restart, restart });
    const element = await phone([], { mode: 'scripted', transport });
    await sendAndWait(element, 'Q');
    await pick(element, 'dashboard');
    find(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: { value: 'restart' } } }));
    await waitUntil(() => find(element, '.canvas-title')?.textContent?.trim() === 'Start', 'the first dashboard shows');
    expect(panes(element)).to.deep.equal({ chat: true, dashboard: false, composer: true });
  });

  it('gives every notice below the conversation its own place, however many there are', async () => {
    const element = await phone([], { transport: fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'error', code: 'failed' }]] }) });
    const notices = ['One', 'Two', 'Three', 'Four'].map(textContent => Object.assign(document.createElement('p'), { slot: 'notice', textContent }));
    element.append(...notices);
    await waitFor(element, '[part~="data-note"]');
    await submit(element, 'Q');
    await waitFor(element, '[part~="error"]');
    await settle(2);
    const parts = [find(element, '.viewport')!, find(element, '[part~="error"]')!, ...notices, composerOf(element), find(element, '[part~="data-note"]')!].map(part => part.getBoundingClientRect());
    parts.forEach((box, index) => { if (index) expect(box.top, `part ${index}`).to.be.at.least(parts[index - 1]!.bottom - 0.5); });
    expect(parts[0]!.height).to.be.greaterThan(100);
    expect(element.getBoundingClientRect().bottom - parts.at(-1)!.bottom).to.be.closeTo(0, 1);
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`changes the pane by keyboard and keeps both as they were (${dir})`, async () => {
      const element = await phone([answer('Q', 'Sales'), ...Array.from({ length: 12 }, () => answer('more'))], {}, dir);
      await sendAndWait(element, 'Q');
      for (let index = 0; index < 6; index += 1) await sendAndWait(element, 'more');
      const viewport = find(element, '.viewport')!;
      const live = element.liveView;
      const control = find<Switch>(element, '[data-control="pane"]')!;
      await focusByKeyboard(control);
      const height = viewport.offsetHeight;
      const newest = [...viewport.querySelectorAll('[data-turn]')].at(-1)!;
      const top = newest.getBoundingClientRect().top;
      await sendKeys({ press: dir === 'ltr' ? 'ArrowRight' : 'ArrowLeft' });
      await elementUpdated(element);
      expect(panes(element)).to.deep.equal({ chat: false, dashboard: true, composer: true });
      expect([viewport.inert, find(element, '.canvas-pane')!.inert]).to.deep.equal([true, false]);
      expect(element.shadowRoot!.activeElement === control).to.equal(true);
      expect(viewport.offsetHeight).to.be.closeTo(height, 1);
      await sendKeys({ press: dir === 'ltr' ? 'ArrowLeft' : 'ArrowRight' });
      await elementUpdated(element);
      expect([viewport.inert, find(element, '.canvas-pane')!.inert]).to.deep.equal([false, true]);
      expect(newest.getBoundingClientRect().top).to.be.closeTo(top, 1);
      expect(element.liveView === live).to.equal(true);
    });
  }

  it('shows no pane of its own for an empty dashboard, returns to the conversation with a new one, and hands focus on', async () => {
    const element = await phone([answer('Q', 'Sales')]);
    expect(find(element, '.canvas-pane')!.checkVisibility()).to.equal(false);
    await sendAndWait(element, 'Q');
    await pick(element, 'dashboard');
    await focusByKeyboard(find(element, '[data-control="pane"]')!);
    element.reset();
    await elementUpdated(element);
    expect(find(element, '[data-control="pane"]') === null).to.equal(true);
    expect(panes(element)).to.deep.equal({ chat: true, dashboard: false, composer: true });
    await waitUntil(() => element.shadowRoot!.activeElement === composerOf(element), 'the composer takes the focus');
  });

  it('keeps the pane with the focus when a wide chat turns narrow, and shows both when it is wide again', async () => {
    const element = await phone([answer('Q', 'Sales')]);
    const wrapper = element.parentElement!;
    wrapper.style.inlineSize = '60rem';
    await waitUntil(() => !find(element, '.base')!.hasAttribute('data-pane'), 'the chat is wide');
    await sendAndWait(element, 'Q');
    expect([find(element, '[data-control="pane"]'), find(element, '[part~="dashboard-card"]')].every(part => part === null)).to.equal(true);
    expect(panes(element)).to.deep.equal({ chat: true, dashboard: true, composer: true });
    find(element, '.canvas-title')!.focus();
    wrapper.style.inlineSize = '320px';
    await waitUntil(() => find(element, '.base')!.getAttribute('data-pane') === 'dashboard', 'the dashboard stays');
    expect(element.shadowRoot!.activeElement === find(element, '.canvas-title')).to.equal(true);
  });

  it('has the same layout without a composer when only tools are offered', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" style="inline-size: 320px; block-size: 640px" .transport=${fakeTransport({ config: { ...serverConfig([]), providers: [] }, turns: [] })} .tools=${[defineTool({ name: 'weather', description: 'Weather', inputSchema: { type: 'object', properties: {} }, run: async () => [{ city: 'Paris', degrees: 11 }] })]}></lr-live-chat>`);
    await waitUntil(() => find(element, '[part~="composer"]') === null, 'only tools are offered');
    expect((await element.runTool('weather', {})).isError).to.not.equal(true);
    await waitFor(element, '[data-control="pane"]');
    await pick(element, 'dashboard');
    expect(panes(element)).to.deep.equal({ chat: false, dashboard: true, composer: false });
    expect(element.getBoundingClientRect().bottom - find(element, '.canvas-pane')!.getBoundingClientRect().bottom).to.be.closeTo(0, 1);
  });

  describe('the top bar', () => {
    const inBar = (element: LyraLiveChatElement): HTMLElement[] =>
      ['lr-segmented', '.header lr-icon-button', '.header ::slotted(*)'].flatMap(selector => [...element.shadowRoot!.querySelectorAll<HTMLElement>(selector)]).filter(part => part.closest('.header') && part.checkVisibility());
    const inMenu = (element: LyraLiveChatElement): string[] => [...element.shadowRoot!.querySelectorAll<HTMLElement & { value: string }>('[part~="more"] > lr-dropdown-item')].map(item => item.value);
    const icons = (element: LyraLiveChatElement): boolean => find(element, '.panes')?.hasAttribute('icon-only') === true;
    const barHeight = (element: LyraLiveChatElement): number => find(element, '.header')!.getBoundingClientRect().height;
    /** Waits until two frames in a row show the same bar. */
    const rest = async (element: LyraLiveChatElement): Promise<void> => {
      await customElements.whenDefined('lr-segmented');
      let last = '';
      await waitUntil(async () => {
        await new Promise(requestAnimationFrame);
        const now = inBar(element).map(part => part.getBoundingClientRect().width).join();
        const same = now === last;
        last = now;
        return same;
      }, 'the bar rests');
    };
    const segments = (element: LyraLiveChatElement): HTMLElement[] => [...find(element, '.panes')!.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')];

    for (const [locale, chat] of [['en', 'Conversation'], ['fi', 'Keskustelu'], ['pt-BR', 'Conversa'], ['de', 'Unterhaltung'], ['fr', 'Conversation'], ['ar', 'المحادثة']] as const) {
      for (const modes of [undefined, ['scripted', 'browser', 'server']] as const) {
        it(`keeps one row at 320 pixels in ${locale} ${modes ? 'with' : 'without'} the mode switch`, async () => {
          const element = await phone([answer('Q', 'Sales')], { lang: locale } as Partial<LyraLiveChatElement>, locale === 'ar' ? 'rtl' : 'ltr');
          await rest(element);
          // One row: before a dashboard is there, long names of the modes may take a second one.
          const height = barHeight(element);
          if (modes) element.modes = [...modes];
          await elementUpdated(element);
          await sendAndWait(element, 'Q');
          await rest(element);
          const bar = find(element, '.header')!.getBoundingClientRect();
          expect(bar.height).to.be.closeTo(height, 1);
          const boxes = inBar(element).map(part => part.getBoundingClientRect()).sort((a, b) => a.left - b.left);
          expect(boxes.length).to.be.at.least(2);
          boxes.forEach((box, index) => {
            expect(box.left, 'start').to.be.at.least((boxes[index - 1]?.right ?? bar.left) - 1);
            expect(box.right, 'end').to.be.at.most(bar.right + 1);
            expect(Math.abs(box.top + box.height / 2 - boxes[0]!.top - boxes[0]!.height / 2), 'one row').to.be.lessThan(2);
          });
          expect(segments(element)[0]!.textContent?.trim()).to.equal(chat);
          const icon = find(element, '[data-action="more"]')!.getBoundingClientRect();
          for (const segment of segments(element)) {
            expect(segment.offsetWidth).to.be.at.least(Math.floor(icon.width));
            expect(segment.offsetHeight).to.be.at.least(Math.floor(icon.height));
            expect(segment.scrollWidth).to.be.at.most(segment.clientWidth + 1);
            expect(segment.getAttribute('aria-label') ?? segment.textContent?.trim()).to.not.equal('');
          }
          const open = find(element, '[data-action="open-dashboard"]')!;
          const label = open.shadowRoot!.querySelector<HTMLElement>('[part~="label"]')!;
          expect(label.scrollWidth, 'the whole label of the card').to.be.at.most(label.clientWidth + 1);
          expect(open.getBoundingClientRect().right).to.be.at.most(element.getBoundingClientRect().right);
          if (modes) expect(find(element, '.modes') !== null || inMenu(element).includes('mode')).to.equal(true);
          await expect(element).to.be.accessible();
        });
      }
    }

    it('gives up its actions one after the other, takes them back with more room, and never moves the labels', async () => {
      const element = await phone([answer('Q', 'Sales')], { modes: ['scripted', 'browser', 'server'] });
      const wrapper = element.parentElement!;
      await sendAndWait(element, 'Q');
      const seenSteps: string[] = [];
      for (const width of [700, 600, 500, 400, 320, 180, 700]) {
        wrapper.style.inlineSize = `${width}px`;
        await waitUntil(() => Math.abs(element.clientWidth - width) < 1);
        await rest(element);
        const header = find(element, '.header')!;
        expect(header.scrollWidth, `${width}`).to.be.at.most(header.clientWidth + 1);
        seenSteps.push(`${inMenu(element).length}${icons(element) ? ' icons' : ''}`);
      }
      const counts = seenSteps.map(step => Number.parseInt(step, 10));
      expect(counts.slice(0, 6)).to.deep.equal([...counts.slice(0, 6)].sort((a, b) => a - b));
      expect(seenSteps[5]!.endsWith('icons')).to.equal(true);
      expect(seenSteps[6]).to.equal(seenSteps[0]);

      const before = segments(element).map(segment => segment.getBoundingClientRect().x);
      await pick(element, 'dashboard');
      await rest(element);
      expect(segments(element).map(segment => segment.getBoundingClientRect().x)).to.deep.equal(before);
    });

    it('gives up the mode switch before New conversation', async () => {
      const element = await phone([answer('Q', 'Sales')], { modes: ['scripted', 'browser', 'server'] });
      element.parentElement!.style.inlineSize = '390px';
      await sendAndWait(element, 'Q');
      await rest(element);
      expect([inMenu(element).includes('mode'), inMenu(element).includes('reset')]).to.deep.equal([true, false]);
      expect(find(element, '.header-end [data-action="reset"]') !== null).to.equal(true);
    });

    it('offers in its menu what it has no room for', async () => {
      const element = await phone([answer('Q', 'Sales')], { modes: ['scripted', 'browser', 'server'] });
      await sendAndWait(element, 'Q');
      element.parentElement!.style.inlineSize = '180px';
      await waitUntil(() => icons(element), 'the switch shows icons');
      await rest(element);
      expect(segments(element).map(segment => segment.title)).to.deep.equal(['Conversation', 'Live Dashboard Dashboard updated: Sales']);
      await pick(element, 'dashboard');
      await rest(element);
      expect(segments(element).map(segment => segment.title)).to.deep.equal(['Conversation', 'Live Dashboard']);
      const choose = (value: string): boolean => find(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: { value } } }));
      const chosen = [...element.shadowRoot!.querySelectorAll<HTMLElement & { value: string; checked: boolean }>('[value^="mode:"]')].filter(item => item.checked).map(item => item.value);
      expect(chosen).to.deep.equal(['mode:server']);
      choose('mode:server');
      expect(element.mode).to.equal('server');
      choose('reset');
      await elementUpdated(element);
      expect(find(element, '.panes') === null).to.equal(true);
      expect(find(element, '[data-action="reset"]') !== null).to.equal(true);
    });

    const weather = defineTool({ name: 'weather', description: 'Weather', inputSchema: { type: 'object', properties: {} }, run: async () => [{ city: 'Paris', degrees: 11 }] });

    it('keeps Back and Start over of a scripted chat in the menu', async () => {
      const calls: string[] = [];
      const navigate = (kind: string) => async (): Promise<unknown> => { calls.push(kind); return { ok: false, code: 'aborted' }; };
      const transport = Object.assign(fakeTransport({ mode: 'scripted', turns: [] }), { choices: () => [], canGoBack: () => true, back: navigate('back'), restart: navigate('restart') });
      const element = await phone([], { mode: 'scripted', modes: ['scripted', 'server'], transport, tools: [weather] });
      element.parentElement!.style.inlineSize = '180px';
      await element.runTool('weather', {});
      await waitUntil(() => find(element, '.panes') !== null && inMenu(element).includes('back'), 'Back is in the menu');
      expect(inMenu(element)).to.deep.equal(['reset', 'back', 'restart', 'export', 'mode']);
      expect(find(element, '.header [data-action="back"]') === null).to.equal(true);
      const choose = (value: string): boolean => find(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: { value } } }));
      choose('back');
      await waitUntil(() => calls.length === 1);
      await elementUpdated(element);
      const changed = oneEvent(element, 'lr-live-mode-change');
      choose('mode:server');
      expect((await changed).detail.mode).to.equal('server');
      expect(calls).to.deep.equal(['back']);
      const { restart, ...withoutRestart } = transport;
      expect(typeof restart).to.equal('function');
      Object.assign(element, { mode: 'scripted', transport: withoutRestart });
      await elementUpdated(element);
      await element.runTool('weather', {});
      await waitUntil(() => inMenu(element).includes('back') && !inMenu(element).includes('restart'), 'no Start over without a way to do it');
    });

    it('marks the menu while a key is missing, and opens the settings from there', async () => {
      const element = await phone([], { mode: 'browser', providers: ['openai'], transport: undefined, storageNamespace: 'lr-live-narrow-test', tools: [weather] });
      const dialog = await waitFor(element, '[part~="settings-dialog"]').then(() => find<HTMLElement & { open: boolean }>(element, '[part~="settings-dialog"]')!);
      dialog.open = false;
      dialog.dispatchEvent(new CustomEvent('lr-close'));
      element.parentElement!.style.inlineSize = '180px';
      await element.runTool('weather', {});
      await waitUntil(() => find(element, '.panes') !== null && inMenu(element).includes('settings'), 'the settings are in the menu');
      expect(find(element, '[data-action="more"]')!.hasAttribute('data-attention')).to.equal(true);
      find(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: { value: 'settings' } } }));
      await waitUntil(() => dialog.open, 'the settings open');
    });

    it('leads the focus from the card of a dashboard to the composer when the conversation goes', async () => {
      const element = await phone([answer('Q', 'Sales')]);
      await sendAndWait(element, 'Q');
      await focusByKeyboard(find(element, '[data-action="open-dashboard"]')!);
      find(element, '[data-action="reset"]')!.dispatchEvent(new MouseEvent('click'));
      await waitUntil(() => element.shadowRoot!.activeElement === composerOf(element), 'the composer has the focus');
    });

    it('leads the focus to the menu when a focused control moves there, and leaves it on the menu button', async () => {
      const element = await phone([answer('Q', 'Sales')], { modes: ['scripted', 'browser', 'server'] });
      const wrapper = element.parentElement!;
      wrapper.style.inlineSize = '700px';
      await waitUntil(() => element.clientWidth === 700);
      await sendAndWait(element, 'Q');
      await rest(element);
      await focusByKeyboard(find(element, '[data-action="reset"]')!);
      wrapper.style.inlineSize = '180px';
      await waitUntil(() => element.shadowRoot!.activeElement === find(element, '[data-action="more"]'), 'the menu button has the focus');
      wrapper.style.inlineSize = '700px';
      await waitUntil(() => element.clientWidth === 700);
      await rest(element);
      expect(element.shadowRoot!.activeElement === find(element, '[data-action="more"]')).to.equal(true);
      expect(inMenu(element).includes('reset')).to.equal(false);
      composerOf(element).focus();
      await waitUntil(() => find(element, '[data-action="more"]') === null, 'the menu goes once the focus has left it');
      expect(element.shadowRoot!.activeElement === composerOf(element)).to.equal(true);
    });

    it('measures again when the labels change, also while it measures and after a time out of the page', async () => {
      const element = await phone([answer('Q', 'Sales')], { strings: { liveCanvas: 'A name far too long for the bar of a phone' } });
      const wrapper = element.parentElement!;
      await sendAndWait(element, 'Q');
      await waitUntil(() => icons(element), 'no room for the labels');
      element.strings = {};
      await waitUntil(() => find(element, '.panes') !== null && !icons(element), 'room for the shorter labels');

      element.strings = { liveCanvas: 'A name far too long for the bar of a phone' };
      await element.updateComplete;
      element.strings = {};
      await rest(element);
      expect(icons(element)).to.equal(false);

      // Not displayed, the bar has no width to compare with.
      wrapper.style.display = 'none';
      element.strings = { liveCanvas: 'Board' };
      await settle(12);
      expect(find(element, '.header')!.hasAttribute('data-tight')).to.equal(false);
      element.strings = { liveCanvas: 'A name far too long for the bar of a phone' };
      await element.updateComplete;
      element.remove();
      wrapper.style.display = '';
      await settle(2);
      wrapper.append(element);
      await waitUntil(() => icons(element), 'measured again in the page');
    });

    for (const [name, value, width] of [['New conversation', 'reset', undefined], ['a wide page', undefined, '60rem']] as const) {
      it(`leads the focus from the menu to New conversation when ${name} removes the menu`, async () => {
        const element = await phone([answer('Q', 'Sales')]);
        await sendAndWait(element, 'Q');
        if (value) {
          element.parentElement!.style.inlineSize = '180px';
          await waitUntil(() => inMenu(element).includes(value), 'New conversation is in the menu');
        }
        await rest(element);
        await focusByKeyboard(find(element, '[data-action="more"]')!);
        if (value) find(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: { value } } }));
        if (width) element.parentElement!.style.inlineSize = width;
        await waitUntil(() => element.shadowRoot!.activeElement === find(element, '[data-action="reset"]') && find(element, '[data-action="more"]') === null, 'New conversation has the focus');
      });
    }

    it('leads the focus from a stacked bar into its menu, and from a dashboard that goes to the bar', async () => {
      const element = await phone([answer('Q', 'Sales'), answer('Q', 'Costs')], { narrowLayout: 'stacked' });
      const wrapper = element.parentElement!;
      wrapper.style.inlineSize = '40rem';
      await sendAndWait(element, 'Q');
      await waitUntil(() => find(element, '[data-action="save"]') !== null, 'Save is in the bar');
      await focusByKeyboard(find(element, '[data-action="save"]')!);
      wrapper.style.inlineSize = '320px';
      await waitUntil(() => find(element, '[data-action="more"]') !== null && element.shadowRoot!.activeElement === find(element, '[data-action="more"]'), 'the menu button has the focus');

      element.narrowLayout = 'switch';
      await waitFor(element, '[data-action="open-dashboard"]');
      find(element, '[data-action="open-dashboard"]')!.click();
      await waitUntil(() => element.shadowRoot!.activeElement === find(element, '.canvas-title'), 'the heading has the focus');
      element.reset();
      await waitUntil(() => element.shadowRoot!.activeElement === find(element, '[data-action="reset"]'), 'New conversation has the focus');
    });

    it('reaches the switch before the actions, and lets a long title of the page wrap at last', async () => {
      const element = await phone([answer('Q', 'Sales')]);
      const title = Object.assign(document.createElement('strong'), { slot: 'header-start', textContent: 'A title that is far too long for a phone '.repeat(3) });
      element.append(title);
      await sendAndWait(element, 'Q');
      await rest(element);
      const header = find(element, '.header')!;
      expect(icons(element)).to.equal(true);
      expect(header.scrollWidth).to.be.at.most(header.clientWidth + 1);
      const [first, second] = inBar(element);
      expect(first!.compareDocumentPosition(second!) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0);
      title.remove();
      await waitUntil(() => !icons(element), 'the labels are back');
    });
  });

  describe('on a phone', () => {
    const own = Object.getOwnPropertyDescriptor(window, 'visualViewport')!;
    const { matchMedia } = window;
    afterEach(() => {
      Object.defineProperty(window, 'visualViewport', own);
      window.matchMedia = matchMedia;
    });

    it('keeps the composer above a keyboard that covers the page, until it has closed', async () => {
      const viewport = Object.assign(new EventTarget(), { height: document.documentElement.clientHeight, offsetTop: 0, scale: 1 });
      const listeners: string[] = [];
      const { addEventListener, removeEventListener } = viewport;
      viewport.addEventListener = (...args: Parameters<typeof addEventListener>) => { listeners.push(args[0]); addEventListener.apply(viewport, args); };
      viewport.removeEventListener = (...args: Parameters<typeof removeEventListener>) => { listeners.splice(listeners.indexOf(args[0]), 1); removeEventListener.apply(viewport, args); };
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
      const element = await phone([]);
      const composer = composerOf(element);
      const resize = (height: number, scale = 1): void => {
        Object.assign(viewport, { height, scale });
        viewport.dispatchEvent(new Event('resize'));
      };
      expect(listeners).to.deep.equal([]);
      composer.focus();
      expect(listeners).to.deep.equal(['resize', 'scroll']);
      expect(below(element)).to.be.closeTo(0, 1);

      const visible = element.getBoundingClientRect().top + 300;
      resize(visible);
      expect(composer.getBoundingClientRect().bottom).to.be.closeTo(visible, 1);
      resize(visible / 2, 2);
      expect(composer.getBoundingClientRect().bottom).to.be.closeTo(visible, 1);
      resize(visible);
      // A tap on Send takes the focus first: nothing moves until the keyboard is gone.
      composer.blur();
      expect(composer.getBoundingClientRect().bottom).to.be.closeTo(visible, 1);
      resize(document.documentElement.clientHeight);
      expect(below(element)).to.be.closeTo(0, 1);
      expect(listeners).to.deep.equal([]);

      // The page scrolls around the chat.
      composer.focus();
      resize(visible);
      element.parentElement!.style.marginBlockStart = '40px';
      window.dispatchEvent(new Event('scroll'));
      expect(composer.getBoundingClientRect().bottom).to.be.closeTo(visible, 1);
      // Zoomed in before the keyboard closes.
      resize(visible / 2, 2);
      composer.blur();
      expect(composer.getBoundingClientRect().bottom).to.be.closeTo(visible, 1);
      resize(document.documentElement.clientHeight / 2, 2);
      expect(below(element)).to.be.closeTo(0, 1);
      expect(listeners).to.deep.equal([]);
      resize(document.documentElement.clientHeight);

      element.narrowLayout = 'stacked';
      await elementUpdated(element);
      composer.focus();
      expect(listeners).to.deep.equal([]);
      composer.blur();
      element.narrowLayout = 'switch';
      await elementUpdated(element);

      composer.focus();
      element.remove();
      expect(listeners).to.deep.equal([]);
    });

    for (const coarse of [true, false]) {
      it(`${coarse ? 'leaves the focus alone' : 'moves the focus on'} when a control goes away under a ${coarse ? 'finger' : 'mouse'}`, async () => {
        window.matchMedia = query => (query === '(pointer: coarse)' ? ({ matches: coarse } as MediaQueryList) : matchMedia.call(window, query));
        const element = await phone([answer('Example')], { examples: ['Example'] });
        await waitFor(element, '.chips');
        await focusByKeyboard(find(element, '.chips')!);
        const done = oneEvent(element, 'lr-live-turn');
        await sendKeys({ press: 'Enter' });
        await done;
        await settle(4);
        if (!coarse) await waitUntil(() => element.shadowRoot!.activeElement === composerOf(element), 'the composer takes the focus');
        else expect(element.shadowRoot!.activeElement === composerOf(element)).to.equal(false);
      });
    }

    it('does not scroll the page behind the chat', async () => {
      const element = await phone([]);
      const viewport = find(element, '.viewport')!;
      expect(getComputedStyle(viewport.shadowRoot!.querySelector('[part~="scroll"]')!).overscrollBehaviorY).to.equal('contain');
      expect(getComputedStyle(find(element, '.canvas')!).overscrollBehaviorY).to.equal('contain');
    });
  });

  it('stacks the dashboard below the composer when the page asks for it', async () => {
    const element = await phone([answer('Q', 'Sales')], { narrowLayout: 'stacked' });
    await sendAndWait(element, 'Q');
    expect(panes(element)).to.deep.equal({ chat: true, dashboard: true, composer: true });
    expect(find(element, '[data-control="pane"]') === null).to.equal(true);
    expect(find(element, '.canvas')!.getBoundingClientRect().top).to.be.at.least(composerOf(element).getBoundingClientRect().bottom);
    element.setAttribute('narrow-layout', 'other');
    await elementUpdated(element);
    expect(element.narrowLayout).to.equal('switch');
    expect(panes(element).dashboard).to.equal(false);
  });
});
