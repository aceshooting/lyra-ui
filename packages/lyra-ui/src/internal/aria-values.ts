/** Valid WAI-ARIA `aria-pressed` token values. */
export type LyraAriaPressed = 'true' | 'false' | 'mixed';

/** Valid WAI-ARIA `aria-current` token values. */
export type LyraAriaCurrent = 'page' | 'step' | 'location' | 'date' | 'time' | 'true' | 'false';

const ARIA_PRESSED_VALUES: ReadonlySet<string> = /* @__PURE__ */ new Set<LyraAriaPressed>([
  'true',
  'false',
  'mixed',
]);

const ARIA_CURRENT_VALUES: ReadonlySet<string> = /* @__PURE__ */ new Set<LyraAriaCurrent>([
  'page',
  'step',
  'location',
  'date',
  'time',
  'true',
  'false',
]);

/** `aria-hidden` is an ASCII case-insensitive true/false token in HTML. */
export function isAriaTrue(value: string | null): boolean {
  return value?.trim().toLowerCase() === 'true';
}

/**
 * Resolves a trigger's `aria-pressed` attribute value, preferring a programmatic `prop` override
 * (`boolean | 'mixed'`) over a raw host attribute string and rejecting unsupported tokens.
 */
export function validAriaPressed(
  attr: string | null | undefined,
  prop?: boolean | 'mixed' | null,
): LyraAriaPressed | undefined {
  if (prop === 'mixed') return 'mixed';
  if (typeof prop === 'boolean') return prop ? 'true' : 'false';
  return typeof attr === 'string' && ARIA_PRESSED_VALUES.has(attr)
    ? (attr as LyraAriaPressed)
    : undefined;
}

/** Returns `attr` when it is a valid WAI-ARIA `aria-current` token, otherwise `undefined`. */
export function validAriaCurrent(attr: string | null | undefined): LyraAriaCurrent | undefined {
  return typeof attr === 'string' && ARIA_CURRENT_VALUES.has(attr)
    ? (attr as LyraAriaCurrent)
    : undefined;
}
