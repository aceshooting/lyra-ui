import type { ApprovalDecision } from '../components/agent-tools/approval-state.js';
import type { LyraConfirmBar } from '../components/agent-tools/confirm-bar/confirm-bar.class.js';
import type { LyraToolApprovalDialog } from '../components/agent-tools/tool-approval-dialog/tool-approval-dialog.class.js';
import type { LyraDateTimeInput } from '../components/forms/date-time-input/date-time-input.class.js';
import type { LyraDateInput } from '../components/forms/date-picker/date-input.class.js';
import type { LyraTimeInput } from '../components/forms/input/time-input.class.js';
import type { LyraInput } from '../components/forms/input/input.class.js';
import type { LyraNativeTimeInput } from '../components/forms/input/native-time-input.class.js';
import type { LyraNumberInput } from '../components/forms/input/number-input.class.js';
import type { LyraRecurrenceInput } from '../components/forms/input/recurrence-input.class.js';
import type { LyraTextarea } from '../components/forms/textarea/textarea.class.js';
import type { LyraRadioGroup } from '../components/forms/radio/radio-group.class.js';
import type { LyraCheckbox } from '../components/forms/checkbox/checkbox.class.js';
import type { LyraButton } from '../components/forms/button/button.class.js';
import type { LyraCombobox } from '../components/forms/combobox/combobox.class.js';
import type { LyraLocalePicker } from '../components/forms/locale-picker/locale-picker.class.js';
import type { LyraSelect } from '../components/forms/select/select.class.js';
import type { LyraSwitch } from '../components/forms/switch/switch.class.js';
import type { LyraModelSelect } from '../components/conversation/model-select/model-select.class.js';
import type { LyraVoicePicker } from '../components/conversation/voice-picker/voice-picker.class.js';
import type { LyraStepper } from '../components/layout/stepper/stepper.class.js';
import type { LyraSwatchPicker } from '../components/forms/swatch-picker/swatch-picker.class.js';
import type { LyraCurrencyPicker } from '../components/forms/currency-picker/currency-picker.class.js';
import type { LyraFileInput } from '../components/media/file-input/file-input.class.js';
import { DEFAULT_CURRENCY_ENTRIES, normalizeCurrencyCatalog } from '../components/forms/currency-picker/currency-catalog.js';
import type { LyraPopover } from '../components/overlays/overlay/popover.class.js';
import type { LyraOption } from '../components/forms/combobox/option.class.js';
import { tag } from '../internal/prefix.js';
import { deepActiveElementIn } from '../internal/active-element.js';

/**
 * A small, typed set of interaction drivers that go through one `lr-*` component's own real
 * activation path -- the same shadow-part lookup and `.click()` the component's own tests use --
 * instead of a downstream suite reverse-engineering internal detail shapes or shadow-part
 * selectors itself. Each driver first awaits the pending render of the component it drives (and of
 * the internal control it clicks), so it also works on a component an application has only just
 * rendered, and awaits `updateComplete` before returning, so assertions written immediately after
 * it see fully-settled DOM/state. Every driver throws a plain `Error` (not a
 * localized, user-facing one) when the requested interaction cannot actually happen -- disabled,
 * read-only, or the target row/step is not currently rendered -- rather than silently doing
 * nothing, which is the exact class of mistake {@link chooseOption}, {@link toggleSwitch},
 * {@link submitConfirmDecision} and {@link activateStep} exist to prevent.
 *
 * Pure DOM operations only (`Element.click()`, an Escape `KeyboardEvent`, shadow-part queries,
 * public properties) -- no
 * `@web/test-runner`/CDP-only helper such as `sendMouse`, so these also run under a downstream
 * suite's own happy-dom/jsdom environment, not only a real browser.
 *
 * Scope: one driver per commonly driven interaction (choosing an option, a swatch or a currency,
 * submitting a confirm-bar decision, toggling a switch, activating a stepper step, opening and
 * closing a popover). Not a general "drive any component" toolkit -- render the real component and
 * interact with it directly for anything else.
 */

/** Awaits a connected element's pending render. A never-connected element would never settle. */
async function settleRender(element: {
  readonly isConnected: boolean;
  readonly updateComplete?: Promise<unknown>;
}): Promise<void> {
  if (element.isConnected && element.updateComplete) await element.updateComplete;
}

