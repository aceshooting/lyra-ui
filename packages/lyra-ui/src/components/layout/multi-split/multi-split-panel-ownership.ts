import { finiteRange } from '../../../internal/numbers.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { readInlineStyleValue, sameInlineStyleValue, type InlineStyleValue } from '../../../internal/style-property-lease.js';
import {
  cssBound,
  hasClampConstraint,
  type ConstraintResolution,
  type LyraMultiSplitPanelConstraint,
} from './multi-split-constraints.js';

// Only genuinely
// live, per-render-computed properties stay here: `inline-size` mirrors the panel's own live,
// draggable `sizes[i]` percent (by design, so there's no visual jump un-floating -- see decorateOwnedPanels()).
const OWNED_PANEL_STYLE_PROPERTIES = ['flex', 'order', 'inline-size', '--_lr-multi-split-panel-min'] as const;
/** Marker attributes projected onto panels: the responsive pane's state and the per-panel fold. */
export const OWNED_PANEL_ATTRIBUTES = ['data-collapse-state', 'data-panel-collapsed'] as const;

type OwnedPanelAttribute = (typeof OWNED_PANEL_ATTRIBUTES)[number];

type OwnedPanelStyleProperty = (typeof OWNED_PANEL_STYLE_PROPERTIES)[number];

export interface PanelOwnershipSnapshot {
  readonly styles: Map<OwnedPanelStyleProperty, InlineStyleValue>;
  readonly appliedStyles: Map<OwnedPanelStyleProperty, InlineStyleValue>;
  /** The value last requested for each property, before CSSOM serialization. */
  readonly requestedStyles: Map<OwnedPanelStyleProperty, InlineStyleValue>;
  hidden: HTMLElement['hidden'];
  appliedHidden?: HTMLElement['hidden'];
  readonly attributes: Map<OwnedPanelAttribute, string | null>;
  readonly appliedAttributes: Map<OwnedPanelAttribute, string | null>;
}

/** The split projecting onto each panel, with the callback that restores the panel for it. */
const panelOwners = new WeakMap<HTMLElement, { readonly owner: object; readonly release: () => void }>();

/**
 * Makes `owner` the only split projecting onto `panel`, first running the previous owner's
 * `release`. A split that connects reads its children at once and can render before the split a
 * panel came from hears about the move; without the handoff it would record that split's live
 * projection as the author's own values. Call it before `snapshotPanelOwnership()`.
 */
export function claimPanel(panel: HTMLElement, owner: object, release: () => void): void {
  const current = panelOwners.get(panel);
  if (current && current.owner !== owner) current.release();
  panelOwners.set(panel, { owner, release });
}

/** Ends `owner`'s claim on `panel`; a claim another split has since taken stays. */
export function releasePanelClaim(panel: HTMLElement, owner: object): void {
  if (panelOwners.get(panel)?.owner === owner) panelOwners.delete(panel);
}

export function snapshotPanelOwnership(panel: HTMLElement): PanelOwnershipSnapshot {
  const styles = new Map<OwnedPanelStyleProperty, InlineStyleValue>();
  for (const property of OWNED_PANEL_STYLE_PROPERTIES) {
    styles.set(property, readInlineStyleValue(panel, property));
  }
  const attributes = new Map<OwnedPanelAttribute, string | null>();
  for (const name of OWNED_PANEL_ATTRIBUTES) attributes.set(name, panel.getAttribute(name));
  return {
    styles,
    appliedStyles: new Map(),
    requestedStyles: new Map(),
    hidden: panel.hidden,
    attributes,
    appliedAttributes: new Map(),
  };
}

/** Detects external writes to the projected styles, visibility and marker attributes.
 * Before projection or release, adopt every change so the latest authored values survive. */
export function panelProjectionChanged(panel: HTMLElement, snapshot: PanelOwnershipSnapshot, adopt = false): boolean {
  let changed = false;
  for (const property of OWNED_PANEL_STYLE_PROPERTIES) {
    const current = readInlineStyleValue(panel, property);
    const expected = snapshot.appliedStyles.get(property) ?? snapshot.styles.get(property)!;
    if (!sameInlineStyleValue(current, expected)) {
      if (!adopt) return true;
      snapshot.styles.set(property, current);
      changed = true;
    }
  }
  const hidden = panel.hidden;
  if (hidden !== (snapshot.appliedHidden ?? snapshot.hidden)) {
    if (!adopt) return true;
    snapshot.hidden = hidden;
    changed = true;
  }
  for (const name of OWNED_PANEL_ATTRIBUTES) {
    const current = panel.getAttribute(name);
    const expected = snapshot.appliedAttributes.has(name) ? snapshot.appliedAttributes.get(name) : snapshot.attributes.get(name);
    if (current !== expected) {
      if (!adopt) return true;
      snapshot.attributes.set(name, current);
      changed = true;
    }
  }
  return changed;
}

