import { mentionBindings } from '../../../internal/mention-binding.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains, ownerView } from '../../../internal/composed-tree.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import type { LyraMentionItem, LyraMentionPopover } from './mention-popover.class.js';

type NativeField = HTMLInputElement | HTMLTextAreaElement;

/**
 * A rich text field without a native text control, such as `<lr-rich-text-editor>`: completion reads
 * and edits through its caret. Any element implementing these three methods and a `value` can be
 * connected; `<lr-mention-popover>` positions itself at `caretRect()` while the element is its anchor.
 */
export interface LyraMentionTextSurface {
  /** Up to `max` characters of the current text block before a collapsed caret; `''` for a range. */
  textBeforeCaret(max: number): string;
  /** The caret's viewport rectangle, or `null` when there is none to measure. */
  caretRect(): DOMRect | null;
  /**
   * Replaces the `length` characters before the collapsed caret with plain `text`, leaving the caret
   * after it; returns whether it did. `lengthAfter` characters after the caret are replaced too: it is
   * above 0 only for a surface that implements `textAfterCaret()`.
   */
  replaceBeforeCaret(length: number, text: string, lengthAfter?: number): boolean;
  /** Up to `max` characters of the current text block after a collapsed caret; `''` for a range.
   *  Optional: with it, a completion reuses closing text that already follows the caret. */
  textAfterCaret?(max: number): string;
}

export type LyraMentionField =
  | NativeField
  | (HTMLElement & { readonly input: NativeField | null; value: string })
  | (HTMLElement & LyraMentionTextSurface & { readonly value: string });

type NativeMentionField = NativeField | (HTMLElement & { readonly input: NativeField | null; value: string });
type SurfaceField = HTMLElement & LyraMentionTextSurface & { readonly value: string };

/** How far back a text surface is read for the trigger; a query longer than this never completes. */
const SURFACE_LOOKBEHIND = 512;
/** Read before that, so the wordStart and escape checks at its edge see the real preceding text. */
const SURFACE_LEAD = 64;

function isTextSurface(field: LyraMentionField): field is SurfaceField {
  if (field.localName === 'input' || field.localName === 'textarea' || 'input' in field) return false;
  const surface = field as Partial<LyraMentionTextSurface>;
  return typeof surface.textBeforeCaret === 'function' && typeof surface.caretRect === 'function' &&
    typeof surface.replaceBeforeCaret === 'function';
}

export interface LyraMentionTriggerOptions {
  /** Opening token, retained when the chosen label replaces the typed query. */
  trigger: string;
  /** Text appended after the chosen label. When it already follows the caret, as in an editor that
   *  closes brackets itself, it is reused instead of inserted twice. */
  closing?: string | undefined;
  /** Tokens that end a query. Defaults to a newline and the nonempty closing token. */
  terminators?: readonly string[] | undefined;
  /**
   * Opens only where the trigger starts a word: at the start of the text, or after a space, an
   * opening bracket or quote, or text in a script written without spaces. `/` and `@` then stay
   * plain text inside links, paths and addresses.
   */
  wordStart?: boolean | undefined;
  /**
   * Text that, right before the trigger, makes it plain text: with `'\\'`, `\{{` never opens the list
   * for `{{`. A doubled escape is a literal one, so the trigger after `\\` works again. The escape stays
   * in the field.
   */
  escape?: string | undefined;
  /**
   * Set `false` for a syntax without a literal escape: any `escape` right before the trigger then
   * makes it plain text, also a doubled one.
   * @default true
   */
  escapeDoubling?: boolean | undefined;
  /**
   * Keeps the list closed while no candidate matches the query, instead of showing the "no matches"
   * message. It opens once a candidate matches, also when `popover.items` is assigned later.
   */
  requireMatches?: boolean | undefined;
  /**
   * Optional candidates, or a function asked for them each time this trigger opens the list. The
   * function runs again when focus returns to an active trigger after leaving the field and list
   * or switching windows. You can also update the popover's items and filter directly.
   */
  items?: readonly LyraMentionItem[] | (() => readonly LyraMentionItem[]) | undefined;
}

/** One trigger with its defaults resolved. */
interface TriggerRule {
  readonly trigger: string;
  readonly closing: string;
  readonly terminators: readonly string[];
  readonly wordStart: boolean;
  readonly escape: string;
  readonly escapeDoubling: boolean;
  readonly requireMatches: boolean;
  readonly items: LyraMentionTriggerOptions['items'];
}

