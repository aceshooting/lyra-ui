import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { nothing } from 'lit';
import '../../lr-markdown.js';
import '../../lr-markdown-core.js';
import '../../lr-streaming-text.js';
import '../../lr-message-parts.js';
import type { LyraMarkdown } from './markdown.class.js';
import type { MarkdownFence, MarkdownFenceRenderers } from '../../../internal/markdown-render-types.js';
import { isMarkdownFenceClosed } from './markdown-fence.js';
import { loadMarkdownDeps } from './markdown-loader.js';

const fence = (source: string, language = 'chart'): string => `\`\`\`${language}\n${source}\n\`\`\``;
const content = (el: Element): HTMLElement => el.shadowRoot!.querySelector('[part="content"]')!;
const outputs = (el: Element): HTMLElement[] => [...content(el).querySelectorAll<HTMLElement>('[data-lr-fence-output]')];
const blocks = (el: Element): HTMLElement[] => [...content(el).querySelectorAll<HTMLElement>('[part="code-block"]')];
const outputText = (el: Element): string[] => outputs(el).map((output) => output.shadowRoot!.textContent!.trim());

async function mount(tagName: string, props: Partial<LyraMarkdown>): Promise<LyraMarkdown> {
  await loadMarkdownDeps();
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement(tagName) as LyraMarkdown;
  Object.assign(el, { withoutSyntaxHighlighting: true }, props);
  wrapper.append(el);
  await el.updateComplete;
  return el;
}

describe('isMarkdownFenceClosed', () => {
  it('needs a matching closing line after the opening one', () => {
    for (const raw of ['```a\nx\n```', '~~~a\nx\n~~~~  \n', '```a\n```']) expect(isMarkdownFenceClosed(raw), raw).to.equal(true);
    for (const raw of ['```a', '```a\nx', '````a\nx\n```', '```a\nx\n~~~', '```a\nx\n    ```', '    indented']) {
      expect(isMarkdownFenceClosed(raw), raw).to.equal(false);
    }
  });
});

