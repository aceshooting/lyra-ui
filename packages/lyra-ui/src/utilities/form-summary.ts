/**
 * Form error summary utilities: side-effect-free collection of invalid form controls in DOM order,
 * accessible scroll-and-focus navigation, and a lightweight controller that observes `invalid` and
 * `lr-invalid` events on a `<form>` and clears entries live on `input`, `change`, and `reset`.
 *
 * Importing this module has no side effects. All DOM reads on caller-supplied `<form>` elements
 * go through prototype getters/methods so named controls (`<input name="elements">`,
 * `<input name="addEventListener">`) cannot shadow platform behaviour and cross-realm forms
 * (such as those inside an `<iframe>`) work cleanly.
 */

import { deepActiveElementIn } from '../internal/active-element.js';
import { composedContains } from '../internal/composed-tree.js';
import { isHtmlElement } from '../internal/dom-guards.js';
import { firstFormControlFocusTarget } from '../internal/form-control-focus-target.js';
import { finiteCount } from '../internal/numbers.js';
import {
  attributeOf,
  firstChildOf,
  hasAttributeOf,
  localNameOf,
  nextSiblingOf,
  nodeTypeOf,
  textContentOf,
} from '../internal/safe-dom-read.js';

/** Default ceiling on form controls inspected during one collection pass. */
export const DEFAULT_FORM_SUMMARY_MAX_CONTROLS = 10_000;

const MAX_ARIA_LABELLEDBY_IDS = 16;
const MAX_LABEL_WALK_NODES = 1_024;
const MAX_LABEL_WALK_DEPTH = 64;
const DOCUMENT_POSITION_PRECEDING = 2;
const DOCUMENT_POSITION_FOLLOWING = 4;
const NON_CONTENT_LABEL_TAGS = new Set(['script', 'style', 'template', 'noscript']);

/** One invalid control captured from a `<form>`. */
export interface FormErrorSummaryEntry {
  /** The invalid form control element (native control or form-associated custom element). */
  readonly element: HTMLElement;
  /** The control's submission `name`, or `''` when unnamed. */
  readonly name: string;
  /** Resolved human-readable label for the control, or `''` when unlabeled. */
  readonly label: string;
  /** The control's current validation message. */
  readonly message: string;
}

/** Options for {@link collectFormErrors}. */
export interface CollectFormErrorsOptions {
  /** Maximum controls inspected per scan. Clamped to `[0, DEFAULT_FORM_SUMMARY_MAX_CONTROLS]`. */
  readonly maxControls?: number | undefined;
}

/** Options for {@link focusFormError} and {@link FormErrorSummaryController.focusError}. */
export interface FocusFormErrorOptions {
  /** Whether to scroll the control into view before focusing. Default `true`. */
  readonly scroll?: boolean | undefined;
  /** Vertical scroll alignment passed to `scrollIntoView()`. Default `'center'`. */
  readonly block?: ScrollLogicalPosition | undefined;
  /** Scroll behavior passed to `scrollIntoView()`. Defaults to `'auto'` under
   *  `prefers-reduced-motion: reduce`, otherwise `'smooth'`. */
  readonly behavior?: ScrollBehavior | undefined;
  /** Forwarded to `element.focus({ preventScroll })`. Default `false`. */
  readonly preventScroll?: boolean | undefined;
}

/** Options for {@link FormErrorSummaryController}. */
export interface FormErrorSummaryControllerOptions {
  /** Invoked whenever the ordered list of invalid entries changes. */
  readonly onChange?: ((errors: readonly FormErrorSummaryEntry[]) => void) | undefined;
  /** When `true`, calls `preventDefault()` on captured `invalid` and `lr-invalid` events so the
   *  browser does not display its native validation popup alongside a custom error summary.
   *  Default `false`. */
  readonly suppressNativeValidation?: boolean | undefined;
  /** Maximum controls inspected per collection pass. Default `DEFAULT_FORM_SUMMARY_MAX_CONTROLS`. */
  readonly maxControls?: number | undefined;
}

const lazyGetter = <T>(proto: () => object, name: string): ((target: object) => T) => {
  let get: (() => unknown) | undefined;
  return (target) => (get ??= Object.getOwnPropertyDescriptor(proto(), name)!.get!).call(target) as T;
};

