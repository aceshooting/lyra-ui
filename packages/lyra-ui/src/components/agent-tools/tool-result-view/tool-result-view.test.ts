import { sinkTexts } from '../../../../test/announcements.js';
import { glyphRect } from '../../../../test/geometry.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { html as litHtml } from 'lit';
import '../../lr-tool-result-view.js';
import type { LyraToolResultView } from '../../lr-tool-result-view.js';
import {
  registerToolRenderer,
  clearToolRenderers,
  type DirectToolRendererDefinition,
  type ToolRenderContext,
  type ToolRendererDefinition,
  type ToolRendererRegistry,
} from './registry.js';

afterEach(() => {
  clearToolRenderers();
});

function base(el: LyraToolResultView): HTMLElement {
  return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
}

it('defaults to fallback="json" and falls back to lr-json-viewer when nothing is registered', async () => {
  const el = (await fixture(
    html`<lr-tool-result-view tool-name="unregistered" .result=${{ ok: true }}></lr-tool-result-view>`,
  )) as LyraToolResultView;
  expect(el.fallback).to.equal('json');
  expect(el.getAttribute('fallback')).to.equal('json');
  expect(base(el).querySelector('lr-json-viewer')).to.exist;
});

it('normalizes unsupported fallback property and attribute values to the reflected json default', async () => {
  const el = (await fixture(html`
    <lr-tool-result-view tool-name="unregistered" fallback="html" .result=${'plain'}></lr-tool-result-view>
  `)) as LyraToolResultView;
  expect(el.fallback).to.equal('json');
  expect(el.getAttribute('fallback')).to.equal('json');
  expect(base(el).querySelector('lr-json-viewer')).to.exist;

  el.fallback = 'markdown' as never;
  await el.updateComplete;
  expect(el.fallback).to.equal('json');
  expect(el.getAttribute('fallback')).to.equal('json');
  expect(base(el).querySelector('lr-json-viewer')).to.exist;
});

it('resets renderer-owned status when falling back to a different unsupported tool', async () => {
  registerToolRenderer('denied', {
    render: (_result, _args, context) => {
      if (!context) throw new Error('Expected the tool renderer context.');
      context.reportStatus('denied');
      return litHtml`denied`;
    },
  });
  const el = (await fixture(
    html`<lr-tool-result-view tool-name="denied" .result=${{}}></lr-tool-result-view>`,
  )) as LyraToolResultView;
  await waitUntil(() => Boolean(el.shadowRoot!.textContent?.includes('denied')));
  el.toolName = 'unsupported';
  await el.updateComplete;
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('lr-json-viewer')));
  expect(el.status).to.equal('success');
});

it('emits lr-render-error (with the tool name and an Error) before falling back when no renderer matches', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-tool-result-view') as LyraToolResultView;
  el.toolName = 'unregistered_tool';
  el.result = { ok: true };
  const eventPromise = oneEvent(el, 'lr-render-error');
  container.appendChild(el);

  const event = (await eventPromise) as CustomEvent<{ toolName: string; error: unknown }>;
  expect(event.detail.toolName).to.equal('unregistered_tool');
  expect(event.detail.error).to.be.instanceOf(Error);

  await el.updateComplete;
  expect(base(el).querySelector('lr-json-viewer')).to.exist;
});

it('renders the exact tool-name match, handing it both result and args', async () => {
  let seen: { result: unknown; args: unknown } | undefined;
  registerToolRenderer('get_weather', {
    render: (result, args) => {
      seen = { result, args };
      return litHtml`<span class="weather">${JSON.stringify(result)}</span>`;
    },
  });

  const el = (await fixture(html`
    <lr-tool-result-view
      tool-name="get_weather"
      .result=${{ tempC: 19 }}
      .args=${{ location: 'Brussels' }}
    ></lr-tool-result-view>
  `)) as LyraToolResultView;

  expect(base(el).querySelector('.weather')).to.exist;
  expect((base(el).querySelector('lr-json-viewer')) == null).to.be.true;
  expect(seen).to.deep.equal({ result: { tempC: 19 }, args: { location: 'Brussels' } });
});

it('falls back to shape-based matches() dispatch when no exact tool-name entry exists', async () => {
  registerToolRenderer('search_renderer', {
    render: () => litHtml`<span class="search-result">hits</span>`,
    matches: (payload) => typeof payload === 'object' && payload !== null && 'results' in payload,
  });

  const el = (await fixture(html`
    <lr-tool-result-view tool-name="web_search" .result=${{ results: ['a', 'b'] }}></lr-tool-result-view>
  `)) as LyraToolResultView;

  expect(base(el).querySelector('.search-result')).to.exist;
});

it('re-resolves (and re-dispatches) when result changes shape under shape-based matching', async () => {
  registerToolRenderer('search_renderer', {
    render: () => litHtml`<span class="search-result">hits</span>`,
    matches: (payload) => typeof payload === 'object' && payload !== null && 'results' in payload,
  });

  const el = (await fixture(html`
    <lr-tool-result-view tool-name="web_search" .result=${{ results: ['a'] }}></lr-tool-result-view>
  `)) as LyraToolResultView;
  expect(base(el).querySelector('.search-result')).to.exist;

  el.result = { somethingElse: true };
  await el.updateComplete;
  expect((base(el).querySelector('.search-result')) == null).to.be.true;
  expect(base(el).querySelector('lr-json-viewer')).to.exist;
});

