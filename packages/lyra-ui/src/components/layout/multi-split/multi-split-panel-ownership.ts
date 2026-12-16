import { readInlineStyleValue, sameInlineStyleValue, type InlineStyleValue } from '../../../internal/style-property-lease.js';

// `position`/`inset-block`/`inset-inline-start`/`inset-inline-end` used to be owned here too, but
// their floating-state value is always the same fixed literal ('absolute', '0') rather than
// per-render computed data -- see multi-split.styles.ts's `::slotted([data-collapse-state='floating'])`
// rule, which now owns them as ordinary (overridable) stylesheet rules instead. Only genuinely
// live, per-render-computed properties stay here: `inline-size` mirrors the panel's own live,
// draggable `sizes[i]` percent (by design, so there's no visual jump un-floating -- see updated()).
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
export function applyOwnedPanelStyle(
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

export function applyOwnedPanelStyleValue(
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

export function applyOwnedPanelHidden(
  panel: HTMLElement,
  snapshot: PanelOwnershipSnapshot,
  hidden: HTMLElement['hidden']
): void {
  if (panel.hidden !== hidden) panel.hidden = hidden;
  snapshot.appliedHidden = panel.hidden;
}

export function applyOwnedPanelAttribute(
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

