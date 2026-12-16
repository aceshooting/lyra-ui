import type { LyraCheckboxGroupToggleRequestDetail } from '../../lr-checkbox-group.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-checkbox-group.js';
import '../../lr-checkbox.js';
import type { LyraCheckboxGroup } from '../../lr-checkbox-group.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';
import { resolveValidityAnchor } from '../../../internal/anchored-validity.js';

type DescribedFieldset = HTMLFieldSetElement & {
  ariaDescribedByElements?: readonly Element[] | null;
};

function hasDescribedByElementReflection(
  fieldset: HTMLFieldSetElement,
): boolean {
  return Reflect.has(fieldset, 'ariaDescribedByElements');
}

function describedByIds(fieldset: HTMLFieldSetElement): string[] {
  if (hasDescribedByElementReflection(fieldset)) {
    return Array.from((fieldset as DescribedFieldset).ariaDescribedByElements ?? [])
      .map((element) => element.id);
  }
  return fieldset.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
}

it('coalesces a bulk value assignment into one reconciliation instead of one per checkbox', async () => {
  const el = (await fixture(html`<lr-checkbox-group label="Choices"></lr-checkbox-group>`)) as LyraCheckboxGroup;
  const boxes = Array.from({ length: 40 }, (_, index) => {
    const box = document.createElement('lr-checkbox') as LyraCheckbox;
    box.value = String(index);
    return box;
  });
  el.append(...boxes);
  await Promise.all(boxes.map((box) => box.updateComplete));
  await el.updateComplete;

  let queries = 0;
  const nativeQuerySelectorAll = el.querySelectorAll.bind(el);
  (el as unknown as { querySelectorAll: typeof el.querySelectorAll }).querySelectorAll = ((
    selector: string,
  ) => {
    queries++;
    return nativeQuerySelectorAll(selector);
  }) as typeof el.querySelectorAll;

  el.value = boxes.map((box) => box.value);

  expect(el.value).to.deep.equal(boxes.map((box) => box.value));
  // Every unbatched per-checkbox notification independently re-queries and re-scans the full
  // catalog (checkbox-group.class.ts's `boxes` getter is an uncached live query), so an unfixed
  // bulk assignment costs roughly 2 queries per changed checkbox. A single coalesced pass stays
  // far below that, regardless of how many checkboxes were reassigned.
  expect(queries).to.be.lessThan(boxes.length);
});

it('lets a consumer retint the invalid options border independently', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group style="--lr-checkbox-group-invalid-border-color: rgb(1, 2, 3)">
      <lr-checkbox>A</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  el.setAttribute('data-invalid', '');
  const options = el.shadowRoot!.querySelector('[part~="options"]') as HTMLElement;
  expect(getComputedStyle(options).outlineColor).to.equal('rgb(1, 2, 3)');
});

it('applies required and disabled states when server rendering provides no light-DOM query API', () => {
  const el = document.createElement('lr-checkbox-group') as LyraCheckboxGroup;
  let requiredError = '';
  let disabledError = '';
  let wasMissing = false;
  let wasBarred = false;

  Object.defineProperty(el, 'querySelectorAll', { configurable: true, value: undefined });
  try {
    try {
      el.required = true;
    } catch (error) {
      requiredError = error instanceof Error ? error.message : String(error);
    }
    wasMissing = el.validity.valueMissing;

    try {
      el.disabled = true;
    } catch (error) {
      disabledError = error instanceof Error ? error.message : String(error);
    }
    wasBarred = !el.validity.valueMissing;
  } finally {
    delete (el as unknown as { querySelectorAll?: ParentNode['querySelectorAll'] }).querySelectorAll;
  }

  expect(requiredError, 'the required setter must not require browser light-DOM traversal').to.equal('');
  expect(disabledError, 'the disabled setter must not require browser light-DOM traversal').to.equal('');
  expect(wasMissing, 'required still computes the empty-group violation').to.be.true;
  expect(wasBarred, 'disabled still bars the required violation').to.be.true;
});

