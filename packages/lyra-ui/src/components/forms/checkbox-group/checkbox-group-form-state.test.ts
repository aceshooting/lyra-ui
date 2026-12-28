import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-checkbox-group.js';
import '../../lr-checkbox.js';
import type { LyraCheckboxGroup } from '../../lr-checkbox-group.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';

describe('ElementInternals availability', () => {
  it('does not throw when constructed in an environment without a real ElementInternals implementation (e.g. a downstream Vitest + happy-dom suite)', () => {
    const original = HTMLElement.prototype.attachInternals;
    // @ts-expect-error -- simulating an environment that lacks ElementInternals entirely
    delete HTMLElement.prototype.attachInternals;
    try {
      let el: LyraCheckboxGroup | undefined;
      expect(() => {
        el = document.createElement('lr-checkbox-group') as LyraCheckboxGroup;
      }).to.not.throw();
      // Confirm the fallback keeps the rest of the public surface usable rather than merely
      // swallowing the constructor error.
      expect(el!.checkValidity()).to.be.true;
      expect(el!.form === null).to.equal(true);
    } finally {
      HTMLElement.prototype.attachInternals = original;
    }
  });
});

describe('validationMessage localization', () => {
  it('defaults to the built-in English validationMessage when required with nothing checked', async () => {
    const el = (await fixture(
      html`<lr-checkbox-group required><lr-checkbox>A</lr-checkbox></lr-checkbox-group>`,
    )) as LyraCheckboxGroup;
    expect(el.validationMessage).to.equal('Select at least one option.');
  });

  it('localizes the validationMessage via this.localize() when .strings overrides checkboxGroupRequired', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group required .strings=${{ checkboxGroupRequired: 'Sélectionnez au moins une option.' }}>
        <lr-checkbox>A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    expect(el.validationMessage).to.equal('Sélectionnez au moins une option.');

    (el.querySelectorAll('lr-checkbox')[0] as HTMLElement).shadowRoot!.querySelector('[part~="base"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(el.validationMessage).to.equal('');
  });
});