/**
 * A `LyraElement` that opens an option listbox in its own shadow root and renders each option as
 * a `[part="option"]` row carrying `data-value`, delegating a click on that row back to its own
 * selection logic -- the exact shape `<lr-combobox>`, `<lr-select>`, `<lr-model-select>`,
 * `<lr-locale-picker>` and `<lr-voice-picker>` all independently implement the same way
 * (`<lr-model-select>` and `<lr-voice-picker>` share the same behavior through the shared `CatalogPickerController`'s
 * `handleListboxClick`).
 */
type LyraOptionListElement =
  | LyraCombobox
  | LyraSelect
  | LyraModelSelect
  | LyraLocalePicker
  | LyraVoicePicker;

/**
 * Opens `owner`'s listbox/popup (if not already open) and clicks the rendered `[part="option"]`
 * row whose `data-value` matches `value` -- the same delegated click each of
 * `<lr-combobox>`/`<lr-select>`/`<lr-model-select>`/`<lr-locale-picker>`/`<lr-voice-picker>`
 * listens for on its own listbox, so this exercises the real component's own selection path
 * (including whatever native `input`/`change`/`lr-change` sequence that component emits) rather
 * than writing `.value` directly.
 *
 * Matches by comparing `dataset['value']` in script rather than interpolating `value` into a CSS
 * attribute selector, so a value containing a quote or other selector-special character is still
 * matched correctly.
 *
 * Only ever sees rows `owner` has already rendered: a `<lr-combobox>`/`<lr-select>` using
 * `source`/`asyncRows` may need its own query to resolve (e.g. by awaiting the same `source`
 * promise a test already awaits) before the option this driver looks for exists in the DOM.
 *
 * @throws {Error} if `owner` is disconnected, disabled, read-only, refuses to open, or no rendered
 *   enabled option currently carries `value`.
 */
export async function chooseOption(
  owner: LyraOptionListElement,
  value: string,
): Promise<void> {
  if (!owner.isConnected) {
    throw new Error('chooseOption(): the control must be mounted and enabled.');
  }
  await settleRender(owner);
  if (!owner.isConnected) {
    throw new Error('chooseOption(): the control must be mounted and enabled.');
  }
  if (owner.effectiveDisabled || owner.matches?.(':disabled')) {
    throw new Error('chooseOption(): the control is disabled and will not open.');
  }
  if ('readonly' in owner && owner.readonly) {
    throw new Error('chooseOption(): the control is read-only and will not change its value.');
  }
  owner.open = true;
  await settleRender(owner);
  if (!owner.open) {
    throw new Error('chooseOption(): the listbox did not open.');
  }
  const rows = owner.renderRoot?.querySelectorAll<HTMLElement>('[part="option"]');
  const row = rows ? Array.from(rows).find((candidate) => candidate.dataset['value'] === value) : undefined;
  if (!row) {
    throw new Error(`chooseOption(): no rendered option has value ${JSON.stringify(value)}.`);
  }
  if (row.getAttribute('aria-disabled') === 'true') {
    throw new Error(`chooseOption(): the option with value ${JSON.stringify(value)} is disabled.`);
  }
  row.click();
  await settleRender(owner);
}

/** A control whose native text editor `typeIntoControl` can replace and commit. */
interface NativeTextEditorHost {
  readonly updateComplete: Promise<unknown>;
  readonly input: HTMLInputElement | HTMLTextAreaElement | null | undefined;
  readonly isConnected: boolean;
  readonly ownerDocument: Document;
  readonly effectiveDisabled: boolean;
  readonly readonly: boolean;
  readonly value: string;
}

/** Resolves to whether the text stands: `false` when a listener refused or replaced the edit. */
async function replaceNativeText(control: NativeTextEditorHost, text: string): Promise<boolean> {
  await settleRender(control);
  const editor = control.input;
  const view = control.ownerDocument.defaultView;
  if (!editor || !view || !control.isConnected || control.effectiveDisabled || control.readonly) {
    throw new Error('typeIntoControl(): the editor must be mounted, enabled and writable.');
  }
  const previous = editor.value;
  if (previous === text) return true;
  const previousValue = control.value;
  const init = { bubbles: true, composed: true, inputType: 'insertReplacementText', data: text };
  const accepted = editor.dispatchEvent(new view.InputEvent('beforeinput', { ...init, cancelable: true }));
  await settleRender(control);
  if (!accepted || !control.isConnected || control.input !== editor || control.effectiveDisabled ||
      control.readonly || editor.value !== previous || control.value !== previousValue) return false;
  editor.value = text;
  if (editor.value === previous) return false;
  const draft = editor.value;
  editor.dispatchEvent(new view.InputEvent('input', init));
  await settleRender(control);
  if (!control.isConnected || control.input !== editor || control.effectiveDisabled ||
      control.readonly || editor.value !== draft) return false;
  editor.dispatchEvent(new view.Event('change', { bubbles: true }));
  await settleRender(control);
  return true;
}