for (const tagName of ['lr-markdown', 'lr-markdown-core']) {
  describe(`${tagName} fenceRenderers`, () => {
    it('changes nothing while unset or when no fence language matches', async () => {
      const source = `Text\n\n${fence('a')}\n\n- item\n\n  ${fence('b').replaceAll('\n', '\n  ')}`;
      const plain = await mount(tagName, { content: source });
      const other = await mount(tagName, { content: source, fenceRenderers: { mermaid: () => html`never` } });
      expect(plain.fenceRenderers).to.equal(undefined);
      expect(plain.outerHTML).to.not.contain('fence');
      expect(content(plain).innerHTML).to.not.contain('data-lr-fence');
      expect(content(other).innerHTML.replace(/<!--.*?-->/g, '')).to.equal(content(plain).innerHTML.replace(/<!--.*?-->/g, ''));
    });

    it('renders templates and nodes at top level, in lists and in quotes, with the exact source', async () => {
      const seen: MarkdownFence[] = [];
      const el = await mount(tagName, {
        content: [fence('a <b>&\n  two', 'Chart extra'), `1. item\n\n   ${fence('in list').replaceAll('\n', '\n   ')}`,
          `> ${fence('in quote').replaceAll('\n', '\n> ')}`, fence('kept', 'other'), '```chart\nopen'].join('\n\n'),
        fenceRenderers: {
          chart: (item) => {
            seen.push(item);
            if (item.source !== 'in list') return html`<p>out:${item.source}</p>`;
            const node = document.createElement('p');
            node.textContent = 'node';
            return node;
          },
        },
      });
      expect(seen.map(({ language, source, closed }) => [language, source, closed])).to.deep.equal([
        ['Chart', 'a <b>&\n  two', true], ['chart', 'in list', true], ['chart', 'in quote', true], ['chart', 'open', false],
      ]);
      expect(seen.every((item) => item.host === el)).to.equal(true);
      expect(outputText(el)).to.deep.equal(['out:a <b>&\n  two', 'node', 'out:in quote', 'out:open']);
      expect(blocks(el).map((block) => getComputedStyle(block).display === 'none')).to.deep.equal([true, true, true, false, true]);
      expect(outputs(el)[1]!.closest('li') !== null && outputs(el)[2]!.closest('blockquote') !== null).to.equal(true);
      await expect(el).to.be.accessible();
    });

    it('keeps the code block for nothing, null and undefined', async () => {
      const results = [nothing, null, undefined, Promise.resolve(null)] as const;
      const el = await mount(tagName, {
        content: results.map((_, index) => fence(String(index))).join('\n\n'),
        fenceRenderers: { chart: ({ source }) => results[Number(source)] },
      });
      await aTimeout(0);
      expect(outputs(el)).to.have.length(0);
      expect(blocks(el).every((block) => !block.hidden)).to.equal(true);
    });

    it('shows code while a promise is pending, then the output, and reports failures', async () => {
      let resolve!: (value: unknown) => void;
      const pending = new Promise((done) => { resolve = done; });
      const errors: string[] = [];
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      wrapper.addEventListener('lr-render-error', (event) => errors.push((event as CustomEvent<{ error: Error }>).detail.error.message));
      const el = document.createElement(tagName) as LyraMarkdown;
      el.content = ['ok', 'throws', 'rejects'].map((source) => fence(source)).join('\n\n');
      el.fenceRenderers = {
        chart: ({ source }) => {
          if (source === 'throws') throw new Error('thrown');
          return source === 'ok' ? pending.then(() => html`ready`) : Promise.reject(new Error('rejected'));
        },
      };
      el.withoutSyntaxHighlighting = true;
      wrapper.append(el);
      await el.updateComplete;
      await waitUntil(() => errors.length === 2);
      expect(errors.sort()).to.deep.equal(['rejected', 'thrown']);
      expect(outputs(el)).to.have.length(0);
      const settled = oneEvent(el, 'lr-content-settled');
      resolve(undefined);
      await settled;
      expect(outputText(el)).to.deep.equal(['ready']);
      expect(blocks(el).map((block) => block.hidden)).to.deep.equal([true, false, false]);
    });

    it('shows the code again while a replacement renderer is pending', async () => {
      let resolve!: () => void;
      const pending = new Promise<void>((done) => { resolve = done; });
      const el = await mount(tagName, { content: fence('a'), fenceRenderers: { chart: () => html`<button>old</button>` } });
      expect(outputText(el)).to.deep.equal(['old']);
      el.fenceRenderers = { chart: () => pending.then(() => html`new`) };
      await el.updateComplete;
      expect([outputs(el).length, blocks(el)[0]!.hidden]).to.deep.equal([0, false]);
      resolve();
      await waitUntil(() => outputText(el)[0] === 'new');
      expect(blocks(el)[0]!.hidden).to.equal(true);
    });

    it('keeps one output through progressive streaming and completion', async () => {
      const calls: string[] = [];
      const fenceRenderers: MarkdownFenceRenderers = {
        chart: ({ source }) => { calls.push(source); return html`<input aria-label="field" />`; },
      };
      const el = await mount(tagName, { streaming: true, streamingRender: 'progressive', fenceRenderers, content: 'Intro\n\n```chart\npart' });
      expect(calls).to.deep.equal([]);
      expect(blocks(el)[0]!.textContent).to.contain('part');
      el.content += 'ial\n```\n\nAfter';
      await el.updateComplete;
      await waitUntil(() => outputs(el).length === 1);
      const output = outputs(el)[0]!;
      const field = output.shadowRoot!.querySelector('input')!;
      field.focus();
      for (const chunk of [' one', ' two\n\n', 'Next paragraph\n\n', '[ref]: https://example.com\n\n', '<b>raw</b> end']) {
        el.content += chunk;
        await el.updateComplete;
      }
      el.streaming = false;
      await el.updateComplete;
      el.content += '\n\nLater edit';
      await el.updateComplete;
      expect(calls).to.deep.equal(['partial']);
      expect(outputs(el).length === 1 && outputs(el)[0] === output).to.equal(true);
      expect(output.shadowRoot!.activeElement === field, 'focus stays in the output').to.equal(true);
    });

    it('follows edits and a changed map, and restores the code block when unset', async () => {
      const el = await mount(tagName, { content: `${fence('a')}\n\n${fence('a')}`, fenceRenderers: { chart: ({ source }) => html`1${source}` } });
      expect(outputText(el)).to.deep.equal(['1a', '1a']);
      el.fenceRenderers = { chart: ({ source }) => html`2${source}` };
      await el.updateComplete;
      expect(outputText(el)).to.deep.equal(['2a', '2a']);
      el.content = fence('b');
      await el.updateComplete;
      expect(outputText(el)).to.deep.equal(['2b']);
      el.fenceRenderers = undefined;
      await el.updateComplete;
      expect(outputs(el)).to.have.length(0);
      expect(blocks(el).map((block) => block.hidden)).to.deep.equal([false]);
      expect(content(el).innerHTML).to.not.contain('data-lr-fence');
    });

    it('cannot be claimed by authored markup and never sanitizes less', async () => {
      const calls: string[] = [];
      const el = await mount(tagName, {
        content: `<pre data-lr-fence="0" part="code-block">forged</pre>\n\n<img src="data:," onerror="alert(1)">\n\n${fence('<img src=x onerror=alert(1)>')}`,
        fenceRenderers: { chart: ({ source }) => { calls.push(source); return html`<p>${source}</p>`; }, constructor: undefined as never },
      });
      expect(calls).to.deep.equal(['<img src=x onerror=alert(1)>']);
      expect(content(el).querySelectorAll('[onerror]').length + outputs(el)[0]!.shadowRoot!.querySelectorAll('img').length).to.equal(0);
      const unowned = await mount(tagName, { content: fence('x', 'toString'), fenceRenderers: { chart: () => html`no` } });
      expect(outputs(unowned)).to.have.length(0);
    });

    it('keeps the source copyable and quotable, and scrolls a quote in it to the output', async () => {
      const el = await mount(tagName, {
        codeBlockHeader: true, content: `Before\n\n${fence('alpha beta')}\n\nAfter`,
        fenceRenderers: { chart: () => html`<p>gamma</p>` },
      });
      const frame = content(el).querySelector('[part="code-block-frame"]')!;
      expect(frame.querySelectorAll('[part~="code-block-copy"]')).to.have.length(1);
      expect(outputs(el)[0]!.parentElement === frame).to.equal(true);
      let scrolled = 0;
      outputs(el)[0]!.scrollIntoView = () => { scrolled++; };
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'alpha beta' })).to.equal(true);
      expect(scrolled).to.equal(1);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'gamma' })).to.equal(false);
    });

    it('moves focus to the document when a focused code block is replaced', async () => {
      let resolve!: () => void;
      const ready = new Promise<void>((done) => { resolve = done; });
      const el = await mount(tagName, { content: fence('a'), fenceRenderers: { chart: () => ready.then(() => html`done`) } });
      blocks(el)[0]!.focus();
      resolve();
      await waitUntil(() => outputs(el).length === 1);
      expect(el.shadowRoot!.activeElement === content(el)).to.equal(true);
    });

    it('stops at 200 rendered fences', async () => {
      const el = await mount(tagName, {
        content: Array.from({ length: 203 }, (_, index) => fence(String(index))).join('\n\n'), fenceRenderers: { chart: () => html`x` },
      });
      expect(outputs(el)).to.have.length(200);
      expect(blocks(el).filter((block) => !block.hidden)).to.have.length(3);
    });
  });
}

