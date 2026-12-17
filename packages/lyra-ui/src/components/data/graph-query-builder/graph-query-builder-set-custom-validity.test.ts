import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-graph-query-builder.js';
import type { LyraGraphQueryBuilder, GraphQuery, GraphQueryTypeOption } from '../../lr-graph-query-builder.js';

const RELATIONSHIP_OPTIONS: GraphQueryTypeOption[] = [
  { value: 'works_for', label: 'Works for' },
  { value: 'founded_by', label: 'Founded by' },
];

const NODE_TYPE_OPTIONS: GraphQueryTypeOption[] = [
  { value: 'person', label: 'Person' },
  { value: 'organization', label: 'Organization' },
];

function query(overrides: Partial<GraphQuery> = {}): GraphQuery {
  return {
    startId: '',
    endId: '',
    relationshipTypes: [],
    nodeTypes: [],
    direction: 'both',
    minHops: 1,
    maxHops: 1,
    ...overrides,
  };
}

expectLocaleFallback('ar', ['fieldRequired', 'graphQueryBuilderLabel', 'graphQueryDirectionLabel', 'graphQueryEndLabel', 'graphQueryMaxHopsLabel', 'graphQueryMinHopsLabel', 'graphQueryNodeTypeLabel', 'graphQueryRelationshipTypeLabel', 'graphQueryRun', 'graphQuerySaveButton', 'graphQuerySaveNameLabel', 'graphQuerySavedQueriesLabel', 'graphQueryStartLabel', 'neighborDirectionBoth', 'neighborDirectionIn', 'neighborDirectionOut', 'noData', 'notInCatalog', 'select']);

describe('lifecycle: attachInternals guard', () => {
  it('degrades gracefully instead of throwing when ElementInternals is unavailable', async () => {
    const original = (globalThis as { ElementInternals?: unknown }).ElementInternals;
    // Deliberately simulating an environment (e.g. happy-dom) with no ElementInternals
    // implementation at all.
    delete (globalThis as { ElementInternals?: unknown }).ElementInternals;
    try {
      expect(() => document.createElement('lr-graph-query-builder')).to.not.throw();
      const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
      await el.updateComplete;
      // Rendering and the non-form-associated surface still work in the degraded environment.
      expect(el.shadowRoot!.querySelectorAll('[part="base"]').length).to.equal(1);
      expect(() => el.checkValidity()).to.not.throw();
    } finally {
      (globalThis as { ElementInternals?: unknown }).ElementInternals = original;
    }
  });

  it('degrades gracefully instead of throwing when the native attachInternals() call itself throws', async () => {
    // Scoped to just this tag -- the shadow tree also renders `<lr-select>`/`<lr-input>`, which
    // (out of this bucket's scope to fix) call attachInternals() unguarded in their own
    // constructors too, so a blanket stub would break unrelated children instead of isolating
    // this component's own guard.
    const original = HTMLElement.prototype.attachInternals;
    HTMLElement.prototype.attachInternals = function (this: HTMLElement) {
      if (this.tagName.toLowerCase() === 'lr-graph-query-builder') {
        throw new DOMException('attachInternals is not supported', 'NotSupportedError');
      }
      return original.call(this);
    };
    try {
      expect(() => document.createElement('lr-graph-query-builder')).to.not.throw();
      const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="base"]').length).to.equal(1);
      expect(() => el.checkValidity()).to.not.throw();
    } finally {
      HTMLElement.prototype.attachInternals = original;
    }
  });

  it('still reports the real validity state through the fallback internals, instead of claiming valid', async () => {
    // The whole point of the degraded path: form participation is unavailable, but validity is
    // *computed*, not guessed. A stand-in hardcoding `checkValidity: () => true` silently tells
    // every consumer an anchor-less query is runnable.
    const original = HTMLElement.prototype.attachInternals;
    HTMLElement.prototype.attachInternals = function (this: HTMLElement) {
      if (this.tagName.toLowerCase() === 'lr-graph-query-builder') {
        throw new DOMException('attachInternals is not supported', 'NotSupportedError');
      }
      return original.call(this);
    };
    try {
      const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
      await el.updateComplete;
      // Empty startId -> valueMissing, exactly as with real ElementInternals.
      expect(el.checkValidity(), 'an anchor-less query must not report valid').to.be.false;
      expect(el.reportValidity()).to.be.false;
      expect(el.validity.valueMissing).to.be.true;
      expect(el.validity.valid).to.be.false;
      expect(el.validationMessage).to.equal('This field is required.');

      // Anchored -> valid, proving the flags actually thread through rather than being stuck.
      el.value = query({ startId: 'node-1' });
      await el.updateComplete;
      expect(el.checkValidity()).to.be.true;
      expect(el.validity.valueMissing).to.be.false;
      expect(el.validity.valid).to.be.true;
      expect(el.validationMessage).to.equal('');

      // The other constraint, and setCustomValidity(), reach the same stand-in.
      el.setCustomValidity('Rejected by the server.');
      expect(el.checkValidity()).to.be.false;
      expect(el.validity.customError).to.be.true;
      expect(el.validationMessage).to.equal('Rejected by the server.');
      el.setCustomValidity('');
      expect(el.checkValidity()).to.be.true;

      // Inert form participation is still inert -- that half is genuinely unavailable.
      expect(el.form === null, 'form owner stays null').to.be.true;
      expect(el.labels.length).to.equal(0);
      expect(el.willValidate).to.be.false;
    } finally {
      HTMLElement.prototype.attachInternals = original;
    }
  });
});

