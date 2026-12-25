import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { normalizeLabel } from './accessible-name.js';
import { hostAriaLabel } from './a11y.js';
import { resolveValidityAnchor } from './anchored-validity.js';
import { isAriaTrue } from './aria-values.js';
import { asciiWhitespaceTokens } from './ascii-whitespace.js';
import { deepActiveElementIn } from './active-element.js';
import {
  hasFocusExcludingAttributes,
  isNativeAction,
  rendersAsFocusTarget,
  styleExcludesFocusSubtree,
} from './focus-candidates.js';
import { firstFormControlFocusTarget } from './form-control-focus-target.js';
import {
  registerFormControlLabelSupport,
  type LyraElement,
} from './lyra-element.js';
import { isShadowRootNode, isSvgElement } from './dom-guards.js';
import {
  attributeOf,
  getRootNodeOf,
  hasAttributeOf,
  ownerDocumentOf,
  parentElementOf,
  parentNodeOf,
  safeNodeType,
  shadowRootHostOf,
} from './safe-dom-read.js';
import {
  captureFormInternals,
  isCurrentlyAssociatedLabel,
  isHtmlElement,
  isLabelElement,
  observeExternalLabelAssociations,
  publishHostExternalLabels,
  registerHostExternalLabelPublisher,
  resolveExternalLabels,
  resolveExternalLabelText,
  unregisterHostExternalLabelPublisher,
  type AssociationRootSubscription,
  type ExternalLabelHost,
} from './form-control-label-core.js';

export {
  captureFormInternals,
  isCurrentlyAssociatedLabel,
  loadExternalLabelAssociation,
  observeExternalLabelAssociations,
  resolveExternalLabels,
  resolveExternalLabelText,
  type ExternalLabelHost,
} from './form-control-label-core.js';

/**
 * How an external `<label>` activation reaches a control.
 *
 * `'focus'` is the native text/select-like behaviour: clicking the label moves focus to the
 * control and nothing else happens. `'activate'` is the native toggle/button-like behaviour:
 * focus moves *and* the control's own activation runs exactly once (a checkbox toggles, a
 * `type="submit"` button submits).
 *
 * A closed literal union rather than an `enum`: `enum` is nominal, so a consumer could not write
 * the string form, and it would ship a runtime object against the tree-shaking budget.
 */
export type ExternalLabelActivation = 'focus' | 'activate';

/** Internal transactions used when the form control host itself owns the role and focus.
 *
 * Most controls put their semantic owner in shadow DOM, where the label bridge can distinguish an
 * authored host `aria-label` from the internal target it manages. Host-owned controls cannot make
 * that distinction from the attribute alone: their generated fallback, an external-label bridge
 * name, and an authored override all occupy the same attribute. This protocol lets the component
 * identify authored input and lets bridge writes pass through the component's own observation
 * guard. It also makes release an explicit transaction, so a component can stop protecting the
 * external name even when an author replaced the attribute before release ran.
 */
export type ExternalLabelHostSemanticOperation =
  | { readonly type: 'has-authored-name' }
  | { readonly type: 'apply'; readonly name: string }
  | {
      readonly type: 'release';
      readonly appliedName: string;
      readonly hadPrevious: boolean;
      readonly previous: string | null;
    };

/** Opt-in protocol for a form control whose host owns its role, name, and focus. */
export const EXTERNAL_LABEL_HOST_SEMANTICS = Symbol('lr-external-label-host-semantics');

/** A host-owned semantic control participating in the guarded label-name protocol. */
export interface ExternalLabelHostSemanticOwner {
  /** @internal */
  [EXTERNAL_LABEL_HOST_SEMANTICS](
    operation: ExternalLabelHostSemanticOperation,
  ): boolean | void;
}

/**
 * Roles whose owner is the *composite* — the element the external name belongs on even though
 * focus lands on one of its children. `<lr-time-input>` renders `role="group"` around three
 * `role="spinbutton"` segments and `<lr-radio-group>` renders `role="radiogroup"` around slotted
 * radios; naming the segment or the first radio would attach the field's name to one of its parts.
 */
