import { hostAriaLabel } from '../../../internal/a11y.js';
import { getRootNodeOf, localNameOf, nodeTypeOf, shadowRootOf } from '../../../internal/safe-dom-read.js';
import {
  isAccessibilitySubtreeExcluded,
  isAccessibilityVisibilityHidden,
} from '../../../internal/accessibility-exposure.js';
import {
  accessibleTextRecordsMatter,
  bindAccessibleTextObserver,
  composedAccessibilityTextResult,
  labelReferenceRecordsMatter,
  type AccessibilityElementState,
} from '../../../internal/accessibility-visibility.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import { imageMapImageFor } from '../../../internal/dom-guards.js';
import { isActionableElement } from '../../../internal/focus-navigation.js';
import { subscribeInheritedAttributes } from '../../../internal/inherited-attribute-hub.js';

/** `attachShadow()` itself is not observable. A short grace window catches custom elements that
 * attach an open root during upgrade/initialization without polling forever when a legitimate
 * custom element intentionally remains in the light DOM. */
const MAX_SHADOW_CONTENT_SCAN_FRAMES = 4;

const BLANK_TEXT = /^[ \t\n\f\r]*$/;

/** Template whitespace between slotted elements: a text node holding only ASCII whitespace. */
function isBlankText(node: Node): boolean {
  return nodeTypeOf(node) === Node.TEXT_NODE && BLANK_TEXT.test((node as Text).data);
}

/** Serializes `host`'s inline styles excluding `--lr-overlay-stack-index`, which the shared
 *  overlay stack writes on open/close purely for z-index layering and which never affects content
 *  visibility or accessible text. */
function hostStyleExcludingStackIndex(host: HTMLElement): string {
  const { style } = host;
  if (!style.length) return '';
  const parts: string[] = [];
  for (let index = 0; index < style.length; index += 1) {
    const name = style[index]!;
    if (name === '--lr-overlay-stack-index') continue;
    parts.push(`${name}:${style.getPropertyValue(name)}!${style.getPropertyPriority(name)}`);
  }
  return parts.join(';');
}

export interface TooltipContentSnapshot {
  actionable: boolean;
  /** The slot has assigned nodes other than whitespace-only text. */
  assigned: boolean;
  /** The slot has assigned nodes, all of them whitespace-only text. */
  blank: boolean;
  awaitingShadowRoot: boolean;
  labelReferenceRoots: Set<Document | ShadowRoot>;
  labelReferenceIds: Set<string>;
  referencedElements: Set<Element>;
  text: string;
  externalRoots: Set<Node>;
  shadowRoots: Set<ShadowRoot>;
  forwardingSlots: Set<HTMLSlotElement>;
  composedAncestors: Set<Element>;
}

export interface TooltipContentHooks {
  readonly open: () => boolean;
  readonly labelMode: () => 'description' | 'label' | 'none';
  readonly content: () => string;
  readonly focusDescribesTrigger: () => boolean;
  readonly placementPending: () => boolean;
  readonly activeContentSlot: () => HTMLSlotElement | null;
  readonly descriptionId: string;
  readonly renderRoot: () => HTMLElement | DocumentFragment | null | undefined;
  readonly syncNamedTriggerMode: (schedule?: boolean) => void;
  readonly inspectContent: () => TooltipContentSnapshot;
  readonly requestUpdateInteractiveContent: (fromShadowContentScan?: boolean) => void;
  readonly onSnapshot: (actionable: boolean, blank: boolean) => void;
}

/**
 * Owns `<lr-tooltip>`'s content classification (plain tooltip vs actionable dialog), live
 * MutationObserver / forwarding-slot / `aria-labelledby` identity observation, bounded late-shadow
 * scan, and hidden light-DOM description proxy.
 */
export class TooltipContentController {
  private descriptionProxy?: HTMLSpanElement;
  private contentObserver?: MutationObserver;
  private contentSnapshot?: TooltipContentSnapshot;
  /** A definition that arrives late can bring a shadow root without any DOM mutation. */
  private readonly upgrades = new CustomElementUpgradeObserver(() => {
    if (this.host.isConnected && this.contentNeeded) this.hooks.requestUpdateInteractiveContent();
  });
  private stopLabelReferenceIdentityObservation?: () => void;
  private readonly contentSlotListeners = new Set<HTMLSlotElement>();
  private _shadowContentScanFrame?: number;
  private shadowContentScanView?: Window;
  private shadowContentScanAttempts = 0;
  private observedHostOpen = false;
  private observedHostStyle = '';