describe('validity custom states', () => {
  // Guarded exactly like internal/form-associated.test.ts's own pair: not every engine ships
  // CustomStateSet, and not every engine that does also parses the :state() selector, so an
  // unguarded assertion here would fail on WebKit rather than report a real defect.
  const supportsCustomStates = ((): boolean => {
    try {
      return typeof CustomStateSet === 'function';
    } catch {
      return false;
    }
  })();
  const supportsStateSelector = ((): boolean => {
    try {
      document.createElement('div').matches(':state(x)');
      return true;
    } catch {
      return false;
    }
  })();

  const states = (el: LyraGraphQueryBuilder): CustomStateSet =>
    (el as unknown as { internals: ElementInternals }).internals.states;

  const startInput = (el: LyraGraphQueryBuilder): HTMLElement =>
    el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement;

  it('publishes required/optional and valid/invalid, kept in sync with validity', async function () {
    if (!supportsCustomStates) this.skip();
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    // This control's one constraint never lifts, so `required` is unconditional -- see the class
    // doc's @cssstate block.
    expect(states(el).has('required')).to.be.true;
    expect(states(el).has('optional')).to.be.false;
    expect(states(el).has('invalid'), 'an empty query has no start anchor').to.be.true;
    expect(states(el).has('valid')).to.be.false;

    el.value = query({ startId: 'node-1' });
    await el.updateComplete;
    expect(states(el).has('valid')).to.be.true;
    expect(states(el).has('invalid')).to.be.false;

    el.value = query({ startId: 'node-1', minHops: 3, maxHops: 1 });
    await el.updateComplete;
    expect(states(el).has('invalid'), 'minHops > maxHops is the other constraint').to.be.true;
    expect(states(el).has('valid')).to.be.false;
  });

  it('withholds user-valid/user-invalid until the user has actually interacted', async function () {
    if (!supportsCustomStates) this.skip();
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(states(el).has('invalid')).to.be.true;
    expect(states(el).has('user-invalid'), 'a pristine query must not style itself red').to.be.false;
    expect(states(el).has('user-valid')).to.be.false;

    // Leaving the start field is interaction even when nothing was typed.
    startInput(el).dispatchEvent(new Event('blur'));
    await el.updateComplete;
    expect(states(el).has('user-invalid')).to.be.true;
    expect(states(el).has('user-valid')).to.be.false;

    startInput(el).dispatchEvent(
      new CustomEvent('lr-input', {
        detail: { value: 'node-1' },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(states(el).has('user-valid')).to.be.true;
    expect(states(el).has('user-invalid')).to.be.false;
  });

  it('does not count a programmatic value assignment as interaction', async function () {
    if (!supportsCustomStates) this.skip();
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.value = query({ startId: 'node-1', minHops: 3, maxHops: 1 });
    await el.updateComplete;
    expect(states(el).has('invalid')).to.be.true;
    expect(states(el).has('user-invalid'), 'the host set the value, not the user').to.be.false;
  });

  it('counts a reportValidity() call — what the Run button runs — as interaction', async function () {
    if (!supportsCustomStates) this.skip();
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(states(el).has('user-invalid')).to.be.false;
    el.reportValidity();
    await el.updateComplete;
    expect(states(el).has('user-invalid')).to.be.true;
  });

  it('goes pristine again after a form reset', async function () {
    if (!supportsCustomStates) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-graph-query-builder name="q"></lr-graph-query-builder>
      </form>`
    );
    const el = form.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.reportValidity();
    expect(states(el).has('user-invalid')).to.be.true;
    form.reset();
    await el.updateComplete;
    expect(states(el).has('invalid'), 'still invalid — reset cleared the value, not the constraint').to.be.true;
    expect(states(el).has('user-invalid'), 'but pristine again, so nothing should be painted red').to.be.false;
  });

  it('publishes neither invalid nor user-invalid while disabled', async function () {
    if (!supportsCustomStates) this.skip();
    // A native `<input required disabled>` matches neither `:valid` nor `:invalid`. This control's
    // one constraint never lifts, so before barring was wired every disabled builder published
    // `invalid` — and, after any reportValidity(), `user-invalid` — painting itself red under the
    // documented `lr-graph-query-builder:state(user-invalid) { ... }` rule.
    const el = (await fixture(
      html`<lr-graph-query-builder disabled></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.checkValidity(), 'a barred control reports no violation').to.be.true;
    expect(el.validity.valueMissing).to.be.false;
    expect(states(el).has('invalid')).to.be.false;
    expect(states(el).has('valid'), 'barred matches neither half of the pair').to.be.false;
    expect(states(el).has('required'), 'requiredness describes the attribute, not the outcome').to.be.true;
    el.reportValidity();
    await el.updateComplete;
    expect(states(el).has('user-invalid')).to.be.false;

    el.disabled = false;
    await el.updateComplete;
    expect(el.checkValidity(), 'the constraint returns with the control').to.be.false;
    expect(states(el).has('invalid')).to.be.true;
  });

  it('publishes neither invalid nor user-invalid inside a disabled fieldset', async function () {
    if (!supportsCustomStates) this.skip();
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset disabled>
          <lr-graph-query-builder name="q"></lr-graph-query-builder>
        </fieldset>
      </form>
    `);
    const el = form.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.disabled, 'a fieldset never mutates the control own disabled').to.be.false;
    expect(el.validity.valueMissing, 'fieldset-disabled bars validation exactly like own disabled').to.be.false;
    expect(states(el).has('invalid')).to.be.false;
    el.reportValidity();
    await el.updateComplete;
    expect(states(el).has('user-invalid')).to.be.false;
  });

  it('matches the states through a :state() selector, not just the CustomStateSet', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const host = el as unknown as HTMLElement;
    expect(host.matches(':state(required)')).to.be.true;
    expect(host.matches(':state(optional)')).to.be.false;
    expect(host.matches(':state(invalid)')).to.be.true;
    expect(host.matches(':state(user-invalid)')).to.be.false;
    el.reportValidity();
    await el.updateComplete;
    expect(host.matches(':state(user-invalid)')).to.be.true;
  });
});

describe('setCustomValidity()', () => {
  // Guarded exactly like the validity-custom-states suite above (and internal/form-associated.test.ts):
  // not every engine ships CustomStateSet, and not every engine that does also parses `:state()`.
  const supportsCustomStates = ((): boolean => {
    try {
      return typeof CustomStateSet === 'function';
    } catch {
      return false;
    }
  })();
  const supportsStateSelector = ((): boolean => {
    try {
      document.createElement('div').matches(':state(x)');
      return true;
    } catch {
      return false;
    }
  })();

  it('blocks form submission with a consumer-supplied error, and reports it as validationMessage', async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-graph-query-builder name="q"></lr-graph-query-builder>
      </form>`
    );
    const el = form.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    el.value = query({ startId: 'node-1' });
    await el.updateComplete;
    let submits = 0;
    // Registered before any requestSubmit() below, so a successful submission can never navigate
    // the test page.
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits += 1;
    });
    expect(el.checkValidity(), 'valid before the custom error').to.be.true;

    el.setCustomValidity('No graph is loaded for that tenant.');
    expect(el.validity.customError).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal('No graph is loaded for that tenant.');
    expect(form.checkValidity()).to.be.false;
    form.requestSubmit();
    expect(submits, 'a custom error blocks submission').to.equal(0);

    el.setCustomValidity('');
    expect(el.validity.customError).to.be.false;
    expect(el.validationMessage).to.equal('');
    form.requestSubmit();
    expect(submits, 'submission is unblocked once the custom error is cleared').to.equal(1);
  });

  it('publishes effective custom and disabled validity as frozen deduplicated snapshots', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    const customEvent = oneEvent(el, 'lr-validity-change');
    el.setCustomValidity('Rejected by policy.');
    const custom = await customEvent;
    expect(custom.detail.valid).to.equal(false);
    expect(custom.detail.errors).to.deep.equal({ base: 'Rejected by policy.' });
    expect(Object.isFrozen(custom.detail)).to.equal(true);
    expect(Object.isFrozen(custom.detail.errors)).to.equal(true);
    expect(el.errors).to.deep.equal({ base: 'Rejected by policy.' });

    const barredEvent = oneEvent(el, 'lr-validity-change');
    el.disabled = true;
    const barred = await barredEvent;
    expect(barred.detail).to.deep.equal({ valid: true, errors: {} });
    expect(el.willValidate).to.equal(false);
  });

  it('emits a cancelable lr-invalid alias and forwards its veto to the native invalid event', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    let alias: CustomEvent | undefined;
    el.addEventListener('lr-invalid', (event) => {
      alias = event;
      event.preventDefault();
    });
    const native = new Event('invalid', { cancelable: true });

    expect(el.dispatchEvent(native)).to.equal(false);
    expect(alias?.cancelable).to.equal(true);
    expect(alias?.defaultPrevented).to.equal(true);
    expect(native.defaultPrevented).to.equal(true);
  });

  it('treats an undefined runtime custom-validity message as clearing the prior error', async () => {
    const el = (await fixture(html`
      <lr-graph-query-builder></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    el.value = query({ startId: 'node-1' });
    await el.updateComplete;

    el.setCustomValidity('No graph is loaded for that tenant.');
    expect(el.validity.customError).to.be.true;

    el.setCustomValidity(undefined as unknown as string);
    expect(el.validity.customError).to.be.false;
    expect(el.validationMessage).to.equal('');
  });

  it('keeps a custom error through an intrinsic revalidation', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.setCustomValidity('Rejected by the server.');
    expect(el.validity.customError).to.be.true;

    // Every value assignment re-runs syncFormState() -- the traffic that would otherwise wipe the
    // consumer's error out on each edit.
    el.value = query({ startId: 'node-1' });
    await el.updateComplete;
    expect(el.validity.valueMissing, 'the intrinsic error cleared').to.be.false;
    expect(el.validity.customError, 'the custom error survived the recomputation').to.be.true;
    expect(el.validationMessage).to.equal('Rejected by the server.');
    expect(el.checkValidity(), 'checkValidity() re-syncs and must not drop it either').to.be.false;
  });

  it('keeps a custom error across a form reset, matching native setCustomValidity semantics', async () => {
    // Native `form.reset()` restores a control's value and pristine-ness, but never clears a
    // consumer-set custom error -- only another `setCustomValidity('')` does. This control matches.
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-graph-query-builder name="q"></lr-graph-query-builder>
      </form>`
    );
    const el = form.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    el.value = query({ startId: 'node-1' });
    await el.updateComplete;
    el.setCustomValidity('That query is not permitted here.');

    form.reset();
    await el.updateComplete;
    expect(el.value.startId, 'the reset cleared the query').to.equal('');
    expect(el.validity.customError, 'the custom error outlives the reset').to.be.true;
    expect(el.validationMessage).to.equal('That query is not permitted here.');
  });

  it('restores the computed validity when a custom error is cleared, rather than forcing the control valid', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'an empty query has no start anchor to begin with').to.be.true;

    el.setCustomValidity('Rejected by the server.');
    expect(el.validity.customError).to.be.true;

    el.setCustomValidity('');
    expect(el.validity.customError).to.be.false;
    expect(el.validity.valueMissing, 'the empty query is still missing its start anchor').to.be.true;
    expect(el.checkValidity(), 'clearing the custom error must not force the control valid').to.be.false;
    expect(el.validationMessage.length, 'the intrinsic message is republished').to.be.greaterThan(0);
  });

  it('publishes a custom error through the validity custom states', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    el.value = query({ startId: 'node-1' });
    await el.updateComplete;
    const host = el as unknown as HTMLElement;
    expect(host.matches(':state(valid)'), 'valid before the custom error').to.be.true;

    el.setCustomValidity('Rejected by the server.');
    expect(host.matches(':state(invalid)'), 'synchronously, not on the next Lit update').to.be.true;
    expect(host.matches(':state(valid)')).to.be.false;
    expect(host.matches(':state(user-invalid)'), 'still pristine until the user has a turn').to.be.false;

    el.reportValidity();
    expect(host.matches(':state(user-invalid)'), 'a reported validation counts as interaction').to.be.true;

    el.setCustomValidity('');
    expect(host.matches(':state(valid)')).to.be.true;
    expect(host.matches(':state(user-valid)')).to.be.true;
    expect(host.matches(':state(user-invalid)')).to.be.false;
  });
});