const COMPOSITE_ROLE_SELECTOR = '[role="radiogroup"],[role="group"],[role="grid"],[role="tree"]';

/**
 * Elements that can own an accessible name inside a control's own shadow root, used only as the
 * last resort before giving up. Deliberately excludes `[tabindex="-1"]` nodes: a programmatically
 * focusable-only node (a stepper button, a mirror input) is never the control's role owner.
 */
const SEMANTIC_TARGET_SELECTOR = /* @__PURE__ */ [
  'input:not([type="hidden"]):not([tabindex="-1"])',
  'textarea:not([tabindex="-1"])',
  'select:not([tabindex="-1"])',
  'button:not([tabindex="-1"])',
  '[role]:not([tabindex="-1"])',
].join(',');

/** Roles whose native counterpart activates (not merely focuses) when its label is clicked. */
const ACTIVATING_ROLES = /* @__PURE__ */ new Set([
  'checkbox',
  'switch',
  'radio',
  'menuitemcheckbox',
  'menuitemradio',
]);

/** ARIA interactive widget roles whose clicks inside a `<label>` belong to that widget. */
const INTERACTIVE_WIDGET_ROLES = /* @__PURE__ */ new Set([
  'button',
  'checkbox',
  'combobox',
  'grid',
  'gridcell',
  'link',
  'listbox',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'radiogroup',
  'scrollbar',
  'searchbox',
  'separator',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'tablist',
  'textbox',
  'tree',
  'treegrid',
  'treeitem',
]);

function hasInteractiveWidgetRole(element: Element): boolean {
  const raw = attributeOf(element, 'role');
  if (!raw) return false;
  for (const token of asciiWhitespaceTokens(raw)) {
    if (INTERACTIVE_WIDGET_ROLES.has(token.toLowerCase())) return true;
  }
  return false;
}

/** Whether `target` is an interactive descendant inside a `<label>` that owns its own click. */
function isInteractiveLabelDescendant(target: EventTarget): boolean {
  if (safeNodeType(target) !== 1) return false;
  const element = target as Element;
  if (!isHtmlElement(element) && !isSvgElement(element)) return false;
  if (isNativeAction(element as HTMLElement | SVGElement)) return true;
  if (hasAttributeOf(element, 'tabindex') && (element as HTMLElement | SVGElement).tabIndex >= 0) return true;
  return hasInteractiveWidgetRole(element);
}

/** Whether `candidate` sits inside `host`'s composed subtree (crossing open shadow boundaries). */
function isComposedDescendant(host: Node, candidate: Node | null): boolean {
  let current: Node | null = candidate;
  while (current) {
    if (current === host) return true;
    const parent = parentNodeOf(current);
    if (parent) {
      current = parent;
      continue;
    }
    current = shadowRootHostOf(current);
  }
  return false;
}

/**
 * Bridges a native external `<label>` onto a form-associated custom element.
 *
 * A `<label for>` pointing at a custom element gives the platform *half* the relationship: the
 * browser resolves `ElementInternals.labels` and forwards a click to the host, but it can reach no
 * further. It cannot name the element inside the shadow root that actually owns the control's role
 * — an accessible name is only announced on the node the user is focused on, and that node is
 * never the host — and the forwarded host click lands on an element with no activation behaviour of
 * its own, so a label click focuses nothing and toggles nothing. Both halves are this controller's
 * job, for every form-associated control at once rather than once per component.
 *
 * The name is written straight onto the resolved target rather than routed through the component's
 * template, for two reasons: no control has to grow an `externalLabel` property and a template
 * binding for it, and the un-labelled value stays exactly what the component itself renders, so
 * removing the label restores it *synchronously* — a template round-trip would leave the stale name
 * in the accessibility tree until Lit's next update. Every write is snapshotted and reverted, and a
 * revert whose value no longer matches what was applied is abandoned rather than forced, so a
 * render that legitimately replaced the name (a host `aria-label` appearing) always wins.
 *
 * Host `aria-label` precedence is absolute: while the host carries one, the bridge applies nothing
 * and lets the component's own forwarding put the host's name on the target.
 */