it('collects checked children and emits a group change', async () => {
  const el = (await fixture(html`<lr-checkbox-group name="topics"><lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
  const boxes = el.querySelectorAll('lr-checkbox');
  const event = oneEvent(el, 'lr-change');
  (boxes[0] as HTMLElement).shadowRoot!.querySelector('[part~="base"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const result = await event;
  expect(result.detail.value).to.deep.equal(['a']);
});

it("publishes fresh immutable value snapshots through its getter and each group event", async () => {
  const el = (await fixture(html`
    <lr-checkbox-group
      ><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group
    >
  `)) as LyraCheckboxGroup;
  const values: Array<readonly string[]> = [];
  for (const name of ["lr-input", "lr-change"] as const) {
    el.addEventListener(name, (event) => values.push(event.detail.value));
  }

  (
    el
      .querySelector("lr-checkbox")!
      .shadowRoot!.querySelector('[part~="base"]') as HTMLElement
  ).click();

  const first = el.value;
  const second = el.value;
  expect(Object.isFrozen(first)).to.equal(true);
  expect(Object.isFrozen(second)).to.equal(true);
  expect(first === second).to.equal(false);
  expect(values).to.have.length(2);
  expect(values.every(Object.isFrozen)).to.equal(true);
  expect(new Set(values).size).to.equal(2);
});

it('gives host focus and click their native meanings on the first enabled checkbox', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button type="button">Elsewhere</button>
      <lr-checkbox-group>
        <lr-checkbox value="disabled" disabled>Disabled</lr-checkbox>
        <lr-checkbox value="enabled">Enabled</lr-checkbox>
      </lr-checkbox-group>
    </div>
  `);
  const button = wrapper.querySelector('button') as HTMLButtonElement;
  const group = wrapper.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const [disabled, enabled] = [...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
  if (!disabled || !enabled) throw new Error('Both checkbox fixtures were not rendered.');
  await Promise.all([disabled.updateComplete, enabled.updateComplete]);

  button.focus();
  group.focus({ preventScroll: true });
  expect(document.activeElement === enabled, 'the disabled option is skipped').to.equal(true);
  expect(enabled.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base checkbox');
  group.blur();
  expect(enabled.shadowRoot!.activeElement === null).to.equal(true);

  button.focus();
  group.click();
  expect(enabled.checked, 'click activates rather than merely focusing the option').to.equal(true);
  expect(document.activeElement === button, 'programmatic click does not become a focus shorthand').to.equal(true);

  enabled.disabled = true;
  button.focus();
  group.click();
  group.focus();
  expect(document.activeElement === button, 'an all-disabled group has no action or focus destination').to.equal(true);
});

it('anchors aggregate validity to the first enabled checkbox semantic owner', async () => {
  const group = (await fixture(html`
    <lr-checkbox-group required>
      <lr-checkbox disabled value="a">A</lr-checkbox>
      <lr-checkbox value="b">B</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  const [, enabled] = [...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
  if (!enabled) throw new Error('The enabled checkbox fixture was not rendered.');
  await enabled.updateComplete;

  const anchor = resolveValidityAnchor(group);
  expect(anchor === resolveValidityAnchor(enabled)).to.equal(true);
  expect(anchor?.getAttribute('part')?.split(' ')).to.include('checkbox');
});

it('releases inherited disablement when an option moves outside every checkbox group', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-checkbox-group disabled>
        <lr-checkbox value="a">Alpha</lr-checkbox>
      </lr-checkbox-group>
      <div data-outside></div>
    </div>
  `);
  const group = wrapper.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const option = wrapper.querySelector('lr-checkbox') as LyraCheckbox;
  const outside = wrapper.querySelector('[data-outside]')!;
  await Promise.all([group.updateComplete, option.updateComplete]);
  expect(option.effectiveDisabled).to.equal(true);

  outside.append(option);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await Promise.all([group.updateComplete, option.updateComplete]);
  expect(option.effectiveDisabled).to.equal(false);
  option.click();
  expect(option.checked).to.equal(true);
});

it('keeps host focus and click inert while the checkbox group itself is disabled', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button type="button">Elsewhere</button>
      <lr-checkbox-group disabled>
        <lr-checkbox value="a">Alpha</lr-checkbox>
      </lr-checkbox-group>
    </div>
  `);
  const button = wrapper.querySelector('button')!;
  const group = wrapper.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const option = wrapper.querySelector('lr-checkbox') as LyraCheckbox;
  button.focus();
  group.focus();
  group.click();
  expect(document.activeElement === button).to.equal(true);
  expect(option.checked).to.equal(false);
});

it('reports required validity when no box is checked', async () => {
  const el = (await fixture(html`<lr-checkbox-group required><lr-checkbox>A</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
  expect(el.checkValidity()).to.be.false;
});

it('adds a localized aggregate required description after resolved host, hint, and error descriptions', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <span id="checkbox-group-external">External group guidance</span>
      <span id="checkbox-group-host-label">Host-only label</span>
      <lr-checkbox-group
        required
        aria-describedby="checkbox-group-external checkbox-group-unresolved checkbox-group-external"
        aria-labelledby="checkbox-group-host-label"
        hint="Choose any topic"
        error-text="Selection missing"
        .strings=${{ checkboxGroupRequired: 'Choisissez au moins une option.' }}
      >
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    </div>
  `);
  const el = wrapper.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const fieldset = el.shadowRoot!.querySelector('fieldset') as HTMLFieldSetElement;
  const description = el.shadowRoot!.querySelector<HTMLElement>('[data-required-description]')!;
  const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  const ids = describedByIds(fieldset);
  const expected = hasDescribedByElementReflection(fieldset)
    ? ['checkbox-group-external', error.id, hint.id, description.id]
    : [error.id, hint.id, description.id];

  expect(description.textContent?.trim()).to.equal('Choisissez au moins une option.');
  expect(ids).to.deep.equal(expected);
  expect(fieldset.getAttribute('aria-labelledby')).to.equal(null);

  el.required = false;
  await el.updateComplete;
  const optionalIds = describedByIds(fieldset);
  const optionalExpected = hasDescribedByElementReflection(fieldset)
    ? ['checkbox-group-external', error.id, hint.id]
    : [error.id, hint.id];
  expect(optionalIds).to.deep.equal(optionalExpected);
});

it('keeps checkbox-group host descriptions live across late resolution and reconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-checkbox-group aria-describedby="checkbox-group-late" hint="Choose any topic">
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    </div>
  `);
  const el = wrapper.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const fieldset = el.shadowRoot!.querySelector('fieldset') as HTMLFieldSetElement;
  const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;

  if (!hasDescribedByElementReflection(fieldset)) {
    expect(describedByIds(fieldset)).to.deep.equal([hint.id]);
    return;
  }

  const source = document.createElement('span');
  source.id = 'checkbox-group-late';
  source.textContent = 'Late group guidance';
  wrapper.prepend(source);
  await waitUntil(
    () => fieldset.ariaDescribedByElements?.[0] === source,
    'the late group description was not projected',
  );

  el.remove();
  wrapper.append(el);
  await waitUntil(
    () => fieldset.ariaDescribedByElements?.[0] === source,
    'the group description was not restored after reconnect',
  );

  const replacement = document.createElement('span');
  replacement.id = source.id;
  replacement.textContent = 'Replacement group guidance';
  source.replaceWith(replacement);
  await waitUntil(
    () => fieldset.ariaDescribedByElements?.[0] === replacement,
    'the replacement group description was not projected',
  );
});

for (const adoptionPath of ['explicit-adopt', 'direct-append'] as const) {
  it(`${adoptionPath}: releases and reacquires host descriptions through the adopted owner realm`, async () => {
    const originalSourceMutationObserver = window.MutationObserver;
    let sourceRelationshipObserver: SourceMutationObserver | undefined;
    const disconnectedSourceRelationshipObservers = new Set<MutationObserver>();
    class SourceMutationObserver extends originalSourceMutationObserver {
      private observesHostRelationship = false;

      override observe(target: Node, options: MutationObserverInit): void {
        super.observe(target, options);
        if (
          target instanceof HTMLElement &&
          target.localName === 'lr-checkbox-group' &&
          options.attributeFilter?.includes('aria-describedby')
        ) {
          this.observesHostRelationship = true;
          sourceRelationshipObserver = this;
        }
      }

      override disconnect(): void {
        if (this.observesHostRelationship) disconnectedSourceRelationshipObservers.add(this);
        super.disconnect();
      }
    }
    window.MutationObserver = SourceMutationObserver;
    let wrapper: HTMLDivElement | undefined;
    let el: LyraCheckboxGroup | undefined;
    let frame: HTMLIFrameElement | undefined;
    let frameWindow: Window | null | undefined;
    let originalDestinationMutationObserver: typeof MutationObserver | undefined;
    let relationshipObservations = 0;
    let destinationRootObservations = 0;

    try {
      wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <span id="checkbox-group-adopted-description">Original group guidance</span>
          <lr-checkbox-group aria-describedby="checkbox-group-adopted-description" hint="Choose any topic">
            <lr-checkbox value="a">A</lr-checkbox>
          </lr-checkbox-group>
        </div>
      `);
      el = wrapper.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
      const source = wrapper.querySelector('#checkbox-group-adopted-description')!;
      const fieldset = el.shadowRoot!.querySelector('fieldset') as HTMLFieldSetElement;
      const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;

      if (!hasDescribedByElementReflection(fieldset)) {
        expect(describedByIds(fieldset)).to.deep.equal([hint.id]);
        return;
      }

      expect(fieldset.ariaDescribedByElements?.[0] === source).to.equal(true);
      const activeSourceRelationshipObserver = sourceRelationshipObserver;
      expect(activeSourceRelationshipObserver !== undefined).to.equal(true);
      if (!activeSourceRelationshipObserver) {
        throw new Error('The source resolved-description observer was not identified.');
      }
      expect(
        disconnectedSourceRelationshipObservers.has(activeSourceRelationshipObserver),
      ).to.equal(false);

      frame = document.createElement('iframe');
      document.body.append(frame);
      const frameDocument = frame.contentDocument;
      frameWindow = frame.contentWindow;
      if (!frameDocument || !frameWindow) {
        throw new Error('The iframe realm was unavailable.');
      }
      const destinationSource = frameDocument.createElement('span');
      destinationSource.id = source.id;
      destinationSource.textContent = 'Adopted group guidance';
      frameDocument.body.append(destinationSource);
      originalDestinationMutationObserver = frameWindow.MutationObserver;
      class OwnerMutationObserver extends originalDestinationMutationObserver {
        override observe(target: Node, options: MutationObserverInit): void {
          if (target === el && options.attributeFilter?.includes('aria-describedby')) {
            relationshipObservations += 1;
          }
          if (
            (target === frameDocument || target === frameDocument?.documentElement) &&
            options.childList &&
            options.subtree &&
            options.attributeFilter?.includes('id')
          ) {
            destinationRootObservations += 1;
          }
          super.observe(target, options);
        }
      }
      frameWindow.MutationObserver = OwnerMutationObserver;

      if (adoptionPath === 'explicit-adopt') {
        frameDocument.adoptNode(el);
        expect(
          disconnectedSourceRelationshipObservers.has(activeSourceRelationshipObserver),
        ).to.equal(true);
        expect(describedByIds(fieldset)).to.deep.equal([hint.id]);
      }

      frameDocument.body.append(el);
      await waitUntil(
        () => fieldset.ariaDescribedByElements?.[0] === destinationSource,
        'the adopted description was not reacquired from the destination document',
      );
      expect(relationshipObservations).to.be.greaterThan(0);
      expect(destinationRootObservations).to.be.greaterThan(0);

      const replacement = frameDocument.createElement('span');
      replacement.id = destinationSource.id;
      replacement.textContent = 'Replacement group guidance';
      const authoredDescription = el.getAttribute('aria-describedby');
      destinationSource.replaceWith(replacement);
      expect(el.getAttribute('aria-describedby')).to.equal(authoredDescription);
      await waitUntil(
        () => fieldset.ariaDescribedByElements?.[0] === replacement,
        'the destination relationship observer did not refresh the replaced source',
      );
    } finally {
      window.MutationObserver = originalSourceMutationObserver;
      if (frameWindow && originalDestinationMutationObserver) {
        frameWindow.MutationObserver = originalDestinationMutationObserver;
      }
      if (el && el.ownerDocument !== document) document.adoptNode(el);
      el?.remove();
      wrapper?.remove();
      frame?.remove();
    }
  });
}

it('projects visible property and slotted errors onto the fieldset without rewriting validity', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group error-text="Server rejected this combination">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  const fieldset = el.shadowRoot!.querySelector('fieldset')!;
  expect(fieldset.getAttribute('aria-invalid')).to.equal('true');
  expect(el.checkValidity()).to.be.true;

  el.errorText = '';
  await el.updateComplete;
  expect(fieldset.getAttribute('aria-invalid')).to.equal('false');

  const slotted = document.createElement('span');
  slotted.slot = 'error';
  slotted.textContent = 'Slotted rejection';
  el.append(slotted);
  await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  await el.updateComplete;
  expect(fieldset.getAttribute('aria-invalid')).to.equal('true');
});

it('is accessible', async () => {
  const el = await fixture(html`<lr-checkbox-group label="Topics"><lr-checkbox>A</lr-checkbox></lr-checkbox-group>`);
  await expect(el).to.be.accessible();
});

it('recreates its child observer in the adopted owner realm and ignores the stale callback', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  await el.updateComplete;
  el.remove();
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow) {
    frame.remove();
    throw new Error('The iframe realm was unavailable.');
  }
  const originalMutationObserver = frameWindow.MutationObserver;
  let groupCallback: MutationCallback | undefined;
  let groupObservations = 0;
  let groupDisconnects = 0;
  class OwnerMutationObserver implements MutationObserver {
    private readonly callback: MutationCallback;
    private observesGroup = false;
    constructor(callback: MutationCallback) { this.callback = callback; }
    observe(target: Node, options?: MutationObserverInit): void {
      if (target !== el || !options?.attributeFilter?.includes('checked')) return;
      this.observesGroup = true;
      groupObservations += 1;
      groupCallback = this.callback;
    }
    takeRecords(): MutationRecord[] { return []; }
    disconnect(): void { if (this.observesGroup) groupDisconnects += 1; }
  }
  frameWindow.MutationObserver = OwnerMutationObserver;

  try {
    frameDocument.adoptNode(el);
    expect(groupObservations, 'detached adoption must not arm an observer').to.equal(0);
    frameDocument.body.append(el);
    await el.updateComplete;
    expect(groupObservations, 'the destination window observes the group').to.equal(1);
    expect(groupCallback).to.be.a('function');
    const staleCallback = groupCallback!;

    document.adoptNode(el);
    document.body.append(el);
    await el.updateComplete;
    expect(groupDisconnects, 'adoption disconnects the destination observer').to.equal(1);

    let requestedUpdates = 0;
    const requestUpdate = el.requestUpdate.bind(el);
    (el as unknown as { requestUpdate(): void }).requestUpdate = () => {
      requestedUpdates += 1;
      requestUpdate();
    };
    staleCallback([{ type: 'childList' } as MutationRecord], {} as MutationObserver);
    expect(requestedUpdates, 'a callback retained by the old realm is inert after reconnect').to.equal(0);
  } finally {
    frameWindow.MutationObserver = originalMutationObserver;
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    frame.remove();
  }
});

it('accepts an owned checkbox-shaped event target from another realm without instanceof', async () => {
  const el = (await fixture(html`<lr-checkbox-group></lr-checkbox-group>`)) as LyraCheckboxGroup;
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument;
  if (!frameDocument) {
    frame.remove();
    throw new Error('The iframe realm was unavailable.');
  }
  const foreignCheckbox = frameDocument.createElement('lr-checkbox');
  const internals = el as unknown as {
    ownsCheckbox(target: Element): boolean;
    isOwnedCheckbox(target: EventTarget | null): boolean;
  };
  const ownsCheckbox = internals.ownsCheckbox.bind(el);
  internals.ownsCheckbox = (target) => target === foreignCheckbox;

  try {
    expect(internals.isOwnedCheckbox(foreignCheckbox)).to.be.true;
  } finally {
    internals.ownsCheckbox = ownsCheckbox;
    frame.remove();
  }
});

it('uses its native fieldset/legend as the sole named group landmark', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group label="Visible label" aria-label="Explicit group name">
      <lr-checkbox>A</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  const fieldset = el.shadowRoot!.querySelector('fieldset') as HTMLFieldSetElement;
  const options = el.shadowRoot!.querySelector('[part~="options"]') as HTMLElement;

  expect(fieldset.getAttribute('aria-label')).to.equal('Explicit group name');
  expect(fieldset.getAttribute('role'), 'the native fieldset keeps its implicit group role').to.equal(null);
  expect(options.getAttribute('role'), 'the option layout must not create a duplicate group landmark').to.equal(null);
  expect(options.hasAttribute('aria-label')).to.be.false;
  expect(options.hasAttribute('aria-labelledby')).to.be.false;
  await expect(el).to.be.accessible();
});

it('forwards a programmatic accessibleLabel property to the native fieldset', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group label="Visible label">
      <lr-checkbox>A</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  el.accessibleLabel = 'Programmatic group name';
  await el.updateComplete;

  const fieldset = el.shadowRoot!.querySelector('fieldset') as HTMLFieldSetElement;
  expect(el.hasAttribute('aria-label')).to.equal(false);
  expect(fieldset.getAttribute('aria-label')).to.equal('Programmatic group name');
});

it('renders the legend with the semibold font-weight token', async () => {
  const el = (await fixture(html`<lr-checkbox-group label="Topics"><lr-checkbox>A</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
  const legend = el.shadowRoot!.querySelector('[part~="form-control-label"]') as HTMLElement;
  expect(getComputedStyle(legend).fontWeight).to.equal(
    getComputedStyle(legend).getPropertyValue('--lr-font-weight-semibold').trim(),
  );
  el.style.setProperty('--lr-font-weight-semibold', '650');
  expect(getComputedStyle(legend).fontWeight).to.equal('650');
});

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

it('cascades fieldset-disabled state to children through an internal channel, never their own disabled property', async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-checkbox-group>
          <lr-checkbox value="a">A</lr-checkbox>
          <lr-checkbox value="b" disabled>B</lr-checkbox>
        </lr-checkbox-group>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
  const [a, b] = [...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
  if (!a || !b) throw new Error('Both checkbox fixtures were not rendered.');
  await group.updateComplete;

  expect(group.effectiveDisabled).to.be.false;
  expect(a.effectiveDisabled).to.be.false;
  expect(b.disabled, 'the explicitly-disabled checkbox starts disabled').to.be.true;

  // No `await` before these assertions: `formDisabledCallback` fires
  // synchronously when the fieldset's `disabled` property is set, and the
  // internal `setGroupDisabled()` propagation runs synchronously from
  // within it -- this is the "same tick" this bug class requires.
  fieldset.disabled = true;
  expect(group.effectiveDisabled, 'the group reflects inherited fieldset state').to.be.true;
  expect(a.effectiveDisabled, 'a plain child reflects the inherited state via the internal channel').to.be.true;
  expect(a.disabled,
    "the anti-pattern this guards against: fieldset state must never mutate a child's own disabled property"
  ).to.be.false;
  expect(a.hasAttribute('disabled'), 'the child host attribute must not be mutated either').to.be.false;
  expect(b.disabled, 'an already-explicitly-disabled child is unaffected').to.be.true;
  expect(b.effectiveDisabled).to.be.true;

  fieldset.disabled = false;
  expect(group.effectiveDisabled).to.be.false;
  expect(a.effectiveDisabled, 'a plain child must not be permanently stuck disabled after the group re-enables').to.be.false;
  expect(a.disabled).to.be.false;
  expect(b.disabled, 'the explicitly-disabled child remains disabled after the fieldset cycle').to.be.true;
  expect(b.effectiveDisabled).to.be.true;

  await Promise.all([a.updateComplete, b.updateComplete]);
  const aBase = a.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const bBase = b.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(aBase.getAttribute('aria-disabled')).to.equal('false');
  expect(bBase.getAttribute('aria-disabled')).to.equal('true');
});

it('reflects a programmatically assigned name synchronously and rebuilds the group FormData in the same tick', async () => {
  const form = (await fixture(html`
    <form><lr-checkbox-group><lr-checkbox value="a" checked>A</lr-checkbox></lr-checkbox-group></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  await el.updateComplete;

  // No `await` before these assertions: the `name` setter must synchronously reflect the host
  // attribute and rebuild the group's `FormData` entries before any same-tick native form API runs.
  el.name = 'topics';
  expect(el.getAttribute('name')).to.equal('topics');
  expect(new FormData(form).getAll('topics')).to.deep.equal(['a']);

  el.name = 'subjects';
  const renamed = new FormData(form);
  expect(renamed.has('topics'), 'the old name must not still hold entries').to.be.false;
  expect(renamed.getAll('subjects')).to.deep.equal(['a']);

  el.name = '';
  expect(el.hasAttribute('name')).to.be.false;
  expect(new FormData(form).has('subjects')).to.be.false;
});

it('recomputes validity synchronously when required changes, with no await', async () => {
  const el = (await fixture(html`<lr-checkbox-group><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
  await el.updateComplete;
  expect(el.checkValidity()).to.be.true;

  el.required = true;
  expect(el.hasAttribute('required')).to.be.true;
  expect(el.checkValidity(), 'no box is checked, so a required group must be invalid immediately').to.be.false;

  el.required = false;
  expect(el.checkValidity()).to.be.true;
});

it('reflects its own disabled property synchronously and propagates it to children in the same tick', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group>
      <lr-checkbox value="a">A</lr-checkbox>
      <lr-checkbox value="b" disabled>B</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  const [a, b] = [...el.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
  if (!a || !b) throw new Error('Both checkbox fixtures were not rendered.');
  await el.updateComplete;
  expect(el.effectiveDisabled).to.be.false;
  expect(a.effectiveDisabled).to.be.false;

  // No `await`: setting `disabled` directly (not via an ancestor fieldset) must synchronously
  // reflect the host attribute and propagate to children through the internal
  // `setGroupDisabled()` channel before any Lit update runs.
  el.disabled = true;
  expect(el.hasAttribute('disabled'), 'the host attribute must be set synchronously').to.be.true;
  expect(el.effectiveDisabled).to.be.true;
  expect(a.effectiveDisabled, 'a plain child reflects the group state synchronously').to.be.true;
  expect(a.disabled,
    "the group must never mutate a child's own disabled property"
  ).to.be.false;
  expect(b.disabled, 'an already explicitly-disabled child is unaffected').to.be.true;
  expect(b.effectiveDisabled).to.be.true;

  el.disabled = false;
  expect(el.hasAttribute('disabled')).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(a.effectiveDisabled).to.be.false;
  expect(b.disabled, 'the explicitly-disabled child remains disabled').to.be.true;
});

it('reacts to hint/error slot content added after the initial render, not just at first paint', async () => {
  const el = (await fixture(html`<lr-checkbox-group><lr-checkbox>A</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
  const hintPart = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  const errorPart = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(hintPart.hasAttribute('hidden')).to.be.true;
  expect(errorPart.hasAttribute('hidden')).to.be.true;

  const hintSpan = document.createElement('span');
  hintSpan.slot = 'hint';
  hintSpan.textContent = 'Pick at least one';
  el.appendChild(hintSpan);
  const errorSpan = document.createElement('span');
  errorSpan.slot = 'error';
  errorSpan.textContent = 'Selection required';
  el.appendChild(errorSpan);

  // Native slotchange fires asynchronously (a queued microtask); wait for it and the ensuing update.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;

  expect(hintPart.hasAttribute('hidden')).to.be.false;
  expect(errorPart.hasAttribute('hidden')).to.be.false;
});

it('exposes value as a defensive readonly snapshot of child state', async () => {
  const el = await fixture<LyraCheckboxGroup>(html`
    <lr-checkbox-group name="topics">
      <lr-checkbox value="a" checked>A</lr-checkbox>
      <lr-checkbox value="b">B</lr-checkbox>
    </lr-checkbox-group>
  `);
  const snapshot = el.value as string[];
  expect(() => snapshot.push('forged')).to.throw(TypeError);
  expect(Object.isFrozen(snapshot)).to.equal(true);
  expect(el.value).to.deep.equal(['a']);
});

it('uses one fixed dev-only duplicate-value warning without leaking caller data', async () => {
  const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
  const originalIssuedWarnings = runtime.litIssuedWarnings;
  const originalWarn = console.warn;
  const messages: string[] = [];
  runtime.litIssuedWarnings = new Set();
  console.warn = (...args: unknown[]) => messages.push(args.map(String).join(' '));
  try {
    const first = (await fixture(html`
      <lr-checkbox-group name="private-topic-18">
        <lr-checkbox value="session-secret-18">A</lr-checkbox>
        <lr-checkbox value="session-secret-18">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const second = (await fixture(html`
      <lr-checkbox-group name="private-topic-99">
        <lr-checkbox value="session-secret-99">A</lr-checkbox>
        <lr-checkbox value="session-secret-99">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    await Promise.all([first.updateComplete, second.updateComplete]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(messages.length).to.equal(1);
    const diagnostic = messages.join('\n');
    expect(diagnostic).to.contain('lr-checkbox-group');
    expect(diagnostic).to.contain('duplicate');
    expect(diagnostic).to.not.contain('private-topic-18');
    expect(diagnostic).to.not.contain('private-topic-99');
    expect(diagnostic).to.not.contain('session-secret-18');
    expect(diagnostic).to.not.contain('session-secret-99');
  } finally {
    if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
    else runtime.litIssuedWarnings = originalIssuedWarnings;
    console.warn = originalWarn;
  }
});

it('stays silent for duplicate child values when Lit development diagnostics are disabled', async () => {
  const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
  const originalIssuedWarnings = runtime.litIssuedWarnings;
  const originalWarn = console.warn;
  const messages: string[] = [];
  delete runtime.litIssuedWarnings;
  console.warn = (...args: unknown[]) => messages.push(args.map(String).join(' '));
  try {
    const el = (await fixture(html`
      <lr-checkbox-group name="private-topic">
        <lr-checkbox value="session-secret">A</lr-checkbox>
        <lr-checkbox value="session-secret">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(messages).to.deep.equal([]);
  } finally {
    if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
    else runtime.litIssuedWarnings = originalIssuedWarnings;
    console.warn = originalWarn;
  }
});

it('does not warn for the normal children-drive-value flow', async () => {
  const calls: unknown[][] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => calls.push(args);
  let el: LyraCheckboxGroup;
  try {
    el = (await fixture(html`<lr-checkbox-group name="topics"><lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    (el.querySelectorAll('lr-checkbox')[0] as HTMLElement).shadowRoot!.querySelector('[part~="base"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await el.updateComplete;
  } finally {
    console.warn = originalWarn;
  }
  expect(el!.value).to.deep.equal(['a']);
  expect(calls).to.deep.equal([]);
});

it('consumes child native-style events before emitting one group event surface', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  const events: Array<{ type: string; target: EventTarget | null; detail: unknown;
  }> = [];
  el.addEventListener('input', (event) => events.push({
    type: event.type,
    target: event.target,
    detail: (event as CustomEvent).detail,
  }));
  el.addEventListener('change', (event) => events.push({
    type: event.type,
    target: event.target,
    detail: (event as CustomEvent).detail,
  }));
  el.addEventListener('lr-change', (event) => events.push({
    type: event.type,
    target: event.target,
    detail: (event as CustomEvent).detail,
  }));

  (el.querySelector('lr-checkbox')!.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();

  expect(events.map(({ type }) => type)).to.deep.equal(['input', 'change', 'lr-change']);
  expect(events.every(({ target }) => target === el)).to.be.true;
  expect(events.slice(0, 2).map(({ detail }) => detail)).to.deep.equal([undefined, undefined]);
  const selection = events[2]!.detail as LyraCheckboxGroupToggleRequestDetail;
  expect(selection.value).to.deep.equal(['a']);
  expect(selection.previousValue).to.deep.equal([]);
  expect(selection.option === el.querySelector('lr-checkbox')).to.equal(true);
});

it('syncs value and FormData silently when a child is checked or renamed programmatically', async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox-group name="picks"><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
    </form>
  `)) as HTMLFormElement;
  const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const child = form.querySelector('lr-checkbox') as LyraCheckbox;
  const events: Event[] = [];
  group.addEventListener('input', (event) => events.push(event));
  group.addEventListener('change', (event) => events.push(event));
  group.addEventListener('lr-change', (event) => events.push(event));

  child.checked = true;
  expect(group.value).to.deep.equal(['a']);
  expect(new FormData(form).getAll('picks')).to.deep.equal(['a']);

  child.value = 'b';
  expect(group.value).to.deep.equal(['b']);
  expect(new FormData(form).getAll('picks')).to.deep.equal(['b']);
  expect(events, 'programmatic child changes are silent').to.deep.equal([]);
});

it('disconnects child observation and reconciles current child state when reconnected', async () => {
  const container = await fixture(html`
    <div>
      <lr-checkbox-group name="picks"><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
    </div>
  `);
  const group = container.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const child = group.querySelector('lr-checkbox') as LyraCheckbox;

  group.remove();
  child.checked = true;
  await child.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(group.value, 'a disconnected group has no active child observer').to.deep.equal([]);

  container.append(group);
  await group.updateComplete;
  expect(group.value).to.deep.equal(['a']);
});

it('owns only checkboxes whose closest checkbox group is itself', async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox-group name="outer">
        <lr-checkbox value="outer" checked>Outer</lr-checkbox>
        <lr-checkbox-group name="inner">
          <lr-checkbox value="inner" checked>Inner</lr-checkbox>
        </lr-checkbox-group>
      </lr-checkbox-group>
    </form>
  `)) as HTMLFormElement;
  const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;

  await group.updateComplete;

  expect(group.value).to.deep.equal(['outer']);
  expect(new FormData(form).getAll('outer')).to.deep.equal(['outer']);
});

it('does not treat a nested group support slot as outer support content', async () => {
  const outer = (await fixture(html`
    <lr-checkbox-group>
      <lr-checkbox value="outer">Outer</lr-checkbox>
      <lr-checkbox-group>
        <span slot="label">Inner label</span>
        <span slot="hint">Inner hint</span>
        <span slot="error">Inner error</span>
        <lr-checkbox value="inner">Inner</lr-checkbox>
      </lr-checkbox-group>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  await outer.updateComplete;

  expect((outer.shadowRoot!.querySelector('[part~="form-control-label"]') as HTMLElement).hidden).to.be.true;
  expect((outer.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement).hidden).to.be.true;
  expect((outer.shadowRoot!.querySelector('[part="error"]') as HTMLElement).hidden).to.be.true;
});

it('keeps an option whose non-top-level wrapper has an inert slot attribute', async () => {
  const group = (await fixture(html`
    <lr-checkbox-group>
      <div>
        <span slot="hint"><lr-checkbox value="option" checked>Option</lr-checkbox></span>
      </div>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  await group.updateComplete;

  expect(group.value).to.deep.equal(['option']);
  group.disabled = true;
  expect((group.querySelector('lr-checkbox') as LyraCheckbox).effectiveDisabled).to.be.true;
});

it('excludes checkboxes under named support-slot subtrees while preserving default-slot wrappers', async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox-group name="topics" required>
        <div slot="label"><lr-checkbox value="label" checked>Label helper</lr-checkbox></div>
        <div slot="hint"><lr-checkbox value="hint" checked>Hint helper</lr-checkbox></div>
        <div slot="error"><lr-checkbox value="error" checked>Error helper</lr-checkbox></div>
        <div data-options><lr-checkbox value="option" checked>Option</lr-checkbox></div>
      </lr-checkbox-group>
    </form>
  `)) as HTMLFormElement;
  const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const named = [...group.querySelectorAll('[slot] lr-checkbox')] as LyraCheckbox[];
  const option = group.querySelector('[data-options] lr-checkbox') as LyraCheckbox;
  await group.updateComplete;

  expect(group.value).to.deep.equal(['option']);
  expect(new FormData(form).getAll('topics')).to.deep.equal(['option']);
  expect(group.checkValidity()).to.be.true;

  group.disabled = true;
  expect(option.effectiveDisabled, 'a checkbox wrapped in the default options slot is owned').to.be.true;
  expect(named.every((box) => !box.effectiveDisabled), 'support-slot checkboxes are not group controls').to.be.true;

  group.disabled = false;
  option.checked = false;
  await option.updateComplete;
  await group.updateComplete;
  expect(group.value).to.deep.equal([]);
  expect(new FormData(form).getAll('topics')).to.deep.equal([]);
  expect(group.checkValidity()).to.be.false;
});

it('reconciles controllers, disablement, form state, and event ownership when a wrapper changes slots', async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox-group name="topics" required>
        <div data-wrapper><lr-checkbox value="option" checked>Option</lr-checkbox></div>
      </lr-checkbox-group>
    </form>
  `)) as HTMLFormElement;
  const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const wrapper = group.querySelector('[data-wrapper]') as HTMLElement;
  const option = wrapper.querySelector('lr-checkbox') as LyraCheckbox;
  await group.updateComplete;

  group.disabled = true;
  expect(option.effectiveDisabled).to.be.true;

  wrapper.slot = 'hint';
  await new Promise((resolve) => setTimeout(resolve, 0));
  await Promise.all([group.updateComplete, option.updateComplete]);
  expect(option.effectiveDisabled, 'leaving the options slot releases group disablement').to.be.false;

  group.disabled = false;
  expect(group.value).to.deep.equal([]);
  expect(new FormData(form).getAll('topics')).to.deep.equal([]);
  expect(group.checkValidity()).to.be.false;

  const events: Event[] = [];
  group.addEventListener('input', (event) => events.push(event));
  group.addEventListener('change', (event) => events.push(event));
  group.addEventListener('lr-change', (event) => events.push(event));
  option.click();
  expect(events.map((event) => event.type)).to.deep.equal(['input', 'change', 'lr-change']);
  expect(events.every((event) => event.target === option), 'support-slot child events pass through unchanged').to.be.true;
  expect(group.value, 'a support-slot event is not translated into group state').to.deep.equal([]);

  option.checked = true;
  option.value = 'renamed';
  await option.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await group.updateComplete;
  expect(group.value, 'removed child controllers cannot silently resync the group').to.deep.equal([]);

  wrapper.removeAttribute('slot');
  await new Promise((resolve) => setTimeout(resolve, 0));
  await group.updateComplete;
  expect(group.value).to.deep.equal(['renamed']);
  expect(new FormData(form).getAll('topics')).to.deep.equal(['renamed']);
  expect(group.checkValidity()).to.be.true;

  option.value = 'updated';
  await option.updateComplete;
  await group.updateComplete;
  expect(group.value, 'default-slot wrappers regain programmatic child observation').to.deep.equal(['updated']);
  expect(new FormData(form).getAll('topics')).to.deep.equal(['updated']);
});

it('stops a child checkbox\'s own lr-change from also reaching a listener bound before the group connects (Lit @lr-change= binding order)', async () => {
  // Lit's `@lr-change=${...}` template binding adds the listener to the element while it is
  // still a disconnected DOM fragment -- before connectedCallback ever runs. onChildEvent's
  // stopImmediatePropagation() only protects a listener that runs AFTER it; a bubble-phase
  // internal listener added in connectedCallback runs after any listener a consumer bound
  // pre-connection, since same-node/same-phase listeners fire in registration order. That
  // ordering, not the checkbox or the group itself, is the reported defect: the consumer's
  // handler saw the checkbox's own raw (unstopped) `lr-change` first, then the group's real
  // `{value: string[]}`-shaped one -- two events instead of one, the first checkbox-shaped.
  const group = document.createElement('lr-checkbox-group') as LyraCheckboxGroup;
  const events: CustomEvent[] = [];
  group.addEventListener('lr-change', (event) => events.push(event as CustomEvent));
  const box = document.createElement('lr-checkbox') as LyraCheckbox;
  box.value = 'a';
  group.append(box);

  document.body.append(group);
  try {
    await group.updateComplete;
    box.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.click();
    await group.updateComplete;

    expect(events.length, 'exactly one lr-change reaches an ancestor listener').to.equal(1);
    const event = events[0];
    if (!event) throw new Error('The aggregate change event was not emitted.');
    expect(event.target === group, 'the surviving event targets the group itself').to.be.true;
    expect(event.detail.value).to.deep.equal(['a']);
    expect(event.detail.previousValue).to.deep.equal([]);
    expect(event.detail.option === box).to.equal(true);
  } finally {
    group.remove();
  }
});

it('does not consume or translate events emitted by a nested checkbox group', async () => {
  const outer = (await fixture(html`
    <lr-checkbox-group>
      <lr-checkbox value="outer" checked>Outer</lr-checkbox>
      <lr-checkbox-group>
        <lr-checkbox value="inner">Inner</lr-checkbox>
      </lr-checkbox-group>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  const inner = outer.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const events: Array<{ type: string; target: EventTarget | null }> = [];
  outer.addEventListener('input', (event) => events.push({ type: event.type, target: event.target }));
  outer.addEventListener('change', (event) => events.push({ type: event.type, target: event.target }));
  outer.addEventListener('lr-change', (event) => events.push({ type: event.type, target: event.target }));

  (inner.querySelector('lr-checkbox')!.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();

  expect(outer.value).to.deep.equal(['outer']);
  expect(events.map(({ type }) => type)).to.deep.equal(['input', 'change', 'lr-change']);
  expect(events.every(({ target }) => target === inner)).to.be.true;
});

it('settles its public and form values after child defaults are restored on form reset', async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox-group name="topics" required>
        <lr-checkbox value="a" checked>A</lr-checkbox>
        <lr-checkbox value="b">B</lr-checkbox>
      </lr-checkbox-group>
    </form>
  `)) as HTMLFormElement;
  const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const [a, b] = [...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
  if (!a || !b) throw new Error('Both checkbox fixtures were not rendered.');
  a.checked = false;
  b.checked = true;
  b.shadowRoot!.querySelector('[part~="base"]')!.dispatchEvent(
    new Event('change', { bubbles: true, composed: true }),
  );

  form.reset();
  await a.updateComplete;
  await b.updateComplete;
  await group.updateComplete;

  expect(a.checked).to.be.true;
  expect(b.checked).to.be.false;
  expect(group.value).to.deep.equal(['a']);
  expect(new FormData(form).getAll('topics')).to.deep.equal(['a']);
  expect(group.checkValidity()).to.be.true;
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

// -- Form-association surface and its degraded-DOM fallback ------------------

it('exposes the native validity surface through ElementInternals', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group label="Toppings" required>
      <lr-checkbox value="a">A</lr-checkbox>
      <lr-checkbox value="b">B</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  await el.updateComplete;
  expect(el.willValidate, 'a form-associated control participates in validation').to.be.true;
  expect(el.validity.valueMissing, 'required with nothing checked is missing').to.be.true;
  expect(el.checkValidity()).to.be.false;
  expect(el.reportValidity()).to.be.false;

  (el.querySelector('lr-checkbox') as LyraCheckbox).click();
  await el.updateComplete;
  expect(el.validity.valid).to.be.true;
  expect(el.reportValidity()).to.be.true;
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

it('bars constraint validation while disabled, like a native disabled required control', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group required disabled label="Topics">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  await el.updateComplete;
  expect(el.validity.valueMissing, 'a barred group raises no violation').to.be.false;
  expect(el.checkValidity()).to.be.true;

  el.disabled = false;
  await el.updateComplete;
  expect(el.validity.valueMissing, 'the violation returns once it is enforceable again').to.be.true;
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

it('renders the required marker from the shared themeable rule, not a literal span', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group required label="Topics"><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part~="form-control-label"]') as HTMLElement;
  expect(getComputedStyle(label, '::after').content).to.contain('*');
  expect(
    label.querySelector('span[aria-hidden]') === null, 'no hand-rolled glyph element').to.equal(true);

  el.style.setProperty('--lr-form-control-required-content', "''");
  await el.updateComplete;
  expect(getComputedStyle(label, '::after').content).to.not.contain('*');
});

it('contains long horizontal options in an exact 320px RTL allocation', async () => {
  const long = 'LocalizedUnbrokenCheckboxGroupOption'.repeat(32);
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" style="inline-size:320px;max-inline-size:320px;overflow:auto">
      <lr-checkbox-group
        orientation="horizontal"
        label=${long}
        hint=${long}
        style="max-inline-size:100%"
      >
        <lr-checkbox value="a">${long}</lr-checkbox>
        <lr-checkbox value="b">${long}</lr-checkbox>
      </lr-checkbox-group>
    </div>
  `);
  const group = wrapper.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  const options = group.shadowRoot!.querySelector<HTMLElement>('[part~="options"]')!;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  expect(options.scrollWidth).to.be.at.most(options.clientWidth);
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

/** Records every write that reaches `checked`'s own setter on one child, then restores the
 *  prototype accessor. A veto that lets the child flip and then writes it back does so inside the
 *  same task, so Lit coalesces both writes into one render and neither the property nor the
 *  rendered `aria-checked` can tell "never flipped" from "flipped and snapped back" afterwards.
 *  The write log can. */
function recordCheckedWrites(box: LyraCheckbox): {
  writes: boolean[];
  release: () => void;
} {
  // The accessor lives on a mixin prototype, so walk the chain to the class that defines it.
  let owner = Object.getPrototypeOf(box) as object;
  while (!Object.prototype.hasOwnProperty.call(owner, 'checked')) owner = Object.getPrototypeOf(owner) as object;
  const descriptor = Object.getOwnPropertyDescriptor(owner, 'checked')!;
  const writes: boolean[] = [];
  Object.defineProperty(box, 'checked', {
    configurable: true,
    get: () => descriptor.get!.call(box) as boolean,
    set: (next: boolean) => {
      writes.push(Boolean(next));
      descriptor.set!.call(box, next);
    },
  });
  return {
    writes,
    release: () => {
      delete (box as unknown as Record<string, unknown>)['checked'];
    },
  };
}

describe('lr-checkbox-group-toggle-request', () => {
  it('keeps the last remaining option checked when the host vetoes the emptying toggle, with no flip at all', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group name="topics">
        <lr-checkbox value="a" checked>A</lr-checkbox>
        <lr-checkbox value="b" checked>B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const boxes = Array.from(el.querySelectorAll('lr-checkbox')) as LyraCheckbox[];
    expect(boxes.length, 'the group owns both options').to.equal(2);
    const first = boxes[0]!;
    const second = boxes[1]!;
    const proposals: Array<{
      value: readonly string[];
      previousValue: readonly string[];
      option: string | null;
    }> = [];
    el.addEventListener('lr-checkbox-group-toggle-request', (event) => {
      const detail = (event as CustomEvent<{
        value: readonly string[];
        previousValue: readonly string[];
        option: LyraCheckbox;
      }>).detail;
      proposals.push({
        value: detail.value,
        previousValue: detail.previousValue,
        option: detail.option.getAttribute('value'),
      });
      // The filed scenario: refuse any toggle that would leave the group with nothing checked.
      if (detail.value.length === 0) event.preventDefault();
    });
    const settled: string[] = [];
    for (const name of ['input', 'change', 'lr-change'] as const) {
      el.addEventListener(name, (event) => settled.push(event.type));
    }

    // Unchecking the first of two is allowed and commits.
    (
      first.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
    ).click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['b']);
    expect(settled).to.deep.equal(['input', 'change', 'lr-change']);

    // Unchecking the last one is refused, and the control must never flip.
    const spy = recordCheckedWrites(second);
    const secondBase = second.shadowRoot!.querySelector(
      '[part~="base"]',
    ) as HTMLElement;
    try {
      secondBase.click();
      await el.updateComplete;
      await second.updateComplete;

      expect(proposals).to.deep.equal([
        { value: ['b'], previousValue: ['a', 'b'], option: 'a' },
        { value: [], previousValue: ['b'], option: 'b' },
      ]);
      expect(spy.writes, 'the vetoed option is never written at all').to.deep.equal([]);
      expect(second.checked, 'the vetoed option stays checked').to.be.true;
      expect(secondBase.getAttribute('aria-checked')).to.equal('true');
      expect(el.value).to.deep.equal(['b']);
      expect(settled, 'no second round of group change events').to.deep.equal([
        'input',
        'change',
        'lr-change',
      ]);
    } finally {
      spy.release();
    }
  });

  it('translates the child request into one group-level veto point', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group>
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    const seen: string[] = [];
    for (const name of [
      'lr-checkbox-toggle-request',
      'lr-checkbox-group-toggle-request',
    ] as const) {
      el.addEventListener(name, (event) => seen.push(event.type));
    }

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(seen).to.deep.equal(['lr-checkbox-group-toggle-request']);
    expect(el.value).to.deep.equal(['a']);
  });

  it('fires no group toggle request while the group itself is disabled', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group disabled>
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    let requests = 0;
    el.addEventListener(
      'lr-checkbox-group-toggle-request',
      () => (requests += 1),
    );

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    box.click();
    await el.updateComplete;

    expect(requests).to.equal(0);
    expect(el.value).to.deep.equal([]);
  });

  it('leaves the commit to a listener that resolves the request by assigning value itself', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group>
        <lr-checkbox value="a" checked>A</lr-checkbox>
        <lr-checkbox value="b">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    el.addEventListener('lr-checkbox-group-toggle-request', () => {
      // No preventDefault(): the host answers by assigning the value it wants, which is the value
      // the group already holds. A before/after value compare cannot see this write.
      el.value = ['a'];
    });

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(el.value, "the host's own assignment survives").to.deep.equal(['a']);
    expect(box.checked).to.be.true;
  });

  it('behaves exactly as before when nothing listens for the group request', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group>
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    const order: string[] = [];
    for (const name of ['input', 'change', 'lr-change'] as const) {
      el.addEventListener(name, (event) => order.push(event.type));
    }

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(order).to.deep.equal(['input', 'change', 'lr-change']);
    expect(el.value).to.deep.equal(['a']);
    expect(box.checked).to.be.true;
  });

  it('still translates and can still veto after a disconnect and reconnect', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group>
        <lr-checkbox value="a" checked>A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const parent = el.parentNode as ParentNode & { append: (node: Node) => void };
    el.remove();
    parent.append(el);
    await el.updateComplete;

    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    const seen: string[] = [];
    el.addEventListener('lr-checkbox-toggle-request', (event) => seen.push(event.type));
    el.addEventListener('lr-checkbox-group-toggle-request', (event) => {
      seen.push(event.type);
      event.preventDefault();
    });

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(seen).to.deep.equal(['lr-checkbox-group-toggle-request']);
    expect(box.checked, 'the reconnected group still vetoes the toggle').to.be.true;
    expect(el.value).to.deep.equal(['a']);
  });

  it('is accessible while a vetoed option keeps its checked state', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group label="Topics">
        <lr-checkbox value="a" checked>A</lr-checkbox>
        <lr-checkbox value="b">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    el.addEventListener('lr-checkbox-group-toggle-request', (event) => {
      if ((event as CustomEvent<{ value: readonly string[] }>).detail.value.length === 0) {
        event.preventDefault();
      }
    });
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(box.checked).to.be.true;
    await expect(el).to.be.accessible();
  });
});