/** Whether two `HH:mm[:ss[.SSS]]` values name the same time; the time editor normalizes precision. */
function isSameTime(a: string, b: string): boolean {
  return a === b || Date.parse(`1970-01-01T${a}`) === Date.parse(`1970-01-01T${b}`);
}

const DATE_TIME_TEXT = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)$/;

async function replaceDateTime(control: LyraDateTimeInput, text: string): Promise<void> {
  const parts = text === '' ? { date: '', time: '' } : DATE_TIME_TEXT.exec(text);
  if (!parts) {
    throw new Error('typeIntoControl(): a date-time value is "" or "YYYY-MM-DDTHH:mm[:ss]".');
  }
  const [date, time] = Array.isArray(parts) ? [parts[1]!, parts[2]!] : ['', ''];
  await settleRender(control);
  const dateField = control.renderRoot?.querySelector<LyraDateInput>('[part="date"]');
  const timeField = control.renderRoot?.querySelector<LyraTimeInput>('[part="time"]');
  const view = control.ownerDocument.defaultView;
  if (!dateField || !timeField || !view || !control.isConnected || control.effectiveDisabled || control.readonly) {
    throw new Error('typeIntoControl(): the editor must be mounted, enabled and writable.');
  }
  const dateStands = await replaceNativeText(dateField, date);
  await settleRender(control);
  await settleRender(timeField);
  const autofill = timeField.renderRoot?.querySelector<HTMLInputElement>('input[data-autofill]');
  if (!autofill || !timeField.isConnected || timeField.effectiveDisabled || timeField.readonly) {
    throw new Error('typeIntoControl(): the editor must be mounted, enabled and writable.');
  }
  // A refused or replaced date ends the edit: the time alone would submit a pair nobody asked for.
  if (!dateStands || dateField.value !== date) return;
  if (timeField.value !== time) {
    // The time editor accepts native entry through its form-autofill input; it commits `input`
    // then `change` exactly as the browser's own time field does. A listener can refuse it on its
    // own: a date that already reads as asked fired no `beforeinput`.
    const [previous, previousTime] = [control.value, timeField.value];
    const init = { bubbles: true, composed: true, inputType: 'insertReplacementText', data: time };
    const accepted = autofill.dispatchEvent(new view.InputEvent('beforeinput', { ...init, cancelable: true }));
    await settleRender(control);
    await settleRender(timeField);
    if (!accepted || !control.isConnected || control.effectiveDisabled || control.readonly || !autofill.isConnected ||
        timeField.effectiveDisabled || timeField.readonly || control.value !== previous || timeField.value !== previousTime) return;
    autofill.value = time;
    const draft = autofill.value;
    autofill.dispatchEvent(new view.InputEvent('input', init));
    await settleRender(control);
    await settleRender(timeField);
    if (!control.isConnected || control.effectiveDisabled || control.readonly || !autofill.isConnected ||
        timeField.effectiveDisabled || timeField.readonly || !isSameTime(timeField.value, draft)) return;
    autofill.dispatchEvent(new view.Event('change', { bubbles: true }));
  }
  await settleRender(control);
}

/**
 * Replaces the native editor's entire value and commits the edit. The control handles its own
 * native input/change events, validation, form value and notifications. A canceled beforeinput
 * or a listener replacing the edit is respected.
 *
 * For `<lr-date-time-input>` pass the whole value, `"YYYY-MM-DDTHH:mm"` (seconds optional), or
 * `""` to clear it: the date and time editors are each edited through their own native entry
 * path, so the combined control emits its own `input`/`lr-input` and `change`/`lr-change`. When a
 * listener refuses or replaces the date, the time is not entered; each part that changes fires its
 * own cancelable `beforeinput`.
 * @throws {Error} if the control is not mounted, enabled and writable, or the date-time text is malformed.
 */
