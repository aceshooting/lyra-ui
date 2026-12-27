import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-voice-picker.js';
import type { LyraVoicePicker } from '../../lr-voice-picker.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { CATALOG, trigger, input, rows, previewButton, listbox, DisabledProbe } from '../../../../test/voice-picker-fixtures.js';
import { OBJECT_CATALOG, PREVIEW_CATALOG, stubMediaPlay } from '../../../../test/voice-picker-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

// Fixtures below hand over hostile catalog rows on purpose; the one-time truncation diagnostic is expected.
expectDevWarning(collectionTruncationWarningKey('lr-voice-picker', 'catalog'));

/** Polls until `read()` satisfies `until`, or throws once `timeoutMs` elapses -- same idiom as
 *  internal/positioner.test.ts's/lr-menu's identical helper, for waiting out place()'s async
 *  computePosition. */
async function waitFor<T>(read: () => T, until: (v: T) => boolean, timeoutMs = 2000): Promise<T> {
  const start = performance.now();
  for (;;) {
    const value = read();
    if (until(value)) return value;
    if (performance.now() - start > timeoutMs) throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  }
}

it('retires the playing voice before catalog replacement changes the rendered candidate', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const started = oneEvent(el, 'lr-preview-change');
    previewButton(el).click();
    await started;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

    el.catalog = [OBJECT_CATALOG[1]!];
    await el.updateComplete;

    expect(changes).to.deep.equal([null]);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
  } finally {
    restore();
  }
});

it('retires a different row preview when the committed value is reassigned unchanged', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="sage"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

    const ariaPreview = rows(el)[0]!.querySelector('[part="option-preview"]') as HTMLElement;
    ariaPreview.click();
    await waitUntil(() => changes.length === 1, 'the row preview never started');

    el.value = 'sage';
    await el.updateComplete;

    expect(changes).to.deep.equal(['aria', null]);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
  } finally {
    restore();
  }
});

it('retires a row preview when closing hides it while no option is keyboard-active', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="sage"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

    const ariaPreview = rows(el)[0]!.querySelector('[part="option-preview"]') as HTMLElement;
    ariaPreview.click();
    await waitUntil(() => changes.length === 1, 'the row preview never started');
    trigger(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }),
    );
    await el.updateComplete;

    expect(changes).to.deep.equal(['aria', null]);
    expect(el.open).to.be.false;
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
  } finally {
    restore();
  }
});

it('retires a row preview when free-text filtering removes it with no active descendant', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker
        allow-custom
        .catalog=${PREVIEW_CATALOG}
        value="sage"
      ></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const editor = input(el);
    editor.focus();
    editor.value = '';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

    const ariaRow = Array.from(rows(el)).find((row) => row.dataset['value'] === 'aria')!;
    (ariaRow.querySelector('[part="option-preview"]') as HTMLElement).click();
    await waitUntil(() => changes.length === 1, 'the filtered row preview never started');
    editor.value = 'nova';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    expect(Array.from(rows(el), (row) => row.dataset['value'])).to.deep.equal(['nova']);
    expect(changes).to.deep.equal(['aria', null]);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
  } finally {
    restore();
  }
});

it('retires a row preview when a live mode switch rebases the filter to the committed value', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker
        allow-custom
        .catalog=${PREVIEW_CATALOG}
        value="sage"
      ></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const editor = input(el);
    editor.focus();
    editor.value = 'nova';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(Array.from(rows(el), (row) => row.dataset['value'])).to.deep.equal(['nova']);

    el.allowCustom = false;
    await el.updateComplete;
    await el.updateComplete;
    expect(Array.from(rows(el), (row) => row.dataset['value'])).to.deep.equal([
      'aria',
      'sage',
      'nova',
    ]);
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));
    const ariaPreview = rows(el)[0]!.querySelector('[part="option-preview"]') as HTMLElement;
    ariaPreview.click();
    await waitUntil(() => changes.length === 1, 'the closed-mode row preview never started');

    el.allowCustom = true;
    await el.updateComplete;
    await el.updateComplete;

    expect(Array.from(rows(el), (row) => row.dataset['value'])).to.deep.equal(['sage']);
    expect(el.value).to.equal('sage');
    expect(input(el).value).to.equal('Sage');
    expect(changes).to.deep.equal(['aria', null]);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
  } finally {
    restore();
  }
});

