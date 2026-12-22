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

it('bounds sparse array value assignments without unbounded iteration and normalizes reflected label props', async () => {
  const group = await fixture<LyraCheckboxGroup>(html`
    <lr-checkbox-group label="Topics" label-display="bogus" label-placement="invalid">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>
  `);
  expect(group.labelDisplay).to.equal('visible');
  expect(group.labelPlacement).to.equal('top');

  let probes = 0;
  const sparse = new Proxy(new Array<string>(1e7), {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^(?:0|[1-9]\d*)$/.test(prop)) probes += 1;
      return Reflect.get(target, prop, receiver);
    },
    getOwnPropertyDescriptor(target, prop) {
      if (typeof prop === 'string' && /^(?:0|[1-9]\d*)$/.test(prop)) probes += 1;
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  group.value = sparse;
  await group.updateComplete;
  expect(probes).to.be.at.most(20_000);
  expect(group.value).to.deep.equal([]);
});
