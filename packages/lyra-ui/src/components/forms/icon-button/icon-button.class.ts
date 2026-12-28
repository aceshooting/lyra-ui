import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { accessibilityElementState, hasAuthoredExclusion, isAccessibilityVisibilityHidden, type AccessibilityElementState } from '../../../internal/accessibility-exposure.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { bdi } from '../../../internal/bidi.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { acquireResolvedAriaRelationship, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { syncAriaControlsElements } from '../../../internal/aria-reflection.js';
import { styles } from './icon-button.styles.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { safeActionLinkHref, safeDownloadHref } from '../../../internal/safe-url.js';
import { cloneSafeSvg } from '../../../internal/safe-svg.js';
import { attributeOf, firstChildOf, flattenedAssignedNodesOf, localNameOf, nextSiblingOf, nodeTypeOf, shadowRootOf, textContentOf } from '../../../internal/safe-dom-read.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { finiteCount, finiteNumber, positiveInteger } from '../../../internal/numbers.js';
import { styleMap } from '../../../internal/style-map.js';
import type { LyraIconFlip } from '../../utility/icon/icon.class.js';
import { leaseTabIndex } from '../../../internal/tab-index-lease.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_iconButtonBadgeOverflow, LYRA_DEFAULT_iconButtonLabel } from '../../../internal/default-strings/forms.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraIconButtonEventMap {
  focus: FocusEvent;
  blur: FocusEvent;
}

/** Raw SVG geometry primitives that render nothing when parsed as top-level light-DOM children
 *  with no enclosing `<svg>` of their own (the HTML parser only switches to foreign/SVG content on
 *  a literal `<svg>` or `<math>` start tag). A complete `<svg>`, `<img>`, or custom element is
 *  never in this set and is left completely alone by `needsSvgNamespaceFallback`. */
const BARE_SVG_GEOMETRY_TAGS = new Set([
  'path', 'circle', 'rect', 'line', 'polygon', 'polyline', 'ellipse', 'g', 'use',
]);
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** True only for an element that needs the SVG-namespace clone fallback: a whitelisted geometry
 *  tag that was never actually parsed in SVG context (the namespace check works even when the
 *  slotted node was created by another browsing context). */
function needsSvgNamespaceFallback(node: Element): boolean {
  return BARE_SVG_GEOMETRY_TAGS.has(node.localName) && node.namespaceURI !== SVG_NAMESPACE;
}

/** Elements whose text never renders, so it cannot name the control (an exported SVG's inline
 *  `<style>`, a `<script>`, inert `<template>`/`<noscript>` markup, or `<defs>` resources). */
const UNRENDERED_NAME_TAGS = new Set(['style', 'script', 'template', 'noscript', 'defs']);

/** Nesting and node budget of {@link namesControl}; content past either bound never names the control. */
const MAX_NAME_DEPTH = 256;
const MAX_NAME_NODES = 10_000;

/** Whether nodes slotted into `host` already carry an accessible name: exposed text, `aria-label` or
 *  `alt`. A `<slot>` met inside a nested shadow root is read through its flattened assignment, so text
 *  a slotted custom element renders from its own light DOM counts. The walk is iterative and bounded,
 *  and reads every node through brand-checked prototype accessors, so hostile nesting or a slotted
 *  `<form>` whose controls shadow DOM properties can neither overflow the stack nor throw. */
function namesControl(host: Element, nodes: Iterable<Node>): boolean {
  const stack: Array<{ nodes: Iterator<Node>; element?: Element; state?: AccessibilityElementState }> =
    [{ nodes: nodes[Symbol.iterator]() }];
  let budget = MAX_NAME_NODES;
  // Computed styles are read only where a name was found, so an ordinary icon costs none.
  const exposed = (): boolean => {
    for (const frame of stack) {
      if (frame.element && (frame.state ??= accessibilityElementState(frame.element)).subtreeExcluded) return false;
    }
    // Content that only inherits `visibility: hidden` from the host shows again together with it.
    return !stack[stack.length - 1]!.state?.visibilityHidden || isAccessibilityVisibilityHidden(host);
  };
  try {
    while (stack.length > 0) {
      const next = stack[stack.length - 1]!.nodes.next();
      if (next.done) {
        stack.pop();
        continue;
      }
      if (--budget < 0) return false;
      const node = next.value;
      const type = nodeTypeOf(node);
      if (type === 3) {
        if (textContentOf(node)?.trim() && exposed()) return true;
        continue;
      }
      if (type !== 1) continue;
      const element = node as Element;
      const name = localNameOf(element);
      if (UNRENDERED_NAME_TAGS.has(name) || hasAuthoredExclusion(element)) continue;
      stack.push({ nodes: stack.length < MAX_NAME_DEPTH ? childrenOf(element, name) : [][Symbol.iterator](), element });
      if ((attributeOf(element, 'aria-label')?.trim() || attributeOf(element, 'alt')?.trim()) && exposed()) return true;
    }
  } catch {
    // A node whose reads throw (a partial DOM) names nothing.
  }
  return false;
}

/** The nodes `namesControl` descends into: a slot's flattened assignment, else the shadow root's or
 *  the element's own children, read sibling by sibling. */
function childrenOf(node: Node, name: string): Iterator<Node> {
  // Only an HTML slot has an assignment; any other element named `slot` is read like the rest.
  const assigned = name === 'slot' ? flattenedAssignedNodesOf(node as Element) : null;
  if (assigned) return assigned[Symbol.iterator]();
  let child = firstChildOf(shadowRootOf(node as Element) ?? node);
  return {
    next: () => {
      if (!child) return { done: true, value: undefined };
      const value = child;
      child = nextSiblingOf(child);
      return { done: false, value };
    },
  };
}

/** `<lr-icon-button>` — an accessible icon-only action button.
 *
 * Its accessible name is the host `aria-label` (forwarded by presence, including an explicitly empty
 * value; whitespace-only is ignored), then `label`, then a name the slotted content already carries; the localized generic
 * fallback applies only when none of them supplies one.
 *
 * Set `icon` for a named glyph or `path` for SVG path data, or supply slotted content. Slotted
 * content is a **sibling** of the built-in glyph rather than being piped through `<lr-icon>`, so
 * any complete element — an `<svg>`, an `<img>`, an `<lr-flag>` — renders at its own natural
 * aspect ratio instead of being forced into a 1:1 box. Bare SVG geometry (`<path>`, `<circle>`,
 * and a handful of other raw primitives) with no enclosing `<svg>` of its own is detected and
 * cloned into a real, internal SVG-namespaced element so it still paints — the same fallback
 * `<lr-icon>`'s own custom-content slot uses, but narrowly scoped so a custom element (e.g. a
 * slotted `<lr-flag>`) is never run through it.
 *
 * Host `aria-haspopup`, `aria-expanded` and `aria-keyshortcuts` values are forwarded reactively to the shadow-internal
 * native button. `aria-pressed` (`true`, `false`, `mixed`) supports icon-only toggle actions (mute,
 * favorite, pin); `aria-current` (`page`, `step`, `location`, `date`, `time`, `true`, `false`)
 * supports current-item icon buttons. Both follow attribute changes, removal and button/link
 * replacement without changing the native role; empty or unsupported tokens are omitted. Host
 * `aria-describedby` and `aria-labelledby` IDREFs are resolved through
 * `ariaDescribedByElements`/`ariaLabelledByElements`.
 * Relationship targets follow same-ID replacement, removal, reinsertion, reconnection and document
 * adoption, including transitions between the native button and anchor.
 *
 * `getToolbarActions()` contributes this control as one logical action to an enclosing composite
 * toolbar (`<lr-message-actions>`), so a roving-tabindex owner leases the internal control's own
 * `tabindex` rather than the host's -- setting `tabindex` on a custom-element host neither adds nor
 * removes its shadow-internal button's tab stop. A disabled link holds no `tabindex`, so it stays
 * unfocusable; the toolbar's value applies again once it is enabled.
 * When host `aria-controls` names elements in the host's own root, the controls relationship is
 * resolved onto that focused control through the reflected element-reference API so it remains
 * valid across this component's shadow boundary. Assigning that relationship intentionally clears
 * the serialized `aria-controls` value; read `ariaControlsElements` in a supporting browser.
 * Browsers without that API retain the forwarded string attribute as a best-effort fallback.
 *
 * This icon-only primitive is intentionally an action/link, not a form submitter. Use
 * `<lr-button circle type="submit|reset">` with an icon-only default slot when a form action is
 * required; that component owns the complete native submitter contract. Because this tag is not
 * form-associated, ancestor `<fieldset disabled>` state does not reach it and it is absent from
 * `form.elements`; disable each icon button explicitly.
 *
 * The mirrored upstream's icon-name vocabulary is not bundled. The nested `<lr-icon>` default
 * library contains only `add`, `check`, `close`, `search`, `menu`, `chevron-left`,
 * `chevron-right`, `chevron-down`, `calendar`, `command`, and `trash`; any other `icon`/`name`
 * renders no glyph unless a matching library is registered, including through
 * `registerIconLibrary('default', { resolver })`. `registerBootstrapIconLibrary({ name: 'default' })`
 * from `components/utility/icon/icon-library-bootstrap.js` restores Shoelace's Bootstrap Icons names.
 *
 * A safe `href` (`http:`/`https:`/`blob:`/`mailto:`/`tel:`/`sms:`/relative, see
 * `safeActionLinkHref`) switches the interactive root to a native anchor. `rel` is independently
 * settable (no default); `opener` is always stripped and any `target` force-adds the
 * non-removable `noopener noreferrer` guard. `download` narrows URL validation to downloadable
 * schemes. A disabled link keeps the anchor anatomy but removes `href` and takes no `tabindex`, so
 * it cannot navigate or take focus, and its clicks do not reach host listeners. A toolbar
 * tabindex lease (`getToolbarActions()`) follows the native control when an `href` or
 * `download` change swaps the button and the anchor.
 *
 * Component-scoped theme inputs remain undeclared on the host, so values inherited from an
 * ancestor theme wrapper override the built-in fallback. A value set directly on the icon button
 * still wins through normal custom-property inheritance. `--lr-icon-button-size` is the one
 * exception among this component's own cssprops: see its own `@cssprop` entry below.
 *
 * **No `size` attribute, deliberately.** This control is the one component in the library that
 * does NOT key off the shared six-step size ladder, and the reason is that its dimension is an
 * accessibility floor rather than a density dial. `--lr-icon-button-size` states the minimum
 * tappable target the whole library sizes its icon controls against, and `check:hit-area` blocks a
 * release that drops below it. The ladder's own small tiers sit at or under WCAG 2.5.8's 24px
 * minimum — `2xs` resolves to 20px and `xs` to 24px — so wiring the target to the ladder would let
 * `size="2xs"` ship an untappable control, and would do it silently because the ladder is the
 * mechanism every neighbouring control uses correctly. A smaller icon button therefore stays an
 * explicit, single-purpose decision: override `--lr-icon-button-size`, which reads as the
 * accessibility trade-off it is. Scaling the glyph inside that floor is a separate concern and
 * already has its own inherited input, `--lr-icon-size`.
 *
 * Lowering the size for a dense action row below the ordinary 2.25rem/36px floor is safe ONLY
 * through an ancestor lever -- `--lr-theme-icon-button-size` (application-wide) or
 * `--lr-icon-button-size-scope` (one subtree). The coarse-pointer/no-hover media rule in
 * `internal/tokens.styles.ts`'s `baseTokens` reads both, and floors the RENDERED hit area back at
 * 2.75rem/44px however far the override lowered it, so the control stays comfortably tappable the
 * moment the pointer reaching it is a finger rather than a mouse.
 *
 * Setting `--lr-icon-button-size` DIRECTLY on this element does NOT get that floor, and the
 * reference said for several releases that it did. A declaration on the host comes from the outer
 * tree and outranks the shadow tree's own `:host` rule, so the media rule never wins and the
 * rendered hit area is exactly the value set: `--lr-icon-button-size: 1rem` really does render a
 * 16px target under a coarse pointer. Below 24px that fails WCAG 2.2 SC 2.5.8, so the
 * element-scoped lever is the explicit accessibility trade-off it reads as -- prefer a subtree
 * override when the intent is merely a denser row. See `internal/tokens.test.ts`.
 *
 * @customElement lr-icon-button
 * @event focus - Native focus relayed once from the internal button.
 * @event blur - Native blur relayed once from the internal button.
 * @attr aria-pressed - Toggle state forwarded reactively to the internal control: true, false or mixed.
 * @attr aria-current - Current-item state forwarded reactively to the internal control: page, step, location, date, time, true or false.
 * @attr aria-labelledby - Host IDREFs resolved onto the internal control through
 *   `ariaLabelledByElements`, so a composing component can name this button from elements in its
 *   own shadow root. An IDREF string alone cannot cross that boundary; the reflected element
 *   reference can. Per ARIA it wins over `aria-label`/`label` and the localized fallback name.
 * @attr rel - Independently settable author relationship tokens (no default). `opener` is always
 *   stripped, and any `target` force-adds the non-removable `noopener noreferrer` guard.
 * @slot - Optional custom icon content, rendered beside the nested glyph. `flip` and
 *   `rotate` transform it as one group, so a slotted directional `<svg>` follows `flip="rtl"`.
 * @csspart base - Shoelace compatibility name for the interactive native control; use `button`.
 * @csspart button - Native button, or the native anchor in safe link mode. The same node also
 *   carries `base`.
 * @csspart badge - Count indicator at the native control’s block-start, inline-end corner.
 * @csspart fallback - The internal SVG-namespaced clone target for slotted bare geometry. Carries
 *   the same `fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"
 *   stroke-linejoin="round"` defaults `<lr-icon>`'s own wrapper svg does, so bare stroke-style
 *   geometry (no fill/stroke of its own) renders outlined instead of as a solid shape; an explicit
 *   `fill`/`stroke`/etc. already present on the slotted node still wins for that node. Only present
 *   in the DOM while at least one top-level slotted element needs it; a complete `<svg>`, `<img>`,
 *   or custom element never mounts it.
 * @cssprop [--lr-icon-button-size=2.25rem] - Minimum tappable inline and block size of the native
 *   button — a **floor**, not a fixed size: content larger than it grows the button and keeps its
 *   own aspect ratio, while a small glyph pads out to it. A library-wide token (declared on
 *   every `lr-*` host by `tokens.styles.ts`, and the shared minimum tappable size several other components
 *   size their icon controls against), so overriding it globally resizes all of them together.
 *   **Element-scoped, unlike the `--lr-icon-button-*` cssprops below:** every `lr-*` host
 *   re-declares `--lr-icon-button-size` from `--lr-theme-icon-button-size` in the shared token
 *   layer, so an ancestor rule that sets `--lr-icon-button-size` directly is reset the moment it
 *   crosses into any intervening `lr-*` component's shadow root and never reaches this element.
 *   Set it directly on this element, set `--lr-icon-button-size-scope` on any ancestor to resize
 *   one subtree, or set `--lr-theme-icon-button-size` to resize every icon button in the
 *   application at once. Only the two ancestor levers keep the coarse-pointer hit-area floor;
 *   see `llms/shared/token-contracts.md`.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Corner radius of the native button.
 * @cssprop [--lr-icon-button-padding-inline=0] - Logical inline padding of the native button, for
 *   a trigger that carries a short text label (a currency, unit or locale code) instead of a
 *   square glyph. The default keeps an icon-only button at exactly its `--lr-icon-button-size`
 *   floor; padding adds to the content, so a label grows the button and never shrinks the floor.
 * @cssprop [--lr-icon-button-bg=transparent] - Background fill of the native button.
 * @cssprop [--lr-icon-button-hover-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] -
 *   Background fill on hover.
 * @cssprop [--lr-icon-button-active-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   Background fill while pressed: the same mix at the stronger `--lr-color-mix-active` share, so
 *   the pressed state is visibly more than the hover.
 * @cssprop [--lr-icon-button-color=inherit] - Icon/text color of the native button.
 * @cssprop [--lr-icon-button-hover-color=var(--lr-icon-button-color, inherit)] - Icon/text color
 *   on hover.
 * @cssprop [--lr-icon-button-active-color=var(--lr-icon-button-hover-color, var(--lr-icon-button-color, inherit))] -
 *   Icon/text color while pressed; falls through to the hover colour when only that is set.
 * @cssprop [--lr-icon-button-border=0] - Complete border shorthand of the native button.
 * @cssprop [--lr-icon-button-hover-border=var(--lr-icon-button-border, 0)] - Complete border
 *   shorthand on hover.
 * @cssprop [--lr-icon-button-active-border=var(--lr-icon-button-hover-border, var(--lr-icon-button-border, 0))] -
 *   Complete border shorthand while pressed; falls through to the hover border when only that is set.
 * @status stable
 * @since 4.0.0
 */
export class LyraIconButton extends LyraElement<LyraIconButtonEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    iconButtonBadgeOverflow: LYRA_DEFAULT_iconButtonBadgeOverflow,
    iconButtonLabel: LYRA_DEFAULT_iconButtonLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  static override properties = {
    disabled: { type: Boolean, reflect: true, noAccessor: true },
  };

  private _disabled = false;
  private externalDescriptionLease?: ResolvedAriaRelationshipLease;
  private externalLabelLease?: ResolvedAriaRelationshipLease;
  private toolbarActionCache?: LyraToolbarAction;
  /** Moves an active toolbar tabindex lease onto a native control that replaced the leased one. */
  private retargetToolbarLease?: () => void;

  /** Whether the button is disabled; reflects to the `disabled` attribute synchronously. */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this.requestUpdate('disabled', old);
  }

  /** Whether the action is disabled. */
  get effectiveDisabled(): boolean {
    return this._disabled;
  }

  /** Positive count in the corner indicator. Zero, blank and invalid counts hide it. */
  @property({ converter: blankNumberConverter(0) }) badge = 0;
  /** Largest count shown in full on the indicator. The accessible name always includes the full count. */
  @property({ attribute: 'badge-max', converter: blankNumberConverter(99) }) badgeMax = 99;
  /** Pulse once when the count changes. Honors reduced motion. */
  @property({ attribute: 'badge-attention', type: Boolean }) badgeAttention = false;

  private pulseBadge = false;

  /** Canonical Lyra glyph name. Shoelace's `name` alias delegates to the same state. */
  @property({ converter: declaredDefaultConverter('') }) icon = '';
  /** Shoelace alias for `icon`. Reads and writes remain synchronized in both directions; an
   * upstream `undefined` write clears both to the canonical empty-string read value. */
  @property()
  get name(): string { return this.icon; }
  set name(next: string | undefined) { this.icon = next ?? ''; }
  /** Raw SVG path data for the nested icon's 24 × 24 viewBox. Follows `lr-icon` source precedence. */
  @property({ useDefault: true }) path = '';
  /** Icon-library name forwarded to the nested `<lr-icon>`. */
  @property({ converter: optionalStringConverter }) library?: string;
  /** Remote SVG URL forwarded to the nested `<lr-icon>` and handled by its guarded loader. */
  @property({ converter: optionalStringConverter }) src?: string;
  /** Mirrors the glyph with `<lr-icon>`'s `flip` semantics: `x`/`horizontal`, `y`/`vertical` and
   *  `both` are physical axes; `rtl` mirrors on the x axis only under a right-to-left direction, so
   *  a directional chevron follows reading order. Forwarded to the nested `<lr-icon>` for an
   *  nested glyph, and applied to the wrapper around slotted custom icon content (an `<svg>`,
   *  an `<lr-icon>`, bare geometry), so each is transformed exactly once. Unset by default: no
   *  mirroring. */
  @property({ converter: optionalStringConverter }) flip?: LyraIconFlip;
  /** Clockwise rotation in degrees, composed with `flip`. Forwarded to the nested `<lr-icon>`'s
   *  `rotate` for the nested glyph, and applied to the wrapper around slotted custom icon
   *  content. Defaults to `0` (no transform). */
  @property({ converter: blankNumberConverter(0) }) rotate = 0;
  /** Accessible name forwarded to the internal native button or anchor; bound to the host's `aria-label` attribute. Takes precedence over `label`. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';
  /** Host `aria-haspopup` value, forwarded to the internal native button or anchor; `null` omits it. */
  @property({ attribute: 'aria-haspopup' }) private triggerHasPopup: string | null = null;
  /** Host `aria-keyshortcuts` value, forwarded to the internal native button or anchor; `null` omits it. */
  @property({ attribute: 'aria-keyshortcuts' }) private triggerKeyShortcuts: string | null = null;
  /** Host `aria-expanded` value, forwarded to the internal native button or anchor; `null` omits it. */
  @property({ attribute: 'aria-expanded' }) private triggerExpanded: string | null = null;
  /** Host `aria-controls` ID list, forwarded to the internal control; empty omits it. */
  @property({ attribute: 'aria-controls' }) private triggerControls: string | null = null;
  /** Host `aria-describedby` ID list, forwarded to the internal control; empty omits it. */
  @property({ attribute: 'aria-describedby' }) private triggerDescribedBy: string | null = null;
  @property({ attribute: 'aria-pressed' }) private triggerPressed: string | null = null;
  /** Toggle state on the internal native button, like `<lr-button>`'s. `null` leaves it unset, or
   *  uses a host `aria-pressed` attribute for compatibility. It does not reflect to the host, and
   *  link mode omits it.
   * @default null */
  @property({ attribute: false }) pressed: boolean | 'mixed' | null = null;
  @property({ attribute: 'aria-current' }) private triggerCurrent: string | null = null;
  /** Accessible name of the internal control when the host has no `aria-label`; empty falls back to a localized default unless slotted content names the button. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Safe link URL (`http:`/`https:`/`blob:`/`mailto:`/`tel:`/`sms:`/relative). When valid, the
   *  native root is an anchor rather than a button; `download` drops the three handoff schemes. */
  @property({ converter: optionalStringConverter }) href?: string;
  /** Native anchor target. A non-empty target always derives a safe `rel`. */
  @property({ converter: optionalStringConverter }) target?: string;
  /** Author relationship tokens for the rendered anchor, e.g. `nofollow me license` -- mirrors
   *  `sl-icon-button`'s own `rel`, so values a migrating consumer already relies
   *  on survive a `wa-`/`sl-` -> `lr-` rename instead of being silently dropped. Two rules are
   *  enforced regardless of what an author writes: `opener` is always stripped (the one token that
   *  re-opens the reverse-tabnabbing vector), and `noopener noreferrer` is force-added whenever
   *  `target` is set. With no `target` there is no new browsing context to protect, so a same-tab
   *  link renders exactly the author's tokens. Deliberately left with no default, matching
   *  `<lr-button>`'s own `rel`. */
  @property({ converter: optionalStringConverter }) rel?: string;
  /** Native anchor download filename; also selects the stricter download URL allowlist. */
  @property({ converter: optionalStringConverter }) download?: string;
  @query('[part~="button"]') private baseEl?: HTMLButtonElement | HTMLAnchorElement;
  // The default slot carrying icon/geometry content -- read once from `firstUpdated()` in
  // addition to its own `@slotchange` listener; see `collectInitialSlotAssignment`'s doc.
  @query('slot') private slotEl?: HTMLSlotElement;
  @query('[part="fallback"]') private fallbackSvgEl?: SVGSVGElement;
  /** True whenever at least one top-level slotted element is bare SVG geometry with no SVG parent
   *  of its own -- see `needsSvgNamespaceFallback` -- whether or not `icon` is also set. Mounts the
   *  internal `[part="fallback"]` SVG, which `updated()` then populates via `syncFallbackGeometry()`. */
  @state() private hasBareGeometry = false;
  /** Whether the slotted content already names the control, which suppresses the generic fallback. */
  @state() private contentNamed = false;

  /** Resolved `rel` for the rendered anchor: author tokens minus `opener`, plus the
   *  `noopener noreferrer` guard whenever `target` is set. `undefined` when nothing remains, so the
   *  attribute is omitted rather than rendered empty. Mirrors `<lr-button>`'s own `resolvedRel`. */
  private get resolvedRel(): string | undefined {
    return resolveGuardedRel(this.rel, this.target);
  }

  /**
   * The internal native `<button>` (or `<a>` in link mode) that owns the role -- the element a
   * composing component must project a host IDREF relationship onto, since an idref cannot cross
   * this shadow boundary and assigning the relationship to THIS host would leave the real control
   * unnamed. `null` before the first render. Mirrors `<lr-virtual-list>`'s `scrollContainer`, which
   * exists for exactly the same reason.
   */
  get control(): HTMLButtonElement | HTMLAnchorElement | null {
    return this.baseEl ?? null;
  }

  /** Activates the internal native action or link. */
  override click(): void {
    if (this.effectiveDisabled || deferClick(this)) return;
    this.baseEl?.click();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!this.effectiveDisabled) this.baseEl?.focus(options);
  }
  override blur(): void { this.baseEl?.blur(); }

  private onFocus = (event: FocusEvent): void => {
    // The rendered control stays focusable until the render that disables it.
    if (this.effectiveDisabled) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  /** A disabled link renders no `href`, so it has nothing to activate. Its click must not reach
   *  host listeners either, matching a disabled native button, which dispatches none. */
  private onLinkClick = (event: MouseEvent): void => {
    if (!this.effectiveDisabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private onBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onSlotChange = (e: Event): void => {
    this.onSlotChangeFromSlot(e.currentTarget as HTMLSlotElement);
  };

  /**
   * Reads the default slot's currently assigned elements and recomputes whether the SVG-namespace
   * fallback is needed -- wired as the `slotchange` handler (via `onSlotChange`) for every later
   * mutation, and called once more from `firstUpdated()` (see `collectInitialSlotAssignment`) to
   * cover an environment, or a real-browser timing race, where the slot's initial assignment never
   * fires `slotchange`. A pure recomputation over the slot's current assignment (no incremental or
   * seeding side effect), so calling it a second time with the same assigned elements is naturally
   * idempotent.
   */
  private onSlotChangeFromSlot(slot: HTMLSlotElement): void {
    const assigned = slot.assignedNodes({ flatten: true });
    this.hasBareGeometry = assigned.some((node) => node.nodeType === 1 && needsSvgNamespaceFallback(node as Element));
    this.contentNamed = namesControl(this, assigned);
    // Other geometry in a fallback that stays mounted changes no state, so no render copies it.
    this.syncFallbackGeometry();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncDescribedByElements();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // happy-dom (through at least 20.14.5) never fires the default slot's INITIAL `slotchange` --
    // see `collectInitialSlotAssignment`'s own doc -- so an <lr-icon-button> whose slotted bare SVG
    // geometry already exists at connect (the ordinary "render once data is ready" Lit pattern)
    // would otherwise never mount the `[part="fallback"]` SVG. Collect once here too, from the
    // slot's current assignment; `onSlotChangeFromSlot()` is a pure recomputation with no seeding
    // side effect, so a real browser firing the initial event as well is naturally idempotent.
    // Deferred a microtask, mirroring `lr-select`/`lr-combobox`'s identical fix: `hasBareGeometry`
    // is reactive, so writing it synchronously inside `firstUpdated()` -- after this same update
    // has already been marked complete -- trips Lit's "scheduled an update after an update
    // completed" dev warning. A real `slotchange` event runs this same collection from a
    // task/microtask entirely outside the update cycle, which never trips it; queuing a microtask
    // here reproduces that same "outside the cycle" timing instead of writing `hasBareGeometry`
    // from inside it. Still guaranteed to land before any caller's own `await el.updateComplete`
    // continuation: that continuation is queued only once this update's promise resolves, later in
    // this same synchronous turn, so it always joins the microtask queue behind the one queued
    // here.
    const slot = this.slotEl;
    queueMicrotask(() => {
      if (!this.isConnected) return;
      collectInitialSlotAssignment(slot, (s) => this.onSlotChangeFromSlot(s));
    });
  }

  override disconnectedCallback(): void {
    this.toolbarActionCache?.releaseTabIndex?.();
    this.releaseExternalDescription();
    // Reinsertion restarts a CSS animation, so a pulse still marked when the host leaves the
    // document would replay on reconnect for a count that never changed.
    this.endBadgePulse();
    super.disconnectedCallback();
  }

  /** Clears the one-shot attention marker once its animation has run (or can no longer run). */
  private endBadgePulse = (): void => {
    if (!this.pulseBadge) return;
    this.pulseBadge = false;
    this.requestUpdate();
  };

  override adoptedCallback(): void {
    this.toolbarActionCache?.releaseTabIndex?.();
    super.adoptedCallback();
    this.releaseExternalDescription();
    if (this.isConnected && this.hasUpdated) this.syncDescribedByElements();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('badge') || changed.has('badgeAttention')) {
      this.pulseBadge = this.hasUpdated && this.badgeAttention && changed.has('badge') &&
        finiteCount(this.badge) !== finiteCount(changed.get('badge'));
    }
    this.seedFirstRenderState(() => {
      this.contentNamed = namesControl(this, this.childNodes);
    });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncFallbackGeometry();
    // `href`/`download` property writes swap the native `<button>` and `<a>` without any host
    // attribute mutation a toolbar could observe; carry its tab-order lease to the new control.
    this.retargetToolbarLease?.();
    syncAriaControlsElements(this, this.baseEl, this.triggerControls);
    this.syncDescribedByElements();
  }

  private syncDescribedByElements(): void {
    // Read for reactivity only: the template never binds the raw IDREFs, which cannot resolve from
    // this shadow root and would become the relationship's restore baseline.
    void this.triggerDescribedBy;
    const target = this.isConnected ? this.baseEl : undefined;
    if (!target) {
      this.releaseExternalDescription();
      return;
    }
    if (this.externalDescriptionLease) this.externalDescriptionLease.update(target);
    else this.externalDescriptionLease = acquireResolvedAriaRelationship(this, target, 'aria-describedby');
    // `aria-labelledby` is projected the same way, and for the same reason an IDREF cannot do it
    // on its own: the ids a composing component writes live in ITS shadow root, while the element
    // that owns the button role lives in this one. The reflected element-reference API is the only
    // relationship that crosses that boundary, so a composed control (lr-reorder-item's move
    // buttons) can name itself from the hidden label spans it already renders.
    if (this.externalLabelLease) this.externalLabelLease.update(target);
    else this.externalLabelLease = acquireResolvedAriaRelationship(this, target, 'aria-labelledby', references => {
      if (!finiteCount(this.badge)) return references;
      const count = this.shadowRoot?.getElementById('badge-count');
      if (!count) return references;
      const base = this.shadowRoot?.getElementById('badge-name');
      // Read the current control, not the one the lease was first acquired for: a button/link
      // switch retargets the lease, and the closure must not keep the detached node alive.
      const current = this.baseEl;
      return references.length && current && 'ariaLabelledByElements' in current ? [...references, count] : base ? [base, count] : references;
    });
  }

  private releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
    this.externalLabelLease?.release();
    this.externalLabelLease = undefined;
  }

  /**
   * The stable logical action this control contributes to an enclosing composite toolbar
   * (`<lr-message-actions>` and anything else speaking `LyraToolbarAction`).
   *
   * Without it a roving-tabindex owner has no way to manage an icon button at all: it would set
   * `tabindex` on this HOST, which neither removes the shadow-internal native button from the tab
   * order nor adds it -- so the control either stayed permanently tabbable or silently dropped out
   * of the toolbar's stop list. The action leases the internal control's own `tabindex` instead,
   * and restores an authored value when the toolbar releases it.
   */
  getToolbarActions(): readonly LyraToolbarAction[] {
    return [(this.toolbarActionCache ??= this.createToolbarAction())];
  }

  private createToolbarAction(): LyraToolbarAction {
    const host = this;
    const lease = leaseTabIndex();
    let managed: { element: HTMLElement | undefined; tabIndex: 0 | -1 } | undefined;
    // A disabled link renders an anchor without `href`, where any `tabindex` would make it
    // focusable again. The lease is suspended there and resumes with the last requested value.
    const leaseTarget = (): HTMLElement | undefined => {
      const control = host.baseEl ?? undefined;
      return host.effectiveDisabled && control?.localName === 'a' ? undefined : control;
    };
    this.retargetToolbarLease = () => {
      const current = leaseTarget();
      if (!managed || managed.element === current) return;
      managed.element = current;
      lease.set(current, managed.tabIndex);
    };
    return {
      id: 'icon-button',
      get disabled() {
        return host.effectiveDisabled || !host.baseEl;
      },
      focus(options) {
        host.focus(options);
      },
      setTabIndex(tabIndex) {
        managed = { element: leaseTarget(), tabIndex };
        lease.set(managed.element, tabIndex);
      },
      releaseTabIndex() {
        managed = undefined;
        lease.release();
      },
      matchesEventPath(path) {
        // `!= null`, not `!== undefined`: Lit's @query getter is
        // `this.renderRoot?.querySelector(selector) ?? null`, so before the first render it yields
        // NULL. An `!== undefined` guard is therefore always true and guards nothing.
        const control = host.baseEl;
        return path.includes(host) || (control != null && path.includes(control));
      },
    };
  }

  /** Mirrors `<lr-icon>`'s own `syncCustomNodes()`: repopulates `[part="fallback"]` from scratch
   *  on every update so it never drifts from the currently-assigned bare-geometry elements. */
  private syncFallbackGeometry(): void {
    const svgEl = this.fallbackSvgEl;
    if (!svgEl) return;
    svgEl.replaceChildren();
    // The fallback SVG renders right beside the default slot, so the slot exists too.
    const assigned = this.slotEl!.assignedElements({ flatten: true });
    for (const el of assigned) {
      if (!needsSvgNamespaceFallback(el)) continue;
      const copy = cloneSafeSvg(el, this.ownerDocument);
      if (copy) svgEl.append(copy);
    }
  }

  override render(): TemplateResult {
    const pressed = this.pressed === 'mixed'
      ? 'mixed'
      : typeof this.pressed === 'boolean'
        ? String(this.pressed)
        : ['true', 'false', 'mixed'].includes(this.triggerPressed ?? '')
          ? this.triggerPressed : nothing;
    const current = ['page', 'step', 'location', 'date', 'time', 'true', 'false'].includes(this.triggerCurrent ?? '')
      ? this.triggerCurrent : nothing;
    const label = hostAriaLabel(this) ?? normalizeLabel(this.label) ??
      (this.contentNamed ? nothing : this.localize('iconButtonLabel'));
    const count = finiteCount(this.badge);
    const max = positiveInteger(this.badgeMax, 99);
    const format = count ? getPlainNumberFormat(this.effectiveLocale) : undefined;
    const fullCount = format?.format(count);
    const badge = format ? html`
      <span id="badge-count" hidden>${fullCount}</span>
      ${label !== nothing ? html`<span id="badge-name" hidden>${label}</span>` : nothing}
      ${keyed(count, html`<span part="badge" aria-hidden="true" ?data-pulse=${this.pulseBadge}
        @animationend=${this.endBadgePulse}>${bdi(count > max ? this.localize('iconButtonBadgeOverflow', undefined, { max: format.format(max) }) : fullCount)}</span>`)}
    ` : nothing;
    const rotate = finiteNumber(this.rotate, 0);
    // Slotted custom content (and its bare-geometry clone) sits in a wrapper that stays
    // `display: contents` until `flip`/`rotate` asks for a transform; the nested `<lr-icon>` stays
    // outside it, so it is transformed by its own `flip`/`rotate` and never twice.
    const content = html`${this.icon || this.path || this.src
      ? html`<lr-icon
          name=${this.icon || nothing}
          path=${this.path || nothing}
          library=${this.library || nothing}
          src=${this.src || nothing}
          flip=${this.flip || nothing}
          rotate=${rotate || nothing}
          .strings=${this.strings}
        ></lr-icon>`
      : nothing}<span
        class="custom" id=${count && label === nothing ? 'badge-name' : nothing}
        data-flip=${this.flip || nothing}
        data-rotate=${rotate ? '' : nothing}
        style=${styleMap({ '--_lr-icon-button-rotate': rotate ? `${rotate}deg` : null })}
      >${this.hasBareGeometry
      ? html`<svg part="fallback" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"></svg>`
      : nothing}<slot @slotchange=${this.onSlotChange}></slot></span>`;
    // Empty is still present for native anchors: `download=""` asks the browser to derive a
    // filename and must select the same strict resource-URL policy as a named download. A removed
    // attribute reads back as null: no download.
    const hasDownload = this.download != null;
    const href = hasDownload ? safeDownloadHref(this.href) : safeActionLinkHref(this.href);

    const disabled = this.effectiveDisabled;
    // Two departures from the `<button>` branch below, both because an anchor is not a button
    // (`lr-button`/`lr-media-card` render the same pair):
    //   1. `aria-pressed` never reaches this anchor. `link` does not support it -- only a button
    //      can be a toggle -- so forwarding it fails axe's `aria-allowed-attr` outright. The
    //      global `aria-current` does forward.
    //   2. A disabled link button gets an explicit `role="link"`. Dropping `href` is the only way
    //      a link genuinely stops navigating, but it also drops the implicit role, and
    //      `aria-label`/`aria-haspopup`/`aria-expanded`/`aria-current` are prohibited on the
    //      role-less generic element that leaves behind.
    const control = href ? html`<a
      part="base button"
      href=${disabled ? nothing : href}
      target=${this.target || nothing}
      rel=${this.resolvedRel ?? nothing}
      download=${this.download ?? nothing}
      role=${disabled ? 'link' : nothing}
      aria-label=${label}
      aria-haspopup=${this.triggerHasPopup ?? nothing}
      aria-expanded=${this.triggerExpanded ?? nothing}
      aria-keyshortcuts=${this.triggerKeyShortcuts ?? nothing}
      aria-current=${current}
      aria-controls=${this.triggerControls || nothing}
      aria-disabled=${disabled ? 'true' : 'false'}
      @click=${this.onLinkClick}
      @focus=${this.onFocus}
      @blur=${this.onBlur}
    >${content}</a>` : html`<button
      part="base button"
      type="button"
      ?disabled=${disabled}
      aria-label=${label}
      aria-haspopup=${this.triggerHasPopup ?? nothing}
      aria-expanded=${this.triggerExpanded ?? nothing}
        aria-keyshortcuts=${this.triggerKeyShortcuts ?? nothing}
      aria-pressed=${pressed}
      aria-current=${current}
      aria-controls=${this.triggerControls || nothing}
      @focus=${this.onFocus}
      @blur=${this.onBlur}
    >${content}</button>`;
    // The visible overflow value can differ from the count in the control’s accessible name.
    return html`<span class="badge-anchor">${control}${badge}</span>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-icon-button': LyraIconButton; } }
