import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-graph-query-builder.js';
import type { GraphQuery, LyraGraphQueryBuilder } from '../../lr-graph-query-builder.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function query(overrides: Partial<GraphQuery> = {}): GraphQuery {
  return { startId: 'start', endId: '', relationshipTypes: [], nodeTypes: [], direction: 'both', minHops: 1, maxHops: 1, ...overrides };
}

function part<T extends HTMLElement = HTMLElement>(el: LyraGraphQueryBuilder, name: string): T {
  return el.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
}

function matchesState(el: Element, state: string): boolean {
  try {
    return el.matches(`:state(${state})`);
  } catch {
    return el.matches(`:--${state}`);
  }
}

describe('lr-graph-query-builder external label', () => {
  it('lets an external <label for> name the region instead of the localized fallback', async () => {
    const host = await fixture<HTMLDivElement>(html`<div>
      <label for="gqb-external">Find paths</label>
      <lr-graph-query-builder id="gqb-external" .value=${query()}></lr-graph-query-builder>
    </div>`);
    const el = host.querySelector<LyraGraphQueryBuilder>('lr-graph-query-builder')!;
    await el.updateComplete;
    const base = part(el, 'base');
    await waitUntil(() => base.getAttribute('aria-label') === 'Find paths', 'external label was not applied');
    expect(base.hasAttribute('aria-labelledby'), 'no aria-labelledby overrides the external name').to.equal(false);

    host.querySelector('label')!.remove();
    await waitUntil(() => base.getAttribute('aria-label') !== 'Find paths', 'external label was not released');
    expect(base.getAttribute('aria-label')).to.equal('Graph query builder');
    expect(part(el, 'form-control-label').textContent!.trim()).to.equal('Graph query builder');
    await expect(el).to.be.accessible();
  });
});