describe('form state restoration', () => {
  it('restores repeated FormData values silently and preserves duplicate-value cardinality', async () => {
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    let form: HTMLFormElement;
    try {
      form = (await fixture(html`
        <form>
          <lr-checkbox-group name="topics">
            <lr-checkbox value="same">First duplicate</lr-checkbox>
            <lr-checkbox value="same">Second duplicate</lr-checkbox>
            <lr-checkbox value="other" checked>Other</lr-checkbox>
          </lr-checkbox-group>
        </form>
      `)) as HTMLFormElement;
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings).to.have.lengthOf(1);
    const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
    const boxes = [...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
    let changes = 0;
    group.addEventListener('change', () => changes++);
    group.addEventListener('lr-change', () => changes++);
    const state = new FormData();
    state.append('topics', 'same');
    state.append('topics', 'other');

    group.formStateRestoreCallback(state, 'restore');
    await group.updateComplete;

    expect(boxes.map((box) => box.checked)).to.deep.equal([true, false, true]);
    expect(group.value).to.deep.equal(['same', 'other']);
    expect(new FormData(form).getAll('topics')).to.deep.equal(['same', 'other']);
    expect(changes, 'browser restoration is not a user edit').to.equal(0);
  });

  it('defers an early FormData restore until checkbox children are available', async () => {
    const group = document.createElement('lr-checkbox-group') as LyraCheckboxGroup;
    group.name = 'topics';
    const state = new FormData();
    state.append('topics', 'b');
    group.formStateRestoreCallback(state, 'restore');
    group.innerHTML = `
      <lr-checkbox value="a" checked>A</lr-checkbox>
      <lr-checkbox value="b">B</lr-checkbox>
    `;
    document.body.append(group);
    try {
      await group.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      await group.updateComplete;
      const boxes = [...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
      expect(boxes.map((box) => box.checked)).to.deep.equal([false, true]);
      expect(group.value).to.deep.equal(['b']);
    } finally {
      group.remove();
    }
  });

  it('lets a value assigned after an early restore win', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group name="topics"></lr-checkbox-group>`);
    const state = new FormData();
    state.append('topics', 'b');
    group.formStateRestoreCallback(state, 'restore');
    group.value = ['a'];
    group.innerHTML = '<lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox>';
    await new Promise((resolve) => setTimeout(resolve, 0));
    await group.updateComplete;
    expect(group.value).to.deep.equal(['a']);
  });

  it('never submits an option that was removed earlier in the same task', async () => {
    for (const change of ['value', 'checked'] as const) {
      const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="topics">
        <lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox>
      </lr-checkbox-group></form>`);
      const group = form.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
      const [a, b] = group.querySelectorAll<LyraCheckbox>('lr-checkbox');
      if (change === 'value') group.value = ['a'];
      else a!.checked = true;
      a!.remove();
      if (change === 'value') group.value = ['b'];
      else b!.checked = true;
      expect(new FormData(form).getAll('topics'), change).to.deep.equal(['b']);
    }
  });

  it('submits the options that are there after several changes in one task', async () => {
    for (const removed of [true, false]) {
      const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="topics">
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group></form>`);
      const group = form.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
      const first = group.querySelector<LyraCheckbox>('lr-checkbox')!;
      const added = document.createElement('lr-checkbox') as LyraCheckbox;
      added.value = 'b';
      added.checked = !removed;
      first.checked = true;
      group.append(added);
      if (removed) {
        added.checked = true;
        added.remove();
      }
      first.checked = false;
      const expected = removed ? [] : ['b'];
      expect([group.value, new FormData(form).getAll('topics')], `removed: ${removed}`).to.deep.equal([expected, expected]);
    }
  });

  it('does not submit an option that moved to another slot in the same task', async () => {
    for (const moved of [false, true]) {
      const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="topics">
        <lr-checkbox value="a">A</lr-checkbox><div><lr-checkbox value="b">B</lr-checkbox></div><div slot="hint"></div>
      </lr-checkbox-group></form>`);
      const [a, b] = form.querySelectorAll<LyraCheckbox>('lr-checkbox');
      a!.checked = true;
      b!.checked = true;
      if (moved) form.querySelector('[slot="hint"]')!.append(b!);
      else b!.parentElement!.slot = 'hint';
      a!.checked = false;
      expect(new FormData(form).getAll('topics'), `moved: ${moved}`).to.deep.equal([]);
    }
  });

  it('lets an option checked after an early restore win', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="topics"></lr-checkbox-group></form>`);
    const group = form.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
    const state = new FormData();
    state.append('topics', 'b');
    group.formStateRestoreCallback(state, 'restore');
    group.innerHTML = '<lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox>';
    group.querySelector<LyraCheckbox>('lr-checkbox')!.checked = true;
    await new Promise((resolve) => setTimeout(resolve, 0));
    await group.updateComplete;
    expect(new FormData(form).getAll('topics')).to.deep.equal(['a']);
  });

  it('submits an option that was added and checked earlier in the same task', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="topics">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group></form>`);
    const group = form.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
    const added = document.createElement('lr-checkbox') as LyraCheckbox;
    added.value = 'b';
    group.querySelector<LyraCheckbox>('lr-checkbox')!.checked = true;
    group.append(added);
    added.checked = true;
    expect(group.value).to.deep.equal(['a', 'b']);
    expect(new FormData(form).getAll('topics')).to.deep.equal(['a', 'b']);
  });

  it('keeps an option that a group value checked right after it was added', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="topics">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group></form>`);
    const group = form.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
    const first = group.querySelector<LyraCheckbox>('lr-checkbox')!;
    const added = document.createElement('lr-checkbox') as LyraCheckbox;
    added.value = 'b';
    first.checked = true;
    group.append(added);
    group.value = ['a', 'b'];
    first.checked = false;
    expect(group.value).to.deep.equal(['b']);
    expect(new FormData(form).getAll('topics')).to.deep.equal(['b']);
  });

  it('clears to a safe empty selection for malformed non-FormData state', async () => {
    const group = (await fixture(html`
      <lr-checkbox-group name="topics">
        <lr-checkbox value="a" checked>A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;

    expect(() => group.formStateRestoreCallback('not FormData', 'restore')).not.to.throw();
    expect(group.value).to.deep.equal([]);
    expect((group.querySelector('lr-checkbox') as LyraCheckbox).checked).to.be.false;
  });
});