export async function typeIntoControl(
  control: LyraInput | LyraNumberInput | LyraNativeTimeInput | LyraRecurrenceInput | LyraTextarea | LyraDateTimeInput,
  text: string,
): Promise<void> {
  if (control.localName === tag('date-time-input')) return replaceDateTime(control as LyraDateTimeInput, text);
  await replaceNativeText(control as Exclude<typeof control, LyraDateTimeInput>, text);
}

/**
 * Types into the native `<input type="search">` of a host that renders one in its own shadow root
 * (`<lr-command-palette>` and the searchable lists such as `<lr-thread-list>`). Dispatches a
 * cancelable `beforeinput` and then the `input` the host listens for, so the host runs its own
 * filtering, query event and rendering. A canceled `beforeinput` leaves the field untouched, and so
 * does a `beforeinput` listener that disables, replaces, removes or edits it. An unchanged value
 * stays silent. Search fields have no commit step, so no `change` is sent.
 * @throws {Error} if the host is not mounted and enabled, or renders no search field (a closed
 *   command palette, for instance), or the field is disabled or read-only.
 */
export async function typeIntoSearch(
  host: HTMLElement & { readonly updateComplete: Promise<unknown>; readonly renderRoot?: ParentNode; readonly effectiveDisabled?: boolean },
  text: string,
): Promise<void> {
  await settleRender(host);
  const searchField = (): HTMLInputElement | null | undefined => host.renderRoot?.querySelector<HTMLInputElement>('input[type="search"]');
  const field = searchField();
  const view = host.ownerDocument.defaultView;
  if (!field || !view || !host.isConnected || host.effectiveDisabled || field.disabled || field.readOnly) {
    throw new Error('typeIntoSearch(): the host must be mounted and enabled and render a writable search field.');
  }
  const previous = field.value;
  if (previous === text) return;
  const init = { bubbles: true, composed: true, inputType: 'insertReplacementText', data: text };
  const accepted = field.dispatchEvent(new view.InputEvent('beforeinput', { ...init, cancelable: true }));
  await settleRender(host);
  if (!accepted || !host.isConnected || searchField() !== field || host.effectiveDisabled || field.disabled ||
      field.readOnly || field.value !== previous) return;
  field.value = text;
  field.dispatchEvent(new view.InputEvent('input', init));
  await settleRender(host);
}

/**
 * Selects files through the native picker change handler. The component owns validation, form
 * state and event delivery. An empty selection behaves like dismissing the picker.
 * @throws {Error} if the control is not mounted and enabled.
 */
export async function chooseFiles(control: LyraFileInput, files: readonly File[]): Promise<void> {
  const unavailable = 'chooseFiles(): the file input must be mounted and enabled.';
  if (!control.isConnected) throw new Error(unavailable);
  const selection = [...files];
  await settleRender(control);
  const input = control.renderRoot?.querySelector<HTMLInputElement>('input[type="file"]');
  const view = control.ownerDocument.defaultView;
  if (!input || !view || !control.isConnected || control.effectiveDisabled || control.matches(':disabled') || input.disabled) {
    throw new Error(unavailable);
  }
  if (selection.length === 0) return;

  // The change handler consumes an iterable. Temporarily supplying that selection on the native
  // input also works in DOM test environments that cannot construct a DataTransfer or FileList.
  const descriptor = Object.getOwnPropertyDescriptor(input, 'files');
  Object.defineProperty(input, 'files', { configurable: true, value: selection });
  try {
    input.dispatchEvent(new view.Event('change', { bubbles: true }));
  } finally {
    if (descriptor) Object.defineProperty(input, 'files', descriptor);
    else Reflect.deleteProperty(input, 'files');
  }
  await settleRender(control);
}

/** Clicks the first available radio or radio button owned by the group with the requested value. */
export async function chooseRadio(group: LyraRadioGroup, value: string): Promise<void> {
  await settleRender(group);
  if (!group.isConnected || group.effectiveDisabled) {
    throw new Error('chooseRadio(): the group must be mounted and enabled.');
  }
  const choices = group.querySelectorAll(`${tag('radio')},${tag('radio-button')}`);
  const radio = Array.from(choices).filter(element => group.ownsRadio(element, true))
    .find(candidate => candidate.value === value);
  if (!radio) throw new Error(`chooseRadio(): no available radio has value ${JSON.stringify(value)}.`);
  await settleRender(radio);
  radio.click();
  await settleRender(group);
  await settleRender(radio);
}