it('republishes a child lr-input as the group lr-input carrying the aggregate value', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  const seen: Array<{ type: string; target: EventTarget | null; detail: unknown }> = [];
  for (const name of ['input', 'lr-input', 'change', 'lr-change']) {
    el.addEventListener(name, (event) => seen.push({ type: event.type, target: event.target, detail: (event as CustomEvent).detail }));
  }
  (el.querySelector('lr-checkbox')!.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
  expect(seen.map(({ type }) => type)).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  expect(seen.every(({ target }) => target === el)).to.be.true;
  expect(seen.slice(0, 3).map(({ detail }) => detail)).to.deep.equal([undefined, { value: ['a'] }, undefined]);
  const commit = seen[3]!.detail as LyraCheckboxGroupToggleRequestDetail;
  expect(commit.value).to.deep.equal(['a']);
  expect(commit.previousValue).to.deep.equal([]);
  expect(commit.option === el.querySelector('lr-checkbox')).to.equal(true);
});

it('reconciles a bulk of direct child writes without re-querying the catalog per checkbox', async () => {
  const el = (await fixture(html`<lr-checkbox-group></lr-checkbox-group>`)) as LyraCheckboxGroup;
  const boxes = Array.from({ length: 40 }, (_, index) => {
    const box = document.createElement('lr-checkbox') as LyraCheckbox;
    box.value = String(index);
    return box;
  });
  el.append(...boxes);
  await Promise.all(boxes.map((box) => box.updateComplete));
  await el.updateComplete;

  let queries = 0;
  const nativeQuerySelectorAll = el.querySelectorAll.bind(el);
  (el as unknown as { querySelectorAll: typeof el.querySelectorAll }).querySelectorAll = ((selector: string) => {
    queries++;
    return nativeQuerySelectorAll(selector);
  }) as typeof el.querySelectorAll;

  boxes.forEach((box) => { box.checked = true; });
  await Promise.all(boxes.map((box) => box.updateComplete));

  expect(el.value).to.have.length(boxes.length);
  expect(queries).to.be.lessThan(boxes.length);
});