/** Writes one inline declaration exactly. WebKit keeps an existing `!important` custom-property
 *  declaration when `setProperty()` replaces it with an empty priority, so a priority change
 *  removes the old declaration first. */
function writeInlineStyle(panel: HTMLElement, property: string, value: InlineStyleValue): void {
  if (value.value === '') {
    panel.style.removeProperty(property);
    return;
  }
  if (panel.style.getPropertyPriority(property) !== value.priority) panel.style.removeProperty(property);
  panel.style.setProperty(property, value.value, value.priority);
}

/** Projects one owned style. A request identical to the previous one whose result is still in
 *  place writes nothing, so an unchanged panel wakes no `MutationObserver` on each drag frame. */
function applyOwnedPanelStyle(
  panel: HTMLElement,
  snapshot: PanelOwnershipSnapshot,
  property: OwnedPanelStyleProperty,
  value: InlineStyleValue
): void {
  const requested = snapshot.requestedStyles.get(property);
  const applied = snapshot.appliedStyles.get(property);
  if (
    requested && applied && sameInlineStyleValue(requested, value) &&
    sameInlineStyleValue(readInlineStyleValue(panel, property), applied)
  ) {
    return;
  }
  writeInlineStyle(panel, property, value);
  snapshot.requestedStyles.set(property, value);
  snapshot.appliedStyles.set(property, readInlineStyleValue(panel, property));
}

function applyOwnedPanelStyleValue(
  panel: HTMLElement,
  snapshot: PanelOwnershipSnapshot,
  property: OwnedPanelStyleProperty,
  value: string
): void {
  applyOwnedPanelStyle(panel, snapshot, property, {
    value,
    priority: '',
  });
}

function applyOwnedPanelHidden(
  panel: HTMLElement,
  snapshot: PanelOwnershipSnapshot,
  hidden: HTMLElement['hidden']
): void {
  if (panel.hidden !== hidden) panel.hidden = hidden;
  snapshot.appliedHidden = panel.hidden;
}

function applyOwnedPanelAttribute(
  panel: HTMLElement,
  snapshot: PanelOwnershipSnapshot,
  name: OwnedPanelAttribute,
  value: string | null
): void {
  if (panel.getAttribute(name) !== value) {
    if (value === null) panel.removeAttribute(name);
    else panel.setAttribute(name, value);
  }
  snapshot.appliedAttributes.set(name, panel.getAttribute(name));
}

export function restorePanelOwnership(
  panel: HTMLElement,
  snapshot: PanelOwnershipSnapshot
): void {
  panelProjectionChanged(panel, snapshot, true);
  for (const property of OWNED_PANEL_STYLE_PROPERTIES) {
    const value = snapshot.styles.get(property)!;
    if (!sameInlineStyleValue(readInlineStyleValue(panel, property), value)) writeInlineStyle(panel, property, value);
  }
  if (panel.hidden !== snapshot.hidden) panel.hidden = snapshot.hidden;
  for (const name of OWNED_PANEL_ATTRIBUTES) {
    const value = snapshot.attributes.get(name) ?? null;
    if (panel.getAttribute(name) === value) continue;
    if (value === null) panel.removeAttribute(name);
    else panel.setAttribute(name, value);
  }
}

export interface DecorateOwnedPanelsInput {
  readonly host: HTMLElement;
  readonly panels: readonly HTMLElement[];
  readonly ownership: ReadonlyMap<HTMLElement, PanelOwnershipSnapshot>;
  readonly sizes: readonly number[];
  readonly panelCount: number;
  readonly panelConstraints: readonly (LyraMultiSplitPanelConstraint | null | undefined)[];
  readonly constraintResolution: ConstraintResolution;
  readonly collapsingIndex: number;
  readonly collapseState: 'wide' | 'rail' | 'floating';
  readonly open: boolean;
  readonly railWidth: string;
  readonly collapsed: ReadonlySet<number>;
  readonly expandedSizes: ReadonlyMap<string, number>;
}

/**
 * Reconciles author mutations and applies owned sizing, visibility, and collapse markers onto
 * direct panel elements without rewriting unchanged panels.
 */
