import { hostAriaLabel } from '../../internal/a11y.js';
import { normalizeLabel } from '../../internal/accessible-name.js';
import { attachInternalsSafely } from '../../internal/element-internals.js';

// Viewers attach no other internals, so the semantic owner attaches them lazily on first use.
const hostInternals = new WeakMap<HTMLElement, ElementInternals>();

/** The host's own `aria-label` attribute under the same rules as `hostAriaLabel()`: an empty
 *  attribute is the explicit opt-out, a whitespace-only one counts as absent. */
function hostLabelAttribute(host: Element): string | null {
  const attribute = host.getAttribute('aria-label');
  return attribute !== null && (attribute === '' || attribute.trim() !== '') ? attribute : null;
}

/** Real platform internals, attached lazily; `null` when the host cannot expose ARIA through them
 *  (a built-in element, a DOM without `ElementInternals`, or one whose internals were taken). */
function hostRoleInternals(host: HTMLElement): ElementInternals | null {
  let internals = hostInternals.get(host);
  if (!internals) {
    internals = attachInternalsSafely(host);
    hostInternals.set(host, internals);
  }
  return Object.prototype.toString.call(internals) === '[object ElementInternals]' && 'role' in internals
    ? internals
    : null;
}

/**
 * Whether a non-empty host `aria-label` attribute names the viewer itself. Only the attribute is
 * exposed by the platform on the host, so a programmatic `accessibleLabel` (and a host whose
 * internals cannot carry a role) leaves the shadow owner both the role and the name.
 */
export function viewerHostOwnsName(host: Element): boolean {
  const attribute = hostLabelAttribute(host);
  if (attribute === null || normalizeLabel(attribute) === undefined) return false;
  return hostRoleInternals(host as HTMLElement) !== null;
}

/**
 * Resolves the accessible name for a viewer's overall shadow semantic owner.
 *
 * A non-empty host `aria-label` names the custom-element host, which {@link viewerSemanticRole}
 * gives the viewer role, so the name is never copied onto a second owner in shadow DOM. An
 * explicitly empty host label remains explicit on the shadow owner, while an absent label permits
 * the component's localized or property-derived fallback; a whitespace-only fallback counts as
 * absent, while an explicitly empty one is kept. A name the host cannot expose itself -- a
 * programmatic `accessibleLabel`, or an attribute on a host without real `ElementInternals` --
 * is placed on the shadow owner instead.
 */
export function viewerSemanticLabel(host: Element, fallback: string | null = null): string | null {
  const authored = hostAriaLabel(host);
  if (authored === null) return fallback === '' ? '' : normalizeLabel(fallback) ?? null;
  if (authored === '') return '';
  return viewerHostOwnsName(host) ? null : normalizeLabel(authored) ?? null;
}

/**
 * Places the viewer's overall role on exactly one owner and returns the role for the shadow
 * owner. With a non-empty host label attribute the host takes `role` through `ElementInternals`
 * (an author `role` attribute still wins) and the shadow owner gets none; otherwise the host stays
 * generic and the shadow owner carries `role`. Call it on every render, passing `null` while the
 * current state exposes no overall owner, so the host role never outlives the state that set it.
 */
export function viewerSemanticRole(host: HTMLElement, role: string | null): string | null {
  const ownsName = viewerHostOwnsName(host);
  const internals = hostInternals.get(host);
  if (internals) internals.role = ownsName ? role : null;
  return ownsName ? null : role;
}

/** @internal The role {@link viewerSemanticRole} last gave the host through `ElementInternals`. */
export function viewerHostRole(host: HTMLElement): string | null {
  return hostInternals.get(host)?.role ?? null;
}