describe('ElementInternals fallback', () => {
  /** A DOM implementation without form-association support (e.g. a consumer's happy-dom suite):
   *  the component must still construct and answer inertly rather than throwing on import. */
  const withoutAttachInternals = async (
    impl: undefined | (() => never),
    assertion: (el: LyraCheckboxGroup) => void,
  ): Promise<void> => {
    const proto = HTMLElement.prototype as unknown as { attachInternals?: unknown;
    };
    const original = proto.attachInternals;
    if (impl === undefined) delete proto.attachInternals;
    else proto.attachInternals = impl;
    try {
      const el = (await fixture(html`
        <lr-checkbox-group label="Toppings"><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
      `)) as LyraCheckboxGroup;
      await el.updateComplete;
      assertion(el);
    } finally {
      proto.attachInternals = original;
    }
  };

  it('answers inertly when attachInternals is missing', async () => {
    await withoutAttachInternals(undefined, (el) => {
      expect(el.form === null).to.equal(true);
      expect(el.willValidate).to.be.false;
      expect(el.validationMessage).to.equal('');
      expect(el.checkValidity()).to.be.true;
      expect(el.reportValidity()).to.be.true;
      // The shared fallback reports a REAL ValidityState rather than `{}`: it is read back by
      // components (`internals.validity.valid`), so an empty object answered *wrong* rather than
      // "unavailable". See `internal/form-associated.ts`'s `createFallbackInternals()`.
      expect(el.validity.valid).to.equal(true);
      expect(el.validity.valueMissing).to.equal(false);
    });
  });

  it('answers inertly when attachInternals throws', async () => {
    await withoutAttachInternals(
      () => {
        throw new DOMException('unsupported');
      },
      (el) => {
        expect(el.willValidate).to.be.false;
        expect(el.reportValidity()).to.be.true;
      },
    );
  });

  it('keeps value/validity writes as no-ops instead of throwing', async () => {
    await withoutAttachInternals(undefined, (el) => {
      const box = el.querySelector('lr-checkbox') as LyraCheckbox;
      expect(() => box.click()).to.not.throw();
    });
  });
});