it('accepts a custom registry prop instead of dispatching against the module-level default', async () => {
  registerToolRenderer('get_weather', { render: () => litHtml`<span class="default-registry">nope</span>` });
  const custom: ToolRendererRegistry = new Map([
    ['get_weather', { render: () => litHtml`<span class="custom-registry">yes</span>` } as ToolRendererDefinition],
  ]);

  const el = (await fixture(html`
    <lr-tool-result-view tool-name="get_weather" .result=${{}} .registry=${custom}></lr-tool-result-view>
  `)) as LyraToolResultView;

  expect(base(el).querySelector('.custom-registry')).to.exist;
  expect((base(el).querySelector('.default-registry')) == null).to.be.true;
});

it('takes a recursively frozen readonly registry snapshot', async () => {
  const definition: ToolRendererDefinition = {
    render: () => litHtml`<span class="snapshotted-registry">yes</span>`,
  };
  const source = new Map<string, ToolRendererDefinition>([
    ['snapshotted', definition],
  ]);
  const el = (await fixture(html`
    <lr-tool-result-view
      tool-name="snapshotted"
      .result=${{}}
      .registry=${source}
    ></lr-tool-result-view>
  `)) as LyraToolResultView;

  source.clear();
  source.set('later', { render: () => litHtml`later` });

  expect(base(el).querySelector('.snapshotted-registry')).to.exist;
  const stored = el.registry!.get('snapshotted')!;
  expect(stored === definition).to.be.false;
  expect(stored.render === definition.render).to.be.true;
  expect(Object.isFrozen(stored)).to.be.true;
  expect(el.registry!.has('later')).to.be.false;
  expect(Object.isFrozen(el.registry)).to.be.true;
  expect('set' in el.registry!).to.be.false;
});

it('emits lr-render-error and falls back when a matched renderer throws synchronously', async () => {
  registerToolRenderer('boom_tool', {
    render: () => {
      throw new Error('render exploded');
    },
  });

  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-tool-result-view') as LyraToolResultView;
  el.toolName = 'boom_tool';
  el.result = { x: 1 };
  const eventPromise = oneEvent(el, 'lr-render-error');
  container.appendChild(el);

  const event = (await eventPromise) as CustomEvent<{ toolName: string; error: unknown }>;
  expect(event.detail.toolName).to.equal('boom_tool');
  expect((event.detail.error as Error).message).to.equal('render exploded');

  await el.updateComplete;
  expect(base(el).querySelector('lr-json-viewer')).to.exist;
});

it('emits lr-render-error and falls back when a candidate matches() predicate throws during dispatch', async () => {
  registerToolRenderer('flaky_matcher', {
    render: () => litHtml`<span class="flaky">nope</span>`,
    matches: () => {
      throw new Error('matches exploded');
    },
  });

  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-tool-result-view') as LyraToolResultView;
  el.toolName = 'unrelated_tool_name';
  el.result = { anything: true };
  const eventPromise = oneEvent(el, 'lr-render-error');
  container.appendChild(el);

  const event = (await eventPromise) as CustomEvent<{ toolName: string; error: unknown }>;
  expect(event.detail.toolName).to.equal('unrelated_tool_name');
  expect((event.detail.error as Error).message).to.equal('matches exploded');

  await el.updateComplete;
  expect(base(el).querySelector('lr-json-viewer')).to.exist;
  expect((base(el).querySelector('.flaky')) == null).to.be.true;
});

it('shows a lr-skeleton while an async load() is pending, then renders its resolved output', async () => {
  let resolveLoad!: (mod: { default: DirectToolRendererDefinition }) => void;
  const loadPromise = new Promise<{ default: DirectToolRendererDefinition }>((resolve) => {
    resolveLoad = resolve;
  });
  registerToolRenderer('slow_tool', { load: () => loadPromise });

  const el = (await fixture(html`
    <lr-tool-result-view
      tool-name="slow_tool"
      .result=${{ a: 1 }}
      .strings=${{ loading: 'Chargement du résultat…' }}
    ></lr-tool-result-view>
  `)) as LyraToolResultView;

  const skeleton = base(el).querySelector('lr-skeleton') as HTMLElement & {
    announce: boolean;
    updateComplete: Promise<unknown>;
  };
  expect(base(el).querySelectorAll('lr-skeleton').length).to.equal(1);
  await skeleton.updateComplete;
  const activeLiveSelector = '[role="status"], [role="alert"], [aria-live]:not([aria-live="off"])';
  expect(base(el).getAttribute('aria-busy')).to.equal('true');
  expect(skeleton.announce, 'the parent owns busy state; the visual skeleton is decorative').to.be.false;
  expect(base(el).querySelector('.sr-only')?.textContent?.trim()).to.equal('Chargement du résultat…');
  expect(sinkTexts('polite'), 'a lazy renderer load is announced politely').to.include('Chargement du résultat…');
  expect(el.shadowRoot!.querySelectorAll(activeLiveSelector).length).to.equal(0);
  expect(skeleton.shadowRoot!.querySelectorAll(activeLiveSelector).length).to.equal(0);

  resolveLoad({ default: { render: (result) => litHtml`<span class="loaded">${(result as { a: number }).a}</span>` } });
  await waitUntil(() => base(el).querySelector('lr-skeleton') === null);

  expect(base(el).getAttribute('aria-busy')).to.equal('false');
  expect(base(el).querySelector('.loaded')!.textContent).to.equal('1');
});