const lazyMethod = <A extends unknown[], R>(
  proto: () => object,
  name: string,
): ((target: object, ...args: A) => R) => {
  let fn: ((...args: A) => R) | undefined;
  return (target, ...args) =>
    (fn ??= Object.getOwnPropertyDescriptor(proto(), name)!.value as (...args: A) => R).apply(target, args);
};

const formElementsGetter = lazyGetter<HTMLFormControlsCollection>(
  () => HTMLFormElement.prototype,
  'elements',
);
const collectionLengthGetter = lazyGetter<number>(() => HTMLCollection.prototype, 'length');
const ownerDocumentOf = lazyGetter<Document | null>(() => Node.prototype, 'ownerDocument');
const isConnectedOf = lazyGetter<boolean>(() => Node.prototype, 'isConnected');
const nodeContainsOf = lazyMethod<[Node | null], boolean>(() => Node.prototype, 'contains');
const compareDocumentPositionOf = lazyMethod<[Node], number>(
  () => Node.prototype,
  'compareDocumentPosition',
);
const getRootNodeOf = lazyMethod<[GetRootNodeOptions?], Node>(() => Node.prototype, 'getRootNode');
const matchesOf = lazyMethod<[string], boolean>(() => Element.prototype, 'matches');
const closestOf = lazyMethod<[string], Element | null>(() => Element.prototype, 'closest');
const addListenerOf = lazyMethod<
  [string, EventListenerOrEventListenerObject, (boolean | AddEventListenerOptions)?],
  void
>(() => EventTarget.prototype, 'addEventListener');
const removeListenerOf = lazyMethod<
  [string, EventListenerOrEventListenerObject, (boolean | EventListenerOptions)?],
  void
>(() => EventTarget.prototype, 'removeEventListener');

function readFormElements(form: unknown): HTMLFormControlsCollection | null {
  if (typeof HTMLFormElement === 'undefined' || typeof form !== 'object' || form === null) return null;
  try {
    return formElementsGetter(form);
  } catch {
    return null;
  }
}

function safeOwnerDocument(node: Node): Document | null {
  try {
    return ownerDocumentOf(node);
  } catch {
    return null;
  }
}

function safeIsConnected(node: Node): boolean {
  try {
    return isConnectedOf(node);
  } catch {
    return false;
  }
}