export class ExternalLabelController implements ReactiveController {
  private labels: HTMLLabelElement[] = [];
  private associationRootSubscription?: AssociationRootSubscription;
  /** The element currently carrying an applied name, and what it read before. */
  private applied?: { target: HTMLElement; name: string; had: boolean; previous: string | null };
  /** Guards the synthetic activation click against an implicit (ancestor) label re-entering. */
  private activating = false;
  /** Coalesces the post-update re-apply that runs after a component's own `updated()` hook. */
  private pendingPostUpdateApply = false;
  /** Label text read by the last `refresh()`, reused by the post-update re-apply of the same
   *  render. Every `refresh()` reads it again, so content no observer reports is still picked up
   *  at the next render. */
  private labelTextCache?: string;
  private publishedHost = false;

  constructor(private readonly host: ExternalLabelHost & ReactiveControllerHost) {}

  hostConnected(): void {
    if (!this.publishedHost) {
      this.publishedHost = true;
      registerHostExternalLabelPublisher(this.host);
    }
    this.associationRootSubscription?.disconnect();
    this.associationRootSubscription = observeExternalLabelAssociations(this.host, () => this.refresh());
    this.refresh();
  }

  hostUpdated(): void {
    this.refresh();
    // Lit delivers `hostUpdated()` before the host's own `updated()`, so a component whose `updated()`
    // syncs an imperative engine (e.g. a rich-text surface) can overwrite `aria-label` right after
    // `refresh()`. Re-check once after `updated()` completes; normal components hit the O(1) guard.
    if (this.labels.length > 0 && !this.pendingPostUpdateApply) {
      this.pendingPostUpdateApply = true;
      queueMicrotask(() => {
        this.pendingPostUpdateApply = false;
        if (this.host.isConnected && this.labels.length > 0) this.apply();
        this.labelTextCache = undefined;
      });
    }
  }

  hostDisconnected(): void {
    this.release();
    this.associationRootSubscription?.disconnect();
    this.associationRootSubscription = undefined;
    for (const label of this.labels) label.removeEventListener('click', this.onLabelClick);
    this.labels = [];
    if (this.publishedHost) {
      this.publishedHost = false;
      unregisterHostExternalLabelPublisher(this.host);
    }
  }

  /** Re-resolves the associated labels, re-arms observation, and re-applies the name. */
  private refresh(): void {
    const next = resolveExternalLabels(this.host);
    const changed =
      next.length !== this.labels.length || next.some((label, index) => label !== this.labels[index]);
    if (changed) {
      for (const label of this.labels) label.removeEventListener('click', this.onLabelClick);
      this.labels = next;
      for (const label of this.labels) label.addEventListener('click', this.onLabelClick);
    }
    this.labelTextCache = undefined;
    this.associationRootSubscription?.update(next);
    this.apply();
    publishHostExternalLabels(this.host, this.labels, this.labelTextCache);
  }

  /** Whether label activation is currently barred — the control's own `disabled` or an ancestor
   *  `<fieldset disabled>`. `:disabled` is the authority (it is the only selector that tracks
   *  fieldset cascading), with the component's own flags consulted for a DOM that does not match
   *  a form-associated custom element against it. */
  private get barred(): boolean {
    if (typeof this.host.matches === 'function' && this.host.matches(':disabled')) return true;
    return Boolean(this.host.effectiveDisabled ?? this.host.disabled);
  }

  private compositeOwnerFor(node: HTMLElement, root: ShadowRoot): HTMLElement | null {
    for (const composite of root.querySelectorAll(COMPOSITE_ROLE_SELECTOR)) {
      if (isHtmlElement(composite) && isComposedDescendant(composite, node)) {
        return composite;
      }
    }
    return null;
  }

