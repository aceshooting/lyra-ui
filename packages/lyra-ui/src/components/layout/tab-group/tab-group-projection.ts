import { resolveIdReferencesIn } from '../../../internal/aria-reflection.js';
import { asciiWhitespaceTokens } from '../../../internal/ascii-whitespace.js';
import {
  composedAccessibilityTextResult,
  continuesTextRun,
  isHostLayoutRendered,
  labelReferenceRecordsMatter,
} from '../../../internal/accessibility-visibility.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import {
  subscribeInheritedAttributes,
  type InheritedAttributeRelease,
} from '../../../internal/inherited-attribute-hub.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { tag } from '../../../internal/prefix.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { attributeOf, localNameOf, nodeTypeOf, parentElementOf, textDataOf } from '../../../internal/safe-dom-read.js';
import type { LyraTab } from './tab.class.js';

/** Fallback panel-name stem for a labeled `<lr-tab>` with no `panel` attribute. Allocation is keyed
 *  by position, stable across re-syncs, and checked against every authored tab/panel name. */
const SYNTHETIC_PANEL_PREFIX = 'lr-tab-';

/** One canonical tab descriptor derived from a direct `<lr-tab>` child. */
export interface TabDef {
  slotName: string;
  /** The `slot` this tab's panel is projected into. An unpaired panel's name alone can change it. */
  panelSlot: string;
  panel: string;
  /** Never empty: the visible label, else the slot name (an authored panel or a synthetic key). */
  label: string;
  href: string | null;
  disabled: boolean;
  hidden: boolean;
  /** The source child's own `inert` state — see `isInertChild()`. */
  inert: boolean;
  /** An upgraded descriptor's `closable` state, which adds the Delete shortcut and close action. */
  closable: boolean;
  /** Canonical upstream descriptor whose rich content is projected into the real tab button. */
  element: LyraTab;
}

interface ProjectedSourceSnapshot {
  inert: string | null;
  appliedInert: string | null;
  /** True only while the current `inert` attribute was added by this group. */
  libraryOwnsInert: boolean;
}

interface ProjectedSlotSnapshot {
  /** Latest author-owned slot value, restored when this group releases the descriptor/panel. */
  slot: string | null;
  /** Last value observed or assigned by this group, used to distinguish a later author write. */
  appliedSlot: string | null;
  libraryOwnsSlot: boolean;
}

/**
 * `inert` sits alongside `disabled` in every navigability predicate here, matching `<lr-menu>`'s
 * own item predicate: an inert element *refuses* focus, so a roving `tabindex` that steps onto one
 * leaves `focus()` a silent no-op and strands the user's arrow key with focus back on `<body>`.
 * The tab button this group renders for an inert source child is itself marked `inert`, so the two
 * states cannot disagree — which is exactly why the button must never be an arrow-key target.
 *
 * Deliberately the child's **own** inert state, never an ancestor's: a tab group sitting in a
 * subtree an open modal has inerted is inert *as a whole*, and treating every tab as non-navigable
 * there would reset `active` to `''` and blank every panel for as long as the dialog is open.
 */
export function isInertChild(child: Element): boolean {
  return isHtmlElement(child) && child.inert;
}

/** A property write takes effect before reflection. Unregistered descriptors only have attributes. */
export function isDisabledTab(child: Element & { disabled?: unknown }): boolean {
  return typeof child.disabled === 'boolean' ? child.disabled : child.hasAttribute('disabled');
}

/** Matches the default character ceiling of `composedAccessibilityTextResult()`. */
const PLAIN_TAB_LABEL_MAX_CHARACTERS = 4_096;

/** Fast-paths pure text-node tab labels without `getComputedStyle()` or `checkVisibility()`.
 *  Returns `undefined` whenever element nodes, non-hidden style/class rules, or long text
 *  require the full composed accessibility-text walk. */