interface TriggerMatch {
  readonly rule: TriggerRule;
  /** Where the query starts, right after the trigger. */
  readonly from: number;
  readonly query: string;
}

const isList = (
  options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[],
): options is readonly LyraMentionTriggerOptions[] => Array.isArray(options);

function triggerRules(options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[]): readonly TriggerRule[] {
  return (isList(options) ? options : [options]).map((entry) => {
    const { trigger, closing, terminators, wordStart, escape, escapeDoubling, requireMatches, items } = entry ?? ({} as LyraMentionTriggerOptions);
    if (typeof trigger !== 'string' || trigger.length === 0) throw new TypeError('A mention trigger must contain text.');
    const safeClosing = typeof closing === 'string' ? closing : '';
    const rawTerminators = terminators === undefined
      ? ['\n', safeClosing]
      : Array.isArray(terminators)
        ? terminators
        : [];
    const safeTerminators = rawTerminators.filter(
      (token): token is string => typeof token === 'string' && token.length > 0,
    );
    return {
      trigger,
      closing: safeClosing,
      terminators: safeTerminators,
      wordStart: Boolean(wordStart),
      escape: typeof escape === 'string' ? escape : '',
      escapeDoubling: escapeDoubling !== false,
      requireMatches: Boolean(requireMatches),
      items,
    };
  });
}

/** What can stand right before a word: a space, an opening bracket or quote, or text and
 *  punctuation of a script written without spaces (Chinese, Japanese, Thai, Lao, Khmer, Burmese). */