it('defers a detached lazy result until reconnection and renders only the current result', async () => {
  let finish!: (def: DirectToolRendererDefinition) => void;
  const pending = new Promise<DirectToolRendererDefinition>(resolve => { finish = resolve; });
  let loads = 0;
  const rendered: unknown[] = [];
  registerToolRenderer('detached_tool', { load: () => { loads++; return pending; } });
  const el = await fixture<LyraToolResultView>(html`<lr-tool-result-view tool-name="detached_tool" .result=${'old'}></lr-tool-result-view>`);
  const parent = el.parentNode!;
  el.remove();
  finish({ render: result => { rendered.push(result); return litHtml`<span class="loaded">${result}</span>`; } });
  await new Promise(resolve => setTimeout(resolve, 0));
  el.result = 'new';
  await el.updateComplete;
  expect(rendered).to.deep.equal([]);
  expect(base(el).querySelector('.loaded') === null).to.equal(true);
  parent.appendChild(el);
  await waitUntil(() => base(el).querySelector('.loaded')?.textContent === 'new');
  expect(rendered).to.deep.equal(['new']);
  expect(loads).to.equal(1);
});

it('retries a lazy rejection on reconnection without reporting a detached failure', async () => {
  let reject!: (error: Error) => void;
  let loads = 0;
  registerToolRenderer('retry_tool', { load: async () => {
    if (++loads === 1) return new Promise<DirectToolRendererDefinition>((_, fail) => { reject = fail; });
    return { render: () => litHtml`<span class="recovered"></span>` };
  } });
  const el = await fixture<LyraToolResultView>(html`<lr-tool-result-view tool-name="retry_tool"></lr-tool-result-view>`);
  const parent = el.parentNode!;
  let failures = 0;
  el.addEventListener('lr-render-error', () => failures++);
  el.remove();
  reject(new Error('Renderer unavailable'));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(failures).to.equal(0);
  parent.appendChild(el);
  await waitUntil(() => Boolean(base(el).querySelector('.recovered')));
  expect(loads).to.equal(2);
});

it('emits lr-render-error and falls back when load() rejects', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  registerToolRenderer('failing_load_tool', { load: () => Promise.reject(new Error('network down')) });

  const el = document.createElement('lr-tool-result-view') as LyraToolResultView;
  el.toolName = 'failing_load_tool';
  el.result = {};
  const eventPromise = oneEvent(el, 'lr-render-error');
  container.appendChild(el);

  const event = (await eventPromise) as CustomEvent<{ toolName: string; error: unknown }>;
  expect((event.detail.error as Error).message).to.equal('network down');

  await el.updateComplete;
  expect(base(el).querySelector('lr-json-viewer')).to.exist;
});

it('ignores a stale load() resolution superseded by a newer tool-name before it settles', async () => {
  let resolveSlow!: (mod: { default: DirectToolRendererDefinition }) => void;
  const slowPromise = new Promise<{ default: DirectToolRendererDefinition }>((resolve) => {
    resolveSlow = resolve;
  });
  registerToolRenderer('slow_tool', { load: () => slowPromise });
  registerToolRenderer('fast_tool', { render: () => litHtml`<span class="fast">fast</span>` });

  const el = (await fixture(html`
    <lr-tool-result-view tool-name="slow_tool" .result=${{}}></lr-tool-result-view>
  `)) as LyraToolResultView;
  expect(base(el).querySelector('lr-skeleton')).to.exist;

  el.toolName = 'fast_tool';
  await el.updateComplete;
  expect(base(el).querySelector('.fast')).to.exist;

  resolveSlow({ default: { render: () => litHtml`<span class="stale">stale</span>` } });
  await slowPromise;
  await el.updateComplete;

  expect(base(el).querySelector('.fast'), 'the newer resolution must not be clobbered by the stale one').to.exist;
  expect((base(el).querySelector('.stale')) == null).to.be.true;
});