/** Clicks a checkbox once when its checked value differs. Vetoes and listener writes stand. */
export async function setChecked(checkbox: LyraCheckbox, checked: boolean): Promise<void> {
  await settleRender(checkbox);
  if (checkbox.checked === checked) return;
  if (!checkbox.isConnected || checkbox.effectiveDisabled) {
    throw new Error('setChecked(): the checkbox must be mounted and enabled.');
  }
  checkbox.click();
  await settleRender(checkbox);
}

/**
 * Clicks `owner`'s own internal `[part="approve-button"]` (for `'approved'`) or
 * `[part="deny-button"]` (for `'denied'`) -- the same `<lr-button>` a real reviewer presses --
 * which runs the real component's own decision logic and emits its cancelable
 * `lr-approve-request`/`lr-deny-request`, instead of dispatching a hand-built event at the host.
 *
 * `<lr-confirm-bar>` and `<lr-tool-approval-dialog>` both render this exact pair of parts for the
 * same request-event veto contract (each one's own class doc says so), so this accepts either.
 * The driver first waits for the owner and its action button to render, so an owner the
 * application has only just rendered (a conditionally rendered bar after its parent's update, say)
 * is driven correctly. It then waits for the owner's render, not for host work accepted through
 * `waitUntil()` or `preventDefault()`; a veto can leave the action pending when this promise
 * resolves.
 *
 * @throws {Error} if the requested button is not currently rendered, or is disabled/loading (the
 *   bar/dialog itself is disabled, already decided, or that action is loading/pending the other
 *   one's decision), or if its click does not reach the owner's action.
 */
export async function submitConfirmDecision(
  owner: LyraConfirmBar | LyraToolApprovalDialog,
  decision: ApprovalDecision,
): Promise<void> {
  const part = decision === 'approved' ? 'approve-button' : 'deny-button';
  await settleRender(owner);
  const button = owner.renderRoot?.querySelector<LyraButton>(`[part="${part}"]`);
  if (!button) {
    throw new Error(
      `submitConfirmDecision(): [part="${part}"] is not currently rendered (already decided, ` +
        'or not currently open).',
    );
  }
  if (button.effectiveDisabled || button.loading) {
    throw new Error(
      `submitConfirmDecision(): [part="${part}"] is disabled or loading and will not respond ` +
        'to click().',
    );
  }
  await settleRender(button);
  let reached = false;
  const observe = (): void => { reached = true; };
  button.addEventListener('click', observe, { once: true });
  try {
    button.click();
  } finally {
    button.removeEventListener('click', observe);
  }
  if (!reached) {
    throw new Error(
      `submitConfirmDecision(): the click on [part="${part}"] did not reach the action (the button ` +
        'has not rendered or is not defined).',
    );
  }
  await settleRender(owner);
}

/**
 * Calls `switchEl.click()` -- `<lr-switch>`'s own documented programmatic activation path, which
 * it forwards onto its internal `role="switch"` control -- toggling `checked` through the same
 * `lr-change-request` -> `input`/`lr-input`/`change`/`lr-change` sequence a real pointer
 * click runs, rather than assigning `.checked` directly (which fires none of those events).
 *
 * @throws {Error} if `switchEl` is disconnected or disabled, directly or through an ancestor `<fieldset disabled>`.
 */
export async function toggleSwitch(switchEl: LyraSwitch): Promise<void> {
  await settleRender(switchEl);
  if (!switchEl.isConnected) {
    throw new Error('toggleSwitch(): the switch must be mounted and enabled.');
  }
  if (switchEl.effectiveDisabled || switchEl.matches?.(':disabled')) {
    throw new Error('toggleSwitch(): the switch is disabled and will not respond to click().');
  }
  switchEl.click();
  await settleRender(switchEl);
}

/**
 * Clicks the rendered `[part="step"]` button at the given step's index -- the same element
 * `selectStep()`'s own `@click` binding listens on -- so a non-`disabled` step fires a real
 * `lr-step-select` with that step's `stepId`/index, instead of dispatching a hand-built event at
 * the host.
 *
 * `target` is either a zero-based index into `stepper.steps`, or a `stepId` to look up (the first
 * matching occurrence, disambiguated by index the same way `lr-step-select`'s own detail is).
 *
 * @throws {Error} if `stepper` is read-only, `target` does not resolve to a step, or that step is
 *   `disabled`.
 */
