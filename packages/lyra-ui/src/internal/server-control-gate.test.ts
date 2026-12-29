import { expect } from '@open-wc/testing';
import { defineFields, servedFields, shownState, visit } from '../../test/hydration/served-fields-probe.js';
import type { LyraElement } from './lyra-element.js';
import { tag } from './prefix.js';

// Until the module that keeps edits arrives, a served field answers with its served state. These hosts
// render at once, before it can arrive, so the gate itself has to return the visitor's edits.
// test/hydration covers the same contract in pages where the load is held or fails.
type Fields = LyraElement & { step: number; disabledRadio?: number; reported: object };
type Eager = Fields & { performUpdate(): void; hydratingServerShadow?: boolean; update(changed: unknown): void };
interface Case { adopts: boolean; visits?: number[]; step?: number; disabledRadio?: number; focus?: boolean; fails?: boolean }

const extra = '<input id="hidden" type="hidden" value="h"><input id="gone" value="served">';
const state = (step: number) => ({ text: `${step}`, area: `${step}`, box: step % 2 === 1, radio: `radio${step}`, select: `${step}` });
const container = document.createElement('div');
let count = 0;

/** Serves the fields, edits them, and renders the component before any module can load. */
function upgrade({ adopts, visits = [], step, disabledRadio, focus, fails }: Case): { host: Fields; done: Promise<string | undefined> } {
  const base = tag(`demo-gate-base-${++count}`);
  const name = tag(`demo-gate-${count}`);
  defineFields(base, { adopts });
  const holder = document.createElement('div');
  container.append(holder);
  holder.setHTMLUnsafe(`<${name}><template shadowrootmode="open">${servedFields}${extra}</template></${name}>`);
  const host = holder.firstElementChild as Fields;
  const [first, ...later] = visits;
  if (first !== undefined) visit(host.shadowRoot!, first);
  if (focus) {
    const input = host.shadowRoot!.querySelector<HTMLInputElement>('#text')!;
    input.focus();
    input.setSelectionRange(0, 1);
  }
  const Base = customElements.get(base) as unknown as new () => Eager;
  customElements.define(name, class extends Base {
    override scheduleUpdate(): void {
      // Without the hydration module the first render replaces the markup, so an adopting probe opts out.
      if (adopts) this.hydratingServerShadow = false;
      this.performUpdate();
    }
    override update(changed: unknown): void {
      if (fails) throw new Error('render failed');
      super.update(changed);
    }
  } as unknown as CustomElementConstructor);
  for (const next of later) visit(host.shadowRoot!, next);
  if (step !== undefined) host.step = step;
  if (disabledRadio !== undefined) host.disabledRadio = disabledRadio;
  return { host, done: host.updateComplete.then(() => undefined, (error: Error) => error.message) };
}

describe('served fields of a component that renders before the module that keeps edits', () => {
  const results = new Map<string, { shown: object; reported: object; caret?: unknown; error: string | undefined }>();
  const cases: [name: string, setup: Case, shown: object, reported: object][] = [true, false].flatMap((adopts) => {
    const how = adopts ? 'adopted' : 'replaced';
    return [
      [`untouched, ${how}`, { adopts }, state(0), {}],
      [`edited before the component arrived, ${how}`, { adopts, visits: [1] }, state(1), state(1)],
      [`edited twice, ${how}`, { adopts, visits: [1, 3] }, state(3), state(3)],
      [`edited back to the served state, ${how}`, { adopts, visits: [1, 0] }, state(0), {}],
      [`edited while the application has newer state, ${how}`, { adopts, visits: [2], step: 3 }, state(3), {}],
      [`edited to a radio that the component disables, ${how}`, { adopts, visits: [2], disabledRadio: 2 },
        { ...state(2), radio: 'radio0' }, { text: '2', area: '2', select: '2' }],
    ] as [string, Case, object, object][];
  });

  before(async () => {
    document.body.append(container);
    const started = cases.map(([name, setup]) => [name, upgrade(setup)] as const);
    const failing = upgrade({ adopts: true, visits: [2], fails: true });
    const focused = upgrade({ adopts: false, visits: [1], focus: true });
    for (const [name, { host, done }] of [...started, ['failing', failing] as const, ['focused', focused] as const]) {
      const error = await done;
      const active = host.shadowRoot!.activeElement as HTMLInputElement | null;
      results.set(name, {
        shown: shownState(host.shadowRoot!),
        reported: { ...host.reported },
        caret: active && [active.id, active.selectionStart, active.selectionEnd],
        error,
      });
    }
  });
  after(() => container.remove());

  for (const [name, , shown, reported] of cases) {
    it(`shows and reports the right state: ${name}`, () => {
      const result = results.get(name)!;
      expect(result.error).to.equal(undefined);
      expect(result.shown).to.deep.equal(shown);
      expect(result.reported).to.deep.equal(reported);
    });
  }

  it('moves the focus and the selection to the field that replaced the focused one', () => {
    const { shown, caret, error } = results.get('focused')!;
    expect(error).to.equal(undefined);
    expect(shown).to.deep.equal(state(1));
    expect(caret).to.deep.equal(['text', 0, 1]);
  });

  it('leaves the edits in the served fields when the first render fails', () => {
    const { shown, reported, error } = results.get('failing')!;
    expect(error).to.equal('render failed');
    expect(shown).to.deep.equal(state(2));
    expect(reported).to.deep.equal({});
  });
});