it('does not re-show the loading skeleton for a result-only update once a lazy renderer has already resolved', async () => {
  registerToolRenderer('slow_tool', {
    load: () =>
      Promise.resolve({
        default: {
          render: (result) => litHtml`<span class="loaded">${(result as { a: number }).a}</span>`,
        },
      }),
  });

  const el = (await fixture(html`
    <lr-tool-result-view tool-name="slow_tool" .result=${{ a: 1 }}></lr-tool-result-view>
  `)) as LyraToolResultView;

  await waitUntil(() => base(el).querySelector('.loaded') !== null);
  const spanBefore = base(el).querySelector('.loaded');
  expect(spanBefore!.textContent).to.equal('1');

  el.result = { a: 2 };
  await waitUntil(() => base(el).querySelector('.loaded')?.textContent === '2');

  expect(base(el).querySelector('lr-skeleton') == null, 'a cached load() must not re-show the loading skeleton').to.be
    .true;
  expect((base(el).querySelector('.loaded')) === (spanBefore), 'the already-rendered DOM subtree must be reused in place, not torn down and rebuilt via a loading round-trip').to.equal(true);
});

it('is accessible in the default, empty (no renderer registered) state', async () => {
  const el = (await fixture(
    html`<lr-tool-result-view tool-name="anything"></lr-tool-result-view>`,
  )) as LyraToolResultView;
  await expect(el).to.be.accessible();
});

it('is accessible once a matched renderer has populated content', async () => {
  registerToolRenderer('get_weather', {
    render: () => litHtml`<p>It is 19°C in Brussels.</p>`,
  });
  const el = (await fixture(html`
    <lr-tool-result-view tool-name="get_weather" .result=${{ tempC: 19 }}></lr-tool-result-view>
  `)) as LyraToolResultView;
  await expect(el).to.be.accessible();
});

it('fallback="text" renders a plain string result as preformatted text, not lr-json-viewer', async () => {
  const el = (await fixture(html`
    <lr-tool-result-view tool-name="unregistered" fallback="text" .result=${'line one\nline two'}></lr-tool-result-view>
  `)) as LyraToolResultView;
  const pre = base(el).querySelector('[part="fallback-text"]');
  expect((pre) != null).to.equal(true);
  expect(pre!.textContent).to.equal('line one\nline two');
  expect((base(el).querySelector('lr-json-viewer')) == null).to.be.true;
});

it('chains the fallback-text font through the shared --lr-font-mono token, honoring a --lr-theme-font-family-mono override', async () => {
  const el = (await fixture(html`
    <lr-tool-result-view data-lr-theme-scope tool-name="unregistered" fallback="text" style="--lr-theme-font-family-mono: 'Custom Mono';" .result=${'line one'}></lr-tool-result-view>
  `)) as LyraToolResultView;
  const pre = base(el).querySelector('[part="fallback-text"]') as HTMLElement;
  expect(getComputedStyle(pre).fontFamily).to.contain('Custom Mono');
});

it('fallback="text" still falls back to lr-json-viewer when the result is not a string', async () => {
  const el = (await fixture(html`
    <lr-tool-result-view tool-name="unregistered" fallback="text" .result=${{ ok: true }}></lr-tool-result-view>
  `)) as LyraToolResultView;
  expect(base(el).querySelector('lr-json-viewer')).to.exist;
  expect((base(el).querySelector('[part="fallback-text"]')) == null).to.be.true;
});

it('copyable renders a lr-copy-button alongside the text fallback, wired to the result text', async () => {
  const el = (await fixture(html`
    <lr-tool-result-view tool-name="unregistered" fallback="text" copyable .result=${'copy me'}></lr-tool-result-view>
  `)) as LyraToolResultView;
  const btn = base(el).querySelector('lr-copy-button') as (HTMLElement & { value: string }) | null;
  expect((btn) != null).to.equal(true);
  expect(btn!.value).to.equal('copy me');
});

it('copyable also forwards to lr-json-viewer in the default json fallback', async () => {
  const el = (await fixture(html`
    <lr-tool-result-view tool-name="unregistered" copyable .result=${{ ok: true }}></lr-tool-result-view>
  `)) as LyraToolResultView;
  const viewer = base(el).querySelector('lr-json-viewer') as HTMLElement & { copyable: boolean };
  expect(viewer.copyable).to.be.true;
});

it('leaves copyable unset (false) by default: no fallback-text copy button, and forwards false to lr-json-viewer (unset regression)', async () => {
  const textEl = (await fixture(html`
    <lr-tool-result-view tool-name="unregistered" fallback="text" .result=${'no copy affordance'}></lr-tool-result-view>
  `)) as LyraToolResultView;
  expect(textEl.copyable).to.be.false;
  expect(base(textEl).querySelector('lr-copy-button') === null).to.be.true;

  const jsonEl = (await fixture(html`
    <lr-tool-result-view tool-name="unregistered" .result=${{ ok: true }}></lr-tool-result-view>
  `)) as LyraToolResultView;
  const viewer = base(jsonEl).querySelector('lr-json-viewer') as HTMLElement & { copyable: boolean };
  expect(viewer.copyable).to.be.false;
});