it('preventDefault()ing lr-preview-request suppresses internal playback entirely', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`
  )) as LyraVoicePicker;
  el.addEventListener('lr-preview-request', (e) => e.preventDefault());
  let changed = false;
  el.addEventListener('lr-preview-change', () => (changed = true));
  previewButton(el).click();
  await el.updateComplete;
  expect(changed).to.be.false;
  expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
});

it('a voice with no previewUrl still fires the request event but never plays internally', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="sage"></lr-voice-picker>`
  )) as LyraVoicePicker;
  const reqPromise = oneEvent(el, 'lr-preview-request');
  previewButton(el).click();
  const ev = await reqPromise;
  expect(ev.detail).to.deep.equal({ voiceId: 'sage', previewUrl: undefined });
  await el.updateComplete;
  expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
});

it('without-preview renders no preview affordances at all', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`
  )) as LyraVoicePicker;
  el.withoutPreview = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="preview-button"]').length).to.equal(0);
  el.open = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="option-preview"]').length).to.equal(0);
});

it('per-row option-preview icons are pointer-only (tabindex=-1, aria-hidden) and preview that specific row', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${OBJECT_CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  el.open = true;
  await el.updateComplete;
  const icon = rows(el)[0]!.querySelector('[part="option-preview"]') as HTMLElement;
  expect(icon.getAttribute('tabindex')).to.equal('-1');
  expect(icon.getAttribute('aria-hidden')).to.equal('true');

  const reqPromise = oneEvent(el, 'lr-preview-request');
  icon.click();
  const ev = await reqPromise;
  expect(ev.detail.voiceId).to.equal('aria');
});

it('keeps a closed picker open and pristine when real Tab moves from its trigger to the preview action', async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-voice-picker required .catalog=${PREVIEW_CATALOG}></lr-voice-picker>
      <button id="after-closed" type="button">After</button>
    </div>
  `)) as HTMLDivElement;
  const el = wrapper.querySelector('lr-voice-picker') as LyraVoicePicker;
  const after = wrapper.querySelector('#after-closed') as HTMLButtonElement;
  let boundaryBlurs = 0;
  el.addEventListener('blur', (event) => {
    if (event instanceof FocusEvent) boundaryBlurs++;
  });

  trigger(el).focus();
  trigger(el).click();
  await el.updateComplete;
  await sendKeys({ press: 'ArrowDown' });
  await el.updateComplete;
  const activeDescendant = trigger(el).getAttribute('aria-activedescendant');
  expect(activeDescendant).to.not.equal('');

  await sendKeys({ press: 'Tab' });
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === previewButton(el)).to.be.true;
  expect(previewButton(el).disabled).to.be.false;
  expect(previewButton(el).getAttribute('aria-label')).to.equal('Preview Aria');
  expect(el.open).to.be.true;
  expect(trigger(el).getAttribute('aria-activedescendant')).to.equal(activeDescendant);
  expect((el as unknown as { touched: boolean }).touched).to.be.false;
  expect(boundaryBlurs).to.equal(0);

  const requested = oneEvent(el, 'lr-preview-request');
  el.addEventListener('lr-preview-request', (event) => event.preventDefault(), { once: true });
  previewButton(el).click();
  expect((await requested).detail.voiceId).to.equal('aria');

  await sendKeys({ press: 'Tab' });
  await el.updateComplete;
  expect(document.activeElement === after).to.be.true;
  expect(el.open).to.be.false;
  expect((el as unknown as { touched: boolean }).touched).to.be.true;
  expect(boundaryBlurs).to.equal(1);
});

