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

/** Production entry: deprecated-alias diagnostics are available in the development condition. */
export function flushAliasWarnings(_host: Element): void {}
export function settleAliasDefault(_host: Element, _name: string, _constructed: boolean): void {}
export function supersedeAliasDefault(_host: Element, _name: string, _constructed: boolean): void {}
export function warnAliasAttribute(_host: Element, _attribute: string, _value: string | null, _reflecting: boolean): void {}
export function warnAliasWrite(
  _host: Element,
  _alias: string,
  _partner: string,
  _next: unknown,
  _oldValue: unknown,
  _constructed: boolean,
): void {}