export async function activateStep(
  stepper: LyraStepper,
  target: number | string,
): Promise<void> {
  await settleRender(stepper);
  if (stepper.readonly) {
    throw new Error('activateStep(): the stepper is read-only; its steps are not interactive.');
  }
  const index = typeof target === 'number' ? target : stepper.steps.findIndex((step) => step.stepId === target);
  const step = index >= 0 ? stepper.steps[index] : undefined;
  if (!step) {
    throw new Error(`activateStep(): no step matches ${JSON.stringify(target)}.`);
  }
  if (step.disabled) {
    throw new Error(`activateStep(): step ${JSON.stringify(target)} is disabled.`);
  }
  const button = stepper.renderRoot?.querySelector<HTMLElement & { click(): void }>(
    `[part="step"][data-index="${index}"]`,
  );
  if (!button) {
    throw new Error(`activateStep(): step ${JSON.stringify(target)} is not currently rendered.`);
  }
  button.click();
  await settleRender(stepper);
}

/**
 * Clicks the rendered `[part~="swatch"]` radio whose `data-value` matches `value` -- the same
 * native button a pointer press activates -- so `<lr-swatch-picker>` runs its own selection path:
 * `lr-change` (only when the selection moves) and then `lr-activate`, both dispatched before this
 * resolves. Re-choosing the current value emits only `lr-activate`, exactly as a real click does.
 * With duplicate values the first enabled occurrence is chosen.
 *
 * @throws {Error} if `picker` is disconnected or disabled, no rendered swatch carries `value`, or every swatch
 *   with that value is disabled.
 */
export async function chooseSwatch(picker: LyraSwatchPicker, value: string): Promise<void> {
  if (!picker.isConnected) {
    throw new Error('chooseSwatch(): the swatch picker must be mounted and enabled.');
  }
  if (picker.disabled) {
    throw new Error('chooseSwatch(): the swatch picker is disabled and will not respond to click().');
  }
  await settleRender(picker);
  if (!picker.isConnected) {
    throw new Error('chooseSwatch(): the swatch picker must be mounted and enabled.');
  }
  const swatches = Array.from(picker.renderRoot?.querySelectorAll<HTMLButtonElement>('[part~="swatch"]') ?? [])
    .filter((swatch) => swatch.dataset['value'] === value);
  if (swatches.length === 0) {
    throw new Error(`chooseSwatch(): no rendered swatch has value ${JSON.stringify(value)}.`);
  }
  const swatch = swatches.find((candidate) => !candidate.disabled);
  if (!swatch) {
    throw new Error(`chooseSwatch(): the swatch with value ${JSON.stringify(value)} is disabled.`);
  }
  swatch.click();
  await settleRender(picker);
}

/**
 * Chooses `code` in `<lr-currency-picker>` through the select (or, with `searchable`, the
 * combobox) it composes: the inner control's listbox opens and the real option row is clicked, as
 * {@link chooseOption} does. The picker then commits through its own path, so `input`,
 * `lr-input`, `change` and `lr-change` have all been dispatched on the picker host (once, and only
 * when the value changes) before this resolves. Awaits the picker's `updateComplete` first, which
 * also waits for a `searchable` picker's lazily loaded combobox. Matching is exact against the
 * catalog code (`"EUR"`, not `"eur"`).
 *
 * @throws {Error} if `picker` is disconnected or disabled, `code` is not in its current catalog, or that entry is
 *   disabled.
 */