function safeMatches(element: Element, selector: string): boolean {
  try {
    return matchesOf(element, selector);
  } catch {
    return false;
  }
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function readStringProperty(target: object, key: string): string {
  try {
    const value = (target as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

function readControlName(control: HTMLElement): string {
  const prop = readStringProperty(control, 'name');
  if (prop !== '') return prop;
  try {
    return attributeOf(control, 'name') ?? '';
  } catch {
    return '';
  }
}

function readControlFormOwner(control: HTMLElement): HTMLFormElement | null {
  try {
    const owner = (control as { form?: unknown }).form;
    return readFormElements(owner) !== null ? (owner as HTMLFormElement) : null;
  } catch {
    return null;
  }
}

function isControlBarred(control: HTMLElement): boolean {
  try {
    const willValidate = (control as { willValidate?: unknown }).willValidate;
    if (willValidate === false) return true;
  } catch {
    return true;
  }
  return safeMatches(control, ':disabled');
}

function isControlCurrentlyInvalid(control: HTMLElement): boolean {
  if (isControlBarred(control)) return false;
  try {
    const validity = (control as { validity?: unknown }).validity;
    if (typeof validity !== 'object' || validity === null) return false;
    return (validity as { valid?: unknown }).valid === false;
  } catch {
    return false;
  }
}

function readControlMessage(control: HTMLElement): string {
  const nativeMessage = normalizeWhitespace(readStringProperty(control, 'validationMessage'));
  if (nativeMessage !== '') return nativeMessage;
  const customError = normalizeWhitespace(readStringProperty(control, 'customError'));
  if (customError !== '') return customError;
  return normalizeWhitespace(readStringProperty(control, 'errorText'));
}

function extractNodeText(root: Node, exclude?: Node): string {
  let remaining = MAX_LABEL_WALK_NODES;
  const visit = (node: Node, depth: number): string => {
    if (node === exclude || depth > MAX_LABEL_WALK_DEPTH || --remaining < 0) return '';
    let type: number;
    try {
      type = nodeTypeOf(node);
    } catch {
      return '';
    }
    if (type === 3) {
      try {
        return textContentOf(node) ?? '';
      } catch {
        return '';
      }
    }
    if (type === 1) {
      const element = node as Element;
      try {
        if (NON_CONTENT_LABEL_TAGS.has(localNameOf(element))) return '';
        if (element !== root) {
          if (hasAttributeOf(element, 'hidden') || attributeOf(element, 'aria-hidden') === 'true') {
            return '';
          }
          const ariaLabel = attributeOf(element, 'aria-label');
          if (ariaLabel && ariaLabel.trim() !== '') return ariaLabel;
        }
      } catch {
        return '';
      }
    } else if (type !== 11) {
      return '';
    }
    let text = '';
    let child: ChildNode | null;
    try {
      child = firstChildOf(node);
    } catch {
      return '';
    }
    while (child && remaining > 0) {
      text += visit(child, depth + 1);
      try {
        child = nextSiblingOf(child);
      } catch {
        break;
      }
    }
    return text;
  };
  return normalizeWhitespace(visit(root, 0));
}

function resolveAriaLabelledByText(control: HTMLElement): string {
  let raw: string | null;
  try {
    raw = attributeOf(control, 'aria-labelledby');
  } catch {
    return '';
  }
  if (!raw) return '';
  const ids = raw.trim().split(/\s+/).filter(Boolean).slice(0, MAX_ARIA_LABELLEDBY_IDS);
  if (ids.length === 0) return '';
  let root: Node;
  try {
    root = getRootNodeOf(control);
  } catch {
    return '';
  }
  const parts: string[] = [];
  for (const id of ids) {
    let referenced: Element | null = null;
    try {
      if ('getElementById' in root && typeof (root as Document).getElementById === 'function') {
        referenced = (root as Document).getElementById(id);
      }
    } catch {
      referenced = null;
    }
    if (referenced && referenced !== control) {
      const text = extractNodeText(referenced, control);
      if (text !== '') parts.push(text);
    }
  }
  return parts.join(' ');
}

function resolveSlottedLabelText(control: HTMLElement): string {
  const parts: string[] = [];
  let child: ChildNode | null;
  try {
    child = firstChildOf(control);
  } catch {
    return '';
  }
  let inspected = 0;
  while (child && inspected++ < MAX_LABEL_WALK_NODES) {
    try {
      if (nodeTypeOf(child) === 1 && attributeOf(child as Element, 'slot') === 'label') {
        const text = extractNodeText(child);
        if (text !== '') parts.push(text);
      }
      child = nextSiblingOf(child);
    } catch {
      break;
    }
  }
  return parts.join(' ');
}

function resolveAssociatedLabelsText(control: HTMLElement): string {
  const labels: HTMLElement[] = [];
  try {
    const nativeLabels = (control as { labels?: ArrayLike<Node> | null }).labels;
    if (nativeLabels && typeof nativeLabels.length === 'number') {
      const count = Math.min(nativeLabels.length, MAX_ARIA_LABELLEDBY_IDS);
      for (let i = 0; i < count; i++) {
        const candidate = nativeLabels[i];
        if (isHtmlElement(candidate) && localNameOf(candidate) === 'label' && !labels.includes(candidate)) {
          labels.push(candidate);
        }
      }
    }
  } catch {
    // Fall through to structural lookup.
  }
  if (labels.length === 0) {
    try {
      const ancestor = closestOf(control, 'label');
      if (ancestor && isHtmlElement(ancestor)) labels.push(ancestor);
    } catch {
      // Ignore structural lookup failures.
    }
  }
  return labels
    .map((label) => extractNodeText(label, control))
    .filter((text) => text !== '')
    .join(' ');
}

function resolveCheckedControlDefaultSlotLabel(control: HTMLElement): string {
  try {
    if (!localNameOf(control).includes('-')) return '';
    if (typeof (control as { checked?: unknown }).checked !== 'boolean') return '';
  } catch {
    return '';
  }
  const parts: string[] = [];
  let child: ChildNode | null;
  try {
    child = firstChildOf(control);
  } catch {
    return '';
  }
  let inspected = 0;
  while (child && inspected++ < MAX_LABEL_WALK_NODES) {
    try {
      const type = nodeTypeOf(child);
      if (type === 3) {
        const text = normalizeWhitespace(textContentOf(child) ?? '');
        if (text !== '') parts.push(text);
      } else if (type === 1 && !hasAttributeOf(child as Element, 'slot')) {
        const text = extractNodeText(child);
        if (text !== '') parts.push(text);
      }
      child = nextSiblingOf(child);
    } catch {
      break;
    }
  }
  return parts.join(' ');
}

function resolveControlLabel(control: HTMLElement): string {
  const labelledBy = resolveAriaLabelledByText(control);
  if (labelledBy !== '') return labelledBy;

  try {
    const ariaLabel = attributeOf(control, 'aria-label');
    if (ariaLabel && ariaLabel.trim() !== '') return normalizeWhitespace(ariaLabel);
  } catch {
    // Continue to next source.
  }

  const labelProp = normalizeWhitespace(readStringProperty(control, 'label'));
  if (labelProp !== '') return labelProp;

  const slottedLabel = resolveSlottedLabelText(control);
  if (slottedLabel !== '') return slottedLabel;

  const associatedLabels = resolveAssociatedLabelsText(control);
  if (associatedLabels !== '') return associatedLabels;

  const checkedDefaultSlot = resolveCheckedControlDefaultSlotLabel(control);
  if (checkedDefaultSlot !== '') return checkedDefaultSlot;

  try {
    const placeholder = attributeOf(control, 'placeholder');
    if (placeholder && placeholder.trim() !== '') return normalizeWhitespace(placeholder);
  } catch {
    // Ignore attribute read error.
  }

  return '';
}

function buildEntry(control: HTMLElement): FormErrorSummaryEntry {
  return Object.freeze({
    element: control,
    name: readControlName(control),
    label: resolveControlLabel(control),
    message: readControlMessage(control),
  });
}

function compareDomOrder(a: HTMLElement, b: HTMLElement): number {
  if (a === b) return 0;
  try {
    const position = compareDocumentPositionOf(a, b);
    if ((position & DOCUMENT_POSITION_FOLLOWING) !== 0) return -1;
    if ((position & DOCUMENT_POSITION_PRECEDING) !== 0) return 1;
  } catch {
    // Disconnected or cross-document fallback preserves current ordering.
  }
  return 0;
}

function isOwnedByForm(control: HTMLElement, form: HTMLFormElement): boolean {
  if (readControlFormOwner(control) === form) return true;
  try {
    return nodeContainsOf(form, control);
  } catch {
    return false;
  }
}

function entriesEqual(
  left: readonly FormErrorSummaryEntry[],
  right: readonly FormErrorSummaryEntry[],
): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    const a = left[i]!;
    const b = right[i]!;
    if (
      a.element !== b.element ||
      a.name !== b.name ||
      a.label !== b.label ||
      a.message !== b.message
    ) {
      return false;
    }
  }
  return true;
}

function clampMaxControls(value: number | undefined): number {
  if (value === undefined) return DEFAULT_FORM_SUMMARY_MAX_CONTROLS;
  return finiteCount(value, DEFAULT_FORM_SUMMARY_MAX_CONTROLS, DEFAULT_FORM_SUMMARY_MAX_CONTROLS);
}

/**
 * Collects every currently invalid control associated with `form` in DOM order without dispatching
 * `invalid` or `lr-invalid` events. Barred controls (disabled, readonly, inside a disabled
 * `<fieldset>`) are skipped, and the returned array and entries are frozen.
 */
export function collectFormErrors(
  form: HTMLFormElement,
  options: CollectFormErrorsOptions = {},
): readonly FormErrorSummaryEntry[] {
  const elements = readFormElements(form);
  if (!elements) return Object.freeze([]);
  const maxControls = clampMaxControls(options.maxControls);
  let total: number;
  try {
    total = collectionLengthGetter(elements);
  } catch {
    return Object.freeze([]);
  }
  const limit = Math.min(total, maxControls);
  const seen = new Set<HTMLElement>();
  const collected: FormErrorSummaryEntry[] = [];
  for (let i = 0; i < limit; i++) {
    let candidate: unknown;
    try {
      candidate = elements[i];
    } catch {
      continue;
    }
    if (!isHtmlElement(candidate) || seen.has(candidate)) continue;
    seen.add(candidate);
    if (!isControlCurrentlyInvalid(candidate)) continue;
    collected.push(buildEntry(candidate));
  }
  collected.sort((a, b) => compareDomOrder(a.element, b.element));
  return Object.freeze(collected);
}

function prefersReducedMotionFor(element: HTMLElement): boolean {
  try {
    const view = safeOwnerDocument(element)?.defaultView;
    return view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

/**
 * Scrolls an invalid control into view (respecting `prefers-reduced-motion` on its owner window)
 * and moves keyboard focus to it. Returns `false` when the target is missing, detached, disabled,
 * or otherwise cannot receive focus.
 */
export function focusFormError(
  target: FormErrorSummaryEntry | HTMLElement | null | undefined,
  options: FocusFormErrorOptions = {},
): boolean {
  if (!target) return false;
  const element = isHtmlElement(target)
    ? target
    : typeof target === 'object' && 'element' in target && isHtmlElement(target.element)
      ? target.element
      : null;
  if (!element || !safeIsConnected(element)) return false;
  if (safeMatches(element, ':disabled') || hasAttributeOf(element, 'inert')) return false;

  if (options.scroll !== false && typeof element.scrollIntoView === 'function') {
    const behavior = options.behavior ?? (prefersReducedMotionFor(element) ? 'auto' : 'smooth');
    const block = options.block ?? 'center';
    try {
      element.scrollIntoView({ block, behavior });
    } catch {
      try {
        element.scrollIntoView();
      } catch {
        // Ignore non-standard scrollIntoView failures.
      }
    }
  }

  const preventScroll = options.preventScroll ?? false;
  const tryFocus = (node: HTMLElement): void => {
    try {
      node.focus({ preventScroll });
    } catch {
      try {
        node.focus();
      } catch {
        // Ignore unfocusable target errors.
      }
    }
  };

  if (typeof element.focus === 'function') {
    tryFocus(element);
  }

  const doc = safeOwnerDocument(element);
  const active = deepActiveElementIn(doc);
  if (active && composedContains(element, active)) {
    return true;
  }

  // Fallback for composite custom controls whose host does not delegate focus().
  const inner = firstFormControlFocusTarget(element);
  if (inner && inner !== element && typeof inner.focus === 'function') {
    tryFocus(inner);
    const updated = deepActiveElementIn(doc);
    if (updated && composedContains(element, updated)) {
      return true;
    }
  }

  // In headless or unfocused documents, `focus()` may still succeed synchronously on `activeElement`.
  return active === element || doc?.activeElement === element;
}

/**
 * Observes `invalid` and `lr-invalid` events on a `<form>`, maintains a DOM-ordered snapshot of
 * invalid entries, clears resolved entries on `input`, `change`, and `reset`, and provides
 * accessible focus navigation. Does nothing until {@link connect} is called.
 */
export class FormErrorSummaryController {
  private readonly form: HTMLFormElement;
  private readonly onChange?: ((errors: readonly FormErrorSummaryEntry[]) => void) | undefined;
  private readonly suppressNativeValidation: boolean;
  private readonly maxControls: number;
  private readonly tracked = new Map<HTMLElement, FormErrorSummaryEntry>();
  private snapshot: readonly FormErrorSummaryEntry[] = Object.freeze([]);
  private _connected = false;
  private connectedDocument: Document | null = null;

  constructor(form: HTMLFormElement, options: FormErrorSummaryControllerOptions = {}) {
    this.form = form;
    this.onChange = options.onChange;
    this.suppressNativeValidation = options.suppressNativeValidation === true;
    this.maxControls = clampMaxControls(options.maxControls);
  }

  /** Whether listeners are currently attached to the form. */
  get connected(): boolean {
    return this._connected;
  }

  /** Frozen DOM-ordered snapshot of currently invalid form entries. */
  get errors(): readonly FormErrorSummaryEntry[] {
    return this.snapshot;
  }

  /** Number of invalid entries currently tracked. */
  get count(): number {
    return this.snapshot.length;
  }

  /** Whether at least one invalid entry is currently tracked. */
  get hasErrors(): boolean {
    return this.snapshot.length > 0;
  }

  /** Attaches event listeners to the form. Idempotent when already connected to the same document. */
  connect(): void {
    if (readFormElements(this.form) === null) return;
    const ownerDoc = safeOwnerDocument(this.form);
    if (this._connected && this.connectedDocument === ownerDoc) return;
    if (this._connected) this.disconnect();
    this.connectedDocument = ownerDoc;
    this._connected = true;

    addListenerOf(this.form, 'invalid', this.handleInvalid, true);
    addListenerOf(this.form, 'lr-invalid', this.handleInvalid, true);
    addListenerOf(this.form, 'input', this.handleLiveEdit, { capture: true, passive: true });
    addListenerOf(this.form, 'lr-input', this.handleLiveEdit, { capture: true, passive: true });
    addListenerOf(this.form, 'change', this.handleLiveEdit, { capture: true, passive: true });
    addListenerOf(this.form, 'lr-change', this.handleLiveEdit, { capture: true, passive: true });
    addListenerOf(this.form, 'reset', this.handleReset, false);
  }

  /** Detaches all event listeners from the form. Safe to call repeatedly. */
  disconnect(): void {
    if (!this._connected) return;
    this._connected = false;
    this.connectedDocument = null;
    try {
      removeListenerOf(this.form, 'invalid', this.handleInvalid, true);
      removeListenerOf(this.form, 'lr-invalid', this.handleInvalid, true);
      removeListenerOf(this.form, 'input', this.handleLiveEdit, { capture: true });
      removeListenerOf(this.form, 'lr-input', this.handleLiveEdit, { capture: true });
      removeListenerOf(this.form, 'change', this.handleLiveEdit, { capture: true });
      removeListenerOf(this.form, 'lr-change', this.handleLiveEdit, { capture: true });
      removeListenerOf(this.form, 'reset', this.handleReset, false);
    } catch {
      // Ignore listener teardown failures on hostile targets.
    }
  }

  /** Performs a side-effect-free validity scan of the form and updates the tracked snapshot. */
  collect(): readonly FormErrorSummaryEntry[] {
    const entries = collectFormErrors(this.form, { maxControls: this.maxControls });
    this.tracked.clear();
    for (const entry of entries) this.tracked.set(entry.element, entry);
    this.commit(entries);
    return this.snapshot;
  }

  /** Clears all tracked errors and notifies `onChange` if any were present. */
  clear(): void {
    if (this.tracked.size === 0 && this.snapshot.length === 0) return;
    this.tracked.clear();
    this.commit(Object.freeze([]));
  }

  /** Scrolls to and focuses an error entry, index (default `0`), or control element. */
  focusError(
    target: FormErrorSummaryEntry | HTMLElement | number = 0,
    options?: FocusFormErrorOptions,
  ): boolean {
    if (typeof target === 'number') {
      if (!Number.isInteger(target) || target < 0 || target >= this.snapshot.length) return false;
      return focusFormError(this.snapshot[target], options);
    }
    return focusFormError(target, options);
  }

  private hasActiveOwnerDocument(): boolean {
    if (!this._connected) return false;
    return safeOwnerDocument(this.form) === this.connectedDocument;
  }

  private readonly handleInvalid = (event: Event): void => {
    if (!this.hasActiveOwnerDocument()) return;
    const target = event.target;
    if (!isHtmlElement(target) || !isOwnedByForm(target, this.form)) return;
    if (this.suppressNativeValidation && event.cancelable) {
      event.preventDefault();
    }
    this.pruneTracked();
    if (this.tracked.size < this.maxControls || this.tracked.has(target)) {
      this.tracked.set(target, buildEntry(target));
    }
    this.rebuildSnapshot();
  };

  private readonly handleLiveEdit = (): void => {
    if (!this.hasActiveOwnerDocument() || this.tracked.size === 0) return;
    this.pruneTracked();
    this.rebuildSnapshot();
  };

  private readonly handleReset = (event: Event): void => {
    if (!this.hasActiveOwnerDocument()) return;
    if (event.defaultPrevented) return;
    this.clear();
  };

  private pruneTracked(): void {
    for (const element of [...this.tracked.keys()]) {
      if (!safeIsConnected(element) || !isOwnedByForm(element, this.form) || !isControlCurrentlyInvalid(element)) {
        this.tracked.delete(element);
      } else {
        this.tracked.set(element, buildEntry(element));
      }
    }
  }

  private rebuildSnapshot(): void {
    const next = [...this.tracked.values()].sort((a, b) => compareDomOrder(a.element, b.element));
    this.commit(Object.freeze(next));
  }

  private commit(next: readonly FormErrorSummaryEntry[]): void {
    if (entriesEqual(this.snapshot, next)) return;
    this.snapshot = next;
    this.onChange?.(this.snapshot);
  }
}
