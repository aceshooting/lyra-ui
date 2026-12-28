/**
 * Implicit form submission on Enter, for a control whose real editing surface is a native
 * `<input>` living inside a shadow root.
 *
 * A native `<input>` submits its form owner when the user presses Enter. The inputs these
 * components render have no form owner at all — they are in a shadow tree, and only the *host*
 * custom element participates in the light-DOM `<form>` — so the platform can never run implicit
 * submission for them. Without this, Enter in a text control inside a `<form>` silently does
 * nothing, which reads as a broken form.
 *
 * The rules below are the platform's, not an approximation of them:
 *
 * - **Modifiers disqualify the keystroke.** `Ctrl`/`Cmd`/`Alt`/`Shift`+Enter is an application
 *   shortcut (send-and-keep-open, insert-newline, open-in-new-tab), never implicit submission.
 * - **An IME composition Enter is not a submit.** Enter commits the highlighted candidate in
 *   Japanese/Chinese/Korean input; submitting the form there throws away the word the user was
 *   typing. `keyCode === 229` is the defense-in-depth fallback for engines that report
 *   `isComposing` inconsistently on the `compositionend`-adjacent keydown.
 * - **A vetoed keydown stays vetoed.** A listener above this one (an autocomplete panel committing
 *   a selection, a consumer's own shortcut) already claimed the keystroke. Bubbling host and
 *   ancestor listeners can also veto before submission runs.
 * - **The submitter is resolved, not skipped.** The form's *default button* is the first submit
 *   control the form owns, in tree order; a submission that ignores it loses `SubmitEvent.submitter`, and
 *   with it the button's own `name`/`value` entry and its `formaction`/`formmethod`/
 *   `formnovalidate` overrides. A native submitter goes through `form.requestSubmit(submitter)`;
 *   an `<lr-button>` is a form-associated custom element rather than a native submit button, so
 *   `requestSubmit()` rejects it with a `TypeError` — it is activated through its own `click()`,
 *   which runs the same submit path a real click would.
 * - **A disabled default button blocks implicit submission.** When the first submit control is
 *   disabled (its own `disabled`, or a `<fieldset disabled>` around it), Enter submits nothing —
 *   it never falls through to a later submit button, and never submits without a submitter.
 * - **A submit-button-less form submits only from a single field.** The platform refuses implicit
 *   submission when a form with no submit button holds more than one field that blocks it.
 *
 * `requestSubmit()` (never `submit()`) is what runs interactive constraint validation, so an
 * invalid field blocks the submission exactly as a real submit button would.
 *
 * **Not wired everywhere on purpose.** Enter carries a different meaning in several controls, and
 * implicit submission must never shadow it:
 * - `<lr-textarea>` and `<lr-code-editor>` — Enter inserts a newline, the whole point of a
 *   multi-line surface.
 * - `<lr-select>` — its trigger is a `role="combobox"` button where Enter opens the listbox (and,
 *   once open, commits the active option), per the ARIA combobox pattern its upstream counterpart
 *   follows.
 * - `<lr-date-picker>` — Enter selects the focused day in the calendar grid.
 * Callers also gate on their own `disabled`/`readonly` state before calling in, so a
 * non-interactive control stays inert.
 */

import {
  formElementsOf,
  getRootNodeOf,
  isConnectedOf,
  localNameOf,
  namespaceOf,
  nodeTypeOf,
  querySelectorAllOf,
  requestFormSubmit,
} from './safe-dom-read.js';

/** Options for {@linkcode submitOnEnter}. */
export interface SubmitOnEnterOptions {
  /**
   * Runs immediately before the form is submitted, and only when a submission actually happens.
   * The hook a control uses to commit whatever it holds in transient, not-yet-published state
   * (typed-but-unparsed text, a pending `change`) so the submitted form value is what the user
   * sees rather than what they last committed.
   */
  beforeSubmit?: () => void;
}

/**
 * Native `<input>` `type`s the HTML Standard calls "fields that block implicit submission" — the
 * single-line text-entry types. A form with no default button submits implicitly only when at most
 * one of them is present.
 */
const BLOCKING_INPUT_TYPES: ReadonlySet<string> = new Set([
  'text',
  'search',
  'url',
  'tel',
  'email',
  'password',
  'date',
  'month',
  'week',
  'time',
  'datetime-local',
  'number',
]);

/** `type` values that mark a custom element as a button rather than a field. */
const BUTTON_TYPES: ReadonlySet<string> = new Set(['button', 'submit', 'reset']);

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const pendingEnterEvents = new WeakSet<KeyboardEvent>();

/** Reads `true` on a custom element that reports `type="submit"` but currently renders as a link. */
export const LINK_MODE = Symbol('lr-link-mode');