export async function chooseCurrency(picker: LyraCurrencyPicker, code: string): Promise<void> {
  if (!picker.isConnected) {
    throw new Error('chooseCurrency(): the currency picker must be mounted and enabled.');
  }
  if (picker.effectiveDisabled || picker.matches(':disabled')) {
    throw new Error('chooseCurrency(): the currency picker is disabled and will not open.');
  }
  await settleRender(picker);
  if (!picker.isConnected) {
    throw new Error('chooseCurrency(): the currency picker must be mounted and enabled.');
  }
  if (picker.effectiveDisabled || picker.matches(':disabled')) {
    throw new Error('chooseCurrency(): the currency picker is disabled and will not open.');
  }
  const control = picker.renderRoot?.querySelector<LyraCombobox | LyraSelect>(`${tag('select')},${tag('combobox')}`);
  if (!control) {
    throw new Error('chooseCurrency(): the currency picker has not rendered its control yet.');
  }
  await settleRender(control);
  const catalog = normalizeCurrencyCatalog(picker.currencies) ?? DEFAULT_CURRENCY_ENTRIES;
  const entry = catalog.find((candidate) => candidate.code === code);
  if (!entry) {
    throw new Error(`chooseCurrency(): ${JSON.stringify(code)} is not in the picker's catalog.`);
  }
  if (entry.disabled) {
    throw new Error(`chooseCurrency(): ${JSON.stringify(code)} is disabled in the picker's catalog.`);
  }
  control.open = true;
  await settleRender(control);
  await settleRender(picker);
  await settleRender(control);
  const option = Array.from(control.querySelectorAll<LyraOption>(tag('option'))).find((candidate) => candidate.value === code);
  if (!option) {
    throw new Error(`chooseCurrency(): ${JSON.stringify(code)} is not in the picker's catalog.`);
  }
  if (option.disabled) {
    throw new Error(`chooseCurrency(): ${JSON.stringify(code)} is disabled in the picker's catalog.`);
  }
  await chooseOption(control, code);
  await settleRender(picker);
}

/** Options for {@link openPopover} and {@link closePopover}. */
export interface PopoverDriverOptions {
  /** Bounded wait, in milliseconds, for `lr-after-show`/`lr-after-hide` before rejecting. Default 2000. */
  timeoutMs?: number | undefined;
}

/** Options for {@link closePopover}. */
export interface ClosePopoverOptions extends PopoverDriverOptions {
  /**
   * How to close it. `'escape'` (the default) presses Escape on the focused element, which closes
   * the topmost open overlay; `'trigger'` clicks the interaction trigger again, the click-mode
   * toggle (and the release of a pinned `hover`/`focus` surface).
   */
  via?: 'escape' | 'trigger' | undefined;
}

const POPOVER_SETTLE_TIMEOUT_MS = 2000;

function resolveTimeoutMs(value: number | undefined, caller: string): number {
  const timeoutMs = value ?? POPOVER_SETTLE_TIMEOUT_MS;
  if (typeof timeoutMs !== 'number' || Number.isNaN(timeoutMs) || timeoutMs < 0) {
    throw new RangeError(`${caller}: timeoutMs must be a non-negative finite number or Infinity.`);
  }
  return timeoutMs;
}

/** The popover's interaction owner: its slotted trigger, else its connected same-document `forElement`, else its `for` target in the same root. */
function popoverTrigger(popover: LyraPopover): HTMLElement | undefined {
  const slot = popover.renderRoot?.querySelector<HTMLSlotElement>('slot[name="trigger"]');
  const slotted = slot?.assignedElements({ flatten: true })[0];
  if (slotted) return slotted as HTMLElement;
  const forElement = popover.forElement;
  if (forElement?.isConnected && forElement.ownerDocument === popover.ownerDocument) return forElement;
  if (!popover.for) return undefined;
  const root = popover.getRootNode() as Document | ShadowRoot;
  return (root.getElementById?.(popover.for) as HTMLElement | null) ?? undefined;
}

/**
 * Arms a one-shot wait before the interaction, so a synchronous settle is not missed. The events
 * bubble, so one from an overlay nested in the popover's content is ignored.
 */
function settled(popover: LyraPopover, type: 'lr-after-show' | 'lr-after-hide', timeoutMs: number, caller: string): { promise: Promise<void>; cancel(): void } {
  let cancel = (): void => {};
  const promise = new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onSettled = (event: Event): void => {
      if (event.target !== popover) return;
      cancel();
      resolve();
    };
    cancel = () => {
      if (timer !== undefined) clearTimeout(timer);
      popover.removeEventListener(type, onSettled);
    };
    if (timeoutMs !== Infinity) {
      timer = setTimeout(() => {
        popover.removeEventListener(type, onSettled);
        reject(new Error(`${caller}: ${type} did not fire within ${timeoutMs}ms.`));
      }, timeoutMs);
    }
    popover.addEventListener(type, onSettled);
  });
  return { promise, cancel };
}

