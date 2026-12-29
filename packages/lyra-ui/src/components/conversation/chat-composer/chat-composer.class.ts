import { SERVER_TEXTAREA_TEXT } from '../../../internal/server-textarea.js';
import { OwnedResizeObserver, readInlineSize } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { AutocorrectState, NativeTextSync, installNativeSelectionAccessors, setNativeRangeText, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import {
  html,
  nothing,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { moreIcon, sendIcon, stopIcon } from '../../../internal/icons.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
import type {
  LyraSelectionDirection,
  LyraTextWrap,
} from '../../../internal/shared-unions.js';
import {
  FormAssociated,
  isBarredFromValidation,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { lengthLimitConverter, lengthValidityFlags, lengthValidityMessage, normalizeLengthLimit, writeNativeLimit } from '../../../internal/length-constraints.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { styles } from './chat-composer.styles.js';
import { ChipsTrayController } from './chips-tray.js';
import { ToolbarCollapseController } from './toolbar-collapse.js';
import { normalizeChatComposerStatus, type ChatComposerStatus } from '../../../internal/chat-composer-status.js';
export { CHAT_COMPOSER_STATUSES, normalizeChatComposerStatus } from '../../../internal/chat-composer-status.js';
export type { ChatComposerStatus } from '../../../internal/chat-composer-status.js';
import {
  autocorrectConverter,
  literalSetConverter,
  spellcheckFromAttributeConverter,
  blankNumberConverter,
  declaredDefaultConverter,
} from '../../../internal/converters.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import {
  captureComposedFocusRepair,
  applyComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { HostDescription } from '../../../internal/host-description.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_composerLabel, LYRA_DEFAULT_promptInputAttachments, LYRA_DEFAULT_sendMessage, LYRA_DEFAULT_stopGenerating } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_tabGroupMore, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Whether the root draws itself as a bounded card — an alias of the shared {@linkcode LyraFrame},
 *  so there is one definition. Named `frame`, not `appearance`: `appearance` is the library's
 *  vocabulary for how a *control fills itself*, and using it for container chrome as well made one
 *  property name mean two unrelated things. */
export type ChatComposerFrame = LyraFrame;
/** Retained name for the shared native `<textarea wrap>` vocabulary. */
export type ChatComposerWrap = LyraTextWrap;
/** Retained name for the shared native `selectionDirection` vocabulary. */
export type ChatComposerSelectionDirection = LyraSelectionDirection;

/** Arrangement of the `start`/`end` action slots relative to the textarea. `'inline'` is a single flex row; `'stacked'` arranges them as a compact rail beside a multi-row textarea;
 *  `'below'` gives the textarea its own full-width line with `start` and `end` on one row under it. */
export type ChatComposerActionsLayout = 'inline' | 'stacked' | 'below';

const CHAT_COMPOSER_ACTIONS_LAYOUT = literalSetConverter<ChatComposerActionsLayout>(
  ['inline', 'stacked', 'below'],
  'inline'
);

/** Placement of caller-supplied toolbar controls inside the composer frame. */
export type ChatComposerToolbarPlacement = 'above' | 'actions';

const CHAT_COMPOSER_TOOLBAR_PLACEMENT = literalSetConverter<ChatComposerToolbarPlacement>(
  ['above', 'actions'],
  'above'
);

/** Logical alignment of a toolbar placed in the bottom action row. */
export type ChatComposerToolbarAlign = 'start' | 'end';

const CHAT_COMPOSER_TOOLBAR_ALIGN = literalSetConverter<ChatComposerToolbarAlign>(
  ['start', 'end'],
  'start'
);

/** What a toolbar does when its controls do not fit on one row. */
export type ChatComposerToolbarOverflow = 'wrap' | 'collapse';

const CHAT_COMPOSER_TOOLBAR_OVERFLOW = literalSetConverter<ChatComposerToolbarOverflow>(
  ['wrap', 'collapse'],
  'wrap'
);

/** Placement of the attachment chips relative to the draft. */
export type ChatComposerChipsPlacement = 'above' | 'inline';

const CHAT_COMPOSER_CHIPS_PLACEMENT = literalSetConverter<ChatComposerChipsPlacement>(
  ['above', 'inline'],
  'above'
);

export interface LyraChatComposerEventMap {
  input: InputEvent;
  change: Event;
  'lr-invalid': CustomEvent<null>;
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-stop': CustomEvent<null>;
  'lr-submit': CustomEvent<{ value: string }>;
  blur: FocusEvent;
  focus: FocusEvent;
}
class LyraChatComposerBase extends LyraElement<LyraChatComposerEventMap> {}

/**
 * `<lr-chat-composer>` — the message input for a chat/agent conversation
 * surface: an auto-resizing textarea plus a send/stop button. Form-
 * associated via the `FormAssociated` mixin (see `<lr-date-input>` for the
 * same shape), so it participates in native `<form>` submission/validation/
 * reset like any other text control — `name`/`value`/`disabled`/`required`/
 * `checkValidity()`/`reportValidity()` all come from that mixin.
 *
 * Auto-resize reads the textarea's own *computed* line-height/padding/
 * border at runtime (`resizeTextarea()`) rather than assuming a fixed
 * px-per-row constant, so it stays correct under a consumer's own font-size/
 * line-height overrides. It grows between `min-rows` and `max-rows`, then
 * switches to internal scrolling. A `ResizeObserver` on the textarea itself
 * re-runs the same fit whenever its *width* changes (a responsive
 * breakpoint, a sidebar toggling, a window resize, an orientation change)
 * even though `value`/`min-rows`/`max-rows` never did -- a narrower box
 * wraps the same text across more lines, so the previously-fitted height
 * would otherwise go stale and clip content with no scrollbar to reveal it.
 *
 * Enter-to-send (active unless `without-enter-submit` is set):
 * plain Enter submits and is prevented from inserting a newline; Shift+Enter
 * always inserts a newline no matter what; an IME composition step (checked
 * via `isComposing`, with `keyCode === 229` as a defense-in-depth fallback
 * for browsers that report `isComposing` inconsistently on the
 * compositionend-adjacent keydown) is never treated as a submit trigger;
 * and while `status` isn't `"idle"` Enter is left alone to insert a newline
 * too, rather than trying to submit again -- there is nothing meaningful to
 * submit while a previous message is still sending/streaming, and the
 * textarea deliberately stays interactive (see `disabled` below) so a user
 * can keep composing their next message in the meantime.
 *
 * Deliberately no label/hint/error chrome -- a composite chat-input control, not a labeled form
 * field; wrap it in your own layout for that context. A host `aria-label` is forwarded to the
 * internal textarea and takes precedence over the placeholder-derived name; a host
 * `aria-describedby` describes the textarea.
 *
 * `lr-submit`'s `detail.value` is always the exact, untrimmed current
 * value (`detail.value === value` at the moment it fires) -- trimming is
 * left to the consumer so it never silently diverges from what `value`
 * itself reports. Submitting does not clear `value`; the consumer clears it
 * once the submission has actually been accepted (so e.g. a failed send can
 * leave the text in place for retry).
 * `submitDisabled` lets the consumer apply its own validation policy without
 * disabling the textarea or the busy-state Stop action.
 *
 * @customElement lr-chat-composer
 * @slot toolbar - Auxiliary controls (e.g. a model or provider picker) rendered inside the frame,
 * above the chips tray and input row by default, or between start and end below the textarea
 * with toolbar-placement="actions" and actions-layout="below", sharing `[part="base"]`'s `:focus-within` affordance.
 * @slot toolbar-overflow - Reserved for `toolbar-overflow="collapse"`: the composer moves toolbar controls
 * that do not fit here and back by their `slot` attribute. Put controls in `toolbar`.
 * @slot start - Content at the logical start of the input/action layout (e.g. an attach-file trigger).
 * @slot chips - An attachment tray rendered above the input row (e.g. files queued for this message), or
 * beside the draft with `chips-placement="inline"` while all chips fit there.
 * @slot end - Overrides the built-in send/stop button entirely when it has assigned content.
 * @event input - One realm-correct native `InputEvent` relayed from the textarea for each user edit.
 * @event change - One native `Event` relayed from the textarea when its edit is committed.
 * @event lr-input - Fired on every user-driven edit of the textarea (not a programmatic `.value` assignment). `detail: { value }`.
 * @event lr-change - Fired with `detail: { value }` beside the native `change` event.
 * @event lr-submit - Fired by Enter (unless `without-enter-submit`) or the built-in button while `status="idle"` and `submitDisabled` is false. `detail: { value }`.
 * @event lr-stop - Fired by the built-in button while `status` is `"sending"` or `"streaming"` and `without-stop` is not set. No detail.
 * @event blur - One realm-correct native `FocusEvent` relayed from the textarea, preserving `relatedTarget`.
 * @event focus - One realm-correct native `FocusEvent` relayed from the textarea, preserving `relatedTarget`.
 * @event lr-invalid - The composer failed a validity check. Cancelable — preventing this alias
 *   also prevents the native `invalid` event that produced it.
 * @csspart base - The bordered root container. Drops its card chrome (border, background, padding,
 * radius) under `frame="plain"`, where the focus affordance becomes an underline on this same
 * part instead of the border-color shift.
 * @csspart toolbar - The toolbar wrapper, above attachments by default or in the bottom action row
 * with toolbar-placement="actions" and actions-layout="below". Hidden entirely when empty.
 * @csspart toolbar-overflow-button - The button that shows the folded toolbar controls. Rendered only with
 * toolbar-overflow="collapse" and visible only while controls are folded.
 * @csspart toolbar-overflow-popup - The popup holding the folded toolbar controls.
 * @csspart chips - The wrapper around the `chips` slot. Hidden entirely when the slot is empty.
 * @csspart row - The input/action layout holding the textarea, start and end, plus the toolbar
 * when toolbar-placement="actions" and actions-layout="below".
 * @csspart start - The wrapper around the `start` slot. Hidden entirely when empty.
 * @csspart textarea - The auto-resizing `<textarea>` itself.
 * @csspart end - The wrapper around the `end` slot and the built-in `action-button`.
 * @csspart send-glyph - Directional send glyph wrapper; mirrored automatically in RTL.
 * @csspart stop-glyph - Symmetric stop glyph wrapper.
 * @csspart action-button - The built-in send/stop button. Absent whenever `end` has assigned content.
 * @cssprop [--lr-chat-composer-action-bg=var(--lr-color-brand)] - Resting Send button background.
 * @cssprop [--lr-chat-composer-action-color=var(--lr-color-on-brand)] - Send glyph colour.
 * @cssprop [--lr-chat-composer-action-radius=var(--lr-radius)] - Send/Stop button corner radius.
 * @cssprop [--lr-chat-composer-action-size=auto] - Send/Stop button inline and block size, subject
 *   to the shared `--lr-icon-button-size` minimum hit target.
 * @cssprop [--lr-chat-composer-send-glyph-offset-inline=0] - Optical inline nudge of the send glyph
 *   (positive moves toward the inline end), mirrored automatically in RTL. Useful in a round button.
 * @cssprop [--lr-chat-composer-send-glyph-offset-block=0] - Optical block nudge of the send glyph.
 * @cssprop --lr-chat-composer-action-hover-bg - Send/Stop hover background. Defaults to a tint of
 *   the current Send or Stop background.
 * @cssprop --lr-chat-composer-action-active-bg - Send/Stop pressed background. Defaults to a
 *   stronger tint of the current Send or Stop background.
 * @cssprop --lr-chat-composer-action-hover-color - Send/Stop hover glyph colour. Defaults to the
 *   current Send or Stop glyph colour.
 * @cssprop --lr-chat-composer-action-active-color - Send/Stop pressed glyph colour. Defaults to the
 *   current Send or Stop glyph colour.
 * @cssprop --lr-chat-composer-action-disabled-bg - Disabled Send/Stop background. Defaults to the
 *   current Send or Stop background, with the existing disabled opacity.
 * @cssprop --lr-chat-composer-action-disabled-color - Disabled Send/Stop glyph colour. Defaults to
 *   the current Send or Stop glyph colour, with the existing disabled opacity.
 * @cssprop [--lr-chat-composer-busy-color=var(--lr-color-on-brand)] - Stop glyph colour while
 *   `status` is `"sending"` or `"streaming"`.
 * @cssprop [--lr-chat-composer-busy-bg=var(--lr-color-text-quiet)] - `action-button` background while `status` is `"sending"` or `"streaming"`. Scoped separately from the shared `--lr-color-text-quiet` token, which the `textarea` part's placeholder also reads -- overriding this recolors only the busy button, not the placeholder text too.
 * @cssprop [--lr-chat-composer-bg=var(--lr-color-surface)] - Fill of the card
 *   (`[part="base"]`) while `frame="card"`. `frame="plain"` still removes the fill entirely.
 * @cssprop [--lr-chat-composer-border-color=var(--lr-color-border)] - Resting colour of the card's
 *   border.
 * @cssprop [--lr-chat-composer-focus-border-color=var(--lr-color-brand)] - Border color while the card contains focus.
 * @cssprop [--lr-chat-composer-radius=var(--lr-radius)] - Corner radius of the card.
 *   `frame="plain"` still squares the corners.
 * @cssprop [--lr-chat-composer-shadow=none] - Box shadow of the card. The shadow stays visible
 *   while focused and is omitted under `frame="plain"`.
 * @cssprop [--lr-chat-composer-padding=var(--lr-space-s)] - Padding of the card (`[part="base"]`).
 *   `frame="plain"` still zeroes it, same as the background/border-color/radius hooks above.
 * @cssprop [--lr-chat-composer-gap=var(--lr-space-xs)] - Gap between visible sections stacked
 *   inside `[part="base"]`, including the toolbar when placed above the draft.
 * @cssprop [--lr-chat-composer-textarea-padding-block=var(--lr-space-xs)] - Space above and below the
 *   draft text inside the textarea. Raise it for a taller one-line field on touch screens.
 * @cssprop --lr-chat-composer-textarea-padding-inline - Space at the inline start and end of the draft
 *   text inside the textarea. Defaults to the browser's own textarea padding.
 * @cssprop [--lr-chat-composer-textarea-line-height=var(--lr-line-height-normal)] - Line height of the
 *   draft text. Auto-grow and `min-rows`/`max-rows` measure with it.
 * @cssprop [--lr-chat-composer-chips-gap=var(--lr-space-xs)] - CSS gap between attachment chips
 *   and between wrapped chip rows inside `[part="chips"]`. Toolbar items use `--lr-space-xs`.
 * @cssprop [--lr-chat-composer-chips-max-block-size=none] - Largest height of `[part="chips"]`. Chips
 *   that do not fit scroll inside it, and the tray is then a keyboard-reachable region.
 * @cssprop [--lr-chat-composer-focus-shadow=inset 0 calc(-1 * var(--lr-focus-ring-width)) 0 0 var(--lr-focus-ring-color)] -
 *   The `frame="plain"` focus affordance painted on `[part="base"]:focus-within`, replacing the
 *   card's border-color shift with an underline since there is no border left to recolor under
 *   `plain`. Override to reshape it (a different width/color) or set to `none` to cede focus chrome
 *   entirely to a consumer-drawn wrapper.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-chat-composer:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error. Never matches while disabled or readonly.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything. Never matches while disabled or readonly.
 * @cssstate user-valid - `valid`, but only after the user has interacted: an edit, a blur,
 * `reportValidity()`, or a submission attempt.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`, so a pristine required field is not painted red before the user acts.
 * @status stable
 * @since 4.0.0
 */
export class LyraChatComposer extends FormAssociated(LyraChatComposerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    composerLabel: LYRA_DEFAULT_composerLabel,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    promptInputAttachments: LYRA_DEFAULT_promptInputAttachments,
    sendMessage: LYRA_DEFAULT_sendMessage,
    stopGenerating: LYRA_DEFAULT_stopGenerating,
    tabGroupMore: LYRA_DEFAULT_tabGroupMore,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Placeholder text of the internal textarea; also the accessible-name fallback when `aria-label` is unset. */
  @property({ converter: declaredDefaultConverter('') }) placeholder = '';
  /** Minimum visible rows of the internal textarea (default `1`). */
  @property({ converter: blankNumberConverter(1), attribute: 'min-rows' }) minRows = 1;
  /** Maximum rows the internal textarea grows to before scrolling (default `8`). */
  @property({ converter: blankNumberConverter(8), attribute: 'max-rows' }) maxRows = 8;
  private statusValue: ChatComposerStatus = 'idle';
  /** Sending state. Invalid direct or attribute writes normalize and reflect as `idle`. */
  @property({ reflect: true })
  get status(): ChatComposerStatus {
    return this.statusValue;
  }
  set status(value: ChatComposerStatus) {
    const previous = this.statusValue;
    const normalized = normalizeChatComposerStatus(value);
    this.statusValue = normalized;
    // Lit suppresses reflection during attribute changes, so repair invalid attributes here.
    if (
      typeof value === 'string' &&
      value !== normalized &&
      this.getAttribute('status') !== normalized
    ) {
      this.setAttribute('status', normalized);
    }
    // Reflect even when the normalized value stays the same.
    this.requestUpdate('status', previous, {
      reflect: true,
      hasChanged: () => true,
    });
  }
  /** Visual chrome, on the library-wide `frame` vocabulary. `'card'` (the default) keeps the
   *  bordered, filled, padded box. `'plain'` removes the border, background, padding and corner
   *  radius, so a composer docked inside a chat panel, dialog footer or toolbar that already draws
   *  its own border doesn't double the frame. Focus stays visible either way: `plain` swaps the
   *  border-color shift for an underline across the input row, since there is no border left to
   *  recolor.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  frame: ChatComposerFrame = 'card';

  /** Arrangement of the `start`/`end` action slots relative to the textarea, on the shared
   *  literal-set pattern (`literalSetConverter`, matching `<lr-model-settings-panel>`'s `layout`).
   *  `'inline'` (the default) keeps a single flex row: one line of text is centred on the
   *  buttons, which stay at the block end once the text grows. `'stacked'` arranges `start` above
   *  `end` as a compact rail in one column, beside a `textarea` that spans both rows -- for a
   *  multi-row composer where the action buttons would otherwise stretch to the row's full
   *  cross-axis height. `'below'` puts the `textarea` on its own full-width line and `start` and
   *  `end` on one row beneath it (`start` at the inline start, `end` at the inline end, even while
   *  `start` is empty) -- the usual phone-width chat input with attach buttons; `min-rows`/
   *  `max-rows` growth and inner scrolling are unchanged. Layout only; slot content, empty-slot
   *  hiding and the built-in button are unchanged. Invalid direct or attribute values normalize and
   *  reflect as `'inline'`. */
  @property({
    reflect: true,
    attribute: 'actions-layout',
    converter: CHAT_COMPOSER_ACTIONS_LAYOUT,
  })
  actionsLayout: ChatComposerActionsLayout = 'inline';

  private toolbarPlacementValue: ChatComposerToolbarPlacement = 'above';
  /** Toolbar position. `'above'` keeps controls above attachments. `'actions'` places them between
   * start and end below the textarea only with `actionsLayout='below'`; other layouts retain the
   * upper toolbar. Invalid or removed values normalize to `'above'`.
   * @default 'above'
   */
  @property({
    reflect: true,
    attribute: 'toolbar-placement',
    converter: CHAT_COMPOSER_TOOLBAR_PLACEMENT,
  })
  get toolbarPlacement(): ChatComposerToolbarPlacement {
    return this.toolbarPlacementValue;
  }
  set toolbarPlacement(next: ChatComposerToolbarPlacement) {
    const normalized = CHAT_COMPOSER_TOOLBAR_PLACEMENT.normalizeReflected(this, 'toolbar-placement', next);
    if (this.hasUpdated && !this.hasAttribute('toolbar-placement')) {
      this.setAttribute('toolbar-placement', normalized);
    }
    const previous = this.toolbarPlacementValue;
    if (previous === normalized) return;
    this.toolbarPlacementValue = normalized;
    this.requestUpdate('toolbarPlacement', previous);
  }

  /** Aligns the toolbar controls within the bottom action row. Set to `'end'` to place them next
   * to the end actions. Applies only with `toolbar-placement="actions"` and `actions-layout="below"`.
   * Invalid or removed values normalize to `'start'`.
   * @default 'start'
   */
  @property({
    reflect: true,
    attribute: 'toolbar-align',
    converter: CHAT_COMPOSER_TOOLBAR_ALIGN,
  })
  get toolbarAlign(): ChatComposerToolbarAlign {
    return this.toolbarAlignValue;
  }
  set toolbarAlign(next: ChatComposerToolbarAlign) {
    const normalized = CHAT_COMPOSER_TOOLBAR_ALIGN.normalizeReflected(this, 'toolbar-align', next);
    if (this.hasUpdated && !this.hasAttribute('toolbar-align')) {
      this.setAttribute('toolbar-align', normalized);
    }
    const previous = this.toolbarAlignValue;
    if (previous === normalized) return;
    this.toolbarAlignValue = normalized;
    this.requestUpdate('toolbarAlign', previous);
  }

  private toolbarAlignValue: ChatComposerToolbarAlign = 'start';

  /** What the toolbar does when its controls do not fit on one row. `'wrap'` continues them on further
   *  rows. `'collapse'` keeps one row: the controls first get a `data-compact` attribute, which Lyra
   *  buttons and toggles with an icon and a label answer by hiding the label visually; trailing
   *  controls that still do not fit move into a popup behind one button. Send and Stop never move.
   *  Invalid attribute values read as `'wrap'`.
   *  @default 'wrap' */
  @property({ reflect: true, useDefault: true, attribute: 'toolbar-overflow', converter: CHAT_COMPOSER_TOOLBAR_OVERFLOW })
  toolbarOverflow: ChatComposerToolbarOverflow = 'wrap';

  /** Placement of the chips. `'above'` keeps them in a tray above the input row. `'inline'` puts them
   *  beside the draft while all of them fit there on one line, and moves them together above the draft
   *  otherwise. Invalid attribute values read as `'above'`.
   *  @default 'above' */
  @property({ reflect: true, useDefault: true, attribute: 'chips-placement', converter: CHAT_COMPOSER_CHIPS_PLACEMENT })
  chipsPlacement: ChatComposerChipsPlacement = 'above';

  private readonly toolbarCollapse = new ToolbarCollapseController(this, () => this.toolbarOverflow === 'collapse');

  private get toolbarInActions(): boolean {
    return this.actionsLayout === 'below' && this.toolbarPlacement === 'actions';
  }

  private renderedToolbarInActions = false;
  private placementFocusRepair: ComposedFocusRepairSnapshot | null = null;

  /** Turns off Enter-to-send: plain Enter inserts a newline, as Shift+Enter always does. */
  @property({ type: Boolean, reflect: true, attribute: 'without-enter-submit' })
  withoutEnterSubmit = false;

  /** Consumer-controlled validation gate for submission. While idle, disables the built-in Send
   * button and suppresses Enter/click submission without disabling the textarea. Busy Stop behavior
   * remains governed by `status` and `without-stop`. */
  @property({ type: Boolean, reflect: true, attribute: 'submit-disabled' })
  submitDisabled = false;

  /** While `status` is busy, renders a disabled Send button instead of the Stop action and never
   *  fires `lr-stop`. */
  @property({ type: Boolean, reflect: true, attribute: 'without-stop' }) withoutStop = false;

  /** Native read-only state. The textarea remains focusable/submittable but cannot be user-edited,
   * and intrinsic constraints are barred just like a native read-only textarea. */
  @property({ type: Boolean, reflect: true, attribute: 'readonly' }) readonly =
    false;
  /** Native minimum text length. Unset or invalid values impose no lower bound. */
  @property({ converter: lengthLimitConverter, attribute: 'minlength' }) minlength?: number | undefined;
  /** Native maximum text length. Unset or invalid values impose no upper bound. */
  @property({ converter: lengthLimitConverter, attribute: 'maxlength' }) maxlength?: number | undefined;

  /** Whether the text can only be read. @deprecated Use `readonly`. */
  @property({ attribute: false })
  get readOnly(): boolean { return this.readonly; }
  set readOnly(next: boolean) {
    warnDeprecatedUsage(this, 'property', 'readOnly', 'readonly');
    this.readonly = next;
  }
  /** Minimum length of the text. @deprecated Use `minlength`. */
  @property({ attribute: false })
  get minLength(): number | undefined { return this.minlength; }
  set minLength(next: number | undefined) {
    warnDeprecatedUsage(this, 'property', 'minLength', 'minlength');
    this.minlength = next;
  }
  /** Maximum length of the text. @deprecated Use `maxlength`. */
  @property({ attribute: false })
  get maxLength(): number | undefined { return this.maxlength; }
  set maxLength(next: number | undefined) {
    warnDeprecatedUsage(this, 'property', 'maxLength', 'maxlength');
    this.maxlength = next;
  }
  /** Accessible name for the internal textarea. Takes precedence over the placeholder-derived name. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @property({ converter: spellcheckFromAttributeConverter }) override spellcheck =
    true;
  /** Forwarded to the internal `<textarea>`'s own `autocapitalize`. Empty string omits the
   *  attribute (browser default). */
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Native autocorrect state. Reads are boolean; writes accept boolean or the legacy
   * `'off'`/`'false'` string vocabulary and reflect canonical `on`/`off`.
   * @default true
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }
  /** Native editing-assistance attributes forwarded to the internal textarea. */
  @property({ converter: declaredDefaultConverter('soft') }) wrap: ChatComposerWrap = 'soft';
  @property({ converter: declaredDefaultConverter('') }) autocomplete = '';
  @property({ attribute: 'inputmode', converter: declaredDefaultConverter('') }) override inputMode = '';
  @property({ attribute: 'enterkeyhint', converter: declaredDefaultConverter('') }) override enterKeyHint = '';

  private readonly slots = new SlotPresenceController(this);
  @state() private touched = false;

  @query('textarea') private textareaEl?: HTMLTextAreaElement;
  @query('[part="chips"]') private chipsEl?: HTMLElement;
  private readonly nativeText = new NativeTextSync();
  private readonly hostDescription = new HostDescription(this, () => this.input);
  private readonly resizeFrame = new OwnedFrame(this);
  private lastTextareaWidth?: number;
  private fittedTextarea?: { value: string; wrap: string; minRows: number; maxRows: number };
  private readonly textareaResizeObserver = new OwnedResizeObserver(this, entries => {
    const width = readInlineSize(entries[0]);
    if (width === undefined) return;
    if (this.lastTextareaWidth === undefined) {
      this.lastTextareaWidth = width;
      return;
    }
    if (Math.abs(width - this.lastTextareaWidth) < 0.5) return;
    this.lastTextareaWidth = width;
    if (this.value === '' && this.effectiveMinRows === 1 && !this.textareaEl?.style.height) return;
    this.fittedTextarea = undefined;
    if (!this.resizeFrame.pending) this.resizeFrame.schedule(() => this.resizeTextarea());
  });

  private get effectiveMinRows(): number {
    return finiteInteger(this.minRows, 1, 1);
  }

  /** Never less than {@link effectiveMinRows} -- an inverted min/max-rows pair (authored
   *  backwards, or a live update that shrinks `max-rows` below the current `min-rows`) still
   *  produces a usable, non-collapsed range instead of clipping the textarea to less than its own
   *  minimum. */
  private get effectiveMaxRows(): number {
    return Math.max(
      this.effectiveMinRows,
      finiteInteger(this.maxRows, this.effectiveMinRows, 1)
    );
  }

  constructor() {
    super();
    this.requestUpdate('toolbarPlacement', undefined);
    this.requestUpdate('toolbarAlign', undefined);
    installInteractionOnInvalid(this, () => { this.touched = true; });
    new ChipsTrayController(this, () => this.chipsEl ?? null, () => this.localize('promptInputAttachments'),
      () => this.chipsPlacement === 'inline' ? this.renderRoot.querySelector<HTMLElement>('.field') : null);
  }

  /** The internal native textarea for integrations that require direct DOM access. */
  get input(): HTMLTextAreaElement | null {
    return this.textareaEl ?? null;
  }

  declare selectionStart: number | null;
  declare selectionEnd: number | null;
  declare selectionDirection: ChatComposerSelectionDirection | null;

  override focus(options?: FocusOptions): void {
    if (isLiveDisabled(this)) return;
    if (this.deferFocusUntilRendered(options)) return;
    this.textareaEl?.focus(options);
  }

  override blur(): void {
    this.textareaEl?.blur();
  }

  /** Focuses the primary textarea, matching activation of the wrapped native control. */
  override click(): void {
    if (!isLiveDisabled(this)) this.focus();
  }

  /** Selects all text in the native textarea. */
  select(): void {
    this.input?.select();
  }

  /** Sets the native textarea's selection range and optional direction. */
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction: ChatComposerSelectionDirection = 'none',
  ): void {
    this.input?.setSelectionRange(start, end, direction);
  }

  setRangeText(replacement: string): void;
  setRangeText(
    replacement: string,
    start: number,
    end: number,
    selectMode?: SelectionMode
  ): void;
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectMode?: SelectionMode
  ): void {
    const textarea = this.textareaEl;
    if (!textarea) return;
    setNativeRangeText(textarea, replacement, start, end, selectMode);
    this.value = textarea.value;
    this.resizeTextarea();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasUpdated && this.toolbarInActions !== this.renderedToolbarInActions) {
      const active = activeFocusFromHost(this);
      if (isHtmlElement(active)) {
        for (const wrapper of this.renderRoot.querySelectorAll('[part="start"], [part="toolbar"]')) {
          this.placementFocusRepair = captureComposedFocusRepair(wrapper, active);
          if (this.placementFocusRepair) break;
        }
      }
    }
  }

  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.hostDescription.pending();
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  private mountTextarea(reconnecting: boolean): void {
    const textarea = this.textareaEl;
    if (textarea && this.isConnected) this.textareaResizeObserver.observe(textarea);
    if (this.value !== '' || this.effectiveMinRows > 1 || (reconnecting && textarea?.style.height)) {
      this.resizeTextarea();
    } else {
      this.fittedTextarea = { value: '', wrap: this.wrap, minRows: 1, maxRows: this.effectiveMaxRows };
    }
    this.hostDescription.sync();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.mountTextarea(false);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.mountTextarea(true);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resetTextareaResizeWork();
    this.placementFocusRepair = null;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.resetTextareaResizeWork();
    this.hostDescription.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    this.nativeText.rendered(this.textareaEl, this.value);
    if (this.hydratingServerShadow && this.textareaEl) {
      writeNativeLimit(this.textareaEl, 'minlength', normalizeLengthLimit(this.minlength));
      writeNativeLimit(this.textareaEl, 'maxlength', normalizeLengthLimit(this.maxlength));
    }
    super.updated(changed);
    this.hostDescription.sync();
    this.renderedToolbarInActions = this.toolbarInActions;
    const repair = this.placementFocusRepair;
    this.placementFocusRepair = null;
    if (repair && this.isConnected) applyComposedFocusRepair(repair);
    if (
      (changed.has('value') ||
        changed.has('minRows') ||
        changed.has('maxRows') ||
        changed.has('wrap')) &&
      this.needsTextareaResize()
    ) {
      this.resizeTextarea();
    }
    if (
      changed.has('minlength') ||
      changed.has('maxlength') ||
      changed.has('readonly')
    ) {
      this.updateValidity();
      const invalid = this.effectivelyInvalid ? 'true' : 'false';
      if (this.textareaEl && this.textareaEl.getAttribute('aria-invalid') !== invalid)
        this.textareaEl.setAttribute('aria-invalid', invalid);
    }
  }

  /** Touched and invalid. A disabled or read-only composer is barred from validation, so a custom
   *  error it retains is not announced until it is editable again. */
  private get effectivelyInvalid(): boolean {
    return this.touched && !this.internals.validity.valid && !this.isBarredFromValidation();
  }

  protected isBarredFromValidation(): boolean {
    return isBarredFromValidation(
      { effectiveDisabled: this.effectiveDisabled, readonly: this.readonly },
      this.internals
    );
  }

  protected override updateValidity(): void {
    // Every value write ends here, so a native read or edit later in the same task sees it.
    if (this.textareaEl) this.nativeText.write(this.textareaEl, this.value);
    if (this.isBarredFromValidation()) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    if (this.required && this.value === '') {
      this[SET_ANCHORED_VALIDITY](
        { valueMissing: true },
        () => this.localize('fieldRequired')
      );
      return;
    }
    // The native flags describe the host value only while the native text matches it.
    const textarea = this.textareaEl?.value === this.value ? this.textareaEl : undefined;
    const length = lengthValidityFlags(this.value, this.minlength, this.maxlength, textarea);
    this[SET_ANCHORED_VALIDITY](
      length ?? {},
      length
        ? () =>
            lengthValidityMessage(
              length,
              this.minlength,
              this.maxlength,
              (key, fallback, values) => this.localize(key, fallback, values),
              this.effectiveLocale,
            )
        : '',
    );
  }

  override formResetCallback(): void {
    this.nativeText.invalidate();
    super.formResetCallback();
    this.touched = false;
  }

  private needsTextareaResize(): boolean {
    const ta = this.textareaEl;
    const fitted = this.fittedTextarea;
    if (!ta || !fitted) return true;
    return (
      fitted.value !== this.value ||
      ta.value !== fitted.value ||
      fitted.wrap !== this.wrap ||
      fitted.minRows !== this.effectiveMinRows ||
      fitted.maxRows !== this.effectiveMaxRows
    );
  }

  /**
   * Grows/shrinks the textarea between `min-rows` and `max-rows`, reading
   * the *computed* line-height/padding/border back out of the element at
   * call time instead of assuming a fixed px-per-row figure -- correct
   * whatever font-size/line-height a consumer's own CSS ends up applying.
   * Past `max-rows` the box stops growing and switches to internal
   * scrolling (`overflow-y: auto`).
   */
  private resizeTextarea(): void {
    const ta = this.textareaEl;
    if (!ta || !this.isConnected) return;
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    const cs = view.getComputedStyle(ta);
    const lineHeight =
      parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
    if (!Number.isFinite(lineHeight) || lineHeight <= 0) return;
    const paddingBlock =
      (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const borderBlock =
      (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    const minRows = this.effectiveMinRows;
    const maxRows = this.effectiveMaxRows;
    const minHeight = lineHeight * minRows + paddingBlock + borderBlock;
    const maxHeight = lineHeight * maxRows + paddingBlock + borderBlock;

    let contentHeight: number;
    if (ta.value === '') {
      // Ignore wrapped placeholder text for empty drafts without forcing a layout reset.
      contentHeight = minHeight;
    } else {
      // Clear the applied height so deleting wrapped text can shrink the textarea.
      ta.style.height = 'auto';
      // Compare border-box heights.
      contentHeight = ta.scrollHeight + borderBlock;
      if (this.lastTextareaWidth === undefined) {
        this.lastTextareaWidth = ta.getBoundingClientRect().width;
      }
    }
    const next = Math.min(Math.max(contentHeight, minHeight), maxHeight);
    ta.style.height = `${next}px`;
    ta.style.overflowY = contentHeight > maxHeight ? 'auto' : 'hidden';
    // Half a line of slack absorbs scrollHeight's integer rounding.
    const multiline = next > lineHeight * 1.5 + paddingBlock + borderBlock;
    this.renderRoot.querySelector('[part="row"]')?.toggleAttribute('data-multiline', multiline);
    this.fittedTextarea = { value: ta.value, wrap: this.wrap, minRows, maxRows };
  }

  private resetTextareaResizeWork(): void {
    this.textareaResizeObserver.clear();
    this.resizeFrame.cancel();
    this.fittedTextarea = undefined;
    this.lastTextareaWidth = undefined;
  }

  private onTextareaEdit = (event: Event): void => {
    if (isLiveDisabled(this) || this.readonly) {
      event.stopPropagation();
      return;
    }
    // The typed events report this text, also when a native listener replaces the value.
    const { value } = event.target as HTMLTextAreaElement;
    this.value = value;
    const input = event.type === 'input';
    if (input) this.resizeTextarea();
    relayNativeEvent(this, event);
    if (input) this.emit('lr-input', { value });
    else this.emit('lr-change', { value });
  };

  private onTextareaKeyDown = (e: KeyboardEvent): void => {
    if (isLiveDisabled(this) || e.defaultPrevented || e.key !== 'Enter' || e.shiftKey || this.withoutEnterSubmit ||
        this.status !== 'idle' || shouldIgnoreNavigationKey(e)) return;
    e.preventDefault();
    if (isRepeatedActivationKey(e)) return;
    this.submit();
  };

  private onActionClick = (): void => {
    if (isLiveDisabled(this)) return;
    if (this.status === 'idle') {
      this.submit();
    } else if (!this.withoutStop) {
      this.emit('lr-stop', null);
    }
  };

  private submit(): void {
    if (this.submitDisabled || isLiveDisabled(this) || this.status !== 'idle')
      return;
    this.emit('lr-submit', { value: this.value });
  }

  private onTextareaBlur = (event: FocusEvent): void => {
    // Disabling a focused textarea can trigger blur synchronously during the update.
    if (!isLiveDisabled(this)) this.touched = true;
    relayNativeEvent(this, event);
  };

  private onTextareaFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private renderActionButton(): TemplateResult {
    const busy = this.status !== 'idle';
    const showStop = busy && !this.withoutStop;
    return html`
      <button
        part="action-button"
        type="button"
        aria-label=${showStop
          ? this.localize('stopGenerating')
          : this.localize('sendMessage')}
        ?disabled=${this.effectiveDisabled ||
        (busy ? this.withoutStop : this.submitDisabled)}
        @click=${this.onActionClick}
      >
        <span part=${showStop ? 'stop-glyph' : 'send-glyph'}>
          ${showStop ? stopIcon() : sendIcon()}
        </span>
      </button>
    `;
  }

  private renderToolbar(): TemplateResult {
    if (this.toolbarOverflow !== 'collapse') {
      return html`<div part="toolbar" ?hidden=${!this.slots.has('toolbar')}>
        <slot name="toolbar"></slot>
      </div>`;
    }
    const { hasFolded, popupOpen, toggle, update, onFocusIn, onFocusOut } = this.toolbarCollapse;
    const more = this.localize('tabGroupMore');
    return html`<div
      part="toolbar"
      ?hidden=${!this.slots.has('toolbar') && !hasFolded}
      @slotchange=${update}
      @focusin=${onFocusIn}
      @focusout=${onFocusOut}
    >
      <slot name="toolbar"></slot>
      <button
        part="toolbar-overflow-button"
        type="button"
        aria-label=${more}
        aria-expanded=${popupOpen ? 'true' : 'false'}
        aria-controls="toolbar-overflow-popup"
        ?data-idle=${!hasFolded}
        ?disabled=${this.effectiveDisabled}
        @click=${toggle}
      >${moreIcon()}</button>
      <div
        part="toolbar-overflow-popup"
        id="toolbar-overflow-popup"
        role="group"
        aria-label=${more}
        ?hidden=${!popupOpen}
      ><slot name="toolbar-overflow"></slot></div>
    </div>`;
  }

  private renderChips(): TemplateResult {
    return html`<div part="chips" ?hidden=${!this.slots.has('chips')}>
      <slot name="chips"></slot>
    </div>`;
  }

  private renderStart(): TemplateResult {
    return html`<span part="start" ?hidden=${!this.slots.has('start')}>
      <slot name="start"></slot>
    </span>`;
  }

  /** @internal */
  [SERVER_TEXTAREA_TEXT](): string {
    return this.value;
  }

  override render(): TemplateResult {
    return html`
      <div part="base">
        ${this.toolbarInActions ? nothing : this.renderToolbar()}
        ${this.chipsPlacement === 'inline' ? nothing : this.renderChips()}
        <div part="row">
          ${this.toolbarInActions ? nothing : this.renderStart()}
          <div class="field">${this.chipsPlacement === 'inline' ? this.renderChips() : nothing}<textarea
            part="textarea"
            aria-label=${this.accessibleLabel === '' ? '' :
              normalizeLabel(this.accessibleLabel) ?? normalizeLabel(this.placeholder) ?? this.localize('composerLabel')}
            aria-required=${this.required ? 'true' : 'false'}
            aria-invalid=${live(
              this.effectivelyInvalid
                ? 'true'
                : 'false'
            )}
            spellcheck=${this.spellcheck}
            autocapitalize=${this.autocapitalize || nothing}
            autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
            wrap=${this.wrap}
            autocomplete=${this.autocomplete || nothing}
            inputmode=${this.inputMode || nothing}
            enterkeyhint=${this.enterKeyHint || nothing}
            minlength=${normalizeLengthLimit(this.minlength) ?? nothing}
            maxlength=${normalizeLengthLimit(this.maxlength) ?? nothing}
            dir=${this.value ? 'auto' : nothing}
            .value=${live(this.value)}
            placeholder=${this.placeholder}
            rows=${this.effectiveMinRows}
            ?required=${this.required}
            ?disabled=${this.effectiveDisabled}
            ?readonly=${this.readonly}
            @input=${this.onTextareaEdit}
            @change=${this.onTextareaEdit}
            @keydown=${this.onTextareaKeyDown}
            @focus=${this.onTextareaFocus}
            @blur=${this.onTextareaBlur}
          ></textarea></div>
          ${this.toolbarInActions ? this.renderStart() : nothing}
          ${this.toolbarInActions ? this.renderToolbar() : nothing}
          <span part="end">
            <slot name="end"></slot>
            ${this.slots.hasResolved('end') ? nothing : this.renderActionButton()}
          </span>
        </div>
      </div>
    `;
  }
}

installNativeSelectionAccessors(LyraChatComposer.prototype, host => host.input, { methods: false });

declare global {
  interface HTMLElementTagNameMap {
    'lr-chat-composer': LyraChatComposer;
  }
}
