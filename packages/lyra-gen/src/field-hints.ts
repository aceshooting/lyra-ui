import type { LyraGenComponent, LyraGenFieldPurpose, LyraGenNode } from './types.js';

/**
 * The sensitive purpose a node's native machine-readable hints declare (`type="password"`, or an
 * `autocomplete`/`autoComplete` one-time-code, password or `cc-*` token), matched case-insensitively.
 * Labels deliberately never count.
 */
export function hintedPurpose(props: Readonly<Record<string, unknown>>): LyraGenFieldPurpose | undefined {
  if (typeof props['type'] === 'string' && props['type'].toLowerCase() === 'password') return 'password';
  const autocomplete = props['autocomplete'] ?? props['autoComplete'];
  if (typeof autocomplete === 'string') {
    const tokens = autocomplete.toLowerCase().split(/\s+/u);
    if (tokens.includes('one-time-code')) return 'one-time-code';
    if (tokens.some(token => token === 'current-password' || token === 'new-password')) return 'password';
    if (tokens.some(token => token.startsWith('cc-'))) return 'payment-card';
  }
  return undefined;
}

/** Whether a node collects a password, one-time code, payment card or secret. */
export function isSensitiveNode(node: LyraGenNode, component: LyraGenComponent | undefined): boolean {
  const purpose = hintedPurpose(node.props ?? {}) ?? component?.fieldPurpose;
  return purpose !== undefined && purpose !== 'general';
}
