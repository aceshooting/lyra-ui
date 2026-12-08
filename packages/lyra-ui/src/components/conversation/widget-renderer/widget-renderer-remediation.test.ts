import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import { ReactiveElement } from 'lit';
import { MalformedTreeFailsClosed } from './widget-renderer.stories.js';
import type { LyraWidgetRenderer } from '../../lr-widget-renderer.js';
import { createWidgetDocument, resolveTree, WIDGET_MAX_STRING_LENGTH, type LyraWidgetBinding, type LyraWidgetDocument, type ResolveContext } from './resolve.js';
import { createWidgetTypeRegistry } from './registry.js';

describe('widget renderer untrusted input example', () => {
  it('sends malformed input through the renderer while keeping the authoring factory strict', async () => {
    const root = await fixture<HTMLElement>(MalformedTreeFailsClosed.render!({}, null as never));
    const renderer = root.querySelector<LyraWidgetRenderer>('lr-widget-renderer')!;
    await renderer.updateComplete;
    expect(renderer.shadowRoot!.querySelectorAll('lr-stat').length).to.equal(1);
    const error = oneEvent(renderer, 'lr-render-error');
    root.querySelector<HTMLButtonElement>('button')!.click();
    await renderer.updateComplete;
    expect(renderer.shadowRoot!.querySelectorAll('lr-stat').length).to.equal(0);
    await error;
    expect(root.querySelector('output')!.textContent).to.equal('Malformed tree rejected');
    expect(() => createWidgetDocument({ type: 'row', children: [null] } as never)).to.throw();
  });
});

describe('widget resolver authoring diagnostics', () => {
  for (const development of [false, true]) {
    it(`keeps default diagnostics ${development ? 'visible in development' : 'silent in production'}`, () => {
      const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'litIssuedWarnings');
      const warn = console.warn;
      const messages: string[] = [];
      try {
        if (development) Object.defineProperty(globalThis, 'litIssuedWarnings', { configurable: true, value: new Set<string>() });
        else Reflect.deleteProperty(globalThis, 'litIssuedWarnings');
        console.warn = (...values: unknown[]) => { messages.push(values.map(String).join(' ')); };
        const context: ResolveContext = { registry: createWidgetTypeRegistry([]), bindingState: {}, warned: new Set() };
        resolveTree({ type: 'unknown-example' }, context);
        resolveTree({ type: 'unknown-example' }, context);
        expect(messages.length).to.equal(development ? 1 : 0);
        const expert: string[] = [];
        context.warn = (message) => expert.push(message);
        context.warned.clear();
        resolveTree({ type: 'unknown-example' }, context);
        resolveTree({ type: 'unknown-example' }, context);
        expect(expert.length).to.equal(1);
        context.warned.clear();
        resolveTree({ type: 'unknown-example' }, context);
        expect(expert.length).to.equal(2);
      } finally {
        console.warn = warn;
        if (descriptor) Object.defineProperty(globalThis, 'litIssuedWarnings', descriptor);
        else Reflect.deleteProperty(globalThis, 'litIssuedWarnings');
      }
    });
  }
});

describe('widget renderer reconciliation', () => {
  it('restores the upgraded default of a prop first assigned before its element was defined', async () => {
    const registry = createWidgetTypeRegistry([['late', { tag: 'widget-late-probe', interaction: 'none', props: { label: 'string' } }]]);
    const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${registry}
      .document=${createWidgetDocument({ type: 'late', props: { label: 'Assigned' } })}></lr-widget-renderer>`);
    class LateProbe extends ReactiveElement {
      static override properties = { label: {} };
      declare label: string;
      constructor() {
        super();
        this.label = 'Default';
      }
    }
    customElements.define('widget-late-probe', LateProbe);
    const probe = el.shadowRoot!.querySelector('widget-late-probe') as LateProbe;
    await probe.updateComplete;
    expect(probe.label).to.equal('Assigned');
    el.document = createWidgetDocument({ type: 'late' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('widget-late-probe') === probe).to.equal(true);
    expect(probe.label).to.equal('Default');
  });

  it('keys the root by its node identity like every nested node', async () => {
    const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer
      .document=${createWidgetDocument({ type: 'button', id: 'a', props: { variant: 'brand' } })}></lr-widget-renderer>`);
    const first = el.shadowRoot!.querySelector('lr-button');
    el.document = createWidgetDocument({ type: 'button', id: 'a', props: { variant: 'danger' } });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-button') === first).to.equal(true);
    el.document = createWidgetDocument({ type: 'button', id: 'b', props: { variant: 'danger' } });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-button') === first).to.equal(false);
  });

  it('reports a bound prop from its own event-detail field before the generic value', async () => {
    const registry = createWidgetTypeRegistry([['toggle', {
      tag: 'widget-toggle-probe', interaction: 'control', props: { checked: 'boolean' }, bindings: { checked: { event: 'toggle-change' } },
    }]]);
    const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${registry} .bindingState=${{ on: false }}
      .document=${createWidgetDocument({ type: 'toggle', id: 't', props: { checked: { $bind: '/on', fallback: false } } })}></lr-widget-renderer>`);
    const change = oneEvent(el, 'lr-widget-state-change');
    el.shadowRoot!.querySelector('widget-toggle-probe')!.dispatchEvent(new CustomEvent('toggle-change', { detail: { checked: true, value: 'on' } }));
    expect((await change).detail).to.include({ prop: 'checked', value: true, path: '/on' });
  });

  it('replays no stale render error after a detached document recovers, and reports the latest failure', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><lr-widget-renderer></lr-widget-renderer></div>`);
    const el = host.querySelector<LyraWidgetRenderer>('lr-widget-renderer')!;
    const errors: Error[] = [];
    el.addEventListener('lr-render-error', (event) => errors.push(event.detail.error));
    const invalid = (version: string) => ({ version, root: { type: 'row' } }) as unknown as LyraWidgetDocument;
    el.remove();
    el.document = invalid('1');
    await el.updateComplete;
    el.document = createWidgetDocument({ type: 'row' });
    await el.updateComplete;
    host.append(el);
    await el.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(errors.length).to.equal(0);
    el.remove();
    el.document = invalid('1');
    await el.updateComplete;
    el.document = { version: '2', root: { type: 'row', children: [null] } } as unknown as LyraWidgetDocument;
    await el.updateComplete;
    host.append(el);
    await el.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(errors.map((error) => error.message)).to.deep.equal(['lr-widget-renderer: document resolved to nothing renderable']);
  });
});

describe('createWidgetDocument binding records', () => {
  it('snapshots, bounds and freezes binding records while opaque leaves keep identity', () => {
    const binding: { $bind: string; fallback: string } = { $bind: '/name', fallback: 'x'.repeat(WIDGET_MAX_STRING_LENGTH + 8) };
    const leaf = { opaque: true };
    const document = createWidgetDocument({ type: 'stat', props: { label: binding, data: leaf } });
    binding.$bind = '/other';
    const snapped = document.root.props!['label'] as LyraWidgetBinding;
    expect([snapped.$bind, (snapped.fallback as string).length, Object.isFrozen(snapped)]).to.deep.equal(['/name', WIDGET_MAX_STRING_LENGTH, true]);
    expect(document.root.props!['data'] === leaf).to.equal(true);
    expect(() => createWidgetDocument({ type: 'stat', props: { label: { get $bind(): string { throw new Error('hostile'); } } } })).to.throw(TypeError);
  });
});