describe('lr-graph-query-builder supporting text', () => {
  it('keeps the hint hidden for content assigned to the unrendered help-text slot', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}
      ><span slot="help-text">Not projected</span></lr-graph-query-builder
    >`);
    await el.updateComplete;
    expect(part(el, 'hint').hidden).to.equal(true);
    expect(part(el, 'base').hasAttribute('aria-describedby')).to.equal(false);
  });
});

describe('lr-graph-query-builder controlled children', () => {
  it('writes a reverted start id back into the start input', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
    el.addEventListener('lr-input', () => {
      el.value = query();
    });
    const input = part<LyraInput>(el, 'start-input');
    await focusByKeyboard(input.shadowRoot!.querySelector('input')!);
    await sendKeys({ type: 'x' });
    await el.updateComplete;
    await input.updateComplete;
    expect(el.value.startId).to.equal('start');
    expect(input.value).to.equal('start');
  });

  it('writes a reverted hop count back into its select', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
    el.addEventListener('lr-change', () => {
      el.value = query();
    });
    const select = part<LyraSelect>(el, 'min-hops');
    select.value = '3';
    select.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value.minHops).to.equal(1);
    expect(select.value).to.equal('1');
  });

  it('bounds the save-name draft and writes the bounded text back into its input', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
    const input = part<LyraInput>(el, 'save-name-input');
    input.value = 'n'.repeat(300);
    input.dispatchEvent(new CustomEvent('lr-input', { detail: { value: input.value }, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.value.length).to.equal(256);
  });

  for (const name of ['save-name-input', 'start-input'] as const) {
    it(`writes an already full ${name} draft back when more is typed`, async () => {
      const full = 'n'.repeat(256);
      const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query({ startId: full })}></lr-graph-query-builder>`);
      const input = part<LyraInput>(el, name);
      const native = input.shadowRoot!.querySelector('input')!;
      if (name === 'save-name-input') {
        input.value = full;
        input.dispatchEvent(new CustomEvent('lr-input', { detail: { value: full }, bubbles: true, composed: true }));
        await el.updateComplete;
      }
      await input.updateComplete;
      expect(native.value).to.equal(full);
      await focusByKeyboard(native);
      native.setSelectionRange(256, 256);
      await sendKeys({ type: 'xy' });
      await el.updateComplete;
      await input.updateComplete;
      expect(input.value).to.equal(full);
      expect(native.value).to.equal(full);
    });
  }

  it('ignores save-name edits while disabled', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder disabled .value=${query()}></lr-graph-query-builder>`);
    const input = part<LyraInput>(el, 'save-name-input');
    input.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Draft' }, bubbles: true, composed: true }));
    await el.updateComplete;
    el.disabled = false;
    await el.updateComplete;
    expect(part<HTMLButtonElement>(el, 'save-button').disabled).to.equal(true);
  });
});

describe('lr-graph-query-builder disabled interaction', () => {
  it('does not treat a blur from a fieldset disablement as interaction', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><fieldset>
      <lr-graph-query-builder .value=${query({ startId: '' })}></lr-graph-query-builder>
    </fieldset></div>`);
    const fieldset = host.querySelector('fieldset')!;
    const el = host.querySelector<LyraGraphQueryBuilder>('lr-graph-query-builder')!;
    await el.updateComplete;
    const start = part<LyraInput>(el, 'start-input');
    await focusByKeyboard(start.shadowRoot!.querySelector('input')!);
    fieldset.disabled = true;
    start.dispatchEvent(new FocusEvent('blur'));
    await el.updateComplete;
    fieldset.disabled = false;
    await el.updateComplete;
    expect(start.getAttribute('error-text')).to.equal('');
    expect(matchesState(el, 'user-invalid')).to.equal(false);
  });

  it('publishes no field errors while disabled', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query({ startId: '' })}></lr-graph-query-builder>`);
    expect(Object.keys(el.errors)).to.deep.equal(['start-input']);
    el.disabled = true;
    expect(el.errors).to.deep.equal({});
    expect(el.checkValidity()).to.equal(true);
    el.disabled = false;
    expect(Object.keys(el.errors)).to.deep.equal(['start-input']);
  });

  it('publishes real validity through the fallback internals when attachInternals() is unavailable', async () => {
    const original = HTMLElement.prototype.attachInternals;
    HTMLElement.prototype.attachInternals = function (this: HTMLElement) {
      if (this.localName === 'lr-graph-query-builder') {
        throw new DOMException('attachInternals is not supported', 'NotSupportedError');
      }
      return original.call(this);
    };
    try {
      const el = document.createElement('lr-graph-query-builder') as LyraGraphQueryBuilder;
      const snapshots: boolean[] = [];
      el.addEventListener('lr-validity-change', (event) => snapshots.push((event as CustomEvent<{ valid: boolean }>).detail.valid));
      el.value = query({ startId: '' });
      await fixture(html`<div></div>`).then((parent) => parent.append(el));
      await el.updateComplete;
      expect(el.checkValidity()).to.equal(false);
      expect(snapshots.at(-1)).to.equal(false);
      el.remove();
    } finally {
      HTMLElement.prototype.attachInternals = original;
    }
  });
});

describe('lr-graph-query-builder form reset', () => {
  it('clears nested start-input user-invalid state on form.reset()', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-graph-query-builder .value=${query({ startId: '' })}></lr-graph-query-builder>
      <button type="button">Outside</button>
    </form>`);
    const el = form.querySelector<LyraGraphQueryBuilder>('lr-graph-query-builder')!;
    await el.updateComplete;
    const start = part<LyraInput>(el, 'start-input');
    await focusByKeyboard(start.shadowRoot!.querySelector('input')!);
    await focusByKeyboard(form.querySelector('button')!);
    await el.updateComplete;
    await start.updateComplete;
    expect(matchesState(start, 'user-invalid'), 'precondition: nested input is user-invalid').to.equal(true);

    form.reset();
    await el.updateComplete;
    await start.updateComplete;
    expect(matchesState(start, 'user-invalid')).to.equal(false);
    expect(start.shadowRoot!.querySelector('input')!.getAttribute('aria-invalid')).to.not.equal('true');
    expect(start.value).to.equal('');
  });
});