function plainTabLabelText(tab: LyraTab, labelNodes: readonly Node[]): string | undefined {
  if (
    tab.hasAttribute('inert') ||
    attributeOf(tab, 'aria-hidden')?.trim().toLowerCase() === 'true'
  ) {
    return '';
  }
  if (!tab.hasAttribute('hidden') && (tab.hasAttribute('style') || tab.hasAttribute('class'))) {
    return undefined;
  }
  let text = '';
  let previous: Node | undefined;
  for (const node of labelNodes) {
    const type = nodeTypeOf(node);
    if (type !== 3 && type !== 8) return undefined;
    if (previous && !continuesTextRun(previous, node)) text += ' ';
    if (type === 3) text += textDataOf(node);
    if (text.length > PLAIN_TAB_LABEL_MAX_CHARACTERS) return undefined;
    previous = node;
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** The subtree-pruning portion of accessible visibility, excluding `inert` so a group-owned
 * source fence can be handled without overlooking author-owned hidden/ARIA/CSS state. */
function isTabLabelSubtreeExcludedWithoutInert(element: Element): boolean {
  if (
    element.hasAttribute('hidden') ||
    attributeOf(element, 'aria-hidden')?.trim().toLowerCase() === 'true'
  ) {
    return true;
  }
  const rendered = element.ownerDocument.defaultView?.getComputedStyle(element);
  return rendered?.display === 'none' || rendered?.contentVisibility === 'hidden';
}

export interface TabGroupProjectionHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly isUpdatePending: boolean;
  active: string;
}

/** The attributes of a tab, its label content or a panel that the strip depends on. */
const PROJECTION_ATTRIBUTES = [
  'alt',
  'aria-hidden',
  'aria-label',
  'aria-labelledby',
  'class',
  'closable',
  'disabled',
  'hidden',
  'href',
  'inert',
  'id',
  'label',
  'name',
  'open',
  'panel',
  'slot',
  'style',
];

export interface TabGroupProjectionDeps {
  readonly tabs: () => TabDef[];
  readonly setTabs: (next: TabDef[]) => void;
  readonly stagingSlotName: () => string;
  readonly setStagingSlotName: (name: string) => void;
  readonly drawerMode: () => boolean;
  readonly overflow: () => string;
  readonly idsBySlot: () => Map<string, { tab: string; panel: string }>;
  readonly onMeasureDrawerMode: () => void;
  readonly onSyncTabs: () => void;
  readonly renderSlotPresence: (presence: boolean) => boolean;
  readonly drawerRegistration: () => Promise<boolean> | undefined;
}

/**
 * Owns `<lr-tab>` / `<lr-tab-panel>` light-DOM scanning, accessible label resolution, label-id
 * observation, reversible slot & `inert` projection ownership, and projection settlement for
 * `<lr-tab-group>`.
 */
export class TabGroupProjectionController {
  private readonly host: TabGroupProjectionHost;
  private readonly deps: TabGroupProjectionDeps;
  private readonly mutationObserver: OwnedMutationObserver;
  private projectionGeneration = 0;
  private readonly projectionTimer: OwnedTimeout;
  private _projectionPending = false;
  private projectionSettlement?: Promise<void>;
  private resolveProjectionSettlement?: () => void;
  private pendingDescriptorUpdates = new WeakSet<LyraTab>();
  /** Final rendered rejection stays settled until consumer content or visibility changes. */
  private readonly excludedUnnamedDescriptors = new Set<Element>();
  private readonly descriptorUpgrades: CustomElementUpgradeObserver;
  readonly restoredSourceInertWrites = new Map<Element, string | null>();
  readonly restoredSlotWrites = new Map<Element, string | null>();
  private readonly projectedSourceSnapshots = new Map<Element, ProjectedSourceSnapshot>();
  private readonly projectedSlotSnapshots = new Map<Element, ProjectedSlotSnapshot>();
  private readonly projectedSourceObserver: OwnedMutationObserver;
  /** The sources `projectedSourceObserver` currently watches, so an unchanged set is not re-armed. */
  private observedProjectedSources: ReadonlySet<Element> = new Set();
  private readonly labelIds = new Set<string>();
  private readonly labelTargets = new Set<Element>();
  /** The open shadow roots that the labels take text from. */
  private readonly labelRoots = new Set<ShadowRoot>();
  private readonly labelObservations = new Map<Node, InheritedAttributeRelease>();
  /** Every authored tab `panel` and panel `name`, read with the last child model. */
  private authoredNames: ReadonlySet<string> = new Set();

  constructor(host: TabGroupProjectionHost, deps: TabGroupProjectionDeps) {
    this.host = host;
    this.deps = deps;
    this.projectionTimer = new OwnedTimeout(host);
    this.descriptorUpgrades = new CustomElementUpgradeObserver(() => {
      this.excludedUnnamedDescriptors.clear();
      this.queueProjectionReconciliation();
    });
    this.projectedSourceObserver = new OwnedMutationObserver(host, () => this.deps.onSyncTabs());
    this.mutationObserver = new OwnedMutationObserver(host, (records) => {
      if (records.some((record) => record.type === 'childList' && record.target === this.host)) {
        this.observeHost();
      }
      if (
        this.deps.overflow() === 'drawer' &&
        records.some(
          (record) =>
            record.target === this.host &&
            (record.attributeName === 'style' || record.attributeName === 'class'),
        )
      ) {
        this.deps.onMeasureDrawerMode();
      }
      const isDirectChild = (node: Node) => node.parentNode === this.host;
      const isElementTabContent = (node: Node): boolean => {
        let current: Element | null =
          nodeTypeOf(node) === 1 ? (node as Element) : parentElementOf(node);
        while (current && current !== this.host) {
          const parent: Element | null = parentElementOf(current);
          if (localNameOf(current) === tag('tab') && parent === this.host) return true;
          current = parent;
        }
        return false;
      };
      const relevant = records.some((record) => {
        if (record.type === 'childList') {
          return record.target === this.host || isElementTabContent(record.target);
        }
        if (record.type === 'characterData') return isElementTabContent(record.target);
        if (
          record.attributeName === 'inert' &&
          this.projectedSourceSnapshots.has(record.target as Element)
        ) {
          return false;
        }
        if (
          record.attributeName === 'inert' &&
          this.restoredSourceInertWrites.has(record.target as Element) &&
          attributeOf(record.target, 'inert') ===
            this.restoredSourceInertWrites.get(record.target as Element)
        ) {
          return false;
        }
        if (record.attributeName === 'slot') {
          if (
            this.restoredSlotWrites.has(record.target as Element) &&
            attributeOf(record.target, 'slot') ===
              this.restoredSlotWrites.get(record.target as Element)
          ) {
            return false;
          }
          const snapshot = this.projectedSlotSnapshots.get(record.target as Element);
          if (snapshot && attributeOf(record.target, 'slot') === snapshot.appliedSlot) {
            return false;
          }
        }
        return isDirectChild(record.target) || isElementTabContent(record.target);
      });
      this.restoredSourceInertWrites.clear();
      this.restoredSlotWrites.clear();
      if (relevant) {
        this.excludedUnnamedDescriptors.clear();
        this.deps.onSyncTabs();
      }
    });
  }

  get projectionPending(): boolean {
    return this._projectionPending;
  }

  /** Follows the tabs in depth, for their labels and badges, but a panel only by its own attributes:
   *  the content of a panel changes often and never changes the strip. */
  observeHost(): void {
    this.mutationObserver.clear();
    this.mutationObserver.observe(this.host, { childList: true, attributeFilter: PROJECTION_ATTRIBUTES });
    for (const child of Array.from(this.host.children)) {
      const deep = localNameOf(child) === tag('tab');
      this.mutationObserver.observe(child, {
        childList: deep,
        subtree: deep,
        characterData: deep,
        attributes: true,
        attributeFilter: PROJECTION_ATTRIBUTES,
      });
    }
  }

  onDisconnected(): void {
    this.releaseLabelRoots();
    this.labelTargets.clear();
    this.resetProjectionReconciliation();
    this.mutationObserver.clear();
    this.releaseProjectedSourceObserver();
    this.restoreProjectedSources();
    this.restoreProjectedSlots();
  }

  onAdopted(): void {
    this.releaseLabelRoots();
    this.labelTargets.clear();
    this.mutationObserver.clear();
    this.releaseProjectedSourceObserver();
    this.resetProjectionReconciliation();
  }

  /** @internal Browser completion includes the actual descriptor assignment and final rendered names. */
  async getUpdateComplete(superComplete: () => Promise<boolean>): Promise<boolean> {
    const generation = this.projectionGeneration;
    const ownerDocument = this.host.ownerDocument;
    let complete = await superComplete();
    // The base hydration seed observes this first promise before it can start browser projection.
    if (this.deps.renderSlotPresence(false) || !ownerDocument.defaultView) return complete;
    const current = (): boolean =>
      this.host.isConnected &&
      generation === this.projectionGeneration &&
      this.host.ownerDocument === ownerDocument;
    while (current()) {
      const settlement = this.projectionSettlement;
      if (settlement) {
        await settlement;
        if (!current()) return complete;
        complete = await superComplete();
      } else if (this.host.isUpdatePending) {
        complete = await superComplete();
      } else {
        await this.deps.drawerRegistration();
        return complete;
      }
    }
    return complete;
  }

  /** One assignment batch can signal many slots; settle it once after all signals land. */
  readonly queueProjectionReconciliation = (): void => {
    if (
      !this.host.isConnected ||
      this.projectionTimer.pending ||
      !this.host.ownerDocument.defaultView
    ) {
      return;
    }
    const generation = this.projectionGeneration;
    this.beginProjectionSettlement();
    this.projectionTimer.schedule(0, () => {
      if (generation === this.projectionGeneration) {
        this.deps.onSyncTabs();
      }
    });
  };

  /** Rebuilds the canonical `<lr-tab>`/`<lr-tab-panel>` model. First panel name wins so every
   * selection, focus, key, slot, and event identity remains unambiguous. */
  syncTabs(): void {
    const children = Array.from(this.host.children);
    this.adoptProjectedSourceInertStates();
    this.adoptProjectedSlotStates();
    const projectedSlots = new Set<Element>();
    const wasPending = this._projectionPending;
    this.labelIds.clear();
    this.labelTargets.clear();
    this.labelRoots.clear();
    const next = this.readElementModel(children, projectedSlots);
    this.observeLabelReferences();
    this.syncProjectedSlots(projectedSlots);
    this.syncProjectedSources(next.filter((tab) => tab.element.parentNode === this.host));
    const liveSlots = new Set(next.map((tab) => tab.slotName));
    const idsBySlot = this.deps.idsBySlot();
    for (const slotName of idsBySlot.keys()) {
      if (!liveSlots.has(slotName)) idsBySlot.delete(slotName);
    }
    const currentTabs = this.deps.tabs();
    if (
      next.length !== currentTabs.length ||
      (wasPending && !this._projectionPending) ||
      next.some((tab, index) => {
        const previous = currentTabs[index]!;
        return (
          tab.element !== previous.element ||
          tab.slotName !== previous.slotName ||
          tab.panelSlot !== previous.panelSlot ||
          tab.panel !== previous.panel ||
          tab.href !== previous.href ||
          tab.label !== previous.label ||
          tab.disabled !== previous.disabled ||
          tab.inert !== previous.inert ||
          tab.hidden !== previous.hidden ||
          tab.closable !== previous.closable
        );
      })
    ) {
      this.deps.setTabs(next);
    }
    if (this._projectionPending || this.projectionTimer.pending) {
      this.beginProjectionSettlement();
    } else {
      this.settleProjection();
    }
  }

  /** Mirrors selection onto public `active` hints for SSR-compatible tab/panel children. */
  syncElementActiveState(): void {
    const definitions = new Map<Element, TabDef>();
    for (const tab of this.deps.tabs()) {
      if (!definitions.has(tab.element)) definitions.set(tab.element, tab);
    }
    for (const child of Array.from(this.host.children)) {
      if (child.localName === tag('tab')) {
        const definition = definitions.get(child);
        child.toggleAttribute('active', definition?.slotName === this.host.active);
      } else if (child.localName === tag('tab-panel')) {
        child.toggleAttribute('active', child.getAttribute('name') === this.host.active);
      }
    }
  }

  /** Derives the `slot` an `<lr-tab>` is projected into -- its own button. */
  tabSlotName(slotName: string): string {
    return `${slotName}-tab`;
  }

  /** Keeps a panel's public name separate from author-accessible navigation slots and from every
   *  tab's own projection slot: a panel named `x-tab` beside a tab for `x` would otherwise land in
   *  that tab's button. */
  panelSlotName(slotName: string): string {
    const staging = this.deps.stagingSlotName();
    if (slotName === 'nav-start' || slotName === 'nav-end') return `${staging}-${slotName}`;
    const stem = slotName.endsWith('-tab') ? slotName.slice(0, -'-tab'.length) : undefined;
    return stem !== undefined &&
      (this.authoredNames.has(stem) || stem.startsWith(SYNTHETIC_PANEL_PREFIX))
      ? `${staging}-panel-${slotName}`
      : slotName;
  }

  /** Disabled and inert descriptors cannot select their panels, including through show(). */
  canSelect(tab: TabDef): boolean {
    return (
      !tab.disabled &&
      !tab.inert &&
      !isDisabledTab(tab.element) &&
      !isInertChild(tab.element)
    );
  }

  /** Only descriptors with a visible strip button can participate in user navigation. */
  isNavigable(tab: TabDef): boolean {
    return !tab.hidden && !tab.element.hasAttribute('hidden') && this.canSelect(tab);
  }

  private releaseProjectedSourceObserver(): void {
    this.projectedSourceObserver.clear();
    this.observedProjectedSources = new Set();
  }

  private resetProjectionReconciliation(): void {
    this.projectionGeneration += 1;
    this.projectionTimer.cancel();
    this._projectionPending = false;
    this.pendingDescriptorUpdates = new WeakSet();
    this.descriptorUpgrades.disconnect();
    this.restoredSourceInertWrites.clear();
    this.restoredSlotWrites.clear();
    this.excludedUnnamedDescriptors.clear();
    this.settleProjection();
  }

  private beginProjectionSettlement(): void {
    if (this.projectionSettlement) return;
    this.projectionSettlement = new Promise((resolve) => {
      this.resolveProjectionSettlement = resolve;
    });
  }

  private settleProjection(): void {
    const resolve = this.resolveProjectionSettlement;
    this.resolveProjectionSettlement = undefined;
    this.projectionSettlement = undefined;
    resolve?.();
  }

  private waitForDescriptorUpdate(tab: LyraTab): boolean {
    if (tab.hasUpdated === true) return false;
    // An un-upgraded <lr-tab> has no `updateComplete` yet, whatever its declared type says.
    const updateComplete: Promise<boolean> | undefined = tab.updateComplete;
    if (updateComplete == null) {
      this.descriptorUpgrades.observeElement(tab);
      return false;
    }
    if (!this.pendingDescriptorUpdates.has(tab)) {
      this.pendingDescriptorUpdates.add(tab);
      const generation = this.projectionGeneration;
      const ownerDocument = this.host.ownerDocument;
      void updateComplete.then(() => {
        if (generation === this.projectionGeneration && this.host.ownerDocument === ownerDocument) {
          this.pendingDescriptorUpdates.delete(tab);
          if (tab.parentNode === this.host) this.queueProjectionReconciliation();
        }
      });
    }
    return true;
  }

  private readElementModel(children: Element[], projectedSlots: Set<Element>): TabDef[] {
    this._projectionPending = false;
    const seen = new Set<string>();
    const next: TabDef[] = [];
    const panelsByName = new Map<string, Element>();
    for (const child of children) {
      if (child.localName !== tag('tab-panel')) continue;
      const name = child.getAttribute('name');
      if (name !== null && !panelsByName.has(name)) panelsByName.set(name, child);
    }
    const authoredNames = new Set(
      children.flatMap((child) => {
        if (child.localName === tag('tab')) {
          const name = child.getAttribute('panel');
          return name ? [name] : [];
        }
        if (child.localName === tag('tab-panel')) {
          const name = child.getAttribute('name');
          return name ? [name] : [];
        }
        return [];
      }),
    );
    // Reserve the staging name as a prefix for all derived slots so authored names cannot collide.
    let stagingName = 'tab-group-sources';
    const prefixed = (stem: string): boolean => {
      for (const name of authoredNames) if (name.startsWith(stem)) return true;
      return false;
    };
    while (prefixed(stagingName)) stagingName += '-sources';
    this.deps.setStagingSlotName(stagingName);
    this.authoredNames = authoredNames;
    let hostLayoutRendered: boolean | undefined;
    const isGroupRendered = (): boolean => (hostLayoutRendered ??= isHostLayoutRendered(this.host));
    let index = 0;
    for (const child of children) {
      if (child.localName !== tag('tab')) continue;
      const authoredPanel = child.getAttribute('panel') || undefined;
      let slotName = authoredPanel ?? `${SYNTHETIC_PANEL_PREFIX}${index}`;
      if (!authoredPanel) {
        let collision = 0;
        while (authoredNames.has(slotName) || seen.has(slotName)) {
          collision += 1;
          slotName = `${SYNTHETIC_PANEL_PREFIX}${index}-${collision}`;
        }
      }
      index += 1;
      if (seen.has(slotName)) continue;
      seen.add(slotName);
      const tabSlot = this.tabSlotName(slotName);
      const assignedSlot = child.assignedSlot;
      const assignedHere =
        assignedSlot?.getRootNode() === this.host.renderRoot &&
        (assignedSlot.name === tabSlot || assignedSlot.name === stagingName || assignedSlot.name === 'nav');
      // A real staging assignment lets CSS-hidden branches be assessed before an unnamed tab
      // has earned its semantic button. Omitted descriptors stay assigned for later label edits.
      if (!assignedHere || (!authoredPanel && this.excludedUnnamedDescriptors.has(child))) {
        this.projectSlot(child, stagingName, projectedSlots);
        if (!assignedHere) this._projectionPending = true;
        // An omitted tab still follows the label it refers to, which can name it later.
        else this.readElementLabel(child as LyraTab, isGroupRendered);
        continue;
      }
      if (this.waitForDescriptorUpdate(child as LyraTab)) {
        this._projectionPending = true;
        // A served link stays in its strip until every tab can replace it at once.
        if (assignedSlot.name !== 'nav') this.projectSlot(child, stagingName, projectedSlots);
        continue;
      }
      const visibleLabel = this.readElementLabel(
        child as LyraTab,
        isGroupRendered,
        authoredPanel !== undefined,
      );
      const hidden = child.hasAttribute('hidden');
      if (!authoredPanel && (hidden || !visibleLabel)) {
        this.excludedUnnamedDescriptors.add(child);
        this.projectSlot(child, stagingName, projectedSlots);
        continue;
      }
      projectedSlots.add(child);
      // A named empty descriptor gets its author-provided panel key as a last-resort accessible
      // name; only an unpaneled descriptor is omitted for having no accessibility-exposed label.
      const label = visibleLabel || slotName;
      const panelSlot = this.panelSlotName(slotName);
      next.push({
        slotName,
        panelSlot,
        panel: authoredPanel ?? '',
        label,
        hidden,
        href: safeLinkHref(child.getAttribute('href')),
        disabled: isDisabledTab(child),
        inert: isInertChild(child),
        // An unregistered descriptor has no close request yet; its upgrade resyncs this.
        closable:
          child.hasAttribute('closable') &&
          typeof (child as LyraTab).requestCloseFromOwner === 'function',
        element: child as LyraTab,
      });
      if (!this.host.active && child.hasAttribute('active')) this.host.active = slotName;
    }
    // Keep the complete existing semantic batch while assignment or child upgrade is unresolved;
    // a temporary restaging must not move active selection or erase an unread SSR active hint.
    if (this._projectionPending) {
      for (const child of children) {
        if (this.projectedSlotSnapshots.has(child)) projectedSlots.add(child);
      }
      return this.deps.tabs();
    }
    for (const tab of next) {
      // Panels move with the complete batch, so a visible one never leaves the page in between.
      const panel = panelsByName.get(tab.slotName);
      if (panel) this.projectSlot(panel, tab.panelSlot, projectedSlots);
      this.projectSlot(
        tab.element,
        tab.hidden ? stagingName : this.tabSlotName(tab.slotName),
        projectedSlots,
      );
    }
    return next;
  }

  /** Reads label text and follows the elements that it refers to in turn. */
  private readLabelText(
    input: Iterable<Node>,
    options: Parameters<typeof composedAccessibilityTextResult>[1],
  ): string {
    const { text, labelReferenceIds, referencedElements, traversedShadowRoots } = composedAccessibilityTextResult(input, options);
    for (const id of labelReferenceIds) this.labelIds.add(id);
    for (const element of referencedElements) this.labelTargets.add(element);
    for (const root of traversedShadowRoots) this.labelRoots.add(root);
    return text;
  }

  private readElementLabel(
    tab: LyraTab,
    isGroupRendered: () => boolean,
    allowPlainFastPath = false,
  ): string {
    const labelledBy = tab.getAttribute('aria-labelledby');
    if (labelledBy) for (const id of asciiWhitespaceTokens(labelledBy)) this.labelIds.add(id);
    const references = resolveIdReferencesIn(tab.getRootNode(), labelledBy);
    for (const reference of references) this.labelTargets.add(reference);
    const referenced = references.length ? this.readLabelText(references, { referencedRoots: true }).trim() : '';
    const explicit = tab.getAttribute('aria-label')?.trim();
    if (referenced) return referenced;
    if (explicit) return explicit;
    const labelNodes = Array.from(tab.childNodes).filter(
      (node) =>
        nodeTypeOf(node) !== 1 ||
        attributeOf(node, 'slot') === null ||
        attributeOf(node, 'slot') === '',
    );
    if (allowPlainFastPath) {
      const plain = plainTabLabelText(tab, labelNodes);
      if (plain !== undefined) return plain;
    }
    return this.readLabelText(labelNodes, {
      ancestorBoundary: tab,
      isSubtreeExcluded: (element) => {
        // A hidden descriptor still names its programmatically selected panel.
        if (element === tab && tab.hasAttribute('hidden')) {
          return (
            tab.hasAttribute('inert') ||
            tab.getAttribute('aria-hidden')?.trim().toLowerCase() === 'true'
          );
        }
        return this.isTabLabelSubtreeExcluded(element);
      },
      // A tab's name comes from its own label text, not from whether the group is currently
      // displayed; without this a hidden group falls back to the bare panel id.
      ignoreInheritedVisibility: true,
      // Apply rendered-layout check only while the group itself renders; author exclusion
      // (`hidden`, `aria-hidden`, `inert`, own `display: none`/`content-visibility: hidden`) is
      // pruned by the subtree predicate either way.
      requireRendered:
        !this.deps.drawerMode() && !tab.hasAttribute('hidden') && isGroupRendered(),
    })
      .replace(/\s+/g, ' ')
      .trim();
  }

  private libraryOwnsSourceInert(element: Element): boolean {
    return this.projectedSourceSnapshots.get(element)?.libraryOwnsInert === true;
  }

  private isTabLabelSubtreeExcluded(element: Element): boolean {
    return (
      isTabLabelSubtreeExcludedWithoutInert(element) ||
      (element.hasAttribute('inert') && !this.libraryOwnsSourceInert(element))
    );
  }

  private snapshotProjectedSource(source: Element): ProjectedSourceSnapshot {
    const inert = attributeOf(source, 'inert');
    return { inert, appliedInert: inert, libraryOwnsInert: false };
  }

  private adoptProjectedSourceInert(source: Element, snapshot: ProjectedSourceSnapshot): void {
    const current = attributeOf(source, 'inert');
    if (current !== snapshot.appliedInert) {
      snapshot.inert = current;
      snapshot.libraryOwnsInert = false;
    }
  }

  private makeProjectedSourceInert(source: Element, snapshot: ProjectedSourceSnapshot): void {
    if (!source.hasAttribute('inert')) {
      source.setAttribute('inert', '');
      snapshot.libraryOwnsInert = true;
    }
    snapshot.appliedInert = attributeOf(source, 'inert');
  }

  private restoreProjectedSource(source: Element, snapshot: ProjectedSourceSnapshot): void {
    this.adoptProjectedSourceInert(source, snapshot);
    const before = attributeOf(source, 'inert');
    if (snapshot.inert === null) source.removeAttribute('inert');
    else source.setAttribute('inert', snapshot.inert);
    if (
      this.mutationObserver.active &&
      this.host.contains(source) &&
      attributeOf(source, 'inert') !== before
    ) {
      this.restoredSourceInertWrites.set(source, attributeOf(source, 'inert'));
    }
  }

  private restoreProjectedSources(): void {
    for (const [source, snapshot] of this.projectedSourceSnapshots) {
      this.restoreProjectedSource(source, snapshot);
    }
    this.projectedSourceSnapshots.clear();
  }

  private releaseLabelRoots(kept?: ReadonlySet<Node>): void {
    for (const [root, release] of this.labelObservations) {
      if (kept?.has(root)) continue;
      this.labelObservations.delete(root);
      release();
    }
  }

  private observeLabelReferences(): void {
    const scope = this.host.getRootNode();
    const roots = new Set<Node>(this.labelRoots);
    if (this.labelIds.size) roots.add(scope);
    this.releaseLabelRoots(roots);
    for (const root of roots) {
      if (this.labelObservations.has(root)) continue;
      const release = subscribeInheritedAttributes(root, this.host.ownerDocument.defaultView?.MutationObserver, {
        // Everything that can change the text a referenced label contributes, including an
        // image's alt, an inert or closed branch and a nested label reference.
        attributes: ['id', 'alt', 'aria-label', 'aria-labelledby', 'aria-hidden', 'hidden', 'inert', 'open', 'class', 'style'],
        characterData: true,
        childList: true,
        changed: (records) => {
          const textChanged = this.labelRoots.has(root as ShadowRoot) || records.some((record) => {
            for (const target of this.labelTargets) if (target.contains(record.target)) return true;
            return false;
          });
          if (textChanged || labelReferenceRecordsMatter(records, this.labelIds, this.labelTargets, scope)) {
            this.excludedUnnamedDescriptors.clear();
            this.deps.onSyncTabs();
          }
        },
      });
      if (release) this.labelObservations.set(root, release);
    }
  }

  private projectedSources(tabs: readonly TabDef[]): Set<Element> {
    const sources = new Set<Element>();
    for (const tab of tabs) {
      for (const child of Array.from(tab.element.children)) {
        if ((attributeOf(child, 'slot') ?? '') === '') sources.add(child);
      }
    }
    return sources;
  }

  private syncProjectedSources(tabs: readonly TabDef[]): void {
    const sources = this.projectedSources(tabs);
    for (const [source, snapshot] of this.projectedSourceSnapshots) {
      this.adoptProjectedSourceInert(source, snapshot);
      if (!sources.has(source)) {
        this.restoreProjectedSource(source, snapshot);
        this.projectedSourceSnapshots.delete(source);
      }
    }
    for (const source of sources) {
      const snapshot =
        this.projectedSourceSnapshots.get(source) ?? this.snapshotProjectedSource(source);
      this.projectedSourceSnapshots.set(source, snapshot);
      this.adoptProjectedSourceInert(source, snapshot);
      this.makeProjectedSourceInert(source, snapshot);
    }
    const observed = this.observedProjectedSources;
    if (
      this.projectedSourceObserver.active &&
      observed.size === sources.size &&
      [...sources].every((source) => observed.has(source))
    ) {
      return;
    }
    // A native MutationObserver cannot drop one target, so a changed set re-arms all of them.
    this.projectedSourceObserver.clear();
    for (const source of sources) {
      this.projectedSourceObserver.observe(source, { attributeFilter: ['inert'] });
    }
    this.observedProjectedSources = sources;
  }

  private adoptProjectedSourceInertStates(): void {
    for (const [source, snapshot] of this.projectedSourceSnapshots) {
      this.adoptProjectedSourceInert(source, snapshot);
    }
  }

  private snapshotProjectedSlot(source: Element): ProjectedSlotSnapshot {
    const slot = attributeOf(source, 'slot');
    return { slot, appliedSlot: slot, libraryOwnsSlot: false };
  }

  private adoptProjectedSlot(source: Element, snapshot: ProjectedSlotSnapshot): void {
    const current = attributeOf(source, 'slot');
    if (current !== snapshot.appliedSlot) {
      snapshot.slot = current;
      snapshot.libraryOwnsSlot = false;
    }
  }

  private projectSlot(source: Element, slot: string, projectedSlots: Set<Element>): void {
    const snapshot =
      this.projectedSlotSnapshots.get(source) ?? this.snapshotProjectedSlot(source);
    this.projectedSlotSnapshots.set(source, snapshot);
    this.adoptProjectedSlot(source, snapshot);
    if (attributeOf(source, 'slot') !== slot) {
      source.setAttribute('slot', slot);
      snapshot.libraryOwnsSlot = true;
    }
    snapshot.appliedSlot = attributeOf(source, 'slot');
    projectedSlots.add(source);
  }

  private restoreProjectedSlot(source: Element, snapshot: ProjectedSlotSnapshot): void {
    this.adoptProjectedSlot(source, snapshot);
    const before = attributeOf(source, 'slot');
    if (snapshot.slot === null) source.removeAttribute('slot');
    else source.setAttribute('slot', snapshot.slot);
    if (
      this.mutationObserver.active &&
      this.host.contains(source) &&
      attributeOf(source, 'slot') !== before
    ) {
      this.restoredSlotWrites.set(source, attributeOf(source, 'slot'));
    }
  }

  private syncProjectedSlots(projectedSlots: ReadonlySet<Element>): void {
    for (const [source, snapshot] of this.projectedSlotSnapshots) {
      if (projectedSlots.has(source)) continue;
      this.restoreProjectedSlot(source, snapshot);
      this.projectedSlotSnapshots.delete(source);
    }
  }

  private restoreProjectedSlots(): void {
    for (const [source, snapshot] of this.projectedSlotSnapshots) {
      this.restoreProjectedSlot(source, snapshot);
    }
    this.projectedSlotSnapshots.clear();
  }

  private adoptProjectedSlotStates(): void {
    for (const [source, snapshot] of this.projectedSlotSnapshots) {
      this.adoptProjectedSlot(source, snapshot);
    }
  }
}
