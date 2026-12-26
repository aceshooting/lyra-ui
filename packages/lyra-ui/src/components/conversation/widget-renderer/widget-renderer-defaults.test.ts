import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import type { LyraWidgetDocument } from '../../../internal/widget-document.js';
import type { LyraWidgetRenderer } from '../../lr-widget-renderer.js';
import '../../lr-widget-renderer.js';
import '../../lr-badge.js';
import { createWidgetDocument } from './resolve.js';
import { createWidgetTypeRegistry } from './registry.js';

interface Probe extends HTMLElement { label?: string }

/** Two widgets whose class is defined only after their `label` was assigned from the document. */
async function lateWidgets(tag: string, define: () => CustomElementConstructor): Promise<[LyraWidgetRenderer, Probe[]]> {
  const registry = createWidgetTypeRegistry([['late', { tag, interaction: 'none', props: { label: 'string' } }]]);
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${registry} .document=${documentWith('Assigned', 'Assigned')}></lr-widget-renderer>`);
  customElements.define(tag, define());
  return [el, [...el.shadowRoot!.querySelectorAll<Probe>(tag)]];
}
const documentWith = (...labels: (string | undefined)[]) => createWidgetDocument({
  type: 'row',
  children: labels.map((label, index) => ({ type: 'late', id: `w${index}`, ...(label === undefined ? {} : { props: { label } }) })),
});
/** A widget class with a `label` accessor whose default is "Default". */
const probeClass = (onConstruct: () => void = () => {}) => class extends HTMLElement {
  #label = 'Default';
  constructor() {
    super();
    onConstruct();
    if (Object.hasOwn(this, 'label')) {
      const assigned = (this as Probe).label!;
      delete (this as Probe).label;
      this.#label = assigned;
    }
  }
  get label(): string | undefined { return this.#label; }
  set label(value: string | undefined) { this.#label = String(value); }
};

describe('lr-widget-renderer defaults of late-defined widgets', () => {
  it('reads the default through the document when the class refuses direct construction, once per class', async () => {
    let refuse = false, created = 0;
    const [el, probes] = await lateWidgets('widget-guarded-probe', () => probeClass(() => {
      created += 1;
      // The first construction of each lookup is the direct one; the document's own comes second.
      if (refuse) { refuse = false; throw new TypeError('Illegal constructor'); }
    }));
    expect(probes.map((probe) => probe.label)).to.deep.equal(['Assigned', 'Assigned']);
    expect(created).to.equal(2);
    refuse = true;
    el.document = documentWith(undefined, 'Assigned');
    await el.updateComplete;
    expect(probes.map((probe) => probe.label)).to.deep.equal(['Default', 'Assigned']);
    expect(created).to.equal(4);
    refuse = true;
    el.document = documentWith(undefined, undefined);
    await el.updateComplete;
    expect(probes.map((probe) => probe.label)).to.deep.equal(['Default', 'Default']);
    expect(created, 'the document-made instance is reused').to.equal(5);
  });

  for (const [name, constructor] of [
    ['missing', undefined],
    ['foreign and uncallable', function Illegal() { throw new TypeError('Illegal constructor'); }],
  ] as const) {
    it(`clears the value without failing when the widget's constructor is ${name}`, async () => {
      const tag = `widget-${name.split(' ')[0]}-constructor-probe`;
      const [el, probes] = await lateWidgets(tag, () => {
        const ctor = probeClass();
        Object.defineProperty(ctor.prototype, 'constructor', { configurable: true, value: constructor });
        return ctor;
      });
      let errors = 0;
      el.addEventListener('lr-render-error', () => { errors += 1; });
      el.document = documentWith(undefined, 'Kept');
      await el.updateComplete;
      expect(probes.map((probe) => probe.label)).to.deep.equal(['undefined', 'Kept']);
      expect(errors).to.equal(0);
    });
  }
});