describe('size', () => {
  async function group(size: string): Promise<LyraCheckboxGroup> {
    const el = (await fixture(html`
      <lr-checkbox-group name="pick" label="Pick some" size=${size}>
        <lr-checkbox value="a">Alpha</lr-checkbox>
        <lr-checkbox value="b">Bravo</lr-checkbox>
        <lr-checkbox value="c">Charlie</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    await el.updateComplete;
    return el;
  }

  it('leaves size unset by default so authored child tiers remain authoritative', async () => {
    const el = (await fixture(html`<lr-checkbox-group name="pick" label="Pick"></lr-checkbox-group>`)) as LyraCheckboxGroup;
    await el.updateComplete;
    expect(el.size).to.equal(undefined);
    expect(el.hasAttribute('size')).to.be.false;
  });

  it('grows the rendered group box from size="s" to size="l"', async () => {
    const small = await group('s');
    const large = await group('l');
    const smallOptions = (small.shadowRoot!.querySelector('[part~="options"]') as HTMLElement).getBoundingClientRect();
    const largeOptions = (large.shadowRoot!.querySelector('[part~="options"]') as HTMLElement).getBoundingClientRect();
    expect(largeOptions.height).to.be.greaterThan(smallOptions.height);
    expect(large.getBoundingClientRect().height).to.be.greaterThan(small.getBoundingClientRect().height);
  });

  it('propagates its size to every owned checkbox, including dynamic children', async () => {
    const el = await group('l');
    const initial = [...el.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
    expect(initial.map((box) => box.size)).to.deep.equal(['l', 'l', 'l']);

    const added = document.createElement('lr-checkbox') as LyraCheckbox;
    added.value = 'd';
    added.textContent = 'Delta';
    el.append(added);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await added.updateComplete;
    expect(added.size).to.equal('l');

    el.size = 's';
    await el.updateComplete;
    await Promise.all([...el.querySelectorAll('lr-checkbox')].map((box) => box.updateComplete));
    expect([...el.querySelectorAll('lr-checkbox')].map((box) => box.size)).to.deep.equal(['s', 's', 's', 's']);
  });

  it('renders "small"/"large" at the same geometry as "s"/"l"', async () => {
    const s = await group('s');
    const small = await group('small');
    const l = await group('l');
    const large = await group('large');
    expect(small.getBoundingClientRect().height).to.be.closeTo(s.getBoundingClientRect().height, 0.5);
    expect(large.getBoundingClientRect().height).to.be.closeTo(l.getBoundingClientRect().height, 0.5);
  });

  it('keeps group size authoritative over an option-level size', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group name="pick" label="Pick some" size="l">
        <lr-checkbox value="a" size="s">Alpha</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    await el.updateComplete;
    expect((el.querySelector('lr-checkbox') as LyraCheckbox).size).to.equal('l');
  });

  it('leaves the option sizes alone for an unsupported group size', async () => {
    const el = await fixture<LyraCheckboxGroup>(html`
      <lr-checkbox-group label="Pick" size="huge"><lr-checkbox size="l">Alpha</lr-checkbox></lr-checkbox-group>
    `);
    const option = el.querySelector('lr-checkbox') as LyraCheckbox;
    await option.updateComplete;
    expect([el.size, option.size, option.getAttribute('size')]).to.deep.equal([undefined, 'l', 'l']);
  });

  it('restores group size when an owned option is resized later', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group name="pick" label="Pick" size="l">
        <lr-checkbox value="a">Alpha</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const option = el.querySelector('lr-checkbox') as LyraCheckbox;
    option.size = 's';
    await new Promise((resolve) => setTimeout(resolve, 0));
    await option.updateComplete;
    expect(option.size).to.equal('l');

    el.removeAttribute('size');
    await el.updateComplete;
    await option.updateComplete;
    expect(option.size, 'removing group authority restores the latest author tier').to.equal('s');
  });

  it('restores an authored child tier when the option leaves or the group disconnects', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <lr-checkbox-group size="l"><lr-checkbox size="xs">Alpha</lr-checkbox></lr-checkbox-group>
      </div>
    `);
    const group = container.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
    const option = group.querySelector('lr-checkbox') as LyraCheckbox;
    expect(option.size).to.equal('l');
    container.append(option);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(option.size).to.equal('xs');

    group.append(option);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(option.size).to.equal('l');
    group.remove();
    expect(option.size).to.equal('xs');
  });

  it('resets native fieldset and legend UA chrome', async () => {
    const el = await fixture<LyraCheckboxGroup>(html`
      <lr-checkbox-group label="Choices"><lr-checkbox>A</lr-checkbox></lr-checkbox-group>
    `);
    const fieldset = el.shadowRoot!.querySelector('fieldset')!;
    const legend = el.shadowRoot!.querySelector('legend')!;
    const fieldsetStyle = getComputedStyle(fieldset);
    expect(fieldsetStyle.borderTopWidth).to.equal('0px');
    expect(fieldsetStyle.paddingInlineStart).to.equal('0px');
    expect(fieldsetStyle.marginInlineStart).to.equal('0px');
    expect(getComputedStyle(legend).paddingInlineStart).to.equal('0px');
  });

  it('is accessible at a non-default tier', async () => {
    const el = await group('l');
    await expect(el).to.be.accessible();
  });
});

