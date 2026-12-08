import { asciiWhitespaceTokens } from './ascii-whitespace.js';

/**
 * Resolves the `rel` value for a rendered anchor from an author-supplied `rel` and the anchor's
 * `target`. Author tokens are kept in first-occurrence order and de-duplicated; `opener` is
 * stripped in any letter case, because it would re-enable `window.opener` access; and whenever
 * `target` is non-empty the `noopener noreferrer` guard is added. A same-tab link needs no guard,
 * so it renders exactly the author's tokens.
 *
 * Tokens split on ASCII whitespace, exactly as the browser reads `rel`: a no-break space is part of
 * a token, not a separator. Returns `undefined` when nothing remains, so callers omit the
 * attribute rather than rendering it empty.
 */
export function resolveGuardedRel(
  rel: string | null | undefined,
  target: string | null | undefined,
): string | undefined {
  // `rel` tokens are ASCII case-insensitive: the first spelling of each one is kept.
  const tokens = new Map<string, string>();
  const add = (token: string): void => {
    const key = token.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
    if (key !== 'opener' && !tokens.has(key)) tokens.set(key, token);
  };
  for (const token of asciiWhitespaceTokens(rel ?? null)) add(token);
  if (target) {
    add('noopener');
    add('noreferrer');
  }
  return tokens.size > 0 ? [...tokens.values()].join(' ') : undefined;
}