const failingWith = (thrown: unknown) => new Proxy(createWidgetTypeRegistry(), {
  get: (target, key, receiver) => (key === 'get' ? () => { throw thrown; } : Reflect.get(target, key, receiver)),
});
async function reportedFor(thrown: unknown): Promise<Error> {
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${failingWith(thrown)}></lr-widget-renderer>`);
  const failure = oneEvent(el, 'lr-render-error');
  el.document = createWidgetDocument({ type: 'card' });
  return (await failure).detail.error;
}

it('reports a thrown value that cannot even be inspected as a normal resolution error', async () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const error = await reportedFor(proxy);
  expect([error instanceof Error, error.message]).to.deep.equal([true, 'lr-widget-renderer: document resolution failed']);
});

it('passes through an error object that only inherits from Error', async () => {
  const inherited = Object.assign(Object.create(Error.prototype) as Error, { message: 'lookup failed' });
  expect((await reportedFor(inherited)) === inherited).to.equal(true);
});
it('puts a bound control without a value back to its default after an edit the state did not accept', async () => {
  customElements.define('widget-bound-probe', probeClass());
  const registry = createWidgetTypeRegistry([['bound', {
    tag: 'widget-bound-probe', interaction: 'control', props: { label: 'string' }, bindings: { label: { event: 'probe-change' } },
  }]]);
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${registry} .bindingState=${{}}
    .document=${createWidgetDocument({ type: 'bound', id: 'b', props: { label: { $bind: '/name' } } })}></lr-widget-renderer>`);
  const probe = el.shadowRoot!.querySelector<Probe>('widget-bound-probe')!;
  expect(probe.label).to.equal('Default');
  probe.label = 'Edited';
  probe.dispatchEvent(new CustomEvent('probe-change'));
  await Promise.resolve();
  expect(probe.label).to.equal('Default');
});

