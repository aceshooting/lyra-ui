import { normalizeLabel } from '../../internal/accessible-name.js';

/**
 * The host's authored `aria-label` attribute: the only host name assistive technology reads, so
 * the only one that makes the custom-element host the named owner. A whitespace-only attribute
 * names nothing and counts as absent; an empty attribute is the explicit opt-out (`''`). A
 * programmatic `accessibleLabel` property is deliberately not read here: it never reaches the host
 * attribute, so it names the component's shadow semantic shell through the caller's fallback.
 */
function authoredHostLabel(host: Element): string | null {
  const attribute = host.getAttribute('aria-label');
  if (attribute === null) return null;
  return attribute === '' || attribute.trim() !== '' ? attribute : null;
}

/**
 * Resolves the name for a retrieval component's overall shadow semantic shell.
 *
 * A non-empty host `aria-label` attribute already exposes the custom-element host as the named
 * owner, so it must not be cloned onto (or accompanied by a fallback name on) a second overall
 * owner in shadow DOM. An explicitly empty host label remains explicit on the shadow shell, while
 * an absent (or whitespace-only) label permits the component's localized/property-derived
 * fallback, including a JS-only `accessibleLabel`.
 */
export function retrievalSemanticLabel(
  host: Element,
  fallback: string | null = null
): string | null {
  const authored = authoredHostLabel(host);
  if (authored === null) return fallback;
  return authored === '' ? '' : null;
}

/** The name from a `label` property: `''` stays an explicit empty name, blank text counts as absent. */
export function retrievalLabelOr(label: unknown, fallback: string): string {
  return label === '' ? '' : normalizeLabel(label) ?? fallback;
}

/** Omits a redundant overall shadow role when a non-empty host label attribute owns the component. */
export function retrievalSemanticRole(
  host: Element,
  role: string
): string | null {
  const authored = authoredHostLabel(host);
  return authored !== null && authored !== '' ? null : role;
}