it('coalesces the render-driven child syncs of one task into one reconciliation', async () => {
  const el = (await fixture(html`<lr-checkbox-group></lr-checkbox-group>`)) as LyraCheckboxGroup;
  const boxes = Array.from({ length: 40 }, (_, index) => {
    const box = document.createElement('lr-checkbox') as LyraCheckbox;
    box.value = String(index);
    return box;
  });
  el.append(...boxes);
  await Promise.all(boxes.map((box) => box.updateComplete));
  await el.updateComplete;
  await new Promise((resolve) => queueMicrotask(() => resolve(null)));

  let syncs = 0;
  const host = el as unknown as { sync(): void };
  const original = host.sync;
  host.sync = function () { syncs++; original.call(this); };
  boxes.forEach((box) => box.requestUpdate());
  await Promise.all(boxes.map((box) => box.updateComplete));
  await new Promise((resolve) => queueMicrotask(() => resolve(null)));
  expect(syncs).to.be.lessThan(3);
});

it('renders the hint and error props alongside slotted hint and error content', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group hint="Plain hint" error-text="Plain error">
      <span slot="hint">Slotted hint</span>
      <span slot="error">Slotted error</span>
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  for (const [part, text] of [['hint', 'Plain hint'], ['error', 'Plain error']] as const) {
    const walker = document.createTreeWalker(el.shadowRoot!.querySelector(`[part~="${part}"]`)!, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node && node.textContent?.trim() !== text) node = walker.nextNode();
    const range = document.createRange();
    range.selectNodeContents(node ?? el);
    expect(node === null, `${part} prop text exists`).to.be.false;
    expect(range.getClientRects().length, `${part} prop text is rendered`).to.be.greaterThan(0);
  }
});