it('keeps the output when syntax highlighting re-renders the document', async () => {
  let calls = 0;
  const el = await mount('lr-markdown-core', {
    withoutSyntaxHighlighting: false,
    content: `${fence('{"a":1}', 'json')}\n\n${fence('a')}`,
    fenceRenderers: { chart: () => { calls++; return html`x`; }, json: () => null },
    languages: { json: (await import('shiki/langs/json.mjs')).default } as never,
  });
  const output = outputs(el)[0]!;
  await waitUntil(() => content(el).querySelector('.shiki') !== null, 'highlighted', { timeout: 10_000 });
  expect(outputs(el).length === 1 && outputs(el)[0] === output).to.equal(true);
  expect(calls).to.equal(1);
});

it('reaches the Markdown composed by streaming text and message parts', async () => {
  const fenceRenderers: MarkdownFenceRenderers = { chart: () => html`forwarded` };
  const text = await fixture<HTMLElement>(html`<lr-streaming-text content-mode="markdown" .content=${fence('a')} .fenceRenderers=${fenceRenderers}></lr-streaming-text>`);
  const parts = await fixture<HTMLElement>(html`<lr-message-parts
    .parts=${[{ id: 'p', type: 'text', text: fence('a'), state: 'complete' }]} .fenceRenderers=${fenceRenderers}></lr-message-parts>`);
  for (const host of [text, parts]) {
    const inner = (): Element | null => host.shadowRoot!.querySelector('lr-markdown');
    await waitUntil(() => inner()?.shadowRoot?.querySelector('[data-lr-fence-output]') != null);
    expect(outputText(inner()!)).to.deep.equal(['forwarded']);
  }
});