describe("lr-graph-query-builder contains the composed controls' lr-activate", () => {
  it('swallows lr-activate from its inner direction lr-select, like every other child event', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const direction = el.shadowRoot!.querySelector('[part="direction"]') as HTMLElement | null;
    expect(direction?.localName, 'the direction control is the composed select').to.equal('lr-select');
    let escaped = 0;
    const listener = (): void => {
      escaped++;
    };
    document.addEventListener('lr-activate', listener);
    try {
      direction!.dispatchEvent(
        new CustomEvent('lr-activate', { bubbles: true, composed: true, detail: { value: 'any' } }),
      );
    } finally {
      document.removeEventListener('lr-activate', listener);
    }
    expect(escaped, "this component owns its own event surface; the child's raw event never escapes").to.equal(0);
  });
});

describe('collecting already-slotted hint/error content without relying on the initial slotchange', () => {
  function buildSlottedBuilder(): { el: LyraGraphQueryBuilder; hint: HTMLElement; error: HTMLElement } {
    const hint = document.createElement('span');
    hint.slot = 'hint';
    hint.textContent = 'Pick a starting node';
    const error = document.createElement('span');
    error.slot = 'error';
    error.textContent = 'Required';
    const el = document.createElement('lr-graph-query-builder') as LyraGraphQueryBuilder;
    el.append(hint, error);
    return { el, hint, error };
  }

  it('populates hasHintSlot/hasErrorSlot when every named slot\'s initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow every initial event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to each `<slot>` itself,
    // before that slot's own bubble-phase `@slotchange` binding ever sees it. Three named slots
    // share this handler (label, hint, error), but this fixture only assigns content to hint/error
    // -- the label slot renders its own fallback text with nothing assigned to it, and (empirically
    // verified against Chromium) an empty slot with nothing assigned fires no initial `slotchange`
    // at all, in either environment, because its assigned-node list never actually changes. So only
    // two initial events are expected here; this listener is NOT `{ once: true }` regardless, so it
    // swallows both.
    const { el } = buildSlottedBuilder();
    document.body.append(el);
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true }
    );
    try {
      await el.updateComplete;
      // Give the real initial slotchange events (queued around slot assignment) time to arrive and
      // be swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted >= 2, 'the initial slotchange events never arrived');
      expect(
        intercepted,
        'a real browser does fire each populated named slot\'s own initial slotchange -- this test suppresses both of them to reproduce happy-dom, which never fires either'
      ).to.equal(2);
      const hintPart = el.shadowRoot!.querySelector('[part="hint"]')!;
      expect(
        hintPart.hasAttribute('hidden'),
        "firstUpdated() collected the hint slot's already-assigned content with no slotchange ever reaching the component's own listener"
      ).to.equal(false);
      const errorPart = el.shadowRoot!.querySelector('[part="error"]')!;
      expect(
        errorPart.hasAttribute('hidden'),
        "firstUpdated() collected the error slot's already-assigned content with no slotchange ever reaching the component's own listener"
      ).to.equal(false);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: real slotchange events landing on top of the firstUpdated() collection do not change or corrupt the result', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed initial
    // slotchange fire for the same slots. The diagnostic listener below proves the real firings
    // actually happened, so this test exercises the double-invocation path it claims to, rather than
    // accidentally passing because the browser only fired each event once (or fixture timing let
    // `firstUpdated()` win a race that never actually repeats).
    const { el } = buildSlottedBuilder();
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener('slotchange', () => realSlotchangeCount++, { capture: true });
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange events never arrived');
      expect(
        realSlotchangeCount,
        'the real initial slotchange events must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      // Same outcome as the suppressed-event test above: re-deriving each boolean from the same
      // still-assigned nodes a second time changes nothing and throws nothing.
      const hintPart = el.shadowRoot!.querySelector('[part="hint"]')!;
      expect(hintPart.hasAttribute('hidden')).to.equal(false);
      const errorPart = el.shadowRoot!.querySelector('[part="error"]')!;
      expect(errorPart.hasAttribute('hidden')).to.equal(false);
    } finally {
      el.remove();
    }
  });
});