/**
 * Opens `<lr-popover>` by clicking its interaction trigger (the slotted `trigger` element, else
 * its connected `forElement`, else its `for` target) -- the pointer path a user takes -- and
 * resolves after the component's own `lr-show` and `lr-after-show`, once the popup has rendered.
 * Resolves immediately when it is already open. A `hover`/`focus` popover opens and pins on that
 * click, as it does for a user.
 *
 * @throws {Error} if the popover is disconnected, disabled, uses `trigger="manual"` or
 *   `trigger="hover-card"` or a `showAt()` virtual anchor (use `show()`), has no trigger, or did
 *   not open (an `lr-show` veto, a disabled trigger, or a peer that refused to close); rejects
 *   with `RangeError` for an invalid `timeoutMs` or `Error` if `lr-after-show` does not follow in
 *   time.
 */
export async function openPopover(popover: LyraPopover, options: PopoverDriverOptions = {}): Promise<void> {
  const timeoutMs = resolveTimeoutMs(options.timeoutMs, 'openPopover()');
  await settleRender(popover);
  if (!popover.isConnected) {
    throw new Error('openPopover(): the popover must be mounted.');
  }
  if (popover.open) return;
  if (popover.disabled) {
    throw new Error('openPopover(): the popover is disabled and will not open.');
  }
  if (/(?:^|\s)manual(?:\s|$)/i.test(popover.trigger)) {
    throw new Error('openPopover(): trigger="manual" ignores interaction; call show() instead.');
  }
  if (/(?:^|\s)hover-card(?:\s|$)/i.test(popover.trigger)) {
    throw new Error('openPopover(): trigger="hover-card" does not open on click; call show() instead.');
  }
  const trigger = popoverTrigger(popover);
  if (!trigger) {
    throw new Error('openPopover(): the popover has no slotted trigger or for target to activate; call show() instead.');
  }
  await settleRender(trigger);
  const after = settled(popover, 'lr-after-show', timeoutMs, 'openPopover()');
  trigger.click();
  if (!popover.open) {
    after.cancel();
    throw new Error('openPopover(): the popover did not open (lr-show was vetoed, the trigger is disabled, or a peer stayed open).');
  }
  await after.promise;
  await settleRender(popover);
}

/**
 * Closes `<lr-popover>` the way a user does -- Escape on the focused element by default, or a
 * second click on its trigger with `{ via: 'trigger' }` -- and resolves after the component's own
 * `lr-hide` and `lr-after-hide`, not those of an overlay nested in its content. Focus returns to the trigger as for a real dismissal. Resolves
 * immediately when it is already closed.
 *
 * @throws {Error} if the popover did not close: an `lr-hide` veto, Escape reaching a newer
 *   overlay above it, or a trigger click that pinned a transient surface instead of closing it;
 *   rejects with `RangeError` for an invalid `timeoutMs` or `Error` if `lr-after-hide` does not
 *   follow in time.
 */
export async function closePopover(popover: LyraPopover, options: ClosePopoverOptions = {}): Promise<void> {
  const timeoutMs = resolveTimeoutMs(options.timeoutMs, 'closePopover()');
  await settleRender(popover);
  if (!popover.open) return;
  if (!popover.isConnected) {
    throw new Error('closePopover(): the popover must be mounted.');
  }
  const trigger = options.via === 'trigger' ? popoverTrigger(popover) : undefined;
  if (options.via === 'trigger') {
    if (!trigger) {
      throw new Error('closePopover(): the popover has no slotted trigger or for target to activate.');
    }
    await settleRender(trigger);
    if (!popover.open) return;
  }
  const doc = popover.ownerDocument;
  const escapeTarget = trigger ? undefined : (deepActiveElementIn(doc) ?? doc?.body ?? doc?.documentElement);
  if (!trigger && !escapeTarget) {
    throw new Error('closePopover(): the popover has no document target to receive Escape.');
  }
  const after = settled(popover, 'lr-after-hide', timeoutMs, 'closePopover()');
  if (trigger) {
    trigger.click();
  } else {
    const KeyEvent = doc.defaultView?.KeyboardEvent ?? KeyboardEvent;
    escapeTarget!.dispatchEvent(
      new KeyEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true, cancelable: true }),
    );
  }
  if (popover.open) {
    after.cancel();
    throw new Error('closePopover(): the popover did not close (lr-hide was vetoed, another overlay owns Escape, or the click pinned it).');
  }
  await after.promise;
  await settleRender(popover);
}