  constructor(
    private readonly host: HTMLElement,
    private readonly hooks: TooltipContentHooks,
  ) {}

  get proxy(): HTMLSpanElement | undefined {
    return this.descriptionProxy;
  }

  get activeShadowContentScanFrame(): number | undefined {
    return this._shadowContentScanFrame;
  }

  /** True while something reads the content-derived name, description or role: the open popup, a
   *  focused trigger, or `label` mode, where the content is the trigger's accessible name. */
  get contentNeeded(): boolean {
    const mode = this.hooks.labelMode();
    return (
      this.hooks.open() ||
      mode === 'label' ||
      (this.hooks.focusDescribesTrigger() && mode === 'description')
    );
  }

  connect(): void {
    this.ensureDescriptionProxy();
    this.contentObserver?.disconnect();
    const MutationObserverCtor = this.host.ownerDocument.defaultView?.MutationObserver;
    this.contentObserver = MutationObserverCtor
      ? new MutationObserverCtor((records, observer) => {
          // A closed description-mode tooltip is not read by anything yet: it only tracks whether
          // it has a named trigger, and inspects its content when it opens or its trigger takes focus.
          if (!this.contentNeeded) {
            this.hooks.syncNamedTriggerMode();
            return;
          }
          const effective = this.filterEffectiveRecords(records);
          if (effective.length === 0 || !accessibleTextRecordsMatter(observer, effective)) return;
          this.hooks.syncNamedTriggerMode();
          this.hooks.requestUpdateInteractiveContent();
        })
      : undefined;
    // The light-DOM description proxy is consumed while the tooltip is open, while its trigger has
    // focus, and always in `label` mode (it is then the trigger's accessible name). Only those
    // states inspect the content and keep content observers alive; a closed description-mode
    // tooltip watches its direct structure until its trigger takes focus or it opens.
    this.refreshContent();
  }

  disconnect(): void {
    this.upgrades.disconnect();
    this.contentObserver?.disconnect();
    this.contentObserver = undefined;
    this.stopLabelReferenceIdentityObservation?.();
    this.stopLabelReferenceIdentityObservation = undefined;
    this.clearContentSlotListeners();
    this.cancelShadowContentScan();
  }

  adopt(): void {
    this.upgrades.disconnect();
    this.cancelShadowContentScan();
    this.contentObserver?.disconnect();
    this.contentObserver = undefined;
    this.stopLabelReferenceIdentityObservation?.();
    this.stopLabelReferenceIdentityObservation = undefined;
    this.clearContentSlotListeners();
  }

  onContentSlotChange = (event: Event): void => {
    if ((event.target as Element | null)?.localName !== 'slot') return;
    this.refreshContent();
  };

  /** Inspects the content when something reads it. Otherwise only records whether any is assigned:
   *  the inspection reads computed styles, which a page full of closed tooltips would pay on mount. */
  private refreshContent(): void {
    if (this.contentNeeded) {
      this.hooks.requestUpdateInteractiveContent();
      return;
    }
    const snapshot = this.assignmentSnapshot(this.hooks.activeContentSlot());
    this.contentSnapshot = snapshot;
    this.hooks.onSnapshot(false, snapshot.blank);
    this.syncContentSlotListeners(snapshot.forwardingSlots);
    this.observeStructureOnly();
    this.updateDescriptionProxy();
  }

  /** The cheap closed-state observation: direct structure only, no content inspection. */
  observeStructureOnly(): void {
    this.upgrades.disconnect();
    this.stopLabelReferenceIdentityObservation?.();
    this.stopLabelReferenceIdentityObservation = undefined;
    this.cancelShadowContentScan();
    const observer = this.contentObserver;
    if (!observer) return;
    observer.disconnect();
    observer.observe(this.host, {
      childList: true,
      attributes: true,
      attributeFilter: ['slot'],
      subtree: true,
    });
  }

  resyncObservation(): void {
    if (this.contentSnapshot) this.bindContentObservation(this.contentSnapshot);
  }