describe('disabled chrome', () => {
  const chrome = (el: LyraCheckboxGroup) => ({
    legend: el.shadowRoot!.querySelector('[part~="form-control-label"]') as HTMLElement,
    hint: el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement,
    error: el.shadowRoot!.querySelector('[part="error"]') as HTMLElement,
  });

  it('dims its own legend/hint/error while disabled', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group label="Topics" hint="Pick any" error-text="Required" disabled>
        <lr-checkbox value="a">Alpha</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    await el.updateComplete;
    const parts = chrome(el);
    expect(Number(getComputedStyle(parts.legend).opacity) < 1, 'legend').to.equal(true);
    expect(Number(getComputedStyle(parts.hint).opacity) < 1, 'hint').to.equal(true);
    expect(Number(getComputedStyle(parts.error).opacity) < 1, 'error').to.equal(true);
  });

  it('dims that same chrome when disablement comes only from an ancestor fieldset', async () => {
    // :host([disabled]) can never see a fieldset cascade -- only the UA-computed :disabled does.
    const form = (await fixture(html`
      <form>
        <fieldset>
          <lr-checkbox-group label="Topics" hint="Pick any">
            <lr-checkbox value="a">Alpha</lr-checkbox>
          </lr-checkbox-group>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
    const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
    await el.updateComplete;
    expect(Number(getComputedStyle(chrome(el).legend).opacity)).to.equal(1);

    fieldset.disabled = true;
    await el.updateComplete;
    expect(Number(getComputedStyle(chrome(el).legend).opacity) < 1, 'legend').to.equal(true);
    expect(Number(getComputedStyle(chrome(el).hint).opacity) < 1, 'hint').to.equal(true);
  });

  it('does not compound the dimming onto each already-dimmed option', async () => {
    // Each <lr-checkbox> dims itself; a host-wide opacity would multiply with that and drive the
    // options to a quarter of full contrast.
    const el = (await fixture(html`
      <lr-checkbox-group label="Topics" disabled>
        <lr-checkbox value="a">Alpha</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    await el.updateComplete;
    const options = el.shadowRoot!.querySelector('[part~="options"]') as HTMLElement;
    expect(Number(getComputedStyle(el).opacity)).to.equal(1);
    expect(Number(getComputedStyle(options).opacity)).to.equal(1);
  });

  it('restores full-strength chrome once re-enabled', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group label="Topics" hint="Pick any" disabled>
        <lr-checkbox value="a">Alpha</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    await el.updateComplete;
    el.disabled = false;
    await el.updateComplete;
    expect(Number(getComputedStyle(chrome(el).legend).opacity)).to.equal(1);
    expect(Number(getComputedStyle(chrome(el).hint).opacity)).to.equal(1);
  });
});

describe('orientation and mapped aliases', () => {
  it('defaults vertical, reflects orientation, and exports form-control-input on the options node', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group label="Topics">
        <lr-checkbox value="a">A</lr-checkbox>
        <lr-checkbox value="b">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup & { orientation: 'horizontal' | 'vertical' };
    const options = el.shadowRoot!.querySelector('[part~="options"]') as HTMLElement;
    expect(el.orientation).to.equal('vertical');
    expect(el.getAttribute('orientation')).to.equal('vertical');
    expect(options.getAttribute('part')!.split(/\s+/)).to.include.members(['options', 'form-control-input']);
    expect(getComputedStyle(options).flexDirection).to.equal('column');

    el.orientation = 'horizontal';
    await el.updateComplete;
    expect(getComputedStyle(options).flexDirection).to.equal('row');
    await expect(el).to.be.accessible();
  });

  it('uses the WA --gap hook for real option spacing', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group label="Topics" style="--gap: 37px">
        <lr-checkbox value="a">A</lr-checkbox>
        <lr-checkbox value="b">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const options = el.shadowRoot!.querySelector('[part~="options"]') as HTMLElement;
    expect(getComputedStyle(options).gap).to.equal('37px');
  });

  it('honors with-label/with-hint SSR presence hints', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group with-label with-hint>
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    expect((el.shadowRoot!.querySelector('[part~="form-control-label"]') as HTMLElement).hidden).to.be.false;
    expect((el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement).hidden).to.be.false;
  });
});

// `internals.states` (CustomStateSet) reached Chromium 125 / Safari 17.4 / Firefox 126, and the
// `:state()` SELECTOR landed separately from the API. Both are guarded because the helper no-ops
// where either is missing -- an unguarded assertion fails on WebKit rather than skipping.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();

const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(x)');
    return true;
  } catch {
    return false;
  }
})();

