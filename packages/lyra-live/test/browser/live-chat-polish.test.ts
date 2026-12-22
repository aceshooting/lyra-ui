import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenScriptedTree } from '@aceshooting/lyra-gen/scripted-conversation.js';
import { scriptedTransport } from '@aceshooting/lyra-live/scripted-transport.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { doneEvent, fakeTransport, loadDeferredParts, sendAndWait, serverConfig, transcript, waitFor } from './fake-transport.js';

const tree: LyraGenScriptedTree<string> = {
  start: 'start',
  steps: {
    start: { id: 'start', choices: [{ id: 'sales', next: 'sales', copy: 'Show sales' }, { id: 'costs', next: 'costs', copy: 'Show costs' }] },
    sales: { id: 'sales', choices: [{ id: 'region', next: 'region', copy: 'By region' }, { id: 'month', next: 'month', copy: 'By month' }] },
    costs: { id: 'costs', choices: [] },
    region: { id: 'region', choices: [] },
    month: { id: 'month', choices: [] },
  },
};

const scripted = () =>
  scriptedTransport({
    tree,
    catalog: initialCatalog,
    thinkMs: 0,
    step: path => ({ reply: `Here is ${path.step}.`, title: `Title ${path.step}`, view: { root: { id: 'root', type: 'text', text: `View ${path.step}` } } }),
  });

type Chips = HTMLElement & { updateComplete: Promise<unknown>; label?: string };
const chipsOf = (element: LyraLiveChatElement): Chips | null => element.shadowRoot?.querySelector<Chips>('.chips') ?? null;
const chipLabels = (element: LyraLiveChatElement): string[] =>
  [...(chipsOf(element)?.shadowRoot?.querySelectorAll('[part~="chip-label"]') ?? [])].map(node => node.textContent ?? '');

async function chooseChip(element: LyraLiveChatElement, label: string): Promise<void> {
  const chips = chipsOf(element);
  await chips?.updateComplete;
  const button = [...(chips?.shadowRoot?.querySelectorAll<HTMLElement>('[part~="chip"]') ?? [])].find(node => node.textContent?.includes(label));
  if (!button) throw new Error(`chip ${label} missing`);
  const turn = oneEvent(element, 'lr-live-turn');
  button.click();
  await turn;
  await elementUpdated(element);
}

const button = (element: LyraLiveChatElement, action: string) => element.shadowRoot?.querySelector<HTMLElement & { disabled: boolean }>(`[data-action="${action}"]`) ?? null;
const canvasTitle = (element: LyraLiveChatElement): string => element.shadowRoot?.querySelector('.canvas-title')?.textContent ?? '';