  updateInteractiveContent(fromShadowContentScan = false): void {
    if (!fromShadowContentScan) this.shadowContentScanAttempts = 0;
    const snapshot = this.hooks.inspectContent();
    this.contentSnapshot = snapshot;
    this.hooks.onSnapshot(snapshot.actionable, snapshot.blank);
    this.syncContentSlotListeners(snapshot.forwardingSlots);
    // Update the light-DOM description proxy before binding the content observer so writing our
    // own proxy text never triggers a self-inflicted content mutation callback on first open.
    this.updateDescriptionProxy();
    this.bindContentObservation(snapshot);
    this.scheduleShadowContentScan(snapshot.awaitingShadowRoot);
  }

  cancelShadowContentScan(resetAttempts = true): void {
    if (this._shadowContentScanFrame !== undefined) {
      this.shadowContentScanView?.cancelAnimationFrame(this._shadowContentScanFrame);
    }
    this._shadowContentScanFrame = undefined;
    this.shadowContentScanView = undefined;
    if (resetAttempts) this.shadowContentScanAttempts = 0;
  }

  updateDescriptionProxy(): void {
    if (!this.descriptionProxy) return;
    if (this.descriptionProxy.parentNode !== this.host) this.host.append(this.descriptionProxy);
    const explicitLabel = hostAriaLabel(this.host);
    const visibleContent = this.contentSnapshot?.text ?? '';
    const hasAssignment = this.contentSnapshot?.assigned ?? false;
    const description =
      explicitLabel !== null
        ? explicitLabel.trim()
        : (visibleContent || (hasAssignment ? '' : this.hooks.content() ?? '')).trim();
    if (this.descriptionProxy.textContent !== description) {
      this.descriptionProxy.textContent = description;
    }
  }

  private ensureDescriptionProxy(): void {
    if (!this.descriptionProxy) {
      this.descriptionProxy = this.host.ownerDocument.createElement('span');
      this.descriptionProxy.id = this.hooks.descriptionId;
      this.descriptionProxy.slot = '__lr-tooltip-description';
      this.descriptionProxy.hidden = true;
      this.descriptionProxy.dataset['lyraTooltipDescription'] = '';
    }
    this.updateDescriptionProxy();
  }

  private clearContentSlotListeners(): void {
    for (const slot of this.contentSlotListeners) {
      slot.removeEventListener('slotchange', this.onContentSlotChange);
    }
    this.contentSlotListeners.clear();
  }

  private syncContentSlotListeners(slots: ReadonlySet<HTMLSlotElement>): void {
    const activeSlot = this.hooks.activeContentSlot();
    for (const slot of this.contentSlotListeners) {
      if (slots.has(slot) && slot !== activeSlot) continue;
      slot.removeEventListener('slotchange', this.onContentSlotChange);
      this.contentSlotListeners.delete(slot);
    }
    for (const slot of slots) {
      if (slot === activeSlot || this.contentSlotListeners.has(slot)) continue;
      slot.addEventListener('slotchange', this.onContentSlotChange);
      this.contentSlotListeners.add(slot);
    }
  }

  private assignmentSnapshot(activeSlot: HTMLSlotElement | null): TooltipContentSnapshot {
    const assignedNodes = activeSlot?.assignedNodes() ?? [];
    const assigned = assignedNodes.some((node) => !isBlankText(node));
    return {
      actionable: false,
      assigned,
      blank: assignedNodes.length > 0 && !assigned,
      awaitingShadowRoot: false,
      labelReferenceRoots: new Set<Document | ShadowRoot>(),
      labelReferenceIds: new Set<string>(),
      referencedElements: new Set<Element>(),
      text: '',
      externalRoots: new Set<Node>(),
      shadowRoots: new Set<ShadowRoot>(),
      forwardingSlots: new Set<HTMLSlotElement>(),
      composedAncestors: new Set<Element>(),
    };
  }