describe('status / context.reportStatus', () => {
  it('defaults status to "success" for a renderer that never calls reportStatus (unset regression)', async () => {
    registerToolRenderer('get_weather', {
      render: (result, args) => litHtml`<span class="weather">${JSON.stringify(result)}${JSON.stringify(args)}</span>`,
    });
    const el = (await fixture(html`
      <lr-tool-result-view tool-name="get_weather" .result=${{ tempC: 19 }}></lr-tool-result-view>
    `)) as LyraToolResultView;
    expect(el.status).to.equal('success');
    expect(el.getAttribute('status')).to.equal('success');
    expect(base(el).querySelector('.weather')).to.exist;
  });

  it('threads context.reportStatus through render(), setting status while keeping the renderer\'s own content mounted', async () => {
    registerToolRenderer('flaky_tool', {
      render: (_result, _args, context) => {
        if (!context) throw new Error('Expected the tool renderer context.');
        context.reportStatus('error');
        return litHtml`<span class="flaky-result">partial</span>`;
      },
    });
    const el = (await fixture(html`
      <lr-tool-result-view tool-name="flaky_tool" .result=${{ ok: false }}></lr-tool-result-view>
    `)) as LyraToolResultView;
    expect(el.status).to.equal('error');
    expect(el.getAttribute('status')).to.equal('error');
    expect(base(el).querySelector('.flaky-result')).to.exist;
    expect((base(el).querySelector('lr-json-viewer')) == null).to.be.true;
  });

  it('invalidates callback-then-throw status reports before rendering the fallback', async () => {
    registerToolRenderer('throwing_status_tool', {
      render: (_result, _args, context) => {
        if (!context) throw new Error('Expected the tool renderer context.');
        context.reportStatus('error');
        queueMicrotask(() => context.reportStatus('denied'));
        setTimeout(() => context.reportStatus('running'), 25);
        throw new Error('render failed after reporting status');
      },
    });

    const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
    const el = document.createElement('lr-tool-result-view') as LyraToolResultView;
    el.toolName = 'throwing_status_tool';
    el.result = { ok: false };
    const eventPromise = oneEvent(el, 'lr-render-error');
    container.appendChild(el);

    await eventPromise;
    await el.updateComplete;
    // wait-reason: asserting a later 25 ms timer report is ignored; must outlast it
    await new Promise<void>((resolve) => setTimeout(resolve, 80));
    await el.updateComplete;

    expect(el.status).to.equal('success');
    expect(el.getAttribute('status')).to.equal('success');
    expect(base(el).querySelector('lr-json-viewer') !== null).to.be.true;
  });

  it('ignores microtask and timer reports from a successful attempt once a newer renderer wins', async () => {
    let staleReport!: ToolRenderContext['reportStatus'];
    registerToolRenderer('first_tool', {
      render: (_result, _args, context) => {
        if (!context) throw new Error('Expected the tool renderer context.');
        staleReport = context.reportStatus;
        return litHtml`<span class="first">first</span>`;
      },
    });
    registerToolRenderer('second_tool', {
      render: (_result, _args, context) => {
        if (!context) throw new Error('Expected the tool renderer context.');
        context.reportStatus('denied');
        return litHtml`<span class="second">second</span>`;
      },
    });

    const el = (await fixture(html`
      <lr-tool-result-view tool-name="first_tool" .result=${{}}></lr-tool-result-view>
    `)) as LyraToolResultView;
    el.toolName = 'second_tool';
    await el.updateComplete;

    queueMicrotask(() => staleReport('error'));
    setTimeout(() => staleReport('running'), 25);
    // wait-reason: asserting a later 25 ms timer report is ignored; must outlast it
    await new Promise<void>((resolve) => setTimeout(resolve, 80));
    await el.updateComplete;

    expect(el.status).to.equal('denied');
    expect(base(el).querySelector('.second') !== null).to.be.true;
  });

  it('resets status back to "success" on the next resolve when the newly-matched renderer stays quiet', async () => {
    registerToolRenderer('flaky_tool', {
      render: (_result, _args, context) => {
        if (!context) throw new Error('Expected the tool renderer context.');
        context.reportStatus('error');
        return litHtml`<span class="flaky-result">partial</span>`;
      },
    });
    registerToolRenderer('quiet_tool', { render: () => litHtml`<span class="quiet">ok</span>` });

    const el = (await fixture(html`
      <lr-tool-result-view tool-name="flaky_tool" .result=${{}}></lr-tool-result-view>
    `)) as LyraToolResultView;
    expect(el.status).to.equal('error');

    el.toolName = 'quiet_tool';
    await el.updateComplete;
    expect(el.status).to.equal('success');
  });

  it('threads context.reportStatus through the lazy load() path too', async () => {
    registerToolRenderer('slow_status_tool', {
      load: () =>
        Promise.resolve({
          render: (_result: unknown, _args: unknown, context?: ToolRenderContext) => {
            if (!context) throw new Error('Expected the lazy tool renderer context.');
            context.reportStatus('denied');
            return litHtml`<span class="lazy-status">lazy</span>`;
          },
        }),
    });

    const el = (await fixture(html`
      <lr-tool-result-view tool-name="slow_status_tool" .result=${{}}></lr-tool-result-view>
    `)) as LyraToolResultView;

    await waitUntil(() => base(el).querySelector('.lazy-status') !== null);
    expect(el.status).to.equal('denied');
  });

  it('every pre-existing 2-arg renderer (result, args) stays assignable and unaffected by the 3rd context argument', async () => {
    let seen: { result: unknown; args: unknown } | undefined;
    registerToolRenderer('get_weather', {
      render: (result, args) => {
        seen = { result, args };
        return litHtml`<span class="weather-2arg">${JSON.stringify(result)}</span>`;
      },
    });
    const el = (await fixture(html`
      <lr-tool-result-view
        tool-name="get_weather"
        .result=${{ tempC: 19 }}
        .args=${{ location: 'Brussels' }}
      ></lr-tool-result-view>
    `)) as LyraToolResultView;
    expect(base(el).querySelector('.weather-2arg')).to.exist;
    expect(el.status).to.equal('success');
    expect(seen).to.deep.equal({ result: { tempC: 19 }, args: { location: 'Brussels' } });
  });
});