describe('lr-graph-query-builder hostile inputs', () => {
  it('reads type lists without species constructors or whitespace-only chips', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
    const hostile = ['knows', '   ', 'likes'];
    let speciesCalls = 0;
    Object.defineProperty(hostile, 'constructor', {
      value: { [Symbol.species]: function Species() { speciesCalls += 1; return []; } },
    });
    expect(() => { el.value = query({ relationshipTypes: hostile, nodeTypes: ['\t', 'person'] }); }).to.not.throw();
    await el.updateComplete;
    expect(speciesCalls).to.equal(0);
    expect(el.value.relationshipTypes).to.deep.equal(['knows', 'likes']);
    expect(el.value.nodeTypes).to.deep.equal(['person']);
    expect(el.shadowRoot!.querySelectorAll('[part="relationship-chips"] lr-chip').length).to.equal(2);
  });

  it('rejects an accessor-bearing type list without running the accessor', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
    let accessorCalls = 0;
    const hostile = ['knows'];
    Object.defineProperty(hostile, 1, { enumerable: true, get: () => (accessorCalls += 1, 'leaked') });
    const revoked = Proxy.revocable(['person'], {});
    revoked.revoke();
    expect(() => { el.value = query({ relationshipTypes: hostile, nodeTypes: revoked.proxy }); }).to.not.throw();
    await el.updateComplete;
    expect(accessorCalls).to.equal(0);
    expect([el.value.relationshipTypes, el.value.nodeTypes]).to.deep.equal([[], []]);
  });

  it('reads saved queries without accessors or species constructors', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
    let accessorCalls = 0;
    const saved: unknown[] = [{ id: 'a', name: 'A', query: query() }];
    Object.defineProperty(saved, 1, { enumerable: true, get: () => (accessorCalls += 1, { id: 'b', name: 'B', query: query() }) });
    let speciesCalls = 0;
    Object.defineProperty(saved, 'constructor', {
      value: { [Symbol.species]: function Species() { speciesCalls += 1; return []; } },
    });
    expect(() => { el.savedQueries = saved as never; }).to.not.throw();
    await el.updateComplete;
    expect([accessorCalls, speciesCalls]).to.deep.equal([0, 0]);
    expect(el.savedQueries.map((item) => item.id)).to.deep.equal(['a']);
  });

  it('reads each hop bound once from a reflective record', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
    const reads = { minHops: 0, maxHops: 0 };
    const record = new Proxy(query({ minHops: 2, maxHops: 3 }), {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'minHops' || key === 'maxHops') {
          reads[key] += 1;
          return { value: reads[key] === 1 ? target[key] : 'changed', writable: true, enumerable: true, configurable: true };
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.value = record;
    expect(reads).to.deep.equal({ minHops: 1, maxHops: 1 });
    expect([el.value.minHops, el.value.maxHops]).to.deep.equal([2, 3]);
  });
});

it('clears a custom error when the message is null', async () => {
  const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
  el.setCustomValidity('Taken');
  expect(el.checkValidity()).to.equal(false);
  el.setCustomValidity(null as unknown as string);
  expect(el.checkValidity()).to.equal(true);
});

it('keeps an explicitly empty host name instead of the localized fallback', async () => {
  const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder aria-label="" .value=${query()}></lr-graph-query-builder>`);
  expect(part(el, 'base').getAttribute('aria-label')).to.equal('');
  expect(part(el, 'base').hasAttribute('aria-labelledby')).to.equal(false);
});

it('reports truncation when over-limit options or saved queries are all invalid and resets safely before first connect', async () => {
  // 1. Disconnected never-connected element resets safely before renderRoot exists (L780).
  const detached = document.createElement('lr-graph-query-builder') as LyraGraphQueryBuilder;
  detached.value = query({ startId: 'init' });
  detached.formResetCallback();
  detached.value = query({ startId: 'changed' });
  detached.formResetCallback();
  expect(detached.value.startId).to.equal('init');

  // 2. Over-limit arrays with all-invalid entries still trigger item-limit notices via || MAX_* fallbacks (L195, L228).
  const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query()}></lr-graph-query-builder>`);
  el.relationshipTypeOptions = Array.from({ length: 505 }, () => ({ value: '' })) as unknown as LyraGraphQueryBuilder['relationshipTypeOptions'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(1);
  el.savedQueries = Array.from({ length: 205 }, () => ({ id: '' })) as unknown as LyraGraphQueryBuilder['savedQueries'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(2);
});