  inspectContent(): TooltipContentSnapshot {
    const activeSlot = this.hooks.activeContentSlot();
    const snapshot = this.assignmentSnapshot(activeSlot);
    if (!activeSlot || !snapshot.assigned) return snapshot;
    const renderRoot = this.hooks.renderRoot() ?? this.host.shadowRoot;

    // The popup hides itself with `visibility: hidden` (and `hidden` when settled closed).
    // Temporarily bypass those internal hiding hooks so consumer-authored visibility rules still
    // participate in each `getComputedStyle()` call below.
    const popup = activeSlot.closest<HTMLElement>('[part~="popup"]')!;
    const bypassClosedVisibility = popup.hasAttribute('data-hidden') || this.hooks.placementPending();
    const previousVisibility = popup.style.getPropertyValue('visibility');
    const previousVisibilityPriority = popup.style.getPropertyPriority('visibility');
    const previousHidden = popup.hidden;
    const openingSameTurn =
      this.hooks.open() && popup.hasAttribute('data-placing') && !previousVisibility;
    if (bypassClosedVisibility) {
      if (!openingSameTurn) {
        // `popup` is a direct child of the tooltip's shadow root, so `visibility: inherit` resolves
        // to the host's own computed visibility without forcing a separate `getComputedStyle(host)`.
        popup.style.setProperty('visibility', 'inherit');
      }
      popup.hidden = false;
    }
    try {
      const visitedContentElements = new Set<Element>();
      const elementStates = new Map<Element, Readonly<AccessibilityElementState>>();
      const accessibilityText = composedAccessibilityTextResult(activeSlot, {
        shouldPruneNode: (node) => {
          if (getRootNodeOf(node) !== renderRoot && !this.host.contains(node)) {
            snapshot.externalRoots.add(node);
          }
          if (nodeTypeOf(node) !== 1) return false;
          const element = node as Element;
          const shadow = shadowRootOf(element);
          visitedContentElements.add(element);
          if (element.localName === 'slot') snapshot.forwardingSlots.add(element as HTMLSlotElement);
          if (shadow) snapshot.shadowRoots.add(shadow);
          else if (localNameOf(element).includes('-')) {
            snapshot.awaitingShadowRoot = true;
            this.upgrades.observeElement(element);
          }
          return false;
        },
        onElementState: (element, state) => elementStates.set(element, state),
      });
      for (const element of elementStates.keys()) {
        if (!visitedContentElements.has(element) && element !== this.host) {
          snapshot.composedAncestors.add(element);
        }
      }
      for (const element of visitedContentElements) {
        const imageMapElement = element.localName === 'map' || element.localName === 'area';
        if (imageMapElement) {
          const image = imageMapImageFor(element);
          if (image) {
            snapshot.externalRoots.add(image);
            if (
              element.localName === 'map' &&
              accessibilityText.truncated &&
              !isAccessibilitySubtreeExcluded(element)
            ) {
              for (const area of element.querySelectorAll('area')) {
                visitedContentElements.add(area);
              }
            }
          }
        }
        if (!isActionableElement(element)) continue;
        const state = imageMapElement ? undefined : elementStates.get(element);
        const excluded = state?.subtreeExcluded ?? isAccessibilitySubtreeExcluded(element);
        if (excluded) continue;
        const visibilityHidden = state?.visibilityHidden ?? isAccessibilityVisibilityHidden(element);
        if (!visibilityHidden) snapshot.actionable = true;
      }
      snapshot.text = accessibilityText.text.replace(/\s+/g, ' ').trim();
      for (const root of accessibilityText.labelReferenceRoots) {
        snapshot.labelReferenceRoots.add(root);
      }
      for (const id of accessibilityText.labelReferenceIds) snapshot.labelReferenceIds.add(id);
      for (const reference of accessibilityText.referencedElements) {
        snapshot.referencedElements.add(reference);
        snapshot.externalRoots.add(reference);
      }
    } finally {
      if (bypassClosedVisibility) {
        if (!openingSameTurn) {
          if (previousVisibility) {
            popup.style.setProperty('visibility', previousVisibility, previousVisibilityPriority);
          } else {
            popup.style.removeProperty('visibility');
          }
        }
        if (!this.hooks.open()) popup.hidden = previousHidden;
      }
    }
    return snapshot;
  }

