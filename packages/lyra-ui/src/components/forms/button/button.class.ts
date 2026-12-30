import { WeakList } from '../../../internal/weak-list.js';
import { FormControlCoreController, reflectFormName } from '../../../internal/form-control-controller-core.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import {
  FORM_CONTROL_LABEL_FACTORY,
  LyraElement,
} from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { installFormControlInternalsCapture } from '../../../internal/form-control-label-core.js';
import { isSingleGraphic } from '../../../internal/slot-content.js';
import { chevronIcon, spinnerIcon } from '../../../internal/icons.js';
import type { IconOnlyLabelObserver } from '../../../internal/icon-only-content.js';
import { safeActionLinkHref, safeDocumentNavigationUrl, safeDownloadHref } from '../../../internal/safe-url.js';
import {
  syncAriaControlsElements,
} from '../../../internal/aria-reflection.js';
import type { NativeControlDescriptionLease } from '../../../internal/native-control-description.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { variants } from '../../../internal/variants.styles.js';
import { effectiveSemanticVariant } from '../../../internal/semantic-variant.js';
import {
  requiredSizeConverter,
  type LyraAppearance,
  type LyraSize,
  type LyraVariant,
} from '../../../internal/variants.js';
import { styles } from './button.styles.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import {
  getFormOwner,
  setFormOwner,
  type FormOwnerValue,
} from '../../../internal/direct-form-associated.js';
import {
  VALIDITY_ANCHOR,
} from '../../../internal/anchored-validity.js';
import { setCustomState, syncValidityStates } from '../../../internal/custom-states.js';
import { literalSetConverter, omittedEmptyStringConverter, optionalStringConverter } from '../../../internal/converters.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import {
  currentValidityValidator,
  type LyraFormValidator,
} from '../form-validator.js';
import { deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { appendOf, containsOf, getRootNodeOf, hasDefaultSlotElementChild, requestFormSubmit, resetForm } from '../../../internal/safe-dom-read.js';
import { authoredButtonLabel, createButtonExternalLabelController } from './button-external-label.js';
import { deferClick } from '../../../internal/deferred-click.js';
import { findDefaultButton, isImplicitSubmission, LINK_MODE } from '../../../internal/submit-on-enter.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

let internalsCaptureInstalled = false;

type ButtonExtras = typeof import('./button-extras-runtime.js')['_be'];
let buttonExtras: ButtonExtras | undefined;
let buttonExtrasLoad: Promise<void> | undefined;
let pendingButtonExtras: WeakList<LyraButton> | undefined;

// An update waiting for the import must not keep an abandoned document alive either.
async function afterButtonExtras(ref: WeakRef<LyraButton>, result: boolean): Promise<boolean> {
  await buttonExtrasLoad;
  const host = ref.deref();
  return host?.isUpdatePending ? host.updateComplete : result;
}

type ButtonAdornmentKind = 'graphic' | 'content';

/** Alias of the library's one semantic-tone vocabulary, kept as an exported name so existing
 *  imports of `ButtonVariant` keep resolving while `internal/variants.ts` holds the only
 *  definition. */
export type ButtonVariant = LyraVariant | 'default' | 'primary' | 'text';
/** The shared appearance vocabulary (`accent`/`filled`/`outlined`/`filled-outlined`/`plain`) plus
 *  this component's two own tiers, `link` and `quiet`. */
export type ButtonAppearance = LyraAppearance | 'link' | 'quiet';
export type ButtonType = 'button' | 'submit' | 'reset';
/** Toggle state for the internal native button; `null` leaves toggle mode unset. */
export type ButtonPressedState = boolean | 'mixed' | null;
/** Native `formenctype` vocabulary, applied to the submission this button triggers. */
export type ButtonFormEnctype =
  | 'application/x-www-form-urlencoded'
  | 'multipart/form-data'
  | 'text/plain';
/** Native `formmethod` vocabulary. `'dialog'` closes an ancestor `<dialog>` instead of submitting. */
export type ButtonFormMethod = 'get' | 'post' | 'dialog';

/** Native inputs where Enter is not implicit submission from a text field. */
const NON_TEXT_INPUT = /^(?:button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/;
const BUTTON_TYPE = /* @__PURE__ */ literalSetConverter<ButtonType>(['button', 'submit', 'reset'], 'button');
const BUTTON_APPEARANCE = /* @__PURE__ */ literalSetConverter<ButtonAppearance>(
  ['accent', 'filled', 'outlined', 'filled-outlined', 'plain', 'quiet', 'link'],
  'accent',
);
const PRESSED_TOKENS: ReadonlySet<string> = /* @__PURE__ */ new Set(['true', 'false', 'mixed']);
const CURRENT_TOKENS: ReadonlySet<string> = /* @__PURE__ */ new Set(['page', 'step', 'location', 'date', 'time', 'true', 'false']);
export interface LyraButtonEventMap {
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-invalid': CustomEvent<null>;
}

/**
 * `<lr-button>` — a generic action-button primitive. Renders an internal native
 * `<button part="base">`. `type="submit"`/`type="reset"`
 * are handled by this component itself via the host's associated form — a shadow-internal
 * native `<button type="submit">` does not participate in an ancestor light-DOM form's submission
 * on its own, since form-submitter semantics don't cross the shadow boundary.
 * Submit and reset remain default actions of the composed native `click`: any listener on that
 * click path can call `preventDefault()` to veto them, while stopping propagation alone does not.
 * Form-level `submit`/`reset` cancellation remains a separate, later veto point.
 *
 * A submit button that carries `name`/`value` or any of the `form*` submission overrides
 * (`formaction`/`formenctype`/`formmethod`/`formnovalidate`/`formtarget`) submits through a
 * transient native `<button type="submit">` inserted directly after the host (or appended to an
 * external `form` owner), used as
 * `requestSubmit()`'s submitter and removed again in the same synchronous step. That is what makes
 * the name/value pair reach the submitted `FormData` and the overrides reach the real submission:
 * `requestSubmit()` can only take a submitter the form actually owns, and a custom element is never
 * one. While that submitter exists it *is* the form's submitter, so `SubmitEvent.submitter` is the
 * transient native button rather than this host. With none of those properties set, submission
 * stays a plain `requestSubmit()` with a `null` submitter.
 *
 * When `href` is set to a safe link URL (`http:`/`https:`/`blob:`/`mailto:`/`tel:`/`sms:`/relative —
 * see `safeActionLinkHref`, or `safeDownloadHref` which drops `mailto:`, `tel:` and `sms:` when
 * `download` is set) the root
 * renders as a real `<a part="base" href=…>` instead — for a link styled
 * as a button (e.g. a CTA). Native navigation is then the anchor's own activation, so the
 * submit/reset click handler and `type` (submit/reset) have no effect in that mode. When the
 * button is disabled (its own `disabled` or an ancestor `<fieldset disabled>`) the anchor renders
 * with `aria-disabled="true"`, **no `href`** and no `tabindex` — an href-less anchor is not
 * focusable or navigable, so a disabled (or loading) link button genuinely cannot be activated
 * (unlike a bare `aria-disabled` on a still-navigable link), and its clicks do not reach host
 * listeners. It also dims to `--lr-opacity-disabled` with a
 * `not-allowed` cursor and drops its hover/press feedback, exactly as the native `<button>` path
 * does — an `<a>` can never match the `:disabled` pseudo-class, so that arm of the disabled
 * styling is keyed off `aria-disabled` instead. An unsafe/unparseable `href` falls back to the
 * native `<button>`.
 *
 * `accessibleLabel` (attribute `aria-label`) is forwarded reactively to the internal button/anchor
 * as a literal string (for an icon-only button with no visible label). An explicitly empty value
 * is forwarded; a whitespace-only one counts as absent, so slotted text or an associated external
 * `<label>` names the button.
 *
 * Submit/reset run after every click listener had its turn: a listener that disables the button or
 * its fieldset, detaches it, or gives it an `href` cancels the action, while `type` and the form
 * owner are read when it runs, as a native button reads them. Host `aria-describedby`
 * IDREFs are resolved through `ariaDescribedByElements`; external `aria-labelledby` is not copied
 * across the shadow boundary.
 * Description targets follow same-ID replacement, removal, reinsertion, reconnection and document
 * adoption, including transitions between the native button and anchor.
 * Host `aria-haspopup`, `aria-expanded` and `aria-keyshortcuts` values are likewise forwarded to the internal semantic
 * control. The non-reflected `pressed` property (`true`, `false`, `mixed`, or `null`) supports
 * button toggles without putting `aria-pressed` on the generic host. A host `aria-pressed`
 * attribute remains supported for compatibility when `pressed` is `null`; `aria-current`
 * (`page`, `step`, `location`, `date`, `time`, `true`, `false`) supports current navigation.
 * These states follow attribute changes, removal and button/link replacement without changing
 * the native role. Empty or unsupported state tokens are omitted from the internal control.
 * When host `aria-controls` names elements in the host's own root, the controls
 * relationship is resolved onto the internal control through the reflected element-reference API
 * so it remains valid across this component's shadow boundary. Assigning that relationship
 * intentionally clears the serialized `aria-controls` value; read `ariaControlsElements` in a
 * supporting browser. Browsers without that API retain the forwarded string attribute as a
 * best-effort fallback.
 * Circle and automatically detected icon-only buttons keep the shared
 * `--lr-icon-button-size` minimum target in every `size` tier; the tier still scales their glyph
 * and chrome, but cannot collapse the clickable box below that floor.
 * In a constrained row the default-slot label ellipsizes (set `wrap` for a multi-line label
 * instead). Text and mixed `start`/`end` adornments are capped at 40% of the row. A single
 * slotted icon, SVG or image keeps its intrinsic width up to the available row width.
 * A detected icon-only label has no text to ellipsize, so it does not clip paint: a glow drawn
 * around the glyph (such as `gemstoneSelectedGlyphStyles`' drop-shadow halo on a
 * `data-lr-gemstone-selected` wrapper) reaches past the label box instead of being cut to a
 * square. A text label, including one beside a glowing glyph, keeps the truncation clip, and the
 * `start`/`end` wrappers always clip, so slot a glowing glyph into the default slot on its own.
 * The label does **not** grow to fill a stretched button: icon and label centre together under
 * `--lr-button-justify`. A `with-caret` button, and one with an `end`/`suffix` adornment, keep the
 * old growing label so that trailing affordance stays pinned to the trailing content edge;
 * `--lr-button-label-grow` overrides both directions.
 *
 * A `data-compact` attribute, which a crowded toolbar sets, shows only the icon in `start` (one `lr-icon`,
 * `svg` or `img`); the label stays in the accessibility tree as the name. Without such an icon nothing changes.
 *
 * @customElement lr-button
 * @event focus - Native focus relayed once from the internal button or anchor.
 * @event blur - Native blur relayed once from the internal button or anchor.
 * @event lr-invalid - The button failed a validity check. Cancelable; preventing it also prevents
 *   the native `invalid` event's default validation UI.
 * @slot - Default slot: the button's label content.
 * @slot start - Leading icon/content, rendered before the label.
 * @slot prefix - Shoelace alias for `start`, rendered through the same wrapper.
 * @slot end - Trailing icon/content, rendered after the label.
 * @slot suffix - Shoelace alias for `end`, rendered through the same wrapper.
 * @attr form - ID of an external form owner. The `form` property still reads as the resolved form.
 * @attr aria-pressed - Compatibility toggle state forwarded to the internal button when `pressed`
 *   is `null`: true, false or mixed. Prefer the `pressed` property for new toggle buttons.
 * @attr aria-current - Current-item state forwarded reactively to the internal control: page, step, location, date, time, true or false.
 * @attr rel - Independently settable author relationship tokens (no default). `opener` is always
 *   stripped, and any `target` force-adds the non-removable `noopener noreferrer` guard.
 * @csspart base - Compatibility name for the internal control; use `button`.
 * @csspart button - The internal native `<button>` (or an `<a>` for a safe link). It is the same
 *   node as `base`. Circle and icon-only states retain the shared minimum icon-button target.
 * @csspart label - The default-slot label wrapper. It clips and ellipsizes a text label; in the
 *   detected icon-only state it leaves paint overflow visible so a glyph's glow is not cut off.
 * @csspart start - The `start` slot wrapper.
 * @csspart prefix - Shoelace alias for `start`; both names are on the same wrapper.
 * @csspart end - The `end` slot wrapper.
 * @csspart suffix - Shoelace alias for `end`; both names are on the same wrapper.
 * @csspart caret - The decorative dropdown chevron, present only while `withCaret` is `true`.
 * @csspart spinner - The loading spinner, present only while `loading` is `true`.
 * @cssprop [--lr-button-label-wrap=nowrap] - Inherited label wrapping, so a container can make every button
 *   in an action row wrap: set `normal` on the row. The default `nowrap` keeps the single-line,
 *   ellipsized label. The per-button `wrap` attribute still wins and additionally lets a glow
 *   overflow the label box.
 * @cssprop [--lr-button-width=100%] - Inline size of the internal button. The host
 * defaults it to `100%` so the native button follows the host's own width; override to
 * `auto` (or any other value) for a compact inline composition. `appearance="link"` defaults
 * to `auto` and honours an explicitly set value.
 * @cssprop [--lr-button-hover-base=var(--lr-color-surface)] - The colour the hover and press
 * mixes move away from. Each painted appearance re-points it at its own fill
 * (`--lr-button-fill` for `filled`/`filled-outlined`, `--lr-button-accent-fill` for `accent`); the
 * chrome-less tiers (`outlined`, `plain`, `quiet`, `link`) paint nothing, so they mix from the page
 * surface. Set it alongside `--lr-button-outlined-fill` when you tint an outlined button.
 * @cssprop [--lr-button-hover-bg=color-mix(in oklab, var(--lr-button-hover-base), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] -
 * Background of a non-disabled button while hovered.
 * @cssprop [--lr-button-active-bg=color-mix(in oklab, var(--lr-button-hover-base), var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 * Background while a non-disabled button is pressed — the same mix at the stronger
 * `--lr-color-mix-active` share, so the pressed state reads as more than the hover.
 * `appearance="link"` moves its text colour by these two shares instead of taking a background.
 * @cssprop --lr-button-pressed-bg - Alias fallback for `--lr-button-active-bg` while a non-disabled
 *   button is pressed. **Undeclared by default**; `--lr-button-active-bg` wins when both are set.
 * @cssprop [--lr-button-plain-bg=transparent] - Resting background of `appearance="plain"`.
 * @cssprop [--lr-button-link-underline-offset=var(--lr-size-0-15rem)] - `text-underline-offset` of
 *   `appearance="link"`.
 * @cssprop --lr-button-hover-color - Text color of a non-disabled button while hovered or pressed.
 * **Undeclared by default**. Quiet and chromatic plain text move toward body text during hover
 * and press to retain contrast against the moving fill; other appearances keep their resting
 * foreground. An explicit override takes precedence in both pointer states.
 * Link appearance uses its own `--lr-button-link-hover-color` and `--lr-button-link-active-color`.
 * @cssprop --lr-button-link-hover-color - Hovered link text color. Defaults to a hover mix of the link accent.
 * @cssprop --lr-button-link-active-color - Pressed link text color. Defaults to a press mix of the link accent.
 * @cssprop --lr-button-hover-border-color - Border color of a non-disabled button while hovered.
 * **Undeclared by default**, so it falls back to whatever border colour the active `appearance`
 * already paints at rest — every appearance's current hover border is unchanged until this is set.
 * `appearance="link"` renders with no border (`border: 0`) at every state, so this has no visible
 * effect there.
 * @cssprop [--lr-button-active-scale=0.9875] - `transform: scale()` factor applied while a
 * non-disabled button is pressed.
 * @cssprop [--lr-button-spinner-duration=var(--lr-duration-ambient) linear] - Timing of the `loading` spinner.
 * @cssprop [--lr-button-accent=var(--lr-color-fill-loud)] - Text/glyph color for the chrome-less
 * appearances (`outlined`, `plain`, `link`), i.e. the active `variant`'s loud fill used as a
 * foreground. `variant="neutral"` is the one exception: its loud fill is a mid grey picked to carry
 * light text, so borrowing it as text on the page surface would wash out every plain and link
 * button — neutral keeps `--lr-color-text`.
 * @cssprop [--lr-button-fill=var(--lr-color-fill-quiet)] - Background of `appearance="filled"`:
 * the active `variant`'s quiet tint, i.e. a secondary-action fill that is visibly a fill rather
 * than the page surface. Follows `variant` through the shared semantic grid.
 * @cssprop [--lr-button-on-fill=var(--lr-color-on-quiet)] - Text color on top of
 * `--lr-button-fill`, the grid's guaranteed-legible foreground for that tint.
 * @cssprop [--lr-button-accent-fill=var(--lr-color-fill-loud)] - Background of
 * `appearance="accent"` (and its border color): the active `variant`'s loud fill, the one primary
 * action in a view.
 * @cssprop [--lr-button-accent-on-fill=var(--lr-color-on-loud)] - Text color on top of
 * `--lr-button-accent-fill`, the grid's guaranteed-legible foreground for that fill.
 * @cssprop [--lr-button-border=var(--lr-color-border-normal)] - Border color of the internal
 * button, from the active `variant`'s row of the shared semantic grid.
 * @cssprop [--lr-button-border-width=var(--lr-border-width-thin)] - Border width of the internal
 * button across bordered and `plain` appearances (`appearance="link"` keeps `border: 0`).
 * @cssprop [--lr-button-outlined-border=var(--lr-color-border-strong)] - Border color of
 * `appearance="outlined"` and `appearance="filled-outlined"`, which overrides `--lr-button-border`.
 * @cssprop [--lr-button-outlined-fill=transparent] - Background of `appearance="outlined"`.
 * Transparent by default; set it to tint the button (e.g. a faint surface wash behind the outline)
 * without a `::part(base)` rule. Like `--lr-button-quiet-*`, it is deliberately *not* swapped per
 * `variant`. The hover and press mixes read `--lr-button-hover-base`, which this tier leaves on the
 * page surface, so set both together when you tint an outlined button.
 * @cssprop [--lr-button-quiet-border=var(--lr-color-border)] - Border color of
 * `appearance="quiet"`.
 * @cssprop [--lr-button-quiet-color=var(--lr-color-text-quiet)] - Text color of
 * `appearance="quiet"`.
 * @cssprop [--lr-button-size-2xs=var(--lr-form-control-height-2xs)] - `min-block-size` at
 * `size="2xs"`. Since 8.0.0 the whole scale comes from the shared form-control ladder
 * (`internal/sizes.styles.ts`), so ordinary single-row controls share the same minimum-height
 * floor. A composed control can still grow to preserve an action's hit target or fit its content.
 * @cssprop [--lr-button-size-xs=var(--lr-form-control-height-xs)] - `min-block-size` at `size="xs"`.
 * @cssprop [--lr-button-size-s=var(--lr-form-control-height-s)] - `min-block-size` at `size="s"`
 * (and at the `size="small"` spelling).
 * @cssprop [--lr-button-size-m=var(--lr-form-control-height-m)] - `min-block-size` at `size="m"`
 * (and at `size="medium"`), the default tier.
 * @cssprop [--lr-button-size-l=var(--lr-form-control-height-l)] - `min-block-size` at `size="l"`
 * (and at `size="large"`).
 * @cssprop [--lr-button-size-xl=var(--lr-form-control-height-xl)] - `min-block-size` at `size="xl"`.
 * @cssprop [--lr-button-padding-block=var(--lr-form-control-padding-block)] - Block padding of the
 * internal button, taken from the active `size` tier of the shared ladder. Override it to retune a
 * tier without a `::part(base)` rule; `appearance="link"` ignores it (it renders with zero padding).
 * @cssprop [--lr-button-padding-inline=var(--lr-form-control-padding-inline)] - Inline padding of
 * the internal button, from the active `size` tier. `appearance="link"` ignores it.
 * @cssprop [--lr-button-font-family=inherit] - Font family of the internal button or link.
 * @cssprop [--lr-button-font-weight=var(--lr-font-weight-semibold)] - Font weight of the label.
 * @cssprop [--lr-button-line-height=inherit] - Line height of the internal button, in every
 *   appearance including `link`.
 * @cssprop [--lr-button-link-text-decoration=underline] - `text-decoration` of `appearance="link"`
 *   at rest; `none` drops the underline.
 * @cssprop [--lr-button-link-hover-text-decoration=underline] - `text-decoration` of an enabled
 *   `appearance="link"` under the pointer. Set the resting token to `none` and leave this one unset
 *   to show the underline on hover only.
 * @cssprop [--lr-button-link-min-height=0] - Minimum block size of `appearance="link"`, which
 *   otherwise has no height floor (for example `var(--lr-size-24px)` for a tappable inline link).
 * @cssprop [--lr-button-font-size=var(--lr-form-control-font-size)] - Font size of the internal
 * button, from the active `size` tier. `appearance="link"` ignores it and inherits the ambient font
 * instead.
 * @cssprop [--lr-button-min-height=var(--lr-form-control-height)] - The active tier's
 * `min-block-size` floor, resolved through that tier's own `--lr-button-size-*` token, and used as
 * the fallback when `--lr-button-height` is unset.
 * @cssprop --lr-button-height - Exact height of the internal button. **Undeclared by default** — so
 * the button keeps the active tier's `min-block-size` floor and an `auto` height, exactly as
 * before. Set it (e.g. to pin the button to a fixed toolbar row) to both floor *and* cap the
 * height. Never declare it as `auto`: a declared value wins over the `var()` fallback arm and would
 * make every tier's floor dead code. `appearance="link"` ignores it.
 * @cssprop [--lr-button-min-inline-size=var(--lr-size-1-5rem)] - Minimum inline size of the internal
 * button, which grows the host with it (for example `8rem` so a short "Cancel" and a longer "Save"
 * end equal width). Defaults to `24px` (`var(--lr-size-1-5rem)`) on fine pointers and `44px` on
 * coarse pointers for non-link buttons so compact `2xs` buttons stay within target-size minimums;
 * `appearance="link"` defaults to `0`.
 * @cssprop [--lr-button-gap=var(--lr-form-control-gap)] - Gap between the icon/label and any
 * slotted content in the internal button. Constant across the ladder's tiers. Override it to retune
 * without a `::part(base)` rule.
 * @cssprop [--lr-button-justify=center] - `justify-content` of the internal button's row. With the
 * label no longer growing by default, this is what positions the whole icon+label pair inside a
 * stretched control: `flex-start` packs it against the leading edge, `space-between` pushes the
 * adornments apart.
 * @cssprop [--lr-button-label-grow=0] - `flex-grow` of `[part="label"]`. `0` (the default) lets the
 * label shrink-wrap its text so `--lr-button-justify` positions the real content; `1` restores the
 * pre-16.0.0 behaviour where the label absorbed every spare pixel of a stretched button. It also
 * overrides the automatic grow a `with-caret`/`end`-adornment button applies, so `0` opts those
 * rows out of pinning their trailing affordance.
 * @cssprop [--lr-button-radius=var(--lr-form-control-radius)] - Corner radius of the internal
 * button, from the active `size` tier of the shared ladder (the two tightest tiers take a smaller
 * radius, since a 6px corner on a 20px-tall control reads as a lozenge). `appearance="link"`
 * ignores it (it renders with zero radius). `pill` changes the private default to
 * `--lr-radius-pill`; an inherited or direct `--lr-button-radius` still wins.
 * @cssprop [--lr-button-caret-display=inline-flex] - Display mode of `[part="caret"]`; set `none`
 * to hide the dropdown chevron responsively via CSS.
 * @cssprop [--lr-button-caret-size=var(--lr-size-0-75em)] - Font size of the `with-caret` chevron,
 * i.e. its rendered glyph box. Relative to the button's own font size, so it follows every `size`
 * tier without a per-tier rule.
 * @cssprop --lr-button-shadow - Box shadow of the internal button. **Undeclared by default**, so
 * `box-shadow` falls back to `none`. Set it (e.g.
 * an elevated/floating action button) without a `::part(base)` rule. `appearance="link"` always
 * renders with no shadow regardless of this token — a zero-chrome inline link has no box to elevate.
 * @cssstate disabled - The button is disabled directly, by a fieldset, or by `loading`.
 * @cssstate icon-button - The default slot contains one icon-like element and no visible text. A
 * visually hidden label (`<lr-visually-hidden>`, `hidden`/`display: none`/`visibility: hidden`, or
 * the standard absolutely-positioned `clip-path: inset(50%)` algorithm) does not count as content,
 * so the recommended icon-plus-screen-reader-name shape still gets the square treatment.
 * @cssstate link - A safe `href` currently renders the native anchor mode.
 * @cssstate loading - The button is showing its loading spinner.
 * @cssstate required - `required` is set.
 * @cssstate optional - `required` is not set.
 * @cssstate valid - The button satisfies its constraints. Neither `valid` nor `invalid` is set while
 * it is barred from validation (disabled, loading or rendering a link).
 * @cssstate invalid - The button fails its constraints (a required empty `value` or a custom error).
 * @cssstate user-valid - Valid after the user activated the button, a form submission or a validity
 *   report; a form reset clears it. A disabled, loading or link button never counts as activated.
 * @cssstate user-invalid - Invalid after that same activation, submission or report; a form reset
 *   clears it.
 * @status stable
 * @since 4.0.0
 */
export class LyraButton extends LyraFormControlElement<LyraButtonEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraButton>[] {
    return [
      currentValidityValidator(
        'required',
        'disabled',
        'loading',
        'href',
        'value'
      ),
    ];
  }
  // `sizes` supplies the one form-control ladder (both the `s`/`m`/`l` and the `small`/`medium`/
  // `large` spellings of every tier); `variants` re-points the nine generic colour slots at the
  // active `variant`'s row of the semantic grid. Between them this component needs no per-tier and
  // no per-variant block of its own.
  static override styles = [LyraElement.styles, sizes, variants, styles];
  // A button is form-associated so it is discoverable through form.elements. The generic
  // FormAssociated mixin is intentionally not used: action buttons do not have its value,
  // name, or required semantics. `disabled` is still hardened the same way the mixin-based
  // controls are (synchronous accessor + `formDisabledCallback`), since an ancestor
  // `<fieldset disabled>` must still cascade into this component the same way it would a
  // native `<button>` -- see `effectiveDisabled` below.
  static formAssociated = true;
  /** @internal */
  static [FORM_CONTROL_LABEL_FACTORY] = createButtonExternalLabelController;

  static override properties = {
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    name: {
      reflect: true,
      noAccessor: true,
      converter: omittedEmptyStringConverter,
    },
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
  };

  #fieldsetDisabled = false;
  #disabled = false;
  #name = '';
  #value = '';
  #required = false;
  #variant: LyraVariant = 'neutral';
  #type: ButtonType = 'button';
  #lastButtonStateKey = -1;
  #lastValidityKey = -1;
  #cachedBase?: HTMLButtonElement | HTMLAnchorElement;
  #cachedLabel?: HTMLElement;
  #loadingFocus?: 'authored' | 'temporary';
  #implicitForm: HTMLFormElement | null = null;
  #implicitRoot?: Node;
  #externalDescriptionLease?: NativeControlDescriptionLease;
  #ariaControlsSynced = false;
  private internals: ElementInternals;
  #validityController: FormControlCoreController;
  /** Consumer validity retained while a non-action mode is barred from validation. */
  #customValidityMessage = '';
  /** Consumer-supplied validation message reflected through `custom-error`.
   * @default null */
  declare customError: string | null;

  get disabled(): boolean {
    return this.#disabled;
  }
  set disabled(next: boolean) {
    const old = this.#disabled;
    const normalized = Boolean(next);
    const hasAttr = this.hasAttribute('disabled');
    if (normalized === old && hasAttr === normalized) return;
    this.#disabled = normalized;
    if (hasAttr !== normalized) this.toggleAttribute('disabled', normalized);
    this.#fieldsetDisabled =
      this.#validityController?.fieldsetDisabled(this.#fieldsetDisabled) ?? this.#fieldsetDisabled;
    this.requestUpdate('disabled', old);
    this.#syncValidityAndStates();
  }

  /** Submitted as a `name`/`value` pair with the form data, but only while this button is the
   *  submitter (`type="submit"`, in `<button>` mode). Unnamed (the default), the button contributes
   *  nothing — exactly like a native `<button>` with no `name`. See the class doc comment for how
   *  the pair reaches the submitted `FormData`.
   *
   *  Reflected synchronously on assignment (rather than on Lit's async update cycle) because a
   *  rename must be visible to a `form.requestSubmit()` in the same tick — including this
   *  component's own, when a consumer renames the button from the click handler that submits. */
  get name(): string {
    return this.#name;
  }
  set name(next: string | null) {
    const old = this.#name;
    this.#name = next ?? '';
    reflectFormName(this, this.#name);
    this.requestUpdate('name', old);
  }

  /** Whether the button is disabled explicitly or by an ancestor fieldset. */
  get effectiveDisabled(): boolean {
    return this.#disabled || this.#fieldsetDisabled;
  }

  /** Browser-resolved form owner; assigning an ID, form element, or `null` updates `form`. */
  @property({ attribute: 'form' })
  get form(): HTMLFormElement | null {
    return getFormOwner(this.internals);
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  constructor() {
    super();
    if (!internalsCaptureInstalled) {
      internalsCaptureInstalled = true;
      installFormControlInternalsCapture();
    }
    this.#validityController = new FormControlCoreController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      // A failed form submission or `form.reportValidity()` is the user's attempt too.
      interacted: () => this.#markValidityInteracted(),
      customError: () => this.#customValidityMessage,
      // Loading disables the rendered control, so it is part of the published state.
      disabledState: () => this.#actionBarred,
    });
    this.internals = this.#validityController.formInternals;
    // ElementInternals starts valid and non-barred, so seeding the initial state avoids redundant
    // setValidity({}) / matches(':disabled') work during plain button construction.
    this.#lastValidityKey = 0;
    this.#syncButtonStates(false, false, false);
  }

  /** Accessible name forwarded to the internal native button or anchor. Bound to the host's
   *  `aria-label` content attribute so changing or removing that attribute after mount keeps the
   *  actual focused control synchronized. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Host `aria-haspopup` value, forwarded to the internal native button or anchor; `null` omits it. */
  @property({ attribute: 'aria-haspopup' }) private triggerHasPopup:
    | string
    | null = null;
  /** Host `aria-keyshortcuts` value, forwarded to the internal native button or anchor; `null` omits it. */
  @property({ attribute: 'aria-keyshortcuts' }) private triggerKeyShortcuts: string | null = null;
  /** Host `aria-expanded` value, forwarded to the internal native button or anchor; `null` omits it. */
  @property({ attribute: 'aria-expanded' }) private triggerExpanded:
    | string
    | null = null;
  @property({ attribute: 'aria-pressed' }) private triggerPressed: string | null = null;
  /** Toggle state on the internal native button. `null` leaves it unset, or uses a host
   *  `aria-pressed` attribute for compatibility. This property does not reflect to the host,
   *  where the generic custom element does not own the button role. Links omit it.
   * @default null */
  @property({ attribute: false }) pressed: ButtonPressedState = null;
  @property({ attribute: 'aria-current' }) private triggerCurrent: string | null = null;
  /** Host `aria-controls` ID list, forwarded to the internal control (resolved to elements when they live in the host's root); empty omits it. */
  @property({ attribute: 'aria-controls' }) private triggerControls:
    | string
    | null = null;
  /** Host `aria-describedby` ID list, forwarded to the internal control; empty omits it. */
  @property({ attribute: 'aria-describedby' }) private triggerDescribedBy:
    | string
    | null = null;

  /** Semantic tone, from the library's one `variant` vocabulary — the same five values every other
   *  `variant` in the library takes. Selects which row of the semantic colour grid every fill,
   *  border and foreground token below resolves against. Shoelace's `default`/`primary` spellings
   *  normalize to `neutral`/`brand`; its `text` spelling normalizes to neutral `appearance="plain"`.
   *  Reads always return the canonical Lyra vocabulary.
   * @default neutral */
  @property({ reflect: true })
  get variant(): ButtonVariant {
    return this.#variant;
  }
  set variant(next: ButtonVariant) {
    const normalized = effectiveSemanticVariant(next);
    this.#variant = normalized;
    if (next === 'text') this.appearance = 'plain';
    // When an alias or unsupported attribute arrives while `variant` already holds the same
    // canonical token, Lit sees no property change and skips reflection; schedule an update so
    // `willUpdate()` normalizes the host attribute outside `attributeChangedCallback`.
    if (this.hasUpdated && this.hasAttribute('variant') && this.getAttribute('variant') !== normalized) {
      this.requestUpdate();
    }
  }
  /** `'accent'` (the default, matching the upstream default) is the loud tier: the active
   *  `variant`'s solid fill with its guaranteed-legible foreground, for the one primary action in a
   *  view. `'filled'` is the same tone one emphasis step down — a quiet tint, for a secondary
   *  action; it is deliberately a real fill rather than the page surface, so the two tiers never
   *  paint the same button. `'outlined'` is a border with no fill, `'plain'` neither.
   *  `'filled-outlined'` is `'filled'` plus `'outlined'`'s border color, for a filled button that
   *  still has to read against a same-toned surface.
   *  `'link'` is zero-chrome inline text — no padding, border, or
   *  min-height, underlined, colored from `--lr-button-accent` (the same token `'plain'` uses)
   *  and inheriting the surrounding font — for a text link that flows inline in a sentence rather
   *  than a button-shaped control. `'quiet'` is a bordered, transparent-until-hover tier for a
   *  toolbar-style icon+label action — its border/text read fixed `--lr-color-border`/`--lr-color-text-quiet`
   *  tokens regardless of `variant`, unlike `'outlined'`'s variant-tinted text, so it stays
   *  visually muted at rest. Unsupported values, and a removed attribute, read as `'accent'`.
   * @default 'accent' */
  @property({ reflect: true, converter: BUTTON_APPEARANCE })
  appearance: ButtonAppearance = 'accent';
  /** Visual size on the library's one control ladder. Accepts both the canonical `'2xs'`–`'xl'`
   *  steps and Web Awesome's/Shoelace's `'small'`/`'medium'`/`'large'` spellings of `s`/`m`/`l`, so
   *  a migration is a tag rename with no attribute rewrite; the two spellings render identically.
   *  `'2xs'` is the tightest tier — a sub-`xs` size for dense, toolbar-embedded controls (e.g.
   *  beside a native `<input type="search">` in a compact dialog header). `'m'` (the default) is
   *  the standard size. Unsupported values, and a removed attribute, read as `'m'`.
   * @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';
  /** Fully rounded ends, for a pill-shaped control. Changes the private radius default to
   *  `--lr-radius-pill` rather than declaring a radius on `[part~="base"]`, so an inherited or
   *  direct `--lr-button-radius` stays authoritative. `appearance="link"` still renders with zero
   *  chrome, pill or not. */
  @property({ type: Boolean, reflect: true, useDefault: true }) pill = false;
  /** Shoelace-compatible circular icon-button treatment. It does not replace `pill`: `circle`
   *  additionally makes the control square and removes label-oriented inline padding. */
  @property({ type: Boolean, reflect: true, useDefault: true }) circle = false;
  /** Shoelace-compatible outlined treatment. The canonical `appearance` property remains
   *  untouched so removing `outline` restores the exact Lyra appearance the author selected. */
  @property({ type: Boolean, reflect: true, useDefault: true }) outline = false;
  /** Renders a decorative trailing chevron (`[part="caret"]`, `aria-hidden`) marking the button as
   *  a dropdown/menu trigger. It carries no accessible name of its own — the button's label already
   *  names the action, and the popup relationship is expressed by a host `aria-haspopup`/
   *  `aria-expanded`, which are forwarded to the internal control. */
  @property({ attribute: 'with-caret', type: Boolean, reflect: true, useDefault: true })
  withCaret = false;
  /** Reflected Shoelace alias for `withCaret`; both attributes reach the same rendered chevron.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get caret(): boolean {
    return this.withCaret;
  }
  set caret(next: boolean) {
    this.withCaret = Boolean(next);
  }
  /** SSR presence hint for the `start` adornment wrapper. Assigned slot content is still detected
   *  automatically, so this is optional in client-rendered markup. */
  @property({ attribute: 'with-start', type: Boolean }) withStart = false;
  /** SSR presence hint for the `end` adornment wrapper. */
  @property({ attribute: 'with-end', type: Boolean }) withEnd = false;
  /** Wraps a long label onto multiple lines instead of ellipsis-truncating it to one, matching
   *  `<lr-chip>`'s identical opt-in. `false` (the default) reproduces the exact single-line,
   *  ellipsis-truncated `[part="label"]`. */
  @property({ type: Boolean, reflect: true, useDefault: true }) wrap = false;
  /** Forwarded to this component's own submit/reset handling — see the class doc comment above
   *  for why this component (not the shadow-internal `<button>`) owns that behavior. Matched
   *  ASCII case-insensitively like the native attribute; an unknown value is `'button'`.
   * @default 'button'
   */
  @property({ converter: { fromAttribute: (value: string | null) => BUTTON_TYPE.normalize(value?.toLowerCase()) } })
  get type(): ButtonType {
    return this.#type;
  }
  set type(next: ButtonType) {
    const old = this.#type;
    this.#type = BUTTON_TYPE.normalize(typeof next === 'string' ? next.toLowerCase() : next);
    this.requestUpdate('type', old);
  }
  /** The value submitted alongside `name`. Meaningful only together with a `name`, matching a
   *  native submit button.
   * @default ''
   */
  @property({ reflect: true, useDefault: true, converter: omittedEmptyStringConverter })
  get value(): string {
    return this.#value;
  }
  set value(next: string) {
    this.#value = next ?? '';
    this.#updateValidity();
  }
  /** Whether a non-empty submitter value is required. This adds the Web Awesome form-control
   *  contract without making an ordinary optional action button contribute persistent form data.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get required(): boolean {
    return this.#required;
  }
  set required(next: boolean) {
    this.#required = Boolean(next);
    this.#updateValidity();
  }
  /** Overrides the form owner's `action` for the submission this button triggers. Unset by
   *  default, leaving the form's own `action` in place. Empty string `""`, relative URLs, `http:`
   *  and `https:` are allowed; executable or unsupported schemes (such as `javascript:`, `data:`
   *  or `vbscript:`) fail closed and suppress the submission. */
  @property({ attribute: 'formaction', converter: optionalStringConverter }) formAction?: string;
  /** Overrides the form owner's `enctype` for the submission this button triggers. */
  @property({ attribute: 'formenctype', converter: optionalStringConverter }) formEnctype?: ButtonFormEnctype;
  /** Overrides the form owner's `method` for the submission this button triggers. */
  @property({ attribute: 'formmethod', converter: optionalStringConverter }) formMethod?: ButtonFormMethod;
  /** Skips the form owner's constraint validation for the submission this button triggers —
   *  the native `formnovalidate` semantics. Without it an invalid form is reported and not
   *  submitted, exactly as a native submit button behaves. */
  @property({ attribute: 'formnovalidate', type: Boolean }) formNoValidate =
    false;
  /** Overrides the form owner's `target` for the submission this button triggers. Distinct from
   *  `target`, which is the anchor target used in link mode. */
  @property({ attribute: 'formtarget', converter: optionalStringConverter }) formTarget?: string;
  /** Shows an internal spinner in place of interaction affordance and disables the button, without
   *  clearing `disabled` — a consumer's own `disabled` state and a transient `loading` state are
   *  independent (mirrors `<lr-export-button>`'s own `loading`/`disabled` pair). Keyboard focus
   *  held by the button moves to the host while loading and returns when it clears. */
  @property({ type: Boolean, reflect: true, useDefault: true }) loading = false;

  /** When set to a safe link URL, the button's root renders as a real `<a href=…>` instead of a
   *  `<button>` — for a link styled as a button (e.g. a CTA). Unset (the default) renders a plain
   *  `<button>`, byte-for-byte as before. Only `http:`/`https:`/`blob:`/`mailto:`/`tel:`/`sms:`/relative
   *  URLs are honored (see `safeActionLinkHref`); an unsafe/unparseable value falls back to the
   *  native `<button>`. `tel:` and `sms:` hand off to the dialer or messaging app, like `mailto:`
   *  to the mail client. Setting `download` narrows the allowlist to `safeDownloadHref`'s, which
   *  drops all three — a handoff names no retrievable bytes, so it cannot be a download target.
   *  `type` (submit/reset) has no effect while the anchor renders — an anchor has no submit/reset
   *  concept, and native navigation is its own activation. While the button is disabled the anchor
   *  renders with no `href` (see the class doc comment), so a disabled link button cannot navigate. */
  @property({ reflect: true, converter: optionalStringConverter }) href?: string;
  /** Native anchor `target`, used only while `href` resolves to a link. Setting this to `'_blank'`
   *  (or any other target) always contributes `noopener noreferrer` to the rendered anchor's `rel`
   *  — matching `lr-card`'s/`lr-stat`'s identical pattern. Author `rel` tokens are merged rather
   *  than ignored (see `rel`), but the guard is not removable and `opener` is always stripped.
   *  Ignored in `<button>` mode. */
  @property({ converter: optionalStringConverter }) target?: string;
  /** Author-settable link relationship, merged with a non-negotiable security floor.
   *
   *  Mirrors `wa-button`/`sl-button`'s `rel`, so values the platform defines and upstream consumers
   *  actually use -- `nofollow`, `me`, `license`, `external`, `tag` -- survive a `wa-`/`sl-` -> `lr-`
   *  rename instead of being silently dropped. Two rules are enforced regardless of what an author
   *  writes, which is what keeps this safe to expose:
   *
   *  1. `opener` is always stripped. It is the one token that re-opens the reverse-tabnabbing vector.
   *  2. Whenever `target` is set, `noopener noreferrer` is force-added. A named/new browsing context
   *     always gets the guard, author input or not.
   *
   *  With no `target` there is no new browsing context to protect, so a same-tab link renders exactly
   *  the author's tokens. Deliberately left with NO default: `wa-button` declares none, and defaulting
   *  it (as `sl-button` does) would start suppressing the `Referer` header on every same-tab Lyra
   *  link -- a real behavior change well beyond parity. */
  @property({ converter: optionalStringConverter }) rel?: string;

  #linkHrefCache?: { href: string | undefined; download: boolean; resolved: string | null };

  /** The safe URL the root renders as a link, or `null` for `<button>` mode. Derived from the
   *  properties rather than the rendered root, so every mode check agrees before the first render
   *  and in the same task as an `href`/`download` change. `download` turns the anchor from a
   *  navigation sink into a resource sink, and the two carry different allowlists --
   *  `mailto:`/`tel:`/`sms:` are legitimate destinations but name no retrievable bytes. Presence is
   *  deliberate: native `download=""` still selects the stricter resource URL policy. */
  get #resolvedHref(): string | null {
    if (!this.href) return null;
    // A removed `download` attribute reads back as null: no download.
    const download = this.download != null;
    const cached = this.#linkHrefCache;
    if (cached && cached.href === this.href && cached.download === download) return cached.resolved;
    const resolved = download ? safeDownloadHref(this.href) : safeActionLinkHref(this.href);
    this.#linkHrefCache = { href: this.href, download, resolved };
    return resolved;
  }

  /** Resolved `rel` for the rendered anchor: author tokens minus `opener`, plus the
   *  `noopener noreferrer` guard whenever `target` is set. `undefined` when nothing remains, so the
   *  attribute is omitted rather than rendered empty. */
  get #resolvedRel(): string | undefined {
    return resolveGuardedRel(this.rel, this.target);
  }
  /** Native anchor `download` attribute, used only while `href` resolves to a link. Ignored in
   *  `<button>` mode. */
  @property({ converter: optionalStringConverter }) download?: string;

  /** Link mode follows `href`/`download` (see `#resolvedHref`), and `loading` bars validation, so
   *  validity and states change in the same task as these properties, not one render later: a form
   *  reads the validity directly. Lit's property setters route every write through
   *  `requestUpdate()`, which keeps the properties plain fields. */
  override requestUpdate(...args: Parameters<LyraFormControlElement['requestUpdate']>): void {
    super.requestUpdate(...args);
    // The first `loading` write is the field initializer, before the other fields exist.
    if (
      args[0] === 'href' || args[0] === 'download' ||
      (args[0] === 'loading' && (this.hasUpdated || args[1] !== undefined))
    ) this.#syncValidityAndStates();
  }

  /** @internal A link is not a submit button of its form. */
  get [LINK_MODE](): boolean {
    return this.#resolvedHref !== null;
  }

  /** The content in each pair of leading/trailing slots. Drives `?hidden` on the adornment
   *  wrappers so an unslotted wrapper collapses to `display: none` instead of contributing a dead
   *  `--lr-button-gap` of inline space (a bare `<slot>` is an element child, so a `:empty` rule
   *  could never match it). Seeded synchronously in `willUpdate` before the first paint, then kept
   *  current by each slot's `slotchange` — mirrors `<lr-input>`'s identical pattern. */
  @state() private startAdornment?: ButtonAdornmentKind;
  @state() private endAdornment?: ButtonAdornmentKind;
  /** Whether the default slot's visible content is a single icon-like element (see
   *  `hasIconOnlyDefaultContent()`). Seeded synchronously in `willUpdate` before the first paint,
   *  then kept current by the default slot's own `slotchange` for a DOM mutation AND by
   *  `#iconOnlyObserver` below for a CSS-only visibility flip (a container/media query hiding or
   *  revealing a slotted label) that mutates no DOM at all and so fires no `slotchange`. */
  @state() private isIconButton = false;

  /** Re-evaluates `isIconButton` when CSS alone hides or shows the slotted label (see
   *  `IconOnlyLabelObserver`). Lazily instantiated once the default slot carries an element child. */
  #iconOnlyObserver?: IconOnlyLabelObserver;

  /** The documented `icon-button` state follows the flag wherever it changes. */
  #setIconButton(next: boolean): void {
    if (next === this.isIconButton) return;
    this.isIconButton = next;
    this.#syncButtonStates();
  }

  #armIconOnlyObserver(extras: ButtonExtras): void {
    if (!this.isConnected || !this.#labelEl) return;
    this.#iconOnlyObserver ??= new extras[2](
      this,
      () => this.#labelEl,
      () => this.isIconButton,
      (next) => this.#setIconButton(next),
    );
    this.#iconOnlyObserver.arm();
  }

  #applySettledIconOnly(extras: ButtonExtras, next: boolean | undefined): void {
    if (next === undefined) {
      this.#setIconButton(false);
      this.#iconOnlyObserver?.disarm();
      return;
    }
    this.#setIconButton(next);
    this.#armIconOnlyObserver(extras);
  }

  // Seed before the label exists. A slot change needs a fresh sample, while an ordinary
  // render only needs to attach the observer to the current label.
  #syncIconOnlyState(mode: 'seed' | 'refresh' | 'arm'): void {
    if (mode === 'arm' && !this.isConnected) return;
    if (!hasDefaultSlotElementChild(this)) {
      if (mode !== 'arm') this.#setIconButton(false);
      this.#iconOnlyObserver?.disarm();
      return;
    }
    if (!buttonExtras) {
      this.#requestExtras();
      return;
    }
    if (mode === 'seed') {
      // Before the first render, no shadow `<slot>` exists so light-DOM children are unslotted and
      // `getComputedStyle()` returns empty values while still forcing style recalcs across sibling
      // mounts. Seed from DOM structure alone; `slotchange` runs the styled check once `<slot>`
      // renders (and deferred post-hydration seeds have `hasUpdated === true`).
      this.#setIconButton(buttonExtras[1](this, this.hasUpdated));
      return;
    }
    if (mode === 'refresh') this.#setIconButton(buttonExtras[1](this));
    this.#armIconOnlyObserver(buttonExtras);
  }

  // Matches either root: the native `<button>` (default) or the `<a>` rendered in anchor mode, so
  // `click()`/`focus()`/`blur()` work in both. Cached and revalidated via `renderRoot.contains()`
  // when link mode swaps `<button>` and `<a>`.
  get #baseEl(): HTMLButtonElement | HTMLAnchorElement | undefined {
    const cached = this.#cachedBase;
    if (cached && this.renderRoot?.contains(cached)) return cached;
    return (this.#cachedBase = this.renderRoot?.querySelector<HTMLButtonElement | HTMLAnchorElement>('[part~="base"]') ?? undefined);
  }

  // The default-slot label wrapper -- see IconOnlyLabelObserver for why this, and not baseEl
  // or the host itself, is the element the resize observer watches.
  get #labelEl(): HTMLElement | undefined {
    const cached = this.#cachedLabel;
    if (cached && this.renderRoot?.contains(cached)) return cached;
    return (this.#cachedLabel = this.renderRoot?.querySelector<HTMLElement>('[part="label"]') ?? undefined);
  }

  /** Activates the internal base element. In `<button>` mode this also runs the component's
   *  submit/reset behavior (via the button's own `@click`); in anchor mode it triggers native
   *  navigation (the anchor has no `@click` handler of its own). Disabled and loading buttons
   *  remain inert in both modes. */
  override click(): void {
    if (this.#actionBarred || deferClick(this)) return;
    this.#baseEl?.click();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!this.#actionBarred) this.#baseEl?.focus(options);
  }

  /** Disabled, loading, or disabled by an ancestor `<fieldset>` in this very task: the UA's
   *  synchronous `:disabled` cascade leads `formDisabledCallback()` and this button's next render,
   *  so the rendered native control may still read as enabled. */
  get #actionBarred(): boolean {
    return this.effectiveDisabled || this.loading ||
      (this.parentNode !== null && typeof this.matches === 'function' && this.matches(':disabled'));
  }

  override blur(): void {
    this.#baseEl?.blur();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.#baseEl ?? null;
  }

  checkValidity(): boolean {
    return this.#validityController.checkValidity();
  }

  reportValidity(): boolean {
    this.#validityController.syncConstraints();
    // A barred button (disabled, loading or a link) is not validated, so reporting is no attempt.
    if (!this.#isValidationBarred) this.#validityInteracted = true;
    const valid = this.internals.reportValidity();
    this.#syncButtonStates();
    return valid;
  }

  /** Sets or clears a consumer-supplied validation error without disturbing `required`. The
   *  `custom-error` reflection and its update are owned by the form-control controller, which wraps
   *  this method together with the `customError` property. */
  setCustomValidity(message: string): void {
    this.#customValidityMessage = message;
    this.#lastValidityKey = -1;
    this.#validityController.setCustomValidity(
      this.#isValidationBarred ? '' : message
    );
    this.#syncButtonStates();
  }

  /** Clears consumer custom validity and republishes the current intrinsic constraint. */
  resetValidity(): void {
    this.#customValidityMessage = '';
    this.#lastValidityKey = -1;
    this.#validityController.setCustomValidity('');
    this.#syncValidityAndStates();
  }

  /** A form reset makes the button pristine again: the `user-valid`/`user-invalid` states clear. */
  formResetCallback(): void {
    this.#validityInteracted = false;
    this.#syncButtonStates();
  }

  /** Restores the submitter value used by session history/autofill without making it a persistent
   *  form-data entry; it is still contributed only while this control is the submitter. */
  formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    this.value = typeof state === 'string' ? state : '';
  }

  /** While this is the form's default button, Enter in a native text field submits through it. */
  #syncImplicitSubmission(form: HTMLFormElement | null = this.getForm()): void {
    const next = this.type === 'submit' && this.isConnected ? form : null;
    if (next === this.#implicitForm) return;
    for (const target of [this.#implicitForm, this.#implicitRoot]) {
      if (target) EventTarget.prototype.removeEventListener.call(target, 'keydown', this.#onFormKeyDown as EventListener);
    }
    this.#implicitForm = next;
    // A field outside the form, associated by its `form` attribute, is only heard on their common tree.
    this.#implicitRoot = next ? getRootNodeOf(next) : undefined;
    for (const target of [next, this.#implicitRoot]) {
      if (target) EventTarget.prototype.addEventListener.call(target, 'keydown', this.#onFormKeyDown as EventListener);
    }
  }

  /** Re-arms the default-button Enter handling when the form owner changes. */
  formAssociatedCallback(form: HTMLFormElement | null): void {
    this.#syncImplicitSubmission(form);
  }

  #onFormKeyDown = (event: KeyboardEvent): void => {
    const form = this.#implicitForm;
    if (!form || !isImplicitSubmission(event)) return;
    // Decided at once: unless the key is claimed here, the browser submits a one-field form itself,
    // without this button.
    const input = event.target as HTMLInputElement | null;
    if (
      input?.localName !== 'input' || input.form !== form || NON_TEXT_INPUT.test(input.type) ||
      // The form's own listener has had the fields inside it.
      (event.currentTarget !== form && containsOf(form, input)) ||
      findDefaultButton(form) !== this
    ) return;
    event.preventDefault();
    if (!this.#actionBarred) this.click();
  };

  /** Runs the form action after every listener on the composed click path had its veto turn. */
  #runClickDefaultAction(): void {
    const form = this.getForm();
    if (!form) return;
    if (this.type === 'reset') resetForm(form);
    else if (this.type === 'submit') {
      if (this.#hasSubmitterOverrides) this.#submitAsNamedSubmitter(form);
      else requestFormSubmit(form);
    }
  }

  #onClick = (event: MouseEvent): void => {
    // Only an activation that can act counts; a barred or link-mode click is not an attempt.
    if (!this.#isValidationBarred) this.#markValidityInteracted();
    if (this.type !== 'submit' && this.type !== 'reset') return;
    const ownerWindow = this.ownerDocument.defaultView;
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      ownerWindow?.removeEventListener('click', finishAtWindow);
      // Click listeners ran in between: one that disabled this button (or its fieldset), detached
      // it, or switched it to link mode cancelled the form action. `type` and the form owner are
      // read live by the action itself, as a native button reads them at activation.
      if (event.defaultPrevented || !this.isConnected || this.#isValidationBarred) return;
      this.#runClickDefaultAction();
    };
    const finishAtWindow = (candidate: MouseEvent): void => {
      if (candidate === event) finish();
    };

    // Window is the last ordinary target on a composed click path. Installing this listener from
    // the internal target keeps the non-canceled default action synchronous (and therefore keeps
    // click() native-like) while still observing every pre-existing host/document/window listener.
    // stopPropagation()/stopImmediatePropagation() do not cancel native default actions, so a
    // fallback performs the same action when the event never reaches Window. After click() a
    // microtask comes behind the last listener; for a user's click it runs between two listeners,
    // where a later one can still cancel, so a task has to follow.
    ownerWindow?.addEventListener('click', finishAtWindow);
    queueMicrotask(() => {
      if (event.eventPhase === Event.NONE) finish();
      else (ownerWindow ?? globalThis).setTimeout(finish);
    });
  };

  /** A disabled or loading link renders no `href` and no `tabindex`, so it is neither focusable nor
   *  activatable; its click must not reach host listeners either, matching a disabled native
   *  button, which dispatches none. */
  #onLinkClick = (event: MouseEvent): void => {
    if (!this.#actionBarred) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  #onFocusChange = (event: FocusEvent): void => {
    // The rendered control stays focusable until the render that disables it.
    if (event.type === 'focus' && this.#actionBarred) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  /** Whether anything about this button changes the submission itself, rather than merely
   *  triggering it. Only then is the transient native submitter worth creating: with none of these
   *  set, a plain `requestSubmit()` keeps `SubmitEvent.submitter` `null` as before. */
  get #hasSubmitterOverrides(): boolean {
    return (
      Boolean(this.name || this.value || this.formNoValidate) ||
      this.formAction != null ||
      this.formEnctype != null ||
      this.formMethod != null ||
      this.formTarget != null
    );
  }

  /**
   * Submits `form` through a transient native `<button type="submit">` carrying this button's
   * `name`/`value` and `form*` overrides.
   *
   * `requestSubmit(submitter)` refuses any submitter the form doesn't own, and a custom element can
   * never be one, so neither the name/value pair nor the overrides can reach the submission from
   * the host itself — `internals.setFormValue()` wouldn't help either, since a submitter's pair is
   * contributed by the submission algorithm, not by the control's form value. The stand-in is
   * inserted directly after the host so its pair lands in the entry list in the same tree-order
   * position a native submit button would, and removed in a `finally` so a throwing or
   * validation-blocked submission can't leave it behind.
   */
  #submitAsNamedSubmitter(form: HTMLFormElement): void {
    let resolvedFormAction: string | undefined;
    if (this.formAction != null) {
      if (this.formAction === '') {
        resolvedFormAction = '';
      } else {
        const view = this.ownerDocument.defaultView;
        const safe = safeDocumentNavigationUrl(this.formAction, view?.URL ?? URL);
        if (safe === null) return;
        resolvedFormAction = safe;
      }
    }
    const submitter = this.ownerDocument.createElement('button');
    submitter.type = 'submit';
    submitter.hidden = true;
    submitter.tabIndex = -1;
    if (this.name) {
      submitter.name = this.name;
      submitter.value = this.value;
    }
    for (const [attr, val] of [
      ['formaction', resolvedFormAction],
      ['formenctype', this.formEnctype],
      ['formmethod', this.formMethod],
      ['formtarget', this.formTarget],
    ] as const) {
      if (val != null) submitter.setAttribute(attr, val);
    }
    if (this.formNoValidate) submitter.formNoValidate = true;

    if (this.parentElement && this.closest('form') === form)
      this.insertAdjacentElement('afterend', submitter);
    else appendOf(form, submitter);
    try {
      requestFormSubmit(form, submitter);
    } finally {
      submitter.remove();
    }
  }

  /**
   * Called by the browser when an ancestor `<fieldset disabled>` toggles. Tracked separately
   * from the consumer's own `disabled` (see `effectiveDisabled`) so a consumer's explicit
   * `disabled` survives the fieldset re-enabling instead of being permanently overwritten --
   * mirrors `<lr-checkbox>`'s/`<lr-switch>`'s identical `_fieldsetDisabled` pattern.
   */
  formDisabledCallback(disabled: boolean): void {
    if (this.#validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this.#fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    this.#syncValidityAndStates();
    this.requestUpdate();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.#syncDescribedByElements();
    this.#syncImplicitSubmission();
    if (
      this.hasUpdated ||
      this.#disabled ||
      this.#fieldsetDisabled ||
      this.loading ||
      this.href ||
      this.required ||
      this.#customValidityMessage
    ) {
      this.#syncValidityAndStates();
    }
    // `disconnectedCallback` tears the observer down, and a reconnect (drag-drop reparent, a
    // repeat() re-key, a tab panel detaching/reattaching) fires no property change and therefore no
    // `updated()` -- rearm here so a live CSS-only label flip isn't missed until some unrelated
    // property happens to change. `labelEl` already exists on a reconnect (the shadow tree survives
    // disconnect); on the very first connect it does not yet, so this is a no-op until `updated()`
    // arms it after the first render -- mirrors textarea.class.ts's identical reconnect handling.
    if (this.hasUpdated) this.#syncIconOnlyState('arm');
  }

  override disconnectedCallback(): void {
    this.#releaseExternalDescription();
    this.#syncImplicitSubmission(null);
    this.#iconOnlyObserver?.disarm();
    this.#clearLoadingFocus();
    super.disconnectedCallback();
  }

  #clearLoadingFocus(): void {
    if (this.#loadingFocus === 'temporary' && this.getAttribute('tabindex') === '-1') this.removeAttribute('tabindex');
    this.#loadingFocus = undefined;
  }

  #buttonExtrasRequested = false;

  // One entry even if both the icon and the description need the same import.
  #requestExtras(): void {
    this.#buttonExtrasRequested = true;
    (pendingButtonExtras ??= new WeakList()).add(this);
    buttonExtrasLoad ??= import('./button-extras-runtime.js').then(
      (mod) => LyraButton.#settleExtras(mod._be),
      () => LyraButton.#settleExtras(),
    );
  }

  static #settleExtras(extras?: ButtonExtras): void {
    const waiting = pendingButtonExtras!;
    pendingButtonExtras = undefined;
    buttonExtrasLoad = undefined;
    buttonExtras = extras;
    if (!extras) return;
    // Read all computed styles before mutating ElementInternals custom states or scheduling updates.
    const sampled: Array<readonly [LyraButton, boolean | undefined]> = [];
    for (const host of waiting.items()) {
      if (!host.isConnected) continue;
      sampled.push([host, hasDefaultSlotElementChild(host) ? extras[1](host, host.hasUpdated) : undefined]);
    }
    for (const [host, next] of sampled) {
      if (!host.isConnected) continue;
      host.updateBrowserDerivedState(() => host.#applySettledIconOnly(extras, next));
      if (host.#baseEl && !host.#externalDescriptionLease) host.#syncDescribedByElements();
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    const rendered = super.getUpdateComplete();
    if (buttonExtras || (!this.#buttonExtrasRequested && !this.#needsExternalDescription() && !hasDefaultSlotElementChild(this))) {
      return rendered;
    }
    return rendered.then((result) => this.#buttonExtrasRequested && buttonExtrasLoad
      ? afterButtonExtras(new WeakRef(this), result) : result);
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#releaseExternalDescription();
    if (this.isConnected && this.hasUpdated) this.#syncDescribedByElements();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasAttribute('variant') && this.getAttribute('variant') !== this.#variant) {
      this.setAttribute('variant', this.#variant);
    }
    // `caret` reflects only through its own setter, so clearing `withCaret` (property or
    // `with-caret` attribute) would leave an authored `caret` attribute claiming the chevron.
    if (changed.has('withCaret') && !this.withCaret && this.hasAttribute('caret')) {
      this.requestUpdate('caret', true);
    }
    // Rendering `loading` disables the focused native button, and the platform would then drop
    // focus to <body>; park it on the host until the button is enabled again.
    if (changed.has('loading') && this.loading) {
      const focusedControl = shadowFocusTarget(this);
      if (focusedControl !== null && focusedControl === this.#baseEl) {
        this.#loadingFocus = this.hasAttribute('tabindex') ? 'authored' : 'temporary';
        if (this.#loadingFocus === 'temporary') this.tabIndex = -1;
        HTMLElement.prototype.focus.call(this, { preventScroll: true });
      }
    }
    // Seed the wrapper-visibility flags from light-DOM children before the first render, so the
    // adornment wrappers start collapsed/expanded correctly rather than flashing full-width for a
    // frame until the first `slotchange` fires. Refreshed thereafter by
    // `onAdornmentSlotChange`.
    if (!this.hasUpdated) {
      // Browser-only mounts still seed before their first paint. During hydration the base
      // helper defers this browser-only light-DOM sample until the server render (which is
      // handed no children at all) has been reproduced, so the hydrating client's first render
      // matches the server's markup instead of tearing it down.
      this.seedFirstRenderState(() => {
        this.#syncAdornmentSlots();
        this.#syncIconOnlyState('seed');
      });
    }
  }

  #syncAdornmentSlots(): void {
    const collection = this.children;
    if (!collection?.length) {
      this.startAdornment = undefined;
      this.endAdornment = undefined;
      return;
    }
    const kind = (name: string, alias: string): ButtonAdornmentKind | undefined => {
      const assigned: Element[] = [];
      for (const child of collection) {
        if (child.slot !== name && child.slot !== alias) continue;
        if (child.localName === 'slot' && typeof (child as HTMLSlotElement).assignedElements === 'function') {
          assigned.push(...(child as HTMLSlotElement).assignedElements({ flatten: true }));
        } else {
          assigned.push(child);
        }
      }
      if (!assigned.length) return undefined;
      return isSingleGraphic(assigned) ? 'graphic' : 'content';
    };
    this.startAdornment = kind('start', 'prefix');
    this.endAdornment = kind('end', 'suffix');
  }

  #onSlotChange = (event: Event): void => {
    const slot = event.target as HTMLSlotElement | null;
    if (!slot || slot.localName !== 'slot') return;
    // The name of a slot that a wrapper forwards does not tell which slot of the button it fills.
    const forwarded = slot.getRootNode() !== this.renderRoot;
    if (forwarded || slot.name) this.#syncAdornmentSlots();
    if (forwarded || !slot.name) this.#syncIconOnlyState('refresh');
  };

  /** Whether the label takes the row's slack so a trailing affordance stays pinned to the trailing
   *  content edge. Exactly the caret and the `end`/`suffix` adornment qualify: both read as
   *  detached glyphs when they float mid-row. A plain button (or one with only a `start`
   *  adornment) centres its content instead. */
  get #labelGrows(): boolean {
    return this.withCaret || !!this.endAdornment || this.withEnd;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('type')) this.#syncImplicitSubmission();
    if (changed.has('loading') && !this.loading && this.#loadingFocus) {
      const parked = deepActiveElementIn(this.getRootNode() as Document | ShadowRoot) === this;
      this.#clearLoadingFocus();
      // A button disabled while loading stays unfocusable, like a native button disabled under focus.
      if (parked && !this.#actionBarred) this.#baseEl?.focus({ preventScroll: true });
    }
    if (this.triggerControls !== null || this.#ariaControlsSynced) {
      syncAriaControlsElements(this, this.#baseEl, this.triggerControls);
      this.#ariaControlsSynced = this.triggerControls !== null;
    }
    this.#syncDescribedByElements();
    // `labelEl` exists from this point on (every render keeps the same wrapper node in place), so
    // this is where the initial mount arms the observer -- idempotent past the first successful
    // call, mirroring how textarea.class.ts's own updated() re-arms its resize observer every
    // render instead of needing a dedicated firstUpdated() hook.
    this.#syncIconOnlyState('arm');
    // Rendering can replace the native button with an anchor, and `loading` disables only the
    // rendered control. Reconcile validation after a mode or constraint change so non-actions
    // never block their form, then restore retained state when button mode returns.
    if (
      this.loading ||
      this.#required ||
      this.#value !== '' ||
      this.href !== undefined ||
      this.download !== undefined ||
      changed.has('disabled') ||
      changed.get('loading') !== undefined ||
      changed.get('required') !== undefined ||
      changed.get('value') !== undefined ||
      changed.get('href') !== undefined ||
      changed.get('download') !== undefined
    ) {
      this.#syncValidityAndStates();
    }
  }

  #syncValidityAndStates(): void {
    const disabled = this.#actionBarred;
    const link = this.#resolvedHref !== null;
    const barred = disabled || link;
    this.#updateValidity(barred);
    this.#syncButtonStates(disabled, link, barred);
  }

  #updateValidity(barred = this.#isValidationBarred): void {
    if (!this.#validityController) return;
    const missing = !barred && this.required && !this.value;
    const custom = barred ? '' : this.#customValidityMessage;
    if (!missing && !custom) {
      const key = barred ? 1 : 0;
      if (key === this.#lastValidityKey) return;
      this.#lastValidityKey = key;
    } else {
      this.#lastValidityKey = -1;
    }
    if (barred) {
      // Retain consumer state in `#customValidityMessage` while clearing both controller layers;
      // otherwise its hostUpdated anchor refresh would reapply a barred custom error.
      this.#validityController.setCustomValidity('');
      this.#validityController.setValidity({});
      return;
    }
    if (missing) {
      this.#validityController.setValidity(
        { valueMissing: true },
        () => this.localize('fieldRequired')
      );
    } else {
      this.#validityController.setValidity({});
    }
    this.#validityController.setCustomValidity(this.#customValidityMessage);
  }

  /** Disabled/loading controls and a link-rendering button are not form actions. */
  get #isValidationBarred(): boolean {
    return this.#actionBarred || this.#resolvedHref !== null;
  }

  /** Set once the user activates the button or its validity is reported; gates the `user-*` states. */
  #validityInteracted = false;

  #markValidityInteracted(): void {
    this.#validityInteracted = true;
    this.#syncButtonStates();
  }

  #syncButtonStates(
    disabled = this.#actionBarred,
    link = this.#resolvedHref !== null,
    barred = disabled || link,
  ): void {
    if (!this.internals) return;
    const valid = this.internals.validity?.valid !== false;
    const key =
      (disabled ? 1 : 0) |
      (this.isIconButton ? 2 : 0) |
      (link ? 4 : 0) |
      (this.loading ? 8 : 0) |
      (this.required ? 16 : 0) |
      (this.#validityInteracted ? 32 : 0) |
      (barred ? 64 : 0) |
      (valid ? 128 : 0);
    if (key === this.#lastButtonStateKey) return;
    this.#lastButtonStateKey = key;
    setCustomState(this.internals, 'disabled', disabled);
    setCustomState(this.internals, 'icon-button', this.isIconButton);
    setCustomState(this.internals, 'link', link);
    setCustomState(this.internals, 'loading', this.loading);
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this.#validityInteracted,
      barred,
    });
  }

  #needsExternalDescription(): boolean {
    if (this.triggerDescribedBy !== null || this.hasAttribute('aria-describedby')) return true;
    const elements = (this as HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }).ariaDescribedByElements;
    return Boolean(elements && elements.length > 0);
  }

  #syncDescribedByElements(): void {
    void this.triggerDescribedBy;
    if (!this.isConnected) {
      this.#releaseExternalDescription();
      return;
    }
    if (!this.#externalDescriptionLease && !this.#needsExternalDescription()) return;
    const target = this.#baseEl!;
    if (this.#externalDescriptionLease) {
      this.#externalDescriptionLease.update(target);
      return;
    }
    if (buttonExtras) {
      this.#externalDescriptionLease = buttonExtras[0](this, target, () => '');
      return;
    }
    this.#requestExtras();
  }

  #releaseExternalDescription(): void {
    this.#externalDescriptionLease?.release();
    this.#externalDescriptionLease = undefined;
  }

  override render(): TemplateResult {
    const pressed = this.pressed !== null
      ? String(this.pressed)
      : this.triggerPressed !== null && PRESSED_TOKENS.has(this.triggerPressed)
        ? this.triggerPressed
        : nothing;
    const current = this.triggerCurrent !== null && CURRENT_TOKENS.has(this.triggerCurrent)
      ? this.triggerCurrent : nothing;
    const hideStart = !(this.startAdornment || this.withStart);
    const hideEnd = !(this.endAdornment || this.withEnd);
    const startGraphic = this.startAdornment === 'graphic';
    const endGraphic = this.endAdornment === 'graphic';
    const indicators = this.withCaret || this.loading
      ? html`${this.withCaret ? html`<span part="caret" aria-hidden="true">${chevronIcon()}</span>` : nothing}${this.loading ? html`<span part="spinner" aria-hidden="true">${spinnerIcon()}</span>` : nothing}`
      : nothing;

    const href = this.#resolvedHref;
    if (href) {
      const disabled = this.effectiveDisabled || this.loading;
      return html`<a
        part="base button"
        ?data-icon-button=${this.isIconButton}
        ?data-grow-label=${this.#labelGrows}
        href=${disabled ? nothing : href}
        target=${this.target || nothing}
        rel=${this.#resolvedRel ?? nothing}
        download=${this.download ?? nothing}
        role=${disabled ? 'link' : nothing}
        aria-label=${authoredButtonLabel(this.accessibleLabel) ?? nothing}
        aria-haspopup=${this.triggerHasPopup ?? nothing}
        aria-expanded=${this.triggerExpanded ?? nothing}
        aria-keyshortcuts=${this.triggerKeyShortcuts ?? nothing}
        aria-current=${current}
        aria-controls=${this.triggerControls || nothing}
        aria-disabled=${disabled ? 'true' : 'false'}
        aria-busy=${this.loading ? 'true' : 'false'}
        @click=${this.#onLinkClick}
        @focus=${this.#onFocusChange}
        @blur=${this.#onFocusChange}
        @slotchange=${this.#onSlotChange}
      ><span part="start prefix" ?hidden=${hideStart} ?data-graphic=${startGraphic}><slot name="start"></slot><slot name="prefix"></slot></span><span part="label"><slot></slot></span><span part="end suffix" ?hidden=${hideEnd} ?data-graphic=${endGraphic}><slot name="end"></slot><slot name="suffix"></slot></span>${indicators}</a>`;
    }

    return html`<button
      part="base button"
      ?data-icon-button=${this.isIconButton}
      ?data-grow-label=${this.#labelGrows}
      type="button"
      aria-label=${authoredButtonLabel(this.accessibleLabel) ?? nothing}
      aria-haspopup=${this.triggerHasPopup ?? nothing}
      aria-expanded=${this.triggerExpanded ?? nothing}
      aria-keyshortcuts=${this.triggerKeyShortcuts ?? nothing}
      aria-pressed=${pressed}
      aria-current=${current}
      aria-controls=${this.triggerControls || nothing}
      aria-busy=${this.loading ? 'true' : 'false'}
      ?disabled=${this.effectiveDisabled || this.loading}
      @click=${this.#onClick}
      @focus=${this.#onFocusChange}
      @blur=${this.#onFocusChange}
      @slotchange=${this.#onSlotChange}
    ><span part="start prefix" ?hidden=${hideStart} ?data-graphic=${startGraphic}><slot name="start"></slot><slot name="prefix"></slot></span><span part="label"><slot></slot></span><span part="end suffix" ?hidden=${hideEnd} ?data-graphic=${endGraphic}><slot name="end"></slot><slot name="suffix"></slot></span>${indicators}</button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-button': LyraButton;
  }
}