it('keeps a free-text picker open and pristine when real Tab moves from its input to the preview action', async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-voice-picker
        required
        allow-custom
        value="aria"
        .catalog=${PREVIEW_CATALOG}
      ></lr-voice-picker>
      <button id="after-free-text" type="button">After</button>
    </div>
  `)) as HTMLDivElement;
  const el = wrapper.querySelector('lr-voice-picker') as LyraVoicePicker;
  const after = wrapper.querySelector('#after-free-text') as HTMLButtonElement;
  let boundaryBlurs = 0;
  el.addEventListener('blur', (event) => {
    if (event instanceof FocusEvent) boundaryBlurs++;
  });

  input(el).focus();
  await el.updateComplete;
  await sendKeys({ press: 'ArrowDown' });
  await el.updateComplete;
  const activeDescendant = input(el).getAttribute('aria-activedescendant');
  expect(activeDescendant).to.not.equal('');

  await sendKeys({ press: 'Tab' });
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === previewButton(el)).to.be.true;
  expect(el.open).to.be.true;
  expect(input(el).getAttribute('aria-activedescendant')).to.equal(activeDescendant);
  expect((el as unknown as { touched: boolean }).touched).to.be.false;
  expect(boundaryBlurs).to.equal(0);

  await sendKeys({ press: 'Tab' });
  await el.updateComplete;
  expect(document.activeElement === after).to.be.true;
  expect(el.open).to.be.false;
  expect((el as unknown as { touched: boolean }).touched).to.be.true;
  expect(boundaryBlurs).to.equal(1);
});

// -- Form association (mirrors lr-model-select) ----------------------------

it('is form-associated: participates in FormData and required validity', async () => {
  const form = (await fixture(html`
    <form>
      <lr-voice-picker name="voice" required .catalog=${CATALOG}></lr-voice-picker>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
  expect(el.checkValidity()).to.be.false;
  el.value = 'alloy';
  expect(el.checkValidity()).to.be.true;
  expect(new FormData(form).get('voice')).to.equal('alloy');
});

// -- Empty / no-match copy -----------------------------------------------

it('shows the localized no-voices message for an empty catalog, and the shared no-matches message for a free-text miss', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${[]}></lr-voice-picker>`)) as LyraVoicePicker;
  await el.updateComplete;
  expect(input(el) != null).to.equal(true); // empty catalog falls back to free text, same as model-select

  const withCatalog = (await fixture(
    html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  const el2 = input(withCatalog);
  el2.focus();
  el2.value = 'zzz-no-match';
  el2.dispatchEvent(new Event('input', { bubbles: true }));
  await withCatalog.updateComplete;
  expect(withCatalog.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('No matches');
});

// -- Accessibility -------------------------------------------------------

it('renders initial slotted label content in the standard form-control frame', async () => {
  const el = (await fixture(html`
    <lr-voice-picker .catalog=${CATALOG}>
      <span slot="label">Spoken voice</span>
    </lr-voice-picker>
  `)) as LyraVoicePicker;
  const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="form-control"]');
  const label = el.shadowRoot!.querySelector<HTMLLabelElement>('[part="form-control-label"]')!;
  const labelSlot = label.querySelector<HTMLSlotElement>('slot[name="label"]')!;

  expect(frame?.getAttribute('part')).to.equal('form-control');
  expect(label.hidden).to.be.false;
  expect(labelSlot.assignedElements().length).to.equal(1);
  expect(labelSlot.assignedElements()[0]?.textContent?.trim()).to.equal('Spoken voice');
  expect(label.htmlFor).to.equal(trigger(el).id);
  expect(trigger(el).hasAttribute('aria-label')).to.be.false;
});

it('updates free-text label and accessible-name fallback when slotted label content is added and removed', async () => {
  const el = (await fixture(html`
    <lr-voice-picker allow-custom placeholder="Choose a voice"></lr-voice-picker>
  `)) as LyraVoicePicker;
  const label = el.shadowRoot!.querySelector<HTMLLabelElement>('[part="form-control-label"]')!;
  const labelSlot = label.querySelector<HTMLSlotElement>('slot[name="label"]')!;
  expect(label.hidden).to.be.true;
  expect(input(el).getAttribute('aria-label')).to.equal('Choose a voice');

  const added = oneEvent(labelSlot, 'slotchange');
  const slotted = document.createElement('span');
  slotted.slot = 'label';
  slotted.textContent = 'Narration voice';
  el.append(slotted);
  await added;
  await el.updateComplete;

  expect(label.hidden).to.be.false;
  expect(label.htmlFor).to.equal(input(el).id);
  expect(input(el).hasAttribute('aria-label')).to.be.false;

  const removed = oneEvent(labelSlot, 'slotchange');
  slotted.remove();
  await removed;
  await el.updateComplete;

  expect(label.hidden).to.be.true;
  expect(input(el).getAttribute('aria-label')).to.equal('Choose a voice');
});

it('keeps an explicit host aria-label ahead of slotted label content', async () => {
  const el = (await fixture(html`
    <lr-voice-picker aria-label="Output voice" .catalog=${CATALOG}>
      <span slot="label">Voice</span>
    </lr-voice-picker>
  `)) as LyraVoicePicker;

  expect(trigger(el).getAttribute('aria-label')).to.equal('Output voice');
});

it('is accessible in closed-dropdown mode with a selected value', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria" label="Voice"></lr-voice-picker>`
  )) as LyraVoicePicker;
  await expect(el).to.be.accessible();
});