describe('lr-checkbox-group validity custom states', () => {
  const requiredGroup = () => html`
    <lr-checkbox-group name="topics" required label="Topics">
      <lr-checkbox value="a">A</lr-checkbox>
      <lr-checkbox value="b">B</lr-checkbox>
    </lr-checkbox-group>
  `;

  it('publishes required/optional and valid/invalid from the first render', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(requiredGroup())) as LyraCheckboxGroup;
    await el.updateComplete;
    expect(el.matches(':state(required)'), 'required').to.be.true;
    expect(el.matches(':state(optional)'), 'optional').to.be.false;
    expect(el.matches(':state(invalid)'), 'invalid').to.be.true;
    expect(el.matches(':state(valid)'), 'valid').to.be.false;
  });

  it('withholds user-valid/user-invalid until a child checkbox is actually toggled', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(requiredGroup())) as LyraCheckboxGroup;
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'pristine required must not read as an error').to.be
      .false;

    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    box.click();
    await el.updateComplete;
    expect(el.matches(':state(valid)')).to.be.true;
    expect(el.matches(':state(user-valid)'), 'user-valid after a real toggle').to.be.true;
  });

  it('counts a reportValidity() call -- what a submit attempt runs -- as interaction', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(requiredGroup())) as LyraCheckboxGroup;
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.be.false;
    el.reportValidity();
    expect(el.matches(':state(user-invalid)')).to.be.true;
  });

  it('marks a blocked native submission attempt as interaction, but never a bare checkValidity() call', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = (await fixture(html`
      <form>
        <lr-checkbox-group name="topics" required label="Topics">
          <lr-checkbox value="a">A</lr-checkbox>
          <lr-checkbox value="b">B</lr-checkbox>
        </lr-checkbox-group>
      </form>
    `)) as HTMLFormElement;
    // Defensive only: a truly invalid required group never reaches the `submit` event at all --
    // the platform's interactive validation aborts submission before it is dispatched.
    form.addEventListener('submit', (event) => event.preventDefault());
    const el = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
    await el.updateComplete;

    expect(el.checkValidity(), 'checkValidity() itself').to.be.false;
    expect(
      el.matches(':state(user-invalid)'),
      'a silent checkValidity() must not mark interaction, however invalid the group already is',
    ).to.be.false;

    form.requestSubmit();
    await el.updateComplete;
    expect(
      el.matches(':state(user-invalid)'),
      'a blocked submission attempt counts as interaction, even though it never calls reportValidity()',
    ).to.be.true;
  });
});