  /**
   * Resolves a host-declared validity anchor inside this control's own shadow root when it is a
   * live control surface (for example an editor's content/fallback or textarea after a toolbar).
   */
  private resolveAnchoredTarget(requireFocusable: boolean): HTMLElement | null {
    const root = this.ownRoot;
    if (!root) return null;
    const anchor = resolveValidityAnchor(this.host);
    if (!anchor || !isHtmlElement(anchor) || !anchor.isConnected || anchor.getRootNode() !== root) {
      return null;
    }
    for (
      let current: Element | null = anchor;
      current && getRootNodeOf(current) === root;
      current = parentElementOf(current)
    ) {
      if (requireFocusable) {
        if (hasFocusExcludingAttributes(current)) return null;
      } else if (
        hasFocusExcludingAttributes(current, true) ||
        isAriaTrue(attributeOf(current, 'aria-hidden'))
      ) {
        return null;
      }
      const style = ownerDocumentOf(current)?.defaultView?.getComputedStyle(current);
      if (styleExcludesFocusSubtree(style)) return null;
    }
    if (anchor.hasAttribute('tabindex') && anchor.tabIndex < 0) return null;
    if (requireFocusable) {
      if (typeof anchor.matches === 'function' && anchor.matches(':disabled')) return null;
      const style = anchor.ownerDocument.defaultView?.getComputedStyle(anchor);
      if (!rendersAsFocusTarget(anchor, style?.visibility)) return null;
      const focusable = anchor.hasAttribute('tabindex') ? anchor.tabIndex >= 0 : isNativeAction(anchor);
      return focusable ? anchor : null;
    }
    const isControl =
      isNativeAction(anchor) ||
      (anchor.hasAttribute('tabindex') && anchor.tabIndex >= 0) ||
      anchor.hasAttribute('role');
    return isControl ? anchor : null;
  }

  /** The element that owns the control's role — where the external name belongs. */
  private resolveNameTarget(focusTarget: HTMLElement | null): HTMLElement | null {
    if (this.hostSemanticOwner) return this.host;
    const root = this.ownRoot;
    if (!root) return focusTarget;

    // 1. A composite that contains the focus target owns the name for all of its parts.
    if (focusTarget) {
      const composite = this.compositeOwnerFor(focusTarget, root);
      if (composite) return composite;
    }

    // 2. The node the user's focus lands on, when this control renders it itself.
    if (focusTarget && focusTarget.getRootNode() === root) return focusTarget;

    // 3. Otherwise the outermost node of this control's own tree on the way down to the focus
    //    target — a nested component's host, or a slotted child. Naming that element keeps the
    //    write inside a boundary this control owns, where no other component's render can clear it.
    const owned = focusTarget ? this.outermostOwnedAncestor(focusTarget) : null;
    // While this control is disabled its own surface takes no focus, so the search can land on
    // application content slotted into it (a toolbar button), which never owns the control's role.
    if (owned && owned.parentNode === this.host && this.barred) return this.resolveNameTarget(null);
    if (owned) return owned;

    // 4. Nothing focusable is reachable yet (for example while disabled); prefer a live semantic
    //    validity anchor in this shadow root over an earlier toolbar button or group.
    const anchored = this.resolveAnchoredTarget(false);
    if (anchored) return this.compositeOwnerFor(anchored, root) ?? anchored;

    // 5. Fall back to whatever semantic node this control renders first, then to the focus target.
    const semantic = root.querySelector(SEMANTIC_TARGET_SELECTOR);
    return semantic && isHtmlElement(semantic) ? semantic : focusTarget;
  }

  /** The outermost ancestor of `node` that this control renders itself or hosts as a slotted
   *  child, walking the composed tree up to (but never including) the host. */
  private outermostOwnedAncestor(node: HTMLElement): HTMLElement | null {
    const root = this.ownRoot;
    let owned: HTMLElement | null = null;
    let current: Node | null = node;
    while (current && current !== this.host) {
      const parent = parentNodeOf(current);
      if (isHtmlElement(current)) {
        const parentRoot = getRootNodeOf(current);
        if (parentRoot === root || parent === this.host) owned = current;
      }
      current = parent ?? shadowRootHostOf(current);
    }
    return owned;
  }