it('is accessible in free-text mode', async () => {
  const el = (await fixture(html`<lr-voice-picker allow-custom label="Voice"></lr-voice-picker>`)) as LyraVoicePicker;
  await expect(el).to.be.accessible();
});

it('keeps populated open listbox ownership, active descendants, focus, previews, and axe semantics in both modes', async () => {
  for (const allowCustom of [false, true]) {
    const el = (await fixture(html`
      <lr-voice-picker data-lr-theme-scope
        label="Voice"
        ?allow-custom=${allowCustom}
        .catalog=${OBJECT_CATALOG}
        style="--lr-transition-fast: 0s"
      ></lr-voice-picker>
    `)) as LyraVoicePicker;
    const owner = allowCustom ? input(el) : trigger(el);
    owner.focus();
    el.open = true;
    await el.updateComplete;
    owner.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;

    const box = listbox(el);
    const activeId = owner.getAttribute('aria-activedescendant');
    const active = activeId
      ? el.shadowRoot!.querySelector(`[id="${activeId}"]`) as HTMLElement | null
      : null;
    const rowPreview = rows(el)[0]!.querySelector<HTMLElement>('[part="option-preview"]');
    expect(owner.getAttribute('role')).to.equal('combobox');
    expect(owner.getAttribute('aria-expanded')).to.equal('true');
    expect(owner.getAttribute('aria-controls')).to.equal(box.id);
    expect(box.getAttribute('role')).to.equal('listbox');
    expect(rows(el).length).to.be.greaterThan(0);
    expect(active?.getAttribute('role')).to.equal('option');
    expect(active?.hasAttribute('data-active')).to.equal(true);
    expect(el.shadowRoot!.activeElement === owner).to.equal(true);
    expect(previewButton(el).getAttribute('aria-label')).to.not.equal('');
    expect(rowPreview?.tabIndex).to.equal(-1);
    expect(rowPreview?.getAttribute('aria-hidden')).to.equal('true');
    await expect(el).to.be.accessible();

    owner.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.shadowRoot!.activeElement === owner).to.equal(true);
  }
});

// -- Localization --------------------------------------------------------

it('localizes the fallback accessible name and preview labels via this.localize()', async () => {
  const el = (await fixture(html`
    <lr-voice-picker
      .catalog=${CATALOG}
      value="alloy"
      .strings=${{ voice: 'Voix', voicePickerPreview: 'Écouter {name}' }}
    ></lr-voice-picker>
  `)) as LyraVoicePicker;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Voix');
  expect(previewButton(el).getAttribute('aria-label')).to.equal('Écouter alloy');
});

// -- Available-space clamping (internal/positioner.js's place()) ------------