it('registers and upgrades the copy button it renders, through its own entry point alone', async () => {
  // The granular entry reaches this child only once the copyable text fallback renders.
  const el = (await fixture(
    html`<lr-tool-result-view
      tool-name="unregistered"
      fallback="text"
      copyable
      .result=${'copy me'}
    ></lr-tool-result-view>`,
  )) as LyraToolResultView;
  await el.updateComplete;

  const copy = base(el).querySelector('lr-copy-button') as (HTMLElement & { value?: string }) | null;
  // Compared as booleans, never as DOM nodes: a failing chai assertion carrying an element hangs
  // the whole file.
  expect(copy !== null, 'rendered alongside the text fallback').to.be.true;
  await (copy as unknown as { updateComplete?: Promise<unknown> }).updateComplete;

  // Presence in the DOM proves nothing -- an unregistered custom element still parses into an
  // element with the right tag name. Only an upgraded one is an instance of its class and has a
  // shadow root with the real button inside it.
  expect(copy instanceof customElements.get('lr-copy-button')!, 'upgraded, not inert').to.be.true;
  expect(copy!.shadowRoot !== null, 'an upgraded element renders its own shadow root').to.be.true;
  // The clickable affordance is the composed <lr-icon-button>'s own native control, one shadow
  // boundary deeper than <lr-copy-button>'s `[part~="base"]`. Reaching it at all proves both
  // elements upgraded, which is exactly what this test is for.
  const trigger = copy!.shadowRoot!.querySelector('[part~="base"]') as HTMLElement | null;
  expect(trigger?.localName, 'the built-in trigger is a composed icon button').to.equal(
    'lr-icon-button',
  );
  expect(
    trigger!.shadowRoot!.querySelector('button') !== null,
    'the clickable affordance an inert element never grew',
  ).to.be.true;
  expect(copy!.value).to.equal('copy me');
});

const isWebKit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);

it('gives each fallback-text line its own first-strong direction under RTL', async () => {
  const host = await fixture<HTMLElement>(html`<div dir="rtl" style="inline-size: 360px">
    <lr-tool-result-view tool-name="unregistered" fallback="text" .result=${'{"ok": true}\nتم التنفيذ'}></lr-tool-result-view>
  </div>`);
  const el = host.querySelector('lr-tool-result-view') as LyraToolResultView;
  await el.updateComplete;
  const pre = base(el).querySelector<HTMLElement>('[part="fallback-text"]')!;
  expect(getComputedStyle(pre).unicodeBidi).to.equal('plaintext');
  const box = pre.getBoundingClientRect();
  const style = getComputedStyle(pre);
  expect(glyphRect(pre, '{').left - (box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth))).to.be.at.most(2);
  // WebKit resolves `unicode-bidi: plaintext` once from the block's first strong character rather
  // than per line, so the per-line right-to-left behavior is asserted only where engines implement it.
  if (!isWebKit) expect((box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth)) - glyphRect(pre, 'تم').right).to.be.at.most(2);
});

it('announces loading in the destination document after adoption', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const doc = frame.contentDocument!;
  const view = await fixture<LyraToolResultView>(html`<lr-tool-result-view .strings=${{ loading: 'Loading the adopted result' }}></lr-tool-result-view>`);
  let finish!: (value: DirectToolRendererDefinition) => void;
  registerToolRenderer('adopted', { load: () => new Promise(resolve => { finish = resolve; }) });
  doc.body.append(doc.adoptNode(view));
  try {
    view.toolName = 'adopted';
    await view.updateComplete;
    expect(sinkTexts('polite', doc)).to.include('Loading the adopted result');
    expect(sinkTexts('polite')).not.to.include('Loading the adopted result');
    finish({ render: () => litHtml`<p>Done</p>` });
    await waitUntil(() => base(view).textContent?.trim() === 'Done');
  } finally {
    view.remove();
  }
});