it('exposes invalidity as soon as a toggle leaves a required group empty', async () => {
  const el = (await fixture(html`
    <lr-checkbox-group required><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
  `)) as LyraCheckboxGroup;
  const base = el.querySelector('lr-checkbox')!.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  base.click();
  base.click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('fieldset')!.getAttribute('aria-invalid')).to.equal('true');
  expect(el.hasAttribute('data-invalid')).to.be.true;
});

it('renders the hint prop and slot together', async () => {
  const el = (await fixture(html`<lr-checkbox-group label="L" hint="Prop hint" disabled><span slot="hint">Slot hint</span><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>`)) as LyraCheckboxGroup;
  await el.updateComplete;
  const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
  expect(hint.textContent).to.contain('Prop hint');
  expect(hint.querySelector<HTMLSlotElement>('slot[name="hint"]')).to.not.equal(null);
});

it('keeps toolbar controls outside selection and keeps the hidden group label available', async () => {
  const group = await fixture<LyraCheckboxGroup>(html`
    <lr-checkbox-group>
      <span slot="label">Topics</span>
      <div slot="toolbar"><lr-checkbox value="all" checked>All</lr-checkbox></div>
      <lr-checkbox value="news" checked>News</lr-checkbox>
    </lr-checkbox-group>
  `);
  const root = group.shadowRoot!;
  const label = root.querySelector<HTMLElement>('[part~="form-control-label"]')!;
  const toolbar = root.querySelector<HTMLElement>('[part="toolbar"]')!;
  const owner = root.querySelector('fieldset')!;
  expect(group.labelDisplay).to.equal('visible');
  expect(getComputedStyle(label).position).not.to.equal('absolute');
  expect(toolbar.previousElementSibling?.id).to.equal(label.id);
  expect(toolbar.nextElementSibling?.getAttribute('part')).to.include('form-control-input');
  expect(toolbar.hidden).to.equal(false);
  expect(group.value).to.deep.equal(['news']);
  group.labelDisplay = 'hidden';
  await group.updateComplete;
  expect(label.hidden).to.equal(false);
  expect(getComputedStyle(label).position).to.equal('absolute');
  expect(owner.querySelector('legend')?.id).to.equal(label.id);
  group.setAttribute('aria-label', 'Host name');
  group.accessibleLabel = 'Property name';
  await group.updateComplete;
  expect(owner.getAttribute('aria-label')).to.equal('Host name');
  group.querySelector('[slot="toolbar"]')!.remove();
  await waitUntil(() => toolbar.hidden);
});

