import type { BadgeVariant } from '../components/overlays/badge/badge.class.js';

const BADGE_VARIANTS = new Set<BadgeVariant>([
  'neutral',
  'brand',
  'primary',
  'success',
  'warning',
  'danger',
]);

/** Whether a runtime value is one of the shared badge variants. */
export function isBadgeVariant(value: unknown): value is BadgeVariant {
  return typeof value === 'string' && BADGE_VARIANTS.has(value as BadgeVariant);
}