it('repairs a foreign fallback attribute immediately even when fallback is already json', async () => {
  const el = await fixture<LyraToolResultView>(html`<lr-tool-result-view tool-name="unregistered" .result=${'ok'}></lr-tool-result-view>`);
  expect(el.fallback).to.equal('json');
  el.setAttribute('fallback', 'bogus');
  await el.updateComplete;
  expect(el.fallback).to.equal('json');
  expect(el.getAttribute('fallback')).to.equal('json');
});

it('resets status and fallback state before emitting lr-render-error so listeners observe clean state and can recover', async () => {
  registerToolRenderer('throw_after_status', {
    render: (_result, _args, context) => {
      context?.reportStatus('error');
      throw new Error('boom');
    },
  });
  registerToolRenderer('failing_lazy_tool', {
    load: () => Promise.reject(new Error('load boom')),
  });
  registerToolRenderer('recovery_tool', {
    render: () => litHtml`<span class="recovered">Recovered</span>`,
  });
  const el = await fixture<LyraToolResultView>(html`<lr-tool-result-view></lr-tool-result-view>`);
  let statusDuringError = '';
  el.addEventListener('lr-render-error', () => {
    statusDuringError = el.status;
    el.status = 'error';
  }, { once: true });
  el.toolName = 'throw_after_status';
  await el.updateComplete;
  expect(statusDuringError).to.equal('success');
  expect(el.status).to.equal('error');

  el.addEventListener('lr-render-error', () => {
    el.toolName = 'recovery_tool';
  }, { once: true });
  el.toolName = 'failing_lazy_tool';
  await waitUntil(() => base(el).querySelector('.recovered') !== null, 'listener recovery preserved');
  expect(base(el).querySelector('.recovered')?.textContent).to.equal('Recovered');
});

it('caches lazy renderer loads by loader function across custom registries and reuses resolved views across registry map replacements', async () => {
  let loadCalls = 0;
  const sharedLazy: ToolRendererDefinition = {
    load: () => {
      loadCalls += 1;
      return Promise.resolve({
        render: (result) => litHtml`<span class="shared-lazy">${String(result)}</span>`,
      });
    },
  };
  const custom: ToolRendererRegistry = new Map([['shared_tool', sharedLazy]]);
  const host = await fixture<HTMLDivElement>(html`
    <div>
      <lr-tool-result-view tool-name="shared_tool" .registry=${custom} .result=${'first'}></lr-tool-result-view>
      <lr-tool-result-view tool-name="shared_tool" .registry=${custom} .result=${'second'}></lr-tool-result-view>
    </div>
  `);
  const views = Array.from(host.querySelectorAll<LyraToolResultView>('lr-tool-result-view'));
  const firstView = views[0]!;
  const secondView = views[1]!;

  await waitUntil(() => base(firstView).querySelector('.shared-lazy') !== null);
  await waitUntil(() => base(secondView).querySelector('.shared-lazy') !== null);
  expect(loadCalls).to.equal(1);
  expect(base(firstView).querySelector('.shared-lazy')!.textContent).to.equal('first');
  expect(base(secondView).querySelector('.shared-lazy')!.textContent).to.equal('second');

  const nodeBefore = base(firstView).querySelector('.shared-lazy');
  let sawSkeleton = false;
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const added of record.addedNodes) {
        if (added instanceof Element && (added.localName === 'lr-skeleton' || added.querySelector('lr-skeleton') !== null)) {
          sawSkeleton = true;
        }
      }
    }
  });
  observer.observe(base(firstView), { childList: true, subtree: true });
  try {
    firstView.registry = new Map([['shared_tool', sharedLazy]]);
    firstView.result = 'updated';
    await firstView.updateComplete;
  } finally {
    observer.disconnect();
  }

  expect(loadCalls).to.equal(1);
  expect(sawSkeleton).to.equal(false);
  expect(base(firstView).querySelector('lr-skeleton') === null).to.equal(true);
  expect(base(firstView).querySelector('.shared-lazy') === nodeBefore).to.equal(true);
  expect(nodeBefore!.textContent).to.equal('updated');
});