type NativeButtonKind = 'button' | 'input';

/**
 * Native controls keep their creator-realm prototype after adoption, so neither the ambient nor
 * the current owner document's constructors can classify them reliably. Their HTML namespace and
 * fixed local names are the realm-neutral platform identity that survives both adoption and an
 * owner document without a browsing context.
 */
function nativeButtonKind(element: Element): NativeButtonKind | undefined {
  if (namespaceOf(element) !== HTML_NAMESPACE) return undefined;
  const name = localNameOf(element);
  if (name === 'button') return 'button';
  if (name === 'input') return 'input';
  return undefined;
}

function customElementType(element: Element): string | undefined {
  const value = (element as { type?: unknown }).type;
  return typeof value === 'string' ? value : undefined;
}

/** Realm-neutral form identity for owners returned by native/FACE association APIs. */
function isHtmlForm(value: unknown): value is HTMLFormElement {
  if (value === null || typeof value !== 'object') return false;
  try {
    const candidate = value as HTMLFormElement;
    if (namespaceOf(candidate) !== HTML_NAMESPACE || localNameOf(candidate) !== 'form') return false;
    formElementsOf(candidate);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the platform form owner before falling back to DOM ancestry. FACE controls can name a
 * non-ancestor owner with `form=`, and native controls expose the same association through their
 * `form` property. Once either owner API exists, its `null` result is authoritative: an explicit
 * but unresolved `form` attribute must not silently reassociate the control with an ancestor.
 */
function resolveFormOwner(host: HTMLElement): HTMLFormElement | null {
  const candidate = host as HTMLElement & {
    getForm?: unknown;
    readonly form?: unknown;
  };

  if (typeof candidate.getForm === 'function') {
    try {
      const owner = candidate.getForm.call(host) as unknown;
      return isHtmlForm(owner) ? owner : null;
    } catch {
      return null;
    }
  }

  if ('form' in candidate) {
    try {
      const owner = candidate.form;
      return isHtmlForm(owner) ? owner : null;
    } catch {
      return null;
    }
  }

  const ancestor = host.closest('form');
  return isHtmlForm(ancestor) ? ancestor : null;
}

/** Whether `element` is inert — its own `disabled`, or an ancestor `<fieldset disabled>`'s cascade
 *  (which only `:disabled` tracks; a `[disabled]` attribute check misses it entirely). */
function isInert(element: Element): boolean {
  if ((element as { disabled?: unknown }).disabled === true) return true;
  try {
    return element.matches(':disabled');
  } catch {
    // A DOM implementation without the `:disabled` pseudo-class: the property check above stands.
    return false;
  }
}

/** @internal Whether `element` is a native submitter accepted by `HTMLFormElement.requestSubmit()`. */
export function isNativeSubmitter(
  element: Element,
): element is HTMLButtonElement | HTMLInputElement {
  const kind = nativeButtonKind(element);
  const type = customElementType(element);
  if (kind === 'button') return type === 'submit';
  if (kind === 'input') return type === 'submit' || type === 'image';
  return false;
}

/** Whether `element` is a submit control — native or a `type="submit"` custom element. */
function isSubmitControl(element: Element): boolean {
  if (isNativeSubmitter(element)) return true;
  return localNameOf(element).includes('-') && customElementType(element) === 'submit' &&
    (element as { [LINK_MODE]?: boolean })[LINK_MODE] !== true;
}

/** Native single-line fields that participate in implicit submission, including adopted inputs. */
function isImplicitSubmissionInput(target: EventTarget | null): target is HTMLInputElement {
  const element = target as Element | null;
  return element !== null && nativeButtonKind(element) === 'input'
    && BLOCKING_INPUT_TYPES.has((element as HTMLInputElement).type);
}

/**
 * Whether `element` counts against the platform's "more than one field blocks implicit submission"
 * rule. Native inputs use the spec's own type list. A custom element counts unless it declares
 * itself a button (`type="button"`/`"submit"`/`"reset"`, the vocabulary `<lr-button>` uses) —
 * deliberately conservative, since a wrongly-*permissive* answer submits a form the platform
 * would have left alone, while a wrongly-restrictive one only leaves Enter doing what it already
 * does today.
 */
function blocksImplicitSubmission(element: Element): boolean {
  if (isImplicitSubmissionInput(element)) return true;
  if (!localNameOf(element).includes('-')) return false;
  const type = customElementType(element);
  return type === undefined || !BUTTON_TYPES.has(type);
}

/**
 * Whether `event` is the platform's implicit-submission keystroke: a bare Enter, un-vetoed, and
 * outside an IME composition. Exported so a control that has its own work to do on that same
 * keystroke (committing typed text before the value is read) can apply one identical gate.
 */
export function isImplicitSubmission(event: KeyboardEvent): boolean {
  if (event.key !== 'Enter') return false;
  if (event.defaultPrevented) return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (event.isComposing || event.keyCode === 229) return false;
  return true;
}

/** The first image button `form` owns, also from outside it. `form.elements` leaves these buttons out. */
function firstImageButton(form: HTMLFormElement): HTMLInputElement | null {
  const root = getRootNodeOf(form);
  const selector = 'input[type="image" i]';
  // A form named `querySelectorAll` hides that method of its document, and a control that of its form.
  const images = nodeTypeOf(root) === 9
    ? Document.prototype.querySelectorAll.call(root, selector)
    : nodeTypeOf(root) === 1 ? querySelectorAllOf(root, selector) : (root as DocumentFragment).querySelectorAll(selector);
  for (const image of Array.from(images)) {
    if ((image as HTMLInputElement).form === form) return image as HTMLInputElement;
  }
  return null;
}

/**
 * The form's default button: the first submit control it owns in tree order, native or custom,
 * whether or not it is disabled. `null` when the form has none.
 * @internal
 */
export function findDefaultButton(form: HTMLFormElement): HTMLElement | null {
  const image = firstImageButton(form);
  for (const element of Array.from(formElementsOf(form))) {
    if (!isSubmitControl(element)) continue;
    const imageFirst = image && image.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING;
    return imageFirst ? image : element as HTMLElement;
  }
  return image;
}

function resolveImplicitSubmitter(form: HTMLFormElement): HTMLElement | null | false {
  if (!isConnectedOf(form)) return false;
  const defaultButton = findDefaultButton(form);
  if (defaultButton) {
    return isInert(defaultButton) ? false : defaultButton;
  }
  return Array.from(formElementsOf(form)).filter(blocksImplicitSubmission).length > 1 ? false : null;
}

/**
 * Runs the HTML Standard's implicit-submission steps for `form`: activates its default button when
 * that button is not disabled, and submits nothing when it is. Only a form with no submit button
 * at all submits from the form itself, and then only while at most one field blocks implicit
 * submission. Returns whether a submission was requested; `beforeSubmit` runs only in that case.
 */
export function submitFormImplicitly(
  form: HTMLFormElement,
  options: SubmitOnEnterOptions = {},
): boolean {
  let submitter = resolveImplicitSubmitter(form);
  if (submitter === false) return false;

  if (options.beforeSubmit) {
    options.beforeSubmit();
    submitter = resolveImplicitSubmitter(form);
    if (submitter === false) return false;
  }

  if (!submitter) {
    requestFormSubmit(form);
  } else if (isNativeSubmitter(submitter)) {
    requestFormSubmit(form, submitter);
  } else {
    // A form-associated custom element is never a legal `requestSubmit()` submitter (the platform
    // throws a TypeError for one); its own `click()` runs the submit path a real click would.
    submitter.click();
  }
  return true;
}

/**
 * Performs the implicit form submission a native `<input>` would perform for this keystroke.
 *
 * Returns `true` when a submission was requested or queued after a dispatched keydown. Bubbling
 * listeners may still veto a queued submission. Does not call
 * `event.preventDefault()`: the keystroke has no default action to cancel here — the internal
 * input has no form owner — and cancelling it would suppress unrelated handlers downstream.
 *
 * @param host The form-associated custom element, i.e. the thing whose FACE `getForm()`/`form`
 *   association owns submission — not the shadow-internal `<input>`, which has no form owner.
 */
export function submitOnEnter(
  host: HTMLElement,
  event: KeyboardEvent,
  options: SubmitOnEnterOptions = {},
): boolean {
  if (!isImplicitSubmission(event)) return false;
  const form = resolveFormOwner(host);
  if (!form) return false;
  if (event.eventPhase === Event.NONE) return submitFormImplicitly(form, options);
  if (pendingEnterEvents.has(event)) return false;
  pendingEnterEvents.add(event);
  const ownerDocument = host.ownerDocument;
  const control = host as HTMLElement & { readonly?: boolean; readOnly?: boolean };
  const decide = (): void => {
    pendingEnterEvents.delete(event);
    if (!isImplicitSubmission(event) || !isConnectedOf(host) || !isConnectedOf(form) ||
        host.ownerDocument !== ownerDocument || resolveFormOwner(host) !== form ||
        isInert(host) || control.readonly === true || control.readOnly === true) return;
    submitFormImplicitly(form, options);
  };
  (ownerDocument.defaultView ?? globalThis).setTimeout(decide, 0);
  return true;
}