  private observeContentNode(observer: MutationObserver, node: Node): void {
    const type = nodeTypeOf(node);
    if (type === 3) {
      observer.observe(node, { characterData: true });
      return;
    }
    if (type !== 1 && type !== 11) return;
    observer.observe(node, {
      attributes: true,
      attributeFilter: [
        'aria-hidden',
        'aria-label',
        'aria-labelledby',
        'alt',
        'class',
        'contenteditable',
        'hidden',
        'href',
        'inert',
        'name',
        'open',
        'role',
        'slot',
        'style',
        'tabindex',
        'usemap',
      ],
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  /** Ignores mutations on the internal description proxy, no-op `[open]` reflections on the host
   *  itself (Lit calls `setAttribute` again after `willUpdate()` already reflected `[open]` before
   *  content inspection), and host `style` writes that only changed `--lr-overlay-stack-index`. */
  private filterEffectiveRecords(records: readonly MutationRecord[]): MutationRecord[] {
    const currentOpen = this.host.hasAttribute('open');
    const proxy = this.descriptionProxy;
    let currentHostStyle: string | undefined;
    return records.filter((record) => {
      if (proxy && (record.target === proxy || record.target.parentNode === proxy)) return false;
      if (record.type !== 'attributes' || record.target !== this.host) return true;
      if (record.attributeName === 'open' && currentOpen === this.observedHostOpen) return false;
      if (record.attributeName === 'style') {
        currentHostStyle ??= hostStyleExcludingStackIndex(this.host);
        if (currentHostStyle === this.observedHostStyle) return false;
      }
      return true;
    });
  }

  private bindContentObservation(snapshot: TooltipContentSnapshot): void {
    if (!this.contentNeeded) {
      this.observeStructureOnly();
      return;
    }
    this.observedHostOpen = this.host.hasAttribute('open');
    this.observedHostStyle = hostStyleExcludingStackIndex(this.host);
    this.stopLabelReferenceIdentityObservation?.();
    this.stopLabelReferenceIdentityObservation = undefined;
    if (this.host.isConnected && snapshot.labelReferenceRoots.size > 0) {
      const Observer = this.host.ownerDocument.defaultView?.MutationObserver;
      const cleanups = [...snapshot.labelReferenceRoots].map((root) =>
        subscribeInheritedAttributes(root, Observer, {
          attributes: ['id'],
          childList: true,
          changed: (records) => {
            if (
              labelReferenceRecordsMatter(
                records,
                snapshot.labelReferenceIds,
                snapshot.referencedElements,
                snapshot.labelReferenceRoots,
              )
            ) {
              this.hooks.requestUpdateInteractiveContent();
            }
          },
        }),
      );
      this.stopLabelReferenceIdentityObservation = () => {
        for (const cleanup of cleanups) cleanup?.();
      };
    }
    if (!this.contentObserver) return;
    const pendingRecords = this.filterEffectiveRecords(this.contentObserver.takeRecords());
    const pendingMatter =
      pendingRecords.length > 0 && accessibleTextRecordsMatter(this.contentObserver, pendingRecords);
    const observer = this.contentObserver;
    if (!snapshot.assigned && !snapshot.blank) {
      observer.disconnect();
      observer.observe(this.host, {
        childList: true,
        attributes: true,
        attributeFilter: ['slot'],
        subtree: true,
      });
      return;
    }
    const assignedContent = new Set(this.hooks.activeContentSlot()?.assignedNodes() ?? []);
    bindAccessibleTextObserver(
      observer,
      this.host,
      [],
      undefined,
      undefined,
      undefined,
      (child) => !assignedContent.has(child),
    );
    if (pendingMatter) {
      queueMicrotask(() => {
        if (this.host.isConnected && this.contentObserver === observer) {
          this.hooks.requestUpdateInteractiveContent();
        }
      });
    }
    this.observeContentNode(observer, this.host);
    for (const root of snapshot.externalRoots) this.observeContentNode(observer, root);
    for (const root of snapshot.shadowRoots) this.observeContentNode(observer, root);
  }

  private scheduleShadowContentScan(awaitingShadowRoot: boolean): void {
    this.cancelShadowContentScan(false);
    if (
      !awaitingShadowRoot ||
      !this.hooks.open() ||
      !this.host.isConnected ||
      this.shadowContentScanAttempts >= MAX_SHADOW_CONTENT_SCAN_FRAMES
    ) {
      return;
    }
    const view = this.host.ownerDocument.defaultView;
    if (!view) return;
    this.shadowContentScanView = view;
    this._shadowContentScanFrame = view.requestAnimationFrame(() => {
      this._shadowContentScanFrame = undefined;
      this.shadowContentScanView = undefined;
      this.shadowContentScanAttempts += 1;
      this.hooks.requestUpdateInteractiveContent(true);
    });
  }
}