export function decorateOwnedPanels(input: DecorateOwnedPanelsInput): void {
  const {
    host,
    panels,
    ownership,
    sizes,
    panelCount,
    panelConstraints,
    constraintResolution,
    collapsingIndex,
    collapseState,
    open,
    railWidth,
    collapsed,
    expandedSizes,
  } = input;
  for (const panel of panels) {
    const snapshot = ownership.get(panel);
    if (snapshot) panelProjectionChanged(panel, snapshot, true);
  }
  const pixelMinimumTotal = constraintResolution.usePanelConstraints
    ? panelConstraints.slice(0, panelCount).reduce(
        (total, constraint, index) =>
          collapsed.has(index) ? total : total + finiteRange(constraint?.minPx ?? 0, 0, 0),
        0,
      )
    : 0;
  const redistributedShare = new Array<number>(panels.length).fill(0);
  if (collapsingIndex === -1) {
    let freedPercent = 0;
    const growable: Array<readonly [index: number, percent: number]> = [];
    let growableTotal = 0;
    for (let i = 0; i < panels.length; i++) {
      if (collapsed.has(i)) continue;
      const percent = sizes[i] ?? 0;
      const constraint = constraintResolution.usePanelConstraints ? panelConstraints[i] : undefined;
      if (hasClampConstraint(constraint)) {
        const bounds = constraintResolution.bounds[i];
        const clamped = bounds ? Math.min(Math.max(percent, bounds.min), bounds.max) : percent;
        if (clamped < percent) freedPercent += percent - clamped;
      } else {
        growable.push([i, percent]);
        growableTotal += percent;
      }
    }
    if (freedPercent > 0 && growableTotal > 0) {
      for (const [i, percent] of growable) {
        redistributedShare[i] = freedPercent * (percent / growableTotal);
      }
    }
  }
  panels.forEach((panel, i) => {
    const snapshot = ownership.get(panel);
    if (!snapshot) return;
    const percent = sizes[i] ?? 0;
    const constraint = constraintResolution.usePanelConstraints ? panelConstraints[i] : undefined;
    const pixelMinimum = finiteRange(constraint?.minPx ?? 0, 0, 0);
    if (collapsingIndex === -1 && !collapsed.has(i) && pixelMinimum > 0 && pixelMinimumTotal > 0) {
      applyOwnedPanelStyleValue(
        panel,
        snapshot,
        '--_lr-multi-split-panel-min',
        `min(${pixelMinimum}px, max(0px, calc((100% - var(--_lr-multi-split-gutters, 0px)) * ${pixelMinimum / pixelMinimumTotal})))`,
      );
    } else {
      applyOwnedPanelStyle(
        panel,
        snapshot,
        '--_lr-multi-split-panel-min',
        snapshot.styles.get('--_lr-multi-split-panel-min')!,
      );
    }
    let inlineSize = snapshot.styles.get('inline-size')!;
    let hidden = snapshot.hidden;

    if (collapsingIndex === i && collapseState === 'rail') {
      applyOwnedPanelStyleValue(panel, snapshot, 'flex', `0 0 ${railWidth}`);
    } else if (collapsingIndex === i && collapseState === 'floating' && !open) {
      applyOwnedPanelStyleValue(panel, snapshot, 'flex', 'none');
      hidden = true;
    } else if (collapsingIndex === i && collapseState === 'floating') {
      inlineSize = {
        value: `var(--lr-multi-split-floating-panel-inline-size, ${
          collapsed.has(i) ? (expandedSizes.get(panel.getAttribute('panel-id') ?? '') ?? percent) : percent
        }%)`,
        priority: '',
      };
    } else if (collapsed.has(i)) {
      applyOwnedPanelStyleValue(
        panel,
        snapshot,
        'flex',
        '0 0 var(--_lr-multi-split-collapsed-panel-size)',
      );
    } else {
      let flex: string;
      if (hasClampConstraint(constraint)) {
        const minimum = cssBound(constraint?.minPx, constraint?.minPercent, 'min');
        const maximum = cssBound(constraint?.maxPx, constraint?.maxPercent, 'max');
        flex = `0 1 clamp(${minimum}, ${percent}%, ${maximum})`;
      } else if (collapsingIndex !== -1 && i !== collapsingIndex) {
        flex = `${percent} 1 0%`;
      } else {
        flex = `0 1 ${percent + redistributedShare[i]!}%`;
      }
      applyOwnedPanelStyleValue(panel, snapshot, 'flex', flex);
    }
    applyOwnedPanelStyle(panel, snapshot, 'inline-size', inlineSize);
    applyOwnedPanelHidden(panel, snapshot, hidden);
    applyOwnedPanelStyleValue(panel, snapshot, 'order', String(i * 2));

    applyOwnedPanelAttribute(
      panel,
      snapshot,
      'data-collapse-state',
      collapsingIndex === i ? collapseState : null,
    );
    applyOwnedPanelAttribute(
      panel,
      snapshot,
      'data-panel-collapsed',
      collapsed.has(i) ? '' : null,
    );
  });

  if (collapsingIndex !== -1) {
    if (host.getAttribute('data-collapse-state') !== collapseState) {
      host.setAttribute('data-collapse-state', collapseState);
    }
  } else {
    host.removeAttribute('data-collapse-state');
  }
}