const BEFORE_WORD = /[\s\p{Ps}\p{Pi}"'\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u3001-\u303f\u30fc\uff01\uff0c\uff1a\uff1b\uff1f]$/u;

/** Whether the trigger at `start` is, or overlaps, one that an odd run of its escape text precedes, or
 *  any run where doubling the escape has no meaning. */
function isEscaped(prefix: string, start: number, rules: readonly TriggerRule[]): boolean {
  return rules.some(({ trigger, escape, escapeDoubling }) => {
    if (!escape) return false;
    for (let at = start; at >= 0 && at > start - trigger.length; at--) {
      if (!prefix.startsWith(trigger, at)) continue;
      if (!escapeDoubling && at >= escape.length && prefix.startsWith(escape, at - escape.length)) return true;
      let escaped = false;
      for (let left = at - escape.length; left >= 0 && prefix.startsWith(escape, left); left -= escape.length) escaped = !escaped;
      if (escaped) return true;
    }
    return false;
  });
}

/** The trigger that owns the text before the caret: the nearest one, or the longer of two ending together. */
function matchTrigger(prefix: string, rules: readonly TriggerRule[], minStart = 0): TriggerMatch | undefined {
  let best: TriggerMatch | undefined;
  for (const rule of rules) {
    const start = prefix.lastIndexOf(rule.trigger);
    if (start < minStart) continue;
    const from = start + rule.trigger.length;
    if (best && (from < best.from || (from === best.from && rule.trigger.length <= best.rule.trigger.length))) continue;
    // Two code units cover any character, so a long text is never scanned for its last one.
    if (rule.wordStart && start > 0 && !BEFORE_WORD.test(prefix.slice(Math.max(0, start - 2), start))) continue;
    if (isEscaped(prefix, start, rules)) continue;
    const query = prefix.slice(from);
    if (!rule.terminators.some(token => query.includes(token))) best = { rule, from, query };
  }
  return best;
}

/** Gives the popover the candidates of the trigger that opened it. A list is assigned when its
 *  trigger takes over, so later direct updates stay; a function is asked at every opening. */
function candidateSource(popover: LyraMentionPopover): (rule: TriggerRule, opening: boolean) => void {
  let current: TriggerRule | undefined;
  return (rule, opening) => {
    const { items } = rule;
    if (typeof items === 'function') {
      if (opening) popover.items = items();
    } else if (items && rule !== current) popover.items = items;
    current = rule;
  };
}

/** What a trigger session keeps, whichever route its field takes. */
interface TriggerSession {
  readonly rule: TriggerRule;
  readonly query: string;
  /** Held closed by `requireMatches` until a candidate matches. */
  waiting: boolean;
}

/** Whether a match opens the list anew. A session held closed stays the same one until its trigger is
 *  typed again, so a candidate function is not asked at every keystroke. */
function opensAnew(popover: LyraMentionPopover, session: TriggerSession | undefined, { rule, query }: TriggerMatch): boolean {
  if (session?.rule !== rule) return true;
  return session.waiting ? query === '' && session.query !== '' : !popover.open;
}

/** Opens the list for its session, or holds it closed while `requireMatches` finds no candidate. */
function present(popover: LyraMentionPopover, session: TriggerSession): void {
  session.waiting = session.rule.requireMatches && popover.filteredItems.length === 0;
  popover.open = !session.waiting;
}

/** The edit that completes a session: the new text and how much it replaces around the query. */
function completionEdit(rule: TriggerRule, text: string, replaceTrigger: boolean, following: string) {
  return {
    text: replaceTrigger ? text : text + rule.closing,
    before: replaceTrigger ? rule.trigger.length : 0,
    after: following.startsWith(rule.closing) ? rule.closing.length : 0,
  };
}

/**
 * Connect a native or Lyra text field, or a {@link LyraMentionTextSurface} such as
 * `<lr-rich-text-editor>`, to a mention popover. Returns an idempotent disposer.
 * Pass a list of options to share one popover between several triggers, each with its own
 * candidates and closing text; the trigger nearest before the caret opens the list.
 * Completion replaces the typed query with the item's `insertText`, or its `label`, and adds the
 * closing text unless it already follows the caret. The trigger stays unless the item sets
 * `replaceTrigger`; other text is preserved. A text surface receives the edit as plain text through
 * `replaceBeforeCaret()`.
 * Call preventDefault() on lr-mention-select to provide your own insertion.
 */
export function attachMentionTrigger(
  field: LyraMentionField,
  popover: LyraMentionPopover,
  options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[],
): () => void {
  const rules = triggerRules(options);
  mentionBindings.get(popover)?.dispose();
  return isTextSurface(field)
    ? attachSurfaceTrigger(field, popover, rules)
    : attachNativeTrigger(field as NativeMentionField, popover, rules);
}

/** Moving between the field and the options keeps one session. Leaving either for another
 * control or window ends it, including a list held closed while it waits for candidates. */
function trackTriggerFocus(
  field: LyraMentionField,
  popover: LyraMentionPopover,
  signal: AbortSignal,
  ownsFocus: () => boolean,
  close: () => boolean,
  sync: () => void,
): () => void {
  let resume = false;
  let away = false;
  const leave = () => { if (close()) resume = true; };
  const focusout = (event: Event) => {
    const next = (event as FocusEvent).relatedTarget;
    // A shadow boundary can retarget either endpoint to an ancestor. In that case check
    // the actual focus after the move. A definite exit ends even a same-task round trip.
    if (isElementNode(next) && !composedContains(field, next) && !composedContains(popover, next) &&
        !composedContains(next, field) && !composedContains(next, popover)) {
      leave();
    } else {
      queueMicrotask(() => { if (!signal.aborted && !ownsFocus()) leave(); });
    }
  };
  const enter = () => {
    if (!signal.aborted && !away && resume && composedContains(field, activeFocusFromHost(field))) {
      resume = false;
      sync();
    }
  };
  field.addEventListener('focusout', focusout, { signal });
  popover.addEventListener('focusout', focusout, { signal });
  // A native field can still be restoring its selection during focusin.
  field.addEventListener('focusin', () => { if (resume) queueMicrotask(enter); }, { signal });

  // A window can lose focus without changing activeElement. Listen only for the life of
  // the connected binding and ignore bubbling focus events re-emitted by controls.
  let view: Window | null | undefined;
  const onWindowFocus = (event: Event) => {
    if (event.target !== view) return;
    away = event.type === 'blur';
    if (away) leave();
    else enter();
  };
  const connection = {
    hostConnected() {
      view = ownerView(field);
      view?.addEventListener('blur', onWindowFocus);
      view?.addEventListener('focus', onWindowFocus);
    },
    hostDisconnected() {
      view?.removeEventListener('blur', onWindowFocus);
      view?.removeEventListener('focus', onWindowFocus);
      view = undefined;
      resume = false;
      away = false;
    },
  };
  popover.addController(connection);
  signal.addEventListener('abort', () => {
    connection.hostDisconnected();
    popover.removeController(connection);
  }, { once: true });
  return () => {
    if (away) return;
    resume = false;
    sync();
  };
}

/** The native route: the field's own text control carries the caret and the edit. */
function attachNativeTrigger(
  field: NativeMentionField,
  popover: LyraMentionPopover,
  rules: readonly TriggerRule[],
): () => void {
  const Controller = field.ownerDocument.defaultView?.AbortController ?? AbortController;
  const controller = new Controller();
  const listeners = { signal: controller.signal };
  let composing = false;
  let inserting = false;
  let session: (TriggerSession & { control: NativeField; value: string; from: number; to: number }) | undefined;
  const offer = candidateSource(popover);
  const native = () => 'input' in field ? field.input : field;
  const ownsFocus = () => {
    const active = activeFocusFromHost(field);
    return active === native() || composedContains(popover, active);
  };
  const editable = (control: NativeField) => !control.readOnly && !control.matches(':disabled') && !field.matches(':disabled, [readonly]');
  const close = () => {
    const active = !!session && popover.anchor === session.control && (session.waiting || popover.open);
    if (active) popover.open = false;
    session = undefined;
    return active;
  };
  const sync = trackTriggerFocus(field, popover, controller.signal, ownsFocus, close, () => {
    const control = native();
    if (inserting) return;
    if (composing || !control || !field.isConnected || !popover.isConnected || !editable(control) ||
        activeFocusFromHost(field) !== control || control.selectionStart === null ||
        control.selectionStart !== control.selectionEnd) { close(); return; }
    const to = control.selectionStart;
    const match = matchTrigger(control.value.slice(0, to), rules);
    if (!match) { close(); return; }
    const { rule, from, query } = match;
    const opening = opensAnew(popover, session, match);
    popover.anchor = control;
    popover.query = query;
    try {
      offer(rule, opening);
    } catch {
      close();
      return;
    }
    session = { control, value: control.value, from, to, rule, query, waiting: false };
    present(popover, session);
  });
  const sessionValid = () => {
    const control = native();
    return Boolean(
      session && control === session.control && field.isConnected && popover.isConnected &&
      popover.anchor === control && editable(control) && !composing &&
      field.value === session.value && control.value === session.value && ownsFocus(),
    );
  };
  const live = () =>
    Boolean(
      session && sessionValid() &&
      session.control.selectionStart === session.to && session.control.selectionEnd === session.to,
    );
  const current = () => popover.open && live();
  const complete = (insert: string, replaceTrigger: boolean) => {
    if (!session || !current()) return;
    const expected = session;
    const { control, rule } = expected;
    const { text, before, after } = completionEdit(rule, insert, replaceTrigger, control.value.slice(expected.to));
    const from = expected.from - before;
    const to = expected.to + after;
    if (control.maxLength >= 0 && control.value.length - (to - from) + text.length > control.maxLength) return;
    inserting = true;
    try {
      control.focus({ preventScroll: true });
      // Refocusing a single-line input can select all or move the caret in some engines; re-verify
      // session identity, connection, editability, value and focus before restoring the range.
      if (session !== expected || !popover.open || !sessionValid() || activeFocusFromHost(field) !== control) return;
      // Nothing to insert or remove: a `delete` command at a collapsed caret would erase a character.
      if (!text && from === to) return;
      control.setSelectionRange(from, to);
      if (!control.ownerDocument.execCommand?.(text ? 'insertText' : 'delete', false, text)) {
        control.setRangeText(text, from, to, 'end');
        dispatchNativeInputEvent(control, { data: text, inputType: 'insertReplacementText' });
      }
    } finally {
      inserting = false;
      session = undefined;
    }
  };
  const dispose = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    close();
    mentionBindings.delete(popover);
  };
  mentionBindings.set(popover, {
    prepare() {
      if (!current()) return undefined;
      const expected = session;
      return (text, replaceTrigger) => { if (expected === session) complete(text, replaceTrigger); };
    },
    refresh() {
      if (session?.rule.requireMatches && !inserting && (session.waiting || popover.open) && live()) present(popover, session);
    },
    dispose,
  });
  if (rules.length === 1) offer(rules[0]!, false);
  field.addEventListener('input', event => { if (!(event as InputEvent).isComposing) sync(); }, listeners);
  field.addEventListener('compositionstart', () => { composing = true; close(); }, listeners);
  field.addEventListener('compositionend', () => { composing = false; sync(); }, listeners);
  field.addEventListener('keydown', event => {
    const key = event as KeyboardEvent;
    if (!session || !popover.open || inserting || composing) return;
    if (!current()) { close(); return; }
    if (popover.handleKeyDown(key) && popover.open && (key.key === 'ArrowDown' || key.key === 'ArrowUp') &&
        (session.control.localName === 'textarea' || !popover.syncActiveDescendant(session.control))) {
      const expected = session;
      void popover.focusActiveOption({ ownsFocus: () => session === expected && ownsFocus() });
    }
  }, { ...listeners, capture: true });
  field.addEventListener('click', sync, listeners);
  field.addEventListener('keyup', event => {
    // policy-allow(rtl-arrow-keys): symmetric keyup resync after the native text control moves the caret in its own bidi direction.
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes((event as KeyboardEvent).key)) sync();
  }, listeners);
  sync();
  return dispose;
}

