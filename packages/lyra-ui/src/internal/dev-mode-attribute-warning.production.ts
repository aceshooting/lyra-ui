export { DEV_DIAGNOSTICS, devWarn, devWarnOnce, deprecationWarningKey, warnDeprecatedUsage, type LyraDeprecatedUsageKind } from './dev-warning.js';

/** Production entry: unknown-attribute diagnostics are available in the development condition. */
export function warnUnknownAttributes(
  _host: Element,
  _observedAttributes: readonly string[] = [],
  _knownUnobservedAttributes: readonly string[] = []
): void {}

/** Production entry: the theme-scope diagnostic is available in the development condition. */
export function warnThemeScopeUsage(_host: Element): void {}

/** Production entry: retired-member diagnostics are available in the development condition. */
export function warnRetiredListener(_host: Element, _type: string): void {}
export function watchRetiredProperties(_host: Element): void {}