describe('lr-widget-renderer fallback boundaries', () => {
  it('handles late-upgraded bound controls, strings reset, and unreadable document values', async () => {
    const lateBoundTag = 'widget-late-bound-default-probe';
    const registry = createWidgetTypeRegistry([
      ['late-bound', {
        tag: lateBoundTag,
        interaction: 'control',
        props: { label: 'string' },
        bindings: { label: { event: 'probe-change' } },
      }],
      ['badge', { tag: 'lr-badge', interaction: 'none', props: { variant: 'string' } }],
    ]);
    const el = await fixture<LyraWidgetRenderer>(html`
      <lr-widget-renderer
        .registry=${registry}
        .bindingState=${{}}
        .document=${createWidgetDocument({
          type: 'row',
          children: [
            { type: 'late-bound', id: 'lb', props: { label: { $bind: '/name' } } },
            { type: 'badge', id: 'bg', props: { variant: 'brand' } },
          ],
        })}
      ></lr-widget-renderer>
    `);
    const probe = el.shadowRoot!.querySelector<Probe>(lateBoundTag)!;
    // Before definition, expectedDefault returns { known: false } cleanly.
    expect(probe.matches(':defined')).to.equal(false);

    // Define the element after initial sync, then trigger a rejected edit so expectedDefault reads pristineDefault.
    customElements.define(lateBoundTag, probeClass());
    probe.label = 'UserEdit';
    probe.dispatchEvent(new CustomEvent('probe-change'));
    await Promise.resolve();
    expect(probe.label).to.equal('Default');

    // Sync strings to mapped Lyra element, repeat with same reference, then clear back to undefined.
    const strings = { close: 'Dismiss' };
    el.strings = strings;
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector<HTMLElement & { strings?: Record<string, string> }>('lr-badge')!;
    expect(badge.strings?.['close']).to.equal('Dismiss');
    el.requestUpdate();
    await el.updateComplete;
    el.strings = undefined as unknown as typeof el.strings;
    await el.updateComplete;
    expect(badge.strings?.['close']).to.equal(undefined);

    // First trigger a normal failure so failedDocument is non-undefined, then assign undefined so
    // readDocumentField catches TypeError on Object.hasOwn(undefined, 'version') and emits lr-render-error.
    const firstFailure = oneEvent(el, 'lr-render-error');
    el.document = { version: '1', root: null } as unknown as LyraWidgetDocument;
    await firstFailure;
    const failure = oneEvent(el, 'lr-render-error');
    el.document = undefined as unknown as LyraWidgetDocument;
    const errorEvent = (await failure) as CustomEvent<{ error: Error }>;
    expect(errorEvent.detail.error instanceof Error).to.equal(true);
  });

  it('tolerates throwing customElements.get and createElement fallbacks across realms and windowless documents', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameWin = frame.contentWindow as Window & typeof globalThis;
      const frameDoc = frame.contentDocument!;

      // 1. Cross-realm inherited Error (not native Error slot) passes through isRenderError via owner.Error.
      const inheritedFrameError = Object.assign(
        Object.create(frameWin.Error.prototype) as Error,
        { message: 'frame error' },
      );
      const frameRenderer = document.createElement('lr-widget-renderer') as LyraWidgetRenderer;
      frameRenderer.registry = failingWith(inheritedFrameError);
      frameDoc.body.append(frameRenderer);
      const frameFailure = oneEvent(frameRenderer, 'lr-render-error');
      frameRenderer.document = createWidgetDocument({ type: 'card' });
      const receivedFrameError = ((await frameFailure) as CustomEvent<{ error: Error }>).detail.error;
      expect(receivedFrameError === inheritedFrameError).to.equal(true);
      frameRenderer.remove();

      // 2. Windowless document normalizes non-Error throws via ambient Error when owner.Error is absent.
      const windowlessDoc = document.implementation.createHTMLDocument('windowless');
      const windowlessRenderer = document.createElement('lr-widget-renderer') as LyraWidgetRenderer;
      windowlessRenderer.registry = failingWith('plain string');
      windowlessDoc.body.append(windowlessRenderer);
      const windowlessFailure = oneEvent(windowlessRenderer, 'lr-render-error');
      windowlessRenderer.document = createWidgetDocument({ type: 'card' });
      const receivedWindowlessError = ((await windowlessFailure) as CustomEvent<{ error: Error }>).detail.error;
      expect(receivedWindowlessError instanceof Error).to.equal(true);

      // 3. Throwing customElements.get and throwing createElement in pristineElementFor return undefined safely.
      let refuseFirst = false;
      const [throwingGetEl, throwingGetProbes] = await lateWidgets('widget-ce-get-throw-probe', () =>
        probeClass(() => {
          if (refuseFirst) throw new TypeError('No direct construct');
        }),
      );
      frameDoc.body.append(throwingGetEl);
      const originalCeGet = frameWin.customElements.get.bind(frameWin.customElements);
      Object.defineProperty(frameWin.customElements, 'get', {
        configurable: true,
        value: () => { throw new TypeError('customElements.get blocked'); },
      });
      refuseFirst = true;
      throwingGetEl.document = documentWith(undefined, 'Kept');
      await throwingGetEl.updateComplete;
      expect(throwingGetProbes[0]?.label).to.equal('undefined');
      Object.defineProperty(frameWin.customElements, 'get', { configurable: true, value: originalCeGet });

      let refuseSecond = false;
      const secondTag = 'widget-create-throw-probe';
      const [createThrowEl, createThrowProbes] = await lateWidgets(secondTag, () =>
        probeClass(() => {
          if (refuseSecond) throw new TypeError('No direct construct');
        }),
      );
      const originalCreate = document.createElement.bind(document);
      Object.defineProperty(document, 'createElement', {
        configurable: true,
        value: (tagName: string, options?: ElementCreationOptions) => {
          if (tagName === secondTag) throw new TypeError('createElement blocked');
          return originalCreate(tagName, options);
        },
      });
      try {
        refuseSecond = true;
        createThrowEl.document = documentWith(undefined, 'Kept');
        await createThrowEl.updateComplete;
        expect(createThrowProbes[0]?.label).to.equal('undefined');
      } finally {
        Object.defineProperty(document, 'createElement', { configurable: true, value: originalCreate });
      }
      throwingGetEl.remove();
      createThrowEl.remove();
    } finally {
      frame.remove();
    }
  });
});
