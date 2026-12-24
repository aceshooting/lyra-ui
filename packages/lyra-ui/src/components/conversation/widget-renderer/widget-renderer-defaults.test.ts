import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import type { LyraWidgetRenderer } from '../../lr-widget-renderer.js';
import '../../lr-widget-renderer.js';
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