export interface PanelMembershipHost extends HTMLElement {
  readonly hasUpdated: boolean;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface PanelMembershipHooks {
  readonly helperMount: () => Element | null | undefined;
  readonly getPanelCount: () => number;
  readonly setPanelCount: (count: number) => void;
  readonly reconcileSizesByPanelId: (
    previous: readonly HTMLElement[],
    next: readonly HTMLElement[],
  ) => number[] | null;
  readonly onMembershipChanged: (
    previousCount: number,
    countChanged: boolean,
    reconcileSizes: boolean,
    identitySizes: number[] | null,
  ) => void;
}

/**
 * Tracks direct light-DOM panel elements owned by `<lr-multi-split>`, claiming/restoring panel
 * inline styles and collapse attributes across moves and re-renders.
 */
export class MultiSplitPanelMembership {
  ownedPanels: HTMLElement[] = [];
  readonly ownership = new Map<HTMLElement, PanelOwnershipSnapshot>();
  readonly #observer: OwnedMutationObserver;

  constructor(
    private readonly host: PanelMembershipHost,
    private readonly hooks: PanelMembershipHooks,
  ) {
    this.#observer = new OwnedMutationObserver(host as never, (records) => {
      const changed = records.some((record) => {
        const panel = record.target as HTMLElement;
        const snapshot = this.ownership.get(panel);
        return snapshot !== undefined && panelProjectionChanged(panel, snapshot);
      });
      if (changed) this.host.requestUpdate();
    });
  }

  currentLightPanels(): HTMLElement[] {
    const helper = this.hooks.helperMount();
    return [...this.host.children].filter((child) => child !== helper) as HTMLElement[];
  }

  samePanelSequence(next: readonly HTMLElement[]): boolean {
    return (
      next.length === this.ownedPanels.length &&
      next.every((panel, index) => panel === this.ownedPanels[index])
    );
  }

  observeOwnedPanels(): void {
    this.#observer.clear();
    for (const panel of this.ownedPanels) {
      this.#observer.observe(panel, {
        attributes: true,
        attributeFilter: ['style', 'hidden', ...OWNED_PANEL_ATTRIBUTES],
      });
    }
  }

  sync(reconcileSizes = true): void {
    const next = this.currentLightPanels();
    // A panel another split claimed and gave back within one turn is listed but no longer owned.
    if (this.samePanelSequence(next) && next.every((panel) => this.ownership.has(panel))) return;

    const previousPanels = this.ownedPanels;
    const identitySizes = reconcileSizes
      ? this.hooks.reconcileSizesByPanelId(previousPanels, next)
      : null;
    const nextSet = new Set(next);
    for (const panel of this.ownedPanels) {
      if (nextSet.has(panel)) continue;
      this.releaseOwnedPanel(panel);
    }
    for (const panel of next) {
      if (!this.ownership.has(panel)) {
        // The split a moved panel came from may not have seen it leave yet.
        claimPanel(panel, this.host, () => this.releaseOwnedPanel(panel));
        this.ownership.set(panel, snapshotPanelOwnership(panel));
      }
    }

    const previousCount = this.hooks.getPanelCount();
    const countChanged = next.length !== previousCount;
    this.ownedPanels = next;
    this.hooks.setPanelCount(next.length);
    this.hooks.onMembershipChanged(previousCount, countChanged, reconcileSizes, identitySizes);
    this.observeOwnedPanels();
    if (this.host.hasUpdated) this.host.requestUpdate();
  }

  releaseOwnedPanel(panel: HTMLElement): void {
    const snapshot = this.ownership.get(panel);
    if (!snapshot) return;
    restorePanelOwnership(panel, snapshot);
    this.ownership.delete(panel);
    releasePanelClaim(panel, this.host);
  }

  releaseAll(): void {
    this.#observer.clear();
    for (const panel of this.ownedPanels) this.releaseOwnedPanel(panel);
    this.ownedPanels = [];
  }
}

