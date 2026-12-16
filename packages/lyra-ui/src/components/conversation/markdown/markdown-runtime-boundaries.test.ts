import { expect, waitUntil } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-markdown-core.js';
import { preloadMarkdown } from '../../lr-markdown.js';

type Core = HTMLElementTagNameMap['lr-markdown-core'];

const mounted: HTMLElement[] = [];
const highlightDescriptor = Object.getOwnPropertyDescriptor(window, 'Highlight');

afterEach(() => {
  for (const element of mounted.splice(0)) element.remove();
  if (highlightDescriptor) Object.defineProperty(window, 'Highlight', highlightDescriptor);
  else delete (window as { Highlight?: unknown }).Highlight;
});

const root = (el: Core) => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
const marks = (el: Core) => [...root(el).querySelectorAll('mark')].map(mark => mark.textContent);
const tail = (el: Core) => root(el).querySelector('[part="streaming-tail"]')?.textContent;

async function mount(content: string, overrides: Partial<Core> = {}): Promise<Core> {
  await preloadMarkdown();
  const el = document.createElement('lr-markdown-core');
  Object.assign(el, { content, ...overrides });
  mounted.push(el);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const progressive: Partial<Core> = { streaming: true, streamingRender: 'progressive' };
const quote = (text: string): NonNullable<Core['highlights']> => [{ id: 'q', anchor: { kind: 'text-quote', quote: text } }];

it('clears a progressive stream whose content becomes null and accepts the next text', async () => {
  const el = await mount('# First\n\nBody text\n\ntail', progressive);
  await waitUntil(() => root(el).querySelector('h1')?.textContent === 'First');
  el.content = null as unknown as string;
  await waitUntil(() => root(el).textContent!.trim() === '');
  el.content = '# Second\n\nMore text\n\ntail';
  await waitUntil(() => root(el).querySelector('h1')?.textContent === 'Second');
  el.content = undefined as unknown as string;
  el.streaming = false;
  await el.updateComplete;
  expect(root(el).textContent!.trim()).to.equal('');
});

it('highlights a fence whose grammar arrives after the stream finished', async () => {
  let provide: (grammar: typeof jsonGrammar) => void = () => {};
  let requested = false;
  const grammar = new Promise<typeof jsonGrammar>(resolve => { provide = resolve; });
  const source = '# Report\n\n```late-json\n{"ready": true}\n```\n\nDone.';
  const el = await mount(source, { ...progressive, languages: { 'late-json': () => { requested = true; return grammar; } } });
  // The progressive renderer asks for the grammar on a later frame, which a loaded runner can delay.
  await waitUntil(() => requested, 'the fence requests its grammar', { timeout: 5000 });
  el.streaming = false;
  await el.updateComplete;
  expect(root(el).querySelectorAll('pre code span')).to.have.length(0);
  provide(jsonGrammar);
  await waitUntil(() => root(el).querySelector('pre code span') !== null, 'the settled fence receives token markup');
  expect(root(el).querySelector('pre code')!.textContent!.trim()).to.equal('{"ready": true}');
  expect(root(el).querySelector('h1')!.textContent).to.equal('Report');
});

describe('markdown highlights without the Custom Highlight API', () => {
  beforeEach(() => { Object.defineProperty(window, 'Highlight', { configurable: true, value: undefined }); });

  it('marks, repaints and removes a quote without changing the text', async () => {
    const el = await mount('The quick brown fox jumps.', { highlights: quote('brown fox') });
    await waitUntil(() => marks(el).join() === 'brown fox');
    el.highlights = quote('quick');
    await waitUntil(() => marks(el).join() === 'quick');
    el.highlights = [];
    await el.updateComplete;
    await waitUntil(() => marks(el).length === 0);
    expect(root(el).textContent!.trim()).to.equal('The quick brown fox jumps.');
    el.highlights = quote('fox jumps');
    await waitUntil(() => marks(el).join() === 'fox jumps');
  });

  it('leaves streaming text unmarked and marks it once the stream completes', async () => {
    const el = await mount('# Title\n\nThe quick brown fox.\n\n', { highlights: quote('brown fox') });
    await waitUntil(() => marks(el).join() === 'brown fox');
    Object.assign(el, progressive);
    el.content += 'Still growing';
    await waitUntil(() => tail(el) === 'Still growing');
    await waitUntil(() => marks(el).length === 0);
    expect(root(el).querySelector('p')!.textContent).to.equal('The quick brown fox.');
    el.streaming = false;
    await waitUntil(() => marks(el).join() === 'brown fox');
  });
});