/** The text-surface route: the caret and the edit go through the surface's own methods. */
function attachSurfaceTrigger(
  field: SurfaceField,
  popover: LyraMentionPopover,
  rules: readonly TriggerRule[],
): () => void {
  const Controller = field.ownerDocument.defaultView?.AbortController ?? AbortController;
  const controller = new Controller();
  const listeners = { signal: controller.signal };
  let composing = false;
  let inserting = false;
  let session: (TriggerSession & { prefix: string; value: string }) | undefined;
  const offer = candidateSource(popover);
  const focused = () => composedContains(field, activeFocusFromHost(field));
  const ownsFocus = () => {
    const active = activeFocusFromHost(field);
    return composedContains(field, active) || composedContains(popover, active);
  };
  const editable = () => !field.matches(':disabled, [readonly]');
  const close = () => {
    const active = !!session && popover.anchor === field && (session.waiting || popover.open);
    if (active) popover.open = false;
    session = undefined;
    return active;
  };
  const sync = trackTriggerFocus(field, popover, controller.signal, ownsFocus, close, () => {
    if (inserting) return;
    if (composing || !field.isConnected || !popover.isConnected || !editable() || !focused()) { close(); return; }
    const prefix = field.textBeforeCaret(SURFACE_LOOKBEHIND + SURFACE_LEAD);
    const minStart = Math.max(0, prefix.length - SURFACE_LOOKBEHIND);
    const match = matchTrigger(prefix, rules, minStart);
    if (!match) { close(); return; }
    const { rule, query } = match;
    const opening = opensAnew(popover, session, match);
    popover.anchor = field;
    popover.query = query;
    try {
      offer(rule, opening);
    } catch {
      close();
      return;
    }
    session = { prefix, query, value: field.value, rule, waiting: false };
    present(popover, session);
  });
  const live = () =>
    Boolean(
      session && field.isConnected && popover.isConnected && popover.anchor === field &&
      editable() && !composing && field.value === session.value && ownsFocus() &&
      field.textBeforeCaret(SURFACE_LOOKBEHIND + SURFACE_LEAD) === session.prefix,
    );
  const current = () => popover.open && live();
  const complete = (insert: string, replaceTrigger: boolean) => {
    if (!session || !current()) return;
    const { query, rule } = session;
    inserting = true;
    let replaced = false;
    try {
      const following = rule.closing ? field.textAfterCaret?.(rule.closing.length) ?? '' : '';
      const { text, before, after } = completionEdit(rule, insert, replaceTrigger, following);
      replaced = field.replaceBeforeCaret(query.length + before, text, after);
    } finally {
      inserting = false;
      session = undefined;
    }
    if (replaced) field.focus({ preventScroll: true });
  };
  const dispose = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    close();
    mentionBindings.delete(popover);
  };
  mentionBindings.set(popover, {
    prepare() {
      if (!current()) return undefined;
      const expected = session;
      return (text, replaceTrigger) => { if (expected === session) complete(text, replaceTrigger); };
    },
    refresh() {
      if (session?.rule.requireMatches && !inserting && (session.waiting || popover.open) && live()) present(popover, session);
    },
    dispose,
  });
  if (rules.length === 1) offer(rules[0]!, false);
  field.addEventListener('input', event => { if (!(event as InputEvent).isComposing) sync(); }, listeners);
  // The surface reports caret moves (arrow keys, pointer) as selection changes.
  field.addEventListener('lr-selection-change', sync, listeners);
  field.addEventListener('compositionstart', () => { composing = true; close(); }, listeners);
  field.addEventListener('compositionend', () => { composing = false; sync(); }, listeners);
  field.addEventListener('keydown', event => {
    const key = event as KeyboardEvent;
    if (!session || !popover.open || inserting || composing) return;
    if (!current()) { close(); return; }
    // Captured on the host, so a consumed key is default-prevented before the surface's own editing
    // handlers see it. Navigation moves real focus to the option, as for a textarea.
    if (popover.handleKeyDown(key) && popover.open && (key.key === 'ArrowDown' || key.key === 'ArrowUp')) {
      const expected = session;
      void popover.focusActiveOption({ ownsFocus: () => session === expected && ownsFocus() });
    }
  }, { ...listeners, capture: true });
  sync();
  return dispose;
}