  private get ownRoot(): ShadowRoot | null {
    const root = this.host.renderRoot;
    return isShadowRootNode(root) ? root : this.host.shadowRoot;
  }

  private resolveFocusTarget(): HTMLElement | null {
    if (this.hostSemanticOwner) return this.host;
    return this.resolveAnchoredTarget(true) ?? firstFormControlFocusTarget(this.host);
  }

  /** Host-owned semantic controls opt in with a symbol so the protocol cannot accidentally become
   * a reflected/public component member. */
  private get hostSemanticOwner(): ExternalLabelHostSemanticOwner | null {
    const candidate = this.host as Partial<ExternalLabelHostSemanticOwner>;
    return typeof candidate[EXTERNAL_LABEL_HOST_SEMANTICS] === 'function'
      ? (candidate as ExternalLabelHostSemanticOwner)
      : null;
  }

  private hostHasAuthoredName(owner: ExternalLabelHostSemanticOwner): boolean {
    return owner[EXTERNAL_LABEL_HOST_SEMANTICS]({ type: 'has-authored-name' }) === true;
  }

  /** How a label click reaches this control. */
  private resolveActivation(focusTarget: HTMLElement | null): ExternalLabelActivation {
    // Role-inferred activation is deliberately restricted to a target this control renders itself.
    // A group's focus target belongs to a *member* (`<lr-radio-group>` lands on its first radio),
    // and selecting that member because the group's label was clicked would be a destructive
    // answer to a request that native markup only ever answers with focus.
    if (!focusTarget || focusTarget.getRootNode() !== this.ownRoot) return 'focus';
    const role = focusTarget.getAttribute('role');
    return role && ACTIVATING_ROLES.has(role) ? 'activate' : 'focus';
  }

  /** Applies (or withdraws) the external name on the current role owner. */
  private apply(): void {
    if (this.labels.length === 0) {
      if (this.applied) this.release();
      return;
    }
    const hostOwner = this.hostSemanticOwner;
    if (hostOwner && this.hostHasAuthoredName(hostOwner)) {
      this.release();
      return;
    }
    // A whitespace-only host `aria-label` names nothing, so it does not block the label; an empty
    // one is the explicit opt-out and does.
    const authored = hostOwner ? null : hostAriaLabel(this.host);
    if (authored !== null) {
      // Host `aria-label` wins over any computed internal name; the component's own forwarding
      // already puts it on the target, so the bridge must not compete with it. When the target
      // already holds the host's authored label, as written or trimmed the way controls forward it,
      // forget the applied record instead of reverting it.
      const current = this.applied?.target.getAttribute('aria-label');
      if (this.applied && (current === authored || current === normalizeLabel(authored))) {
        this.applied = undefined;
      } else {
        this.release();
      }
      return;
    }
    const name = (this.labelTextCache ??= resolveExternalLabelText(this.labels, this.host));
    if (name === '') {
      this.release();
      return;
    }
    // Steady state: the name is already where it belongs. Returning here is what keeps this off
    // the hot path — `apply()` runs after *every* render, and resolving the target walks the
    // control's whole composed subtree, which a drag-driven control (`<lr-slider>` emits `input`
    // per pointermove) would otherwise pay for on every frame.
    const settled = this.applied;
    if (
      settled &&
      settled.name === name &&
      settled.target.isConnected &&
      settled.target.getAttribute('aria-label') === name
    ) {
      const rawAnchor = resolveValidityAnchor(this.host);
      if (
        !rawAnchor ||
        rawAnchor === settled.target ||
        isComposedDescendant(settled.target, rawAnchor)
      ) {
        return;
      }
    }
    const target = this.resolveNameTarget(this.resolveFocusTarget());
    if (!target) return;
    if (this.applied && this.applied.target !== target) this.release();
    if (!this.applied) {
      this.applied = {
        target,
        name,
        had: target.hasAttribute('aria-label'),
        previous: target.getAttribute('aria-label'),
      };
    } else if (!(target === this.host && hostOwner) && target.getAttribute('aria-label') !== this.applied.name) {
      // The control re-rendered its own name over the bridged one: that is the name to restore.
      this.applied.had = target.hasAttribute('aria-label');
      this.applied.previous = target.getAttribute('aria-label');
    }
    if (target === this.host && hostOwner) {
      hostOwner[EXTERNAL_LABEL_HOST_SEMANTICS]({ type: 'apply', name });
    } else if (target.getAttribute('aria-label') !== name) {
      target.setAttribute('aria-label', name);
    }
    this.applied.name = name;
  }