it('keeps required validation pristine when focus leaves the toolbar for an option', async () => {
  const group = await fixture<LyraCheckboxGroup>(html`
    <lr-checkbox-group required label="Topics">
      <button type="button" slot="toolbar">Filter</button>
      <lr-checkbox value="news">News</lr-checkbox>
    </lr-checkbox-group>
  `);
  const toolbarButton = group.querySelector('button')!;
  const option = group.querySelector('lr-checkbox')!;
  await focusByKeyboard(toolbarButton);
  await focusByKeyboard(option);
  await group.updateComplete;
  expect(group.matches(':state(user-invalid)')).to.equal(false);
  await focusByKeyboard(toolbarButton);
  await group.updateComplete;
  expect(group.matches(':state(user-invalid)')).to.equal(true);
});

it('submits only enabled checked options while preserving checked values', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="choices">
    <lr-checkbox value="a" checked>A</lr-checkbox>
    <fieldset><lr-checkbox value="b" checked>B</lr-checkbox></fieldset>
  </lr-checkbox-group></form>`);
  const group = form.querySelector('lr-checkbox-group')!;
  const options = group.querySelectorAll('lr-checkbox');
  const second = options[1]!;
  const fieldset = group.querySelector('fieldset')!;
  const submitted = () => new FormData(form).getAll('choices');
  expect(submitted()).to.deep.equal(['a', 'b']);
  second.disabled = true;
  expect(submitted()).to.deep.equal(['a']);
  expect(second.checked).to.equal(true);
  expect(group.value).to.deep.equal(['a', 'b']);
  second.disabled = false;
  expect(submitted()).to.deep.equal(['a', 'b']);
  fieldset.disabled = true;
  expect(submitted()).to.deep.equal(['a']);
  fieldset.disabled = false;
  expect(submitted()).to.deep.equal(['a', 'b']);
});

describe('aggregate state consistency', () => {
  const fieldsetOf = (group: LyraCheckboxGroup): HTMLFieldSetElement =>
    group.shadowRoot!.querySelector('fieldset')!;

  it('stops reporting aria-invalid while disabled with a retained custom error', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group label="Topics">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>`);
    group.setCustomValidity('Rejected');
    group.reportValidity();
    await group.updateComplete;
    expect(fieldsetOf(group).getAttribute('aria-invalid'), 'precondition').to.equal('true');
    group.disabled = true;
    await group.updateComplete;
    expect(fieldsetOf(group).getAttribute('aria-invalid')).to.equal('false');
    expect(group.hasAttribute('data-invalid')).to.equal(false);
  });

  it('freezes the lr-input detail like the other aggregate events', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group label="Topics">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>`);
    const box = group.querySelector<LyraCheckbox>('lr-checkbox')!;
    await box.updateComplete;
    const input = oneEvent(group, 'lr-input');
    box.click();
    const { detail } = await input;
    expect(Object.isFrozen(detail)).to.equal(true);
    expect([...detail.value]).to.deep.equal(['a']);
  });

  it('does not schedule a render for a reconciliation that leaves the selection unchanged', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group label="Topics">
      <lr-checkbox value="a" checked>A</lr-checkbox>
    </lr-checkbox-group>`);
    const box = group.querySelector<LyraCheckbox>('lr-checkbox')!;
    await box.updateComplete;
    await group.updateComplete;
    group.notifyCheckboxStateChange(box);
    expect(group.isUpdatePending).to.equal(false);
    box.checked = false;
    expect(group.isUpdatePending, 'a real change still renders').to.equal(true);
  });

  it('lays a start-placed toolbar out as a full row aligned with the hint', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group
      label="Topics" hint="Pick any" label-placement="start" style="inline-size: 640px">
      <button type="button" slot="toolbar">Filter</button>
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>`);
    await group.updateComplete;
    const style = (part: string): CSSStyleDeclaration =>
      getComputedStyle(group.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!);
    const toolbar = style('toolbar');
    const hint = style('hint');
    expect([toolbar.order, hint.order, toolbar.flexGrow, toolbar.flexBasis]).to.deep.equal(['1', '2', '0', '100%']);
    expect(Number.parseFloat(toolbar.paddingInlineStart) > 0, 'aligned under the field column').to.equal(true);
    expect(toolbar.paddingInlineStart).to.equal(hint.paddingInlineStart);
  });

  it('ignores a child change arriving in the same turn a fieldset disables the group', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
      <lr-checkbox-group label="Topics">
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    </fieldset>`);
    const group = fieldset.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
    const box = group.querySelector<LyraCheckbox>('lr-checkbox')!;
    await Promise.all([group.updateComplete, box.updateComplete]);
    let changes = 0;
    group.addEventListener('lr-change', () => { changes += 1; });
    fieldset.disabled = true;
    // Dispatch synchronously before formDisabledCallback turns effectiveDisabled true.
    box.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(changes).to.equal(0);
  });
});