describe('fence controller pruning, hostile maps, and initial parse count', () => {
  type FenceControllerInternals = {
    fences: {
      ids: Map<string, string>;
      records: Map<string, unknown>;
    };
    parseMarkdown: (...args: unknown[]) => unknown;
  };

  it('prunes stale fence records during progressive streaming and resets on permanent disconnect', async () => {
    const el = await mount('lr-markdown-core', {
      streaming: true,
      streamingRender: 'progressive',
      fenceRenderers: { chart: (data) => html`<span>${data.source}</span>` },
      content: `${fence('first')}\n\nParagraph\n\n`,
    });
    const internals = el as unknown as FenceControllerInternals;
    await waitUntil(() => outputText(el).join(',') === 'first');
    expect(internals.fences.records.size).to.equal(1);
    expect(internals.fences.ids.size).to.equal(1);

    // Replace the stream with different fences; old progressive records must be pruned.
    el.content = `${fence('second')}\n\n${fence('third')}\n\nTrailing\n\n`;
    await el.updateComplete;
    await waitUntil(() => outputText(el).join(',') === 'second,third');
    expect(internals.fences.records.size).to.equal(2);
    expect(internals.fences.ids.size).to.equal(2);

    // Removing all fences drops live ids and records down to zero.
    el.content = 'Plain paragraph only.\n\n';
    await el.updateComplete;
    await waitUntil(() => outputs(el).length === 0);
    expect(internals.fences.records.size).to.equal(0);
    expect(internals.fences.ids.size).to.equal(0);

    // Restoring a fence and permanently disconnecting tears down cached fence state.
    el.content = `${fence('final')}\n\n`;
    el.streaming = false;
    await el.updateComplete;
    await waitUntil(() => outputText(el).join(',') === 'final');
    expect(internals.fences.records.size).to.equal(1);
    el.remove();
    await waitUntil(() => internals.fences.records.size === 0 && internals.fences.ids.size === 0);
    expect(internals.fences.records.size).to.equal(0);
    expect(internals.fences.ids.size).to.equal(0);
  });

  it('survives revoked proxies, throwing traps, and non-object fenceRenderers without crashing', async () => {
    const revocable = Proxy.revocable<MarkdownFenceRenderers>({ chart: () => html`ok` }, {});
    revocable.revoke();
    const throwingOwnKeys = new Proxy<MarkdownFenceRenderers>({}, {
      ownKeys() { throw new Error('ownKeys boom'); },
    });
    const throwingGetter = Object.defineProperty({}, 'chart', {
      enumerable: true,
      get() { throw new Error('getter boom'); },
    }) as MarkdownFenceRenderers;
    let reads = 0;
    const delayedThrow = Object.defineProperty({}, 'chart', {
      enumerable: true,
      get() {
        reads++;
        if (reads > 1) throw new Error('delayed getter boom');
        return () => html`ok`;
      },
    }) as MarkdownFenceRenderers;

    for (const hostile of [revocable.proxy, throwingOwnKeys, throwingGetter, delayedThrow, 'not-an-object' as unknown as MarkdownFenceRenderers]) {
      const el = await mount('lr-markdown-core', {
        content: fence('safe'),
        fenceRenderers: hostile,
      });
      expect(outputs(el)).to.have.length(0);
      expect(blocks(el)).to.have.length(1);
      expect(blocks(el)[0]!.textContent?.trim()).to.equal('safe');
    }
  });

  it('parses once on initial mount with fenceRenderers and does not re-parse when swapping functions for the same languages', async () => {
    await loadMarkdownDeps();
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-markdown-core');
    const internals = el as unknown as FenceControllerInternals;
    const originalParse = internals.parseMarkdown.bind(el);
    let parses = 0;
    internals.parseMarkdown = (...args: unknown[]) => {
      parses++;
      return originalParse(...args);
    };
    el.withoutSyntaxHighlighting = true;
    el.content = fence('alpha');
    el.fenceRenderers = { chart: () => html`v1` };
    wrapper.append(el);
    await el.updateComplete;
    await waitUntil(() => outputText(el).join(',') === 'v1');
    expect(parses, 'initial mount parses once').to.equal(1);

    // Swapping the renderer function for the same language remounts without re-parsing Markdown.
    el.fenceRenderers = { chart: () => html`v2` };
    await el.updateComplete;
    await waitUntil(() => outputText(el).join(',') === 'v2');
    expect(parses, 'same language key avoids re-parsing').to.equal(1);
  });

  it('renders a fence language that is added in the same task as a move', async () => {
    const source = `${fence('a')}\n\n${fence('b', 'diagram')}`;
    const chart = ({ source: text }: MarkdownFence) => html`chart ${text}`;
    const el = await mount('lr-markdown', { content: source, fenceRenderers: { chart } });
    await waitUntil(() => outputs(el).length === 1);
    const other = document.createElement('p');
    el.parentElement!.append(other);
    el.fenceRenderers = { chart, diagram: ({ source: text }) => html`diagram ${text}` };
    other.after(el);
    await waitUntil(() => outputs(el).length === 2, 'the new language stayed a plain code block');
  });
});