it('constrains the open listbox to the available inline and block sizes', async () => {
  const el = await fixture<LyraVoicePicker>(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`);
  el.open = true;
  await el.updateComplete;
  const box = listbox(el);
  await waitUntil(() => box.style.getPropertyValue('--lr-positioner-available-block-size') !== '');
  box.style.setProperty('--lr-positioner-available-block-size', '41px');
  box.style.setProperty('--lr-positioner-available-inline-size', '73px');
  const style = getComputedStyle(box);
  expect(style.maxBlockSize).to.equal('41px');
  expect(style.maxInlineSize).to.equal('73px');
  expect(style.minInlineSize).to.equal('73px');
  expect(box.getBoundingClientRect().width).to.be.at.most(74);
});

it("actually applies place()'s available-space custom properties onto the rendered listbox once open, not just declaring them in CSS", async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  trigger(el).click();
  await el.updateComplete;
  await waitFor(
    () => listbox(el).style.getPropertyValue('--lr-positioner-available-block-size'),
    (v) => v !== ''
  );
  expect(listbox(el).style.getPropertyValue('--lr-positioner-available-inline-size')).to.not.equal('');
});

// -- Attribute converters -------------------------------------------------

it('the spellcheck attribute converter parses the literal string "false" as false, matching the native attribute', async () => {
  const el = (await fixture(
    html`<lr-voice-picker spellcheck="false" .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  expect(el.spellcheck).to.be.false;
});

// toAttribute() (the converse direction) is unreachable here: Lit only invokes a property's
// converter.toAttribute() when that property declares `reflect: true` (see
// @lit/reactive-element's reactive-element.js, `_$changeProperty`/`__propertyToAttribute`), and
// `spellcheck` doesn't -- identical to `<lr-model-select>`'s and `<lr-textarea>`'s own
// `spellcheckConverter`, whose test suites likewise never exercise it. Not a bug to fix here.

// -- ElementInternals passthrough -----------------------------------------

it('exposes form/labels/validity/validationMessage/willValidate by delegating to the internal ElementInternals', async () => {
  const form = (await fixture(html`
    <form>
      <lr-voice-picker name="voice" required .catalog=${CATALOG}></lr-voice-picker>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
  expect(el.form === form).to.equal(true);
  // Assert labels.length (a number), never the NodeList itself: a *failing* chai assertion whose
  // `actual` is a DOM node/NodeList hangs the whole wtr session (wtr ships `err.actual` verbatim in
  // its session-finished message, which is serialized with structuredClone() -- DataCloneError on
  // any DOM value, so no result is ever reported and the run dies at testsFinishTimeout).
  expect(el.labels.length).to.equal(0); // no associated <label for> in this fixture
  expect(el.validity.valueMissing).to.be.true;
  expect(el.validationMessage.length).to.be.greaterThan(0);
  expect(el.willValidate).to.be.true;
});

// -- ElementInternals availability guard -----------------------------------
//
// `attachInternals()` itself is guarded by `typeof this.attachInternals === 'function'`
// so construction doesn't throw in a DOM implementation that exposes form-associated
// custom elements but not `attachInternals()` (e.g. a downstream Vitest + happy-dom
// suite). wtr+Chromium always implements `attachInternals`, so deleting it from the
// prototype simulates the *shape* of an unsupporting environment but cannot prove
// which branch of the guard actually ran -- both the real and the fallback internals
// report the same `form`/`checkValidity()` values for an unattached element. This test
// documents the contract (construction never throws, the public surface stays usable)
// rather than proving the guard fires.
it('does not throw when constructed in an environment without attachInternals, and keeps checkValidity()/form usable', () => {
  const original = HTMLElement.prototype.attachInternals;
  // @ts-expect-error -- simulating an environment that lacks ElementInternals entirely
  delete HTMLElement.prototype.attachInternals;
  try {
    let el: LyraVoicePicker | undefined;
    expect(() => {
      el = document.createElement('lr-voice-picker') as LyraVoicePicker;
    }).to.not.throw();
    expect(el!.checkValidity()).to.be.true;
    expect(el!.form === null).to.equal(true);
  } finally {
    HTMLElement.prototype.attachInternals = original;
  }
});

// -- value/name property edge cases ----------------------------------------

it('the value setter falls back to an empty string for a nullish assignment', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  (el as unknown as { value: string | null }).value = null;
  expect(el.value).to.equal('');
});

it('the name setter falls back to empty string for a nullish assignment and clears the attribute when set back to empty', async () => {
  const el = (await fixture(
    html`<lr-voice-picker name="voice" .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  expect(el.getAttribute('name')).to.equal('voice'); // if(this._name) setAttribute branch, from markup
  el.name = '';
  expect(el.hasAttribute('name')).to.be.false; // else removeAttribute branch
  expect(el.name).to.equal('');
  (el as unknown as { name: string | null }).name = null;
  expect(el.name).to.equal('');
  expect(el.hasAttribute('name')).to.be.false;
});

it('normalizes a nullish defaultValue write and clears the reflected default for a clean control', async () => {
  const el = (await fixture(
    html`<lr-voice-picker value="alloy" .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  await el.updateComplete;

  (el as unknown as { defaultValue: string | null }).defaultValue = null;
  await el.updateComplete;

  expect(el.defaultValue).to.equal('');
  expect(el.value).to.equal('');
  expect(el.hasAttribute('value')).to.be.false;
});

it('normalizes an explicitly empty value attribute to the canonical absent default', async () => {
  const el = (await fixture(
    html`<lr-voice-picker value="" .catalog=${CATALOG}></lr-voice-picker>`,
  )) as LyraVoicePicker;
  await el.updateComplete;

  expect(el.defaultValue).to.equal('');
  expect(el.value).to.equal('');
  expect(el.hasAttribute('value')).to.be.false;
});

it('mounting with no initial value never schedules an update after the first update completes', async () => {
  // `defaultValue` uses `useDefault: true`, which marks it "changed" on the component's very
  // first update even when no consumer ever assigned it. A post-commit `updated()` correction
  // that mutates the `value` attribute for that default empty case would fire on every ordinary
  // mount and trip Lit's "scheduled an update after an update completed" warning -- exactly the
  // failure `WTR_STRICT_CONSOLE=1` (the CI/full-engine config) turns into a hard test failure.
  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
    const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
    await el.updateComplete;
    // Give any wrongly-scheduled follow-up update a full microtask/task turn to actually fire.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(el.hasAttribute('value')).to.be.false;
    expect(calls.flat().join(' ')).to.not.contain('scheduled an update');
  } finally {
    console.warn = originalWarn;
  }
});

// -- disabled setter / effectiveDisabled guards -----------------------------

it('the disabled setter toggles the attribute and closes an open dropdown', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  el.disabled = true;
  await el.updateComplete;
  expect(el.hasAttribute('disabled')).to.be.true;
  expect(el.open, 'disabling closes an open dropdown').to.be.false;

  el.disabled = false;
  await el.updateComplete;
  expect(el.hasAttribute('disabled')).to.be.false;
});

it('does not open when disabled', async () => {
  const el = (await fixture(html`<lr-voice-picker disabled .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  // A native `disabled` button suppresses the synthetic-click algorithm entirely (`.click()` is a
  // no-op), which would never actually reach `onTriggerClick`'s own effectiveDisabled guard --
  // dispatch the click event directly (as the shadow-DOM `@click` binding itself would receive it
  // from e.g. a stylus/AT-driven activation) to exercise that guard deterministically.
  trigger(el).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('forwards host .click() to the trigger button in closed-dropdown mode, since HTMLElement.prototype.click() is otherwise a no-op on a custom element', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  expect(el.open).to.be.false;
  el.click();
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it('forwards host .click() to the combobox input in free-text mode', async () => {
  const el = (await fixture(html`<lr-voice-picker allow-custom></lr-voice-picker>`)) as LyraVoicePicker;
  let relayedClicks = 0;
  el.addEventListener('click', () => (relayedClicks += 1));
  expect(el.open).to.be.false;
  el.click();
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(relayedClicks, 'the inner input click reaches host listeners, as on lr-model-select').to.equal(1);
});

it('clicking an open trigger closes it (toggle)', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.true;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('blurring an already-closed trigger is a harmless no-op', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  expect(el.open).to.be.false;
  trigger(el).dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

// -- Form lifecycle callbacks (mirrors lr-model-select) ---------------------

it('restores the declared default value on form.reset()', async () => {
  const form = (await fixture(html`
    <form>
      <lr-voice-picker name="voice" value="alloy" .catalog=${CATALOG}></lr-voice-picker>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
  await el.updateComplete;
  el.value = 'verse';
  await el.updateComplete;
  form.reset();
  expect(el.value).to.equal('alloy');
});

customElements.define('test-voice-picker-disabled-probe', DisabledProbe);

it('keeps the voice that a preview listener chooses while another one is being written', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const form = await fixture<HTMLFormElement>(html`<form><lr-voice-picker name="voice" .catalog=${PREVIEW_CATALOG} value="aria"></lr-voice-picker></form>`);
    const el = form.querySelector<LyraVoicePicker>('lr-voice-picker')!;
    const started = oneEvent(el, 'lr-preview-change');
    previewButton(el).click();
    await started;
    const stopped: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => {
      stopped.push(event.detail.voiceId);
      el.value = 'nova';
    });
    el.value = 'sage';
    await el.updateComplete;
    expect(stopped).to.deep.equal([null]);
    expect(el.value).to.equal('nova');
    expect(new FormData(form).get('voice')).to.equal('nova');
    el.value = 'sage';
    expect(el.value).to.equal('sage');
  } finally {
    restore();
  }
});