describe('lr-checkbox-group request listener mutations and reset', () => {
  for (const mutation of ['move-out', 'detach-group', 'disable-option'] as const) {
    it(`does not commit an option toggle when a group request listener performs ${mutation}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <lr-checkbox-group label="Topics"><lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox></lr-checkbox-group>
        <div class="outside"></div>
      </div>`);
      const group = wrapper.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
      const a = group.querySelector<LyraCheckbox>('lr-checkbox')!;
      const events: string[] = [];
      for (const type of ['input', 'change', 'lr-input', 'lr-change']) {
        a.addEventListener(type, () => events.push(`a:${type}`));
        group.addEventListener(type, () => events.push(`group:${type}`));
      }
      group.addEventListener('lr-checkbox-group-toggle-request', () => {
        if (mutation === 'move-out') wrapper.querySelector('.outside')!.append(a);
        else if (mutation === 'detach-group') group.remove();
        else a.disabled = true;
      }, { once: true });
      a.shadowRoot!.querySelector<HTMLElement>('.checkbox-owner')!.click();
      expect(a.checked).to.equal(false);
      expect(events).to.deep.equal([]);
    });
  }

  it('returns an option owned by another form to pristine validity when the group form resets', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <form id="group-reset-form"><lr-checkbox-group label="Topics">
        <lr-checkbox value="a" required form="group-reset-other">A</lr-checkbox>
      </lr-checkbox-group></form>
      <form id="group-reset-other"></form>
    </div>`);
    const form = wrapper.querySelector<HTMLFormElement>('#group-reset-form')!;
    const a = form.querySelector<LyraCheckbox>('lr-checkbox')!;
    const owner = a.shadowRoot!.querySelector<HTMLElement>('.checkbox-owner')!;
    owner.click();
    owner.click();
    await a.updateComplete;
    expect(owner.getAttribute('aria-invalid'), 'precondition').to.equal('true');
    expect(a.matches(':state(user-invalid)'), 'precondition state').to.equal(true);
    form.reset();
    await a.updateComplete;
    expect(a.checked).to.equal(false);
    expect(owner.getAttribute('aria-invalid')).to.equal('false');
    expect(a.matches(':state(user-invalid)')).to.equal(false);
    expect(a.matches(':state(invalid)'), 'still genuinely invalid').to.equal(true);
  });
});

it('treats a null name or custom message as none', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="pets" .value=${['cat']}>
    <lr-checkbox value="cat">Cat</lr-checkbox></lr-checkbox-group></form>`);
  const el = form.querySelector('lr-checkbox-group')!;
  await el.updateComplete;
  expect(new FormData(form).getAll('pets')).to.deep.equal(['cat']);
  el.setCustomValidity('Wrong');
  expect(el.validationMessage).to.equal('Wrong');
  el.setCustomValidity(null as unknown as string);
  expect(el.validationMessage).to.equal('');
  el.name = null as unknown as string;
  await el.updateComplete;
  expect(el.name).to.equal('');
  expect([...new FormData(form).keys()]).to.deep.equal([]);
});