  /**
   * Puts the target's own name back.
   *
   * Only when the attribute still reads what was applied: a component that re-rendered a *different*
   * name in the meantime (the host gained an `aria-label`) has stated the newer truth, and restoring
   * the stale snapshot over it would be the bridge overruling the control it is helping.
   */
  private release(): void {
    const applied = this.applied;
    this.applied = undefined;
    if (!applied) return;
    const { target, name, had, previous } = applied;
    const hostOwner = target === this.host ? this.hostSemanticOwner : null;
    if (hostOwner) {
      hostOwner[EXTERNAL_LABEL_HOST_SEMANTICS]({
        type: 'release',
        appliedName: name,
        hadPrevious: had,
        previous,
      });
      return;
    }
    if (target.getAttribute('aria-label') !== name) return;
    // `had` and `previous` are read together, so a present attribute recorded its string value.
    if (had) target.setAttribute('aria-label', previous!);
    else target.removeAttribute('aria-label');
  }

  private readonly onLabelClick = (event: Event): void => {
    if (this.activating || this.barred) return;
    // Mutation observers deliver after the current task. Recheck synchronously so a label whose
    // `for` changed immediately before `.click()` cannot activate the control it used to name in
    // the small window before the association observer refreshes its listener set.
    const source = event.currentTarget;
    if (!source || !isLabelElement(source) || !isCurrentlyAssociatedLabel(source, this.host)) {
      this.refresh();
      return;
    }
    const path = event.composedPath();
    // The native rule: a label whose own click originated inside its labeled control does not
    // re-activate it. Without this an implicit `<label><lr-checkbox>…</label>` would toggle twice —
    // once from the user's click and once from the forwarded one — and recurse besides.
    if (path.includes(this.host)) return;
    // Likewise, a click on interactive content inside the label (a link, a nested control, or a
    // focusable/ARIA widget) belongs to that content and must not activate the labelled control.
    for (const target of path) {
      if (target === source) break;
      if (isInteractiveLabelDescendant(target)) return;
    }

    // Label activation is a default action: a listener anywhere later in this click's propagation
    // may cancel it. A microtask observes the event's final `defaultPrevented` state instead of
    // activating eagerly from whichever label listener happened to be registered first.
    queueMicrotask(() => {
      if (event.defaultPrevented || !this.host.isConnected || this.barred) return;
      if (!isCurrentlyAssociatedLabel(source, this.host)) {
        this.refresh();
        return;
      }
      const focusTarget = this.resolveFocusTarget();
      const activation = this.resolveActivation(focusTarget);

      this.activating = true;
      try {
        this.host.focus();
        if (!isComposedDescendant(this.host, deepActiveElementIn(this.host.ownerDocument))) {
          focusTarget?.focus();
        }
        if (activation === 'activate') focusTarget?.click();
      } finally {
        this.activating = false;
      }
    });
  };
}

let supportInstalled = false;

/**
 * Installs the two form-control hooks used by `LyraElement`.
 *
 * Callers deliberately use this value import instead of relying on a bare module import: package
 * tree-shaking metadata is then free to classify this module as otherwise side-effect-free without
 * erasing the form-label contract from a production component bundle.
 *
 * @internal
 */
export function installFormControlLabelSupport(): void {
  if (supportInstalled) return;
  supportInstalled = true;
  registerFormControlLabelSupport(
    captureFormInternals,
    (host: LyraElement<any>) => new ExternalLabelController(host),
  );
}