describe('lr-checkbox-group setCustomValidity()', () => {
  it('blocks form submission and becomes the validationMessage', async () => {
    const form = (await fixture(html`
      <form>
        <lr-checkbox-group name="topics" label="Topics">
          <lr-checkbox value="a" checked>A</lr-checkbox>
        </lr-checkbox-group>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
    let submits = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits += 1;
    });

    form.requestSubmit();
    expect(submits, 'an otherwise-valid group submits').to.equal(1);

    el.setCustomValidity('Pick at least one supported topic');
    expect(el.validationMessage).to.equal('Pick at least one supported topic');
    expect(el.validity.customError, 'customError').to.be.true;
    expect(el.checkValidity()).to.be.false;

    form.requestSubmit();
    expect(submits, 'a custom error blocks submission').to.equal(1);

    el.setCustomValidity(undefined as unknown as string);
    expect(el.validity.customError, 'a missing message clears it').to.equal(false);
    expect(el.checkValidity()).to.equal(true);
  });

  it('survives an intrinsic revalidation', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group name="topics" required label="Topics">
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    el.setCustomValidity('Server says no');
    (el.querySelector('lr-checkbox') as LyraCheckbox).click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['a']);
    expect(el.validity.valueMissing, 'valueMissing cleared').to.be.false;
    expect(el.validity.customError, 'custom error survives the recompute').to.be.true;
    expect(el.validationMessage).to.equal('Server says no');
  });

  // Native `setCustomValidity()` is sticky: `form.reset()` restores values, never the custom
  // error, which only another `setCustomValidity('')` clears. Matching that here.
  it('keeps the custom error across a form reset', async () => {
    const form = (await fixture(html`
      <form>
        <lr-checkbox-group name="topics" label="Topics">
          <lr-checkbox value="a">A</lr-checkbox>
        </lr-checkbox-group>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
    el.setCustomValidity('Server says no');
    form.reset();
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal('Server says no');
  });

  it('restores the computed validity when cleared, rather than forcing the group valid', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group name="topics" required label="Topics">
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    el.setCustomValidity('Server says no');
    el.setCustomValidity('');
    expect(el.validity.customError, 'custom error cleared').to.be.false;
    expect(
      el.validity.valueMissing,
      'an empty custom error must not force a still-empty required group valid',
    ).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.not.equal('');
    (el.querySelector('lr-checkbox') as LyraCheckbox).click();
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;
  });

  it('drives the valid/invalid custom states', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(html`
      <lr-checkbox-group name="topics" label="Topics">
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    await el.updateComplete;
    expect(el.matches(':state(valid)'), 'valid before').to.be.true;
    el.setCustomValidity('Server says no');
    expect(el.matches(':state(invalid)'), 'invalid while a custom error is set').to.be.true;
    expect(el.matches(':state(valid)')).to.be.false;
    el.setCustomValidity('');
    expect(el.matches(':state(valid)'), 'valid again once cleared').to.be.true;
  });
});

describe('touched state and blur', () => {
  it('marks touched on a real blur', async () => {
    const el = (await fixture(html`<lr-checkbox-group><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
    const internal = el as unknown as { hasInteracted: boolean };
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    box.focus();
    expect(internal.hasInteracted, 'not yet touched before any blur').to.be.false;
    box.blur();
    expect(internal.hasInteracted, 'a real blur marks the group touched').to.be.true;
  });

  it('does not mark touched from a blur the platform forces when a focused child checkbox becomes disabled', async () => {
    const el = (await fixture(html`<lr-checkbox-group><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
    const internal = el as unknown as { hasInteracted: boolean };
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    box.focus();
    expect(document.activeElement === box, 'the checkbox must actually hold focus for this test to be meaningful').to.be.true;

    // Disabling a focused checkbox is plain native HTML behavior -- the browser force-blurs it,
    // the same way it force-blurs a focused native input/select/textarea/button that becomes
    // disabled. That is not a real user interaction. Whether this exact nested shape reliably
    // force-blurs on every engine is not asserted as a precondition (confirmed on Chromium;
    // Firefox/WebKit were observed not always doing so for a checkbox nested inside a group) --
    // only the regression contract below: whichever way an engine behaves, the group must not end
    // up touched from it.
    box.disabled = true;
    try {
      await waitUntil(() => document.activeElement !== box, undefined, { timeout: 1000 });
    } catch {
      /* This engine does not force-blur this shape; touched staying false is still what matters. */
    }
    expect(internal.hasInteracted, 'a platform-forced blur from disabling must not mark the group touched').to.be.false;
  });

  it('does not mark touched from a blur the platform forces when an ancestor fieldset disables a focused child checkbox', async () => {
    // Unlike the element's own `disabled` attribute (previous test, consistent across engines),
    // whether an ancestor <fieldset disabled> cascading to a focused custom checkbox ALSO
    // force-blurs it is engine-dependent -- confirmed empirically (see lr-checkbox's own
    // equivalent test) that Chromium does, but Firefox and WebKit do not force-blur for the
    // fieldset-cascade path specifically. So this does not assert the blur itself as a
    // precondition, only the regression contract: whichever way this engine behaves, the group
    // must not end up touched from it.
    const form = (await fixture(html`
      <form>
        <fieldset>
          <lr-checkbox-group><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
    const internal = group as unknown as { hasInteracted: boolean };
    const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
    const box = group.querySelector('lr-checkbox') as LyraCheckbox;
    box.focus();
    expect(document.activeElement === box).to.be.true;

    fieldset.disabled = true;
    expect(internal.hasInteracted, 'a fieldset-cascaded disable-forced blur must not mark the group touched').to.be.false;
  });
});

// `value` was a getter with no setter. Reading worked, but `.value=${...}` -- the binding every
// other form control here accepts -- compiles to a plain assignment `readonly` cannot catch at the
// binding site, so it threw from inside lit-html on a *later* render, blaming framework internals.
describe('value assignment', () => {
  const threeBoxes = () =>
    fixture(html`
      <lr-checkbox-group name="picks">
        <lr-checkbox value="a">A</lr-checkbox>
        <lr-checkbox value="b">B</lr-checkbox>
        <lr-checkbox value="c">C</lr-checkbox>
      </lr-checkbox-group>
    `) as Promise<LyraCheckboxGroup>;

  const checkedValues = (group: LyraCheckboxGroup) =>
    [...group.querySelectorAll('lr-checkbox')]
      .filter((box) => (box as LyraCheckbox).checked)
      .map((box) => (box as LyraCheckbox).value);

  it('mirrors an assigned array onto the owned checkboxes', async () => {
    const group = await threeBoxes();
    group.value = ['a', 'c'];
    await group.updateComplete;

    expect(checkedValues(group)).to.deep.equal(['a', 'c']);
    expect([...group.value]).to.deep.equal(['a', 'c']);
  });

  it('unchecks everything an assignment omits, rather than merging', async () => {
    const group = await threeBoxes();
    group.value = ['a', 'b'];
    await group.updateComplete;
    group.value = ['c'];
    await group.updateComplete;

    expect(checkedValues(group)).to.deep.equal(['c']);
  });

  it('treats an empty array, null and undefined as clearing the selection', async () => {
    for (const cleared of [[], null, undefined]) {
      const group = await threeBoxes();
      group.value = ['a', 'b'];
      await group.updateComplete;
      group.value = cleared as unknown as readonly string[];
      await group.updateComplete;
      expect(checkedValues(group), `cleared by ${JSON.stringify(cleared)}`).to.deep.equal([]);
    }
  });

  it('ignores values naming no child', async () => {
    const group = await threeBoxes();
    group.value = ['a', 'nonexistent'];
    await group.updateComplete;

    expect(checkedValues(group)).to.deep.equal(['a']);
  });

  it('is controlled input: assignment reports the new value without emitting lr-change', async () => {
    const group = await threeBoxes();
    let changes = 0;
    group.addEventListener('lr-change', () => {
      changes += 1;
    });

    group.value = ['b'];
    await group.updateComplete;

    expect(changes, 'assignment must not echo a user event').to.equal(0);
    expect([...group.value]).to.deep.equal(['b']);
  });

  it('applies an assignment made before the checkbox children exist', async () => {
    // The exact shape of a template binding: the property lands while the group is still an empty
    // fragment, so the deferral is what makes `.value=${...}` work at all on first render.
    const group = document.createElement('lr-checkbox-group') as LyraCheckboxGroup;
    group.value = ['b'];
    for (const value of ['a', 'b', 'c']) {
      const box = document.createElement('lr-checkbox') as LyraCheckbox;
      box.value = value;
      group.append(box);
    }
    document.body.append(group);
    try {
      await group.updateComplete;
      await waitUntil(() => group.value.length > 0, 'deferred assignment applied');
      expect(checkedValues(group)).to.deep.equal(['b']);
    } finally {
      group.remove();
    }
  });

  it('keeps the read snapshot frozen and detached from the group', async () => {
    const group = await threeBoxes();
    group.value = ['a'];
    await group.updateComplete;

    const snapshot = group.value;
    expect(Object.isFrozen(snapshot)).to.be.true;
    group.value = ['c'];
    await group.updateComplete;
    expect([...snapshot], 'an earlier read must not track later assignments').to.deep.equal(['a']);
  });
});

it('resets to the defaults of its checkboxes', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="topics" label="Topics">
    <lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b" checked>B</lr-checkbox>
  </lr-checkbox-group></form>`);
  const group = form.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
  await group.updateComplete;
  form.querySelector<LyraCheckbox>('lr-checkbox[value="a"]')!.click();
  await group.updateComplete;
  expect(group.value).to.deep.equal(['a', 'b']);
  form.reset();
  await group.updateComplete;
  expect(group.value).to.deep.equal(['b']);
});