describe('.strings overrides (every localize() key)', () => {
  // `<lr-graph-query-builder>` localizes 19 keys; each marker must reach the rendered DOM.
  const markers = {
    graphQueryBuilderLabel: 'GQ-NAME',
    graphQueryStartLabel: 'GQ-START',
    graphQueryEndLabel: 'GQ-END',
    graphQueryMinHopsLabel: 'GQ-MIN',
    graphQueryMaxHopsLabel: 'GQ-MAX',
    graphQueryRelationshipTypeLabel: 'GQ-REL',
    graphQueryNodeTypeLabel: 'GQ-TYPE',
    select: 'GQ-SELECT',
    graphQueryDirectionLabel: 'GQ-DIRECTION',
    neighborDirectionOut: 'GQ-OUT',
    neighborDirectionIn: 'GQ-IN',
    neighborDirectionBoth: 'GQ-BOTH',
    graphQueryRun: 'GQ-RUN',
    graphQuerySavedQueriesLabel: 'GQ-SAVED',
    graphQuerySaveNameLabel: 'GQ-SAVE-NAME',
    graphQuerySaveButton: 'GQ-SAVE',
    noData: 'GQ-EMPTY',
    graphQueryLoadWithContext: 'GQ-LOAD {name}',
    graphQueryDeleteWithContext: 'GQ-DELETE {name}',
    fieldRequired: 'GQ-REQUIRED',
    graphQueryHopRangeInvalid: 'GQ-HOP-RANGE',
  };

  it('routes every label, option, button and validation key to the rendered DOM', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder
      .strings=${markers}
      .relationshipTypeOptions=${RELATIONSHIP_OPTIONS}
      .nodeTypeOptions=${NODE_TYPE_OPTIONS}
    ></lr-graph-query-builder>`);
    const root = el.shadowRoot!;
    const textOf = (selector: string) => root.querySelector(selector)!.textContent!.trim();
    const attrOf = (selector: string, name: string) => root.querySelector(selector)!.getAttribute(name);
    expect(textOf('[part~="label"]')).to.equal('GQ-NAME');
    const labels: Array<[string, string]> = [
      ['start-input', 'GQ-START'], ['end-input', 'GQ-END'], ['min-hops', 'GQ-MIN'], ['max-hops', 'GQ-MAX'],
      ['relationship-picker', 'GQ-REL'], ['node-type-picker', 'GQ-TYPE'], ['direction', 'GQ-DIRECTION'],
      ['save-name-input', 'GQ-SAVE-NAME'],
    ];
    for (const [part, marker] of labels) expect(attrOf(`[part="${part}"]`, 'label'), part).to.equal(marker);
    expect(attrOf('[part="relationship-picker"]', 'placeholder')).to.equal('GQ-SELECT');
    expect(attrOf('[part="node-type-picker"]', 'placeholder')).to.equal('GQ-SELECT');
    expect(Array.from(root.querySelectorAll('[part="direction"] lr-option'), (option) => option.textContent!.trim()))
      .to.deep.equal(['GQ-OUT', 'GQ-IN', 'GQ-BOTH']);
    expect(textOf('[part="run-button"]')).to.equal('GQ-RUN');
    expect(textOf('[part="saved-queries-label"]')).to.equal('GQ-SAVED');
    expect(textOf('[part="save-button"]')).to.equal('GQ-SAVE');
    expect(textOf('[part="saved-empty"]')).to.equal('GQ-EMPTY');

    el.savedQueries = [{ id: 's1', name: 'Coworkers', query: query() }];
    el.value = query({ minHops: 3, maxHops: 1 });
    await el.updateComplete;
    expect(attrOf('[part="saved-load-button"]', 'aria-label')).to.equal('GQ-LOAD Coworkers');
    expect(attrOf('[part="saved-delete-button"]', 'aria-label')).to.equal('GQ-DELETE Coworkers');
    el.reportValidity();
    await el.updateComplete;
    expect(attrOf('[part="start-input"]', 'error-text')).to.equal('GQ-REQUIRED');
    expect(attrOf('[part="max-hops"]', 'error-text')).to.equal('GQ-HOP-RANGE');
  });
});