it('commits synchronous lr-render-error recovery within the same update for unregistered tools, throwing matches(), and throwing render()', async () => {
  registerToolRenderer('recovery_tool', {
    render: (result) => litHtml`<span class="sync-recovered">${String(result)}</span>`,
  });
  registerToolRenderer('throwing_sync_render', {
    render: () => {
      throw new Error('sync render boom');
    },
  });

  const unregisteredEl = await fixture<LyraToolResultView>(html`
    <lr-tool-result-view .result=${'from-unregistered'}></lr-tool-result-view>
  `);
  unregisteredEl.addEventListener('lr-render-error', () => {
    unregisteredEl.toolName = 'recovery_tool';
  }, { once: true });
  unregisteredEl.toolName = 'missing_tool';
  await unregisteredEl.updateComplete;
  expect(base(unregisteredEl).querySelector('.sync-recovered')?.textContent).to.equal('from-unregistered');
  expect(base(unregisteredEl).querySelector('lr-json-viewer') === null).to.equal(true);

  const throwingRenderEl = await fixture<LyraToolResultView>(html`
    <lr-tool-result-view .result=${'from-render'}></lr-tool-result-view>
  `);
  throwingRenderEl.addEventListener('lr-render-error', () => {
    throwingRenderEl.toolName = 'recovery_tool';
  }, { once: true });
  throwingRenderEl.toolName = 'throwing_sync_render';
  await throwingRenderEl.updateComplete;
  expect(base(throwingRenderEl).querySelector('.sync-recovered')?.textContent).to.equal('from-render');
  expect(base(throwingRenderEl).querySelector('lr-json-viewer') === null).to.equal(true);

  registerToolRenderer('throwing_matcher', {
    matches: () => {
      throw new Error('sync matches boom');
    },
    render: () => litHtml`unreachable`,
  });
  const throwingMatchesEl = await fixture<LyraToolResultView>(html`
    <lr-tool-result-view .result=${'from-matches'}></lr-tool-result-view>
  `);
  throwingMatchesEl.addEventListener('lr-render-error', () => {
    throwingMatchesEl.toolName = 'recovery_tool';
  }, { once: true });
  throwingMatchesEl.toolName = 'unmatched_tool';
  await throwingMatchesEl.updateComplete;
  expect(base(throwingMatchesEl).querySelector('.sync-recovered')?.textContent).to.equal('from-matches');
  expect(base(throwingMatchesEl).querySelector('lr-json-viewer') === null).to.equal(true);
});

it('contains undeclared fallback events while forwarding lr-copy-error and custom renderer events', async () => {
  const jsonEl = await fixture<LyraToolResultView>(html`
    <lr-tool-result-view copyable .result=${{ status: 'ok' }}></lr-tool-result-view>
  `);
  await waitUntil(() => base(jsonEl).querySelector('lr-json-viewer') !== null);
  const jsonViewer = base(jsonEl).querySelector('lr-json-viewer')!;
  const leakedJson: string[] = [];
  for (const name of ['lr-copy', 'lr-error', 'lr-search-change']) {
    jsonEl.addEventListener(name, () => leakedJson.push(name));
    jsonViewer.dispatchEvent(new CustomEvent(name, { detail: {}, bubbles: true, composed: true }));
  }
  expect(leakedJson).to.deep.equal([]);
  let jsonCopyError = false;
  jsonEl.addEventListener('lr-copy-error', () => { jsonCopyError = true; });
  jsonViewer.dispatchEvent(new CustomEvent('lr-copy-error', {
    detail: { ok: false, text: '{}', reason: 'write-failed', error: new Error('denied') },
    bubbles: true,
    composed: true,
  }));
  expect(jsonCopyError).to.equal(true);

  const textEl = await fixture<LyraToolResultView>(html`
    <lr-tool-result-view fallback="text" copyable .result=${'plain text result'}></lr-tool-result-view>
  `);
  await waitUntil(() => base(textEl).querySelector('lr-copy-button') !== null);
  const copyBtn = base(textEl).querySelector('lr-copy-button')!;
  const leakedCopy: string[] = [];
  for (const name of ['lr-copy', 'lr-error', 'lr-toolbar-actions-change']) {
    textEl.addEventListener(name, () => leakedCopy.push(name));
    copyBtn.dispatchEvent(new CustomEvent(name, { detail: {}, bubbles: true, composed: true }));
  }
  expect(leakedCopy).to.deep.equal([]);
  let textCopyError = false;
  textEl.addEventListener('lr-copy-error', () => { textCopyError = true; });
  copyBtn.dispatchEvent(new CustomEvent('lr-copy-error', {
    detail: { ok: false, text: 'plain text result', reason: 'write-failed', error: new Error('denied') },
    bubbles: true,
    composed: true,
  }));
  expect(textCopyError).to.equal(true);

  registerToolRenderer('custom_event_tool', {
    render: () => litHtml`<button class="custom-trigger" type="button">Trigger</button>`,
  });
  const customEl = await fixture<LyraToolResultView>(html`
    <lr-tool-result-view tool-name="custom_event_tool" .result=${'ok'}></lr-tool-result-view>
  `);
  let customReceived = false;
  customEl.addEventListener('lr-custom-action', () => { customReceived = true; });
  base(customEl).querySelector('.custom-trigger')!.dispatchEvent(
    new CustomEvent('lr-custom-action', { detail: {}, bubbles: true, composed: true }),
  );
  expect(customReceived).to.equal(true);
});

it('loads a renderer again after clearToolRenderers() when the mounted view resolves next', async () => {
  let version = 'a';
  const load = (): Promise<DirectToolRendererDefinition> => {
    const loaded = version;
    return Promise.resolve({ render: () => litHtml`<span class=${loaded}></span>` });
  };
  registerToolRenderer('hot', { load });
  const el = await fixture<LyraToolResultView>(html`<lr-tool-result-view tool-name="hot" .result=${1}></lr-tool-result-view>`);
  await waitUntil(() => base(el).querySelector('.a') !== null);
  version = 'b';
  clearToolRenderers();
  registerToolRenderer('hot', { load });
  el.result = 2;
  await waitUntil(() => base(el).querySelector('.b') !== null);
});