function deepActive(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

async function mountServer(models: Parameters<typeof serverConfig>[0], turns: LiveWireEvent[][], extra = html``): Promise<{ element: LyraLiveChatElement; transport: ReturnType<typeof fakeTransport> }> {
  const transport = fakeTransport({ config: serverConfig(models), turns });
  const wrapper = await fixture<HTMLElement>(html`<div><lr-live-chat mode="server" show-metrics .catalog=${initialCatalog} .transport=${transport} .examples=${['Weather in Paris']}></lr-live-chat>${extra}</div>`);
  const element = wrapper.firstElementChild as LyraLiveChatElement;
  await elementUpdated(element);
  return { element, transport };
}

describe('lr-live-chat polish', () => {
  before(loadDeferredParts);
  it('scripted Back undoes the latest choice and returns focus to its chip', async () => {
    const transport = scripted();
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .transport=${transport} .catalog=${initialCatalog}></lr-live-chat>`);
    await waitUntil(() => chipLabels(element).length === 2);
    expect(button(element, 'back')?.disabled).to.equal(true);
    expect(button(element, 'back')?.getAttribute('label')).to.equal('Back');
    expect(element.shadowRoot?.querySelector('[part~="header"] [part~="scripted-nav"] [data-action="back"]') !== null).to.equal(true);

    await chooseChip(element, 'Show sales');
    await waitUntil(() => chipLabels(element).join() === 'By region,By month');
    await waitUntil(() => transport.conversation.snapshot.rendered, 'sales step rendered', { timeout: 5000 });
    expect(button(element, 'back')?.disabled).to.equal(false);

    const back = button(element, 'back')!;
    await elementUpdated(back);
    await focusByKeyboard(back);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => chipLabels(element).join() === 'Show sales,Show costs', 'chips return to the start step');
    expect(transcript(element)).to.deep.equal([]);
    await waitUntil(() => canvasTitle(element) === 'Title start', 'the start step is shown');
    await waitUntil(() => deepActive()?.getAttribute('data-suggestion-id') === 'sales', 'focus returns to the undone choice', { timeout: 5000 });

    // The next turn sends only what the transcript still shows.
    await chooseChip(element, 'Show costs');
    expect(transcript(element)).to.deep.equal(['Show costs', 'Here is costs.']);
  });

  it('scripted Start over clears the transcript and shows the start step', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .transport=${scripted()} .catalog=${initialCatalog}></lr-live-chat>`);
    await waitUntil(() => chipLabels(element).length === 2);
    await chooseChip(element, 'Show sales');
    await waitUntil(() => chipLabels(element).join() === 'By region,By month');
    await chooseChip(element, 'By region');
    expect(transcript(element)).to.have.length(4);

    button(element, 'restart')!.click();
    await waitUntil(() => chipLabels(element).join() === 'Show sales,Show costs');
    await waitUntil(() => canvasTitle(element) === 'Title start');
    expect(transcript(element)).to.deep.equal([]);
    expect(button(element, 'back')?.disabled).to.equal(true);
  });

  it('shows no scripted navigation outside scripted mode', async () => {
    const { element } = await mountServer([{ id: 'model-a', label: 'Model A' }], [[]]);
    expect(button(element, 'back')).to.equal(null);
    expect(button(element, 'restart')).to.equal(null);
  });

  it('offers the xhigh and max efforts with localized labels', async () => {
    const { element } = await mountServer([{ id: 'model-a', label: 'Model A', efforts: ['low', 'xhigh', 'max'] }], [[]]);
    await waitFor(element, '[data-control="effort"]');
    const options = [...(element.shadowRoot?.querySelectorAll('[data-control="effort"] lr-option') ?? [])];
    expect(options.map(option => option.getAttribute('value'))).to.deep.equal(['default', 'low', 'xhigh', 'max']);
    expect(options.map(option => option.textContent?.trim())).to.deep.equal(['Default', 'Low', 'Extra high', 'Maximum']);
  });

  it('labels the example chips, the tool steps and the render metrics', async () => {
    const turn: LiveWireEvent[] = [
      { type: 'tool', id: 't1', name: 'weather', state: 'running' },
      { type: 'tool', id: 't1', name: 'weather', state: 'done' },
      { type: 'text', text: 'Sunny' },
      { type: 'dashboard', title: 'Board', view: { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'lyra-live', revision: 1, root: { id: 'root', type: 'text', text: 'Sunny' } } } as LiveWireEvent,
      doneEvent('Weather', 'Sunny'),
    ];
    const { element } = await mountServer([{ id: 'model-a', label: 'Model A' }], [turn]);
    await waitFor(element, '.chips');
    expect(chipsOf(element)?.label).to.equal('Example questions');

    await sendAndWait(element, 'Weather');
    await customElements.whenDefined('lr-details');
    const steps = element.shadowRoot?.querySelector<HTMLElement & { summary: string }>('[part~="steps"]');
    expect(steps?.localName).to.equal('lr-details');
    expect(steps?.summary).to.equal('Tools used: weather');
    await waitUntil(() => /^Rendered in \S+ ms$/u.test(element.shadowRoot?.querySelector('[part~="metrics"]')?.textContent?.trim() ?? ''), 'metrics label', { timeout: 5000 });

    element.strings = { liveToolSteps: 'Werkzeuge: {tools}', liveMetrics: '{ms} ms gerendert', liveExamples: 'Beispiele' };
    element.reset();
    await elementUpdated(element);
    expect(chipsOf(element)?.label).to.equal('Beispiele');
    await sendAndWait(element, 'Weather');
    expect(element.shadowRoot?.querySelector<HTMLElement & { summary: string }>('[part~="steps"]')?.summary).to.equal('Werkzeuge: weather');
    await waitUntil(() => /^\S+ ms gerendert$/u.test(element.shadowRoot?.querySelector('[part~="metrics"]')?.textContent?.trim() ?? ''), 'overridden metrics label');
    expect(transcript(element)).to.deep.equal(['Weather', 'Sunny']);
  });
});
