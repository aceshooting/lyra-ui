/** What a fragment of the viewer's namespace points at. */
export type FragmentTarget =
  | { readonly kind: 'operation'; readonly key: string }
  | { readonly kind: 'tag'; readonly group: string };

const TAG_SEGMENT = 'tag/';

/** The namespace as a fragment: encoded, except that `/` stays readable for hash routers. */
export function fragmentPrefix(hashPrefix: string): string {
  return encodeURIComponent(hashPrefix).replaceAll('%2F', '/');
}

const joined = (prefix: string): string => prefix.endsWith('/') ? prefix : prefix + '/';

/** The fragment, without `#`, that points at `target`. */
export function targetFragment(hashPrefix: string, target: FragmentTarget): string {
  return joined(fragmentPrefix(hashPrefix)) + (target.kind === 'tag'
    ? TAG_SEGMENT + encodeURIComponent(target.group)
    : encodeURIComponent(target.key));
}

/**
 * Reads a location hash. Links written while the whole prefix was percent-encoded still work.
 * Anything outside the namespace, or malformed, points at nothing.
 */
export function readFragment(hashPrefix: string, hash: string): FragmentTarget | undefined {
  try {
    const prefixes = [joined(fragmentPrefix(hashPrefix)), encodeURIComponent(hashPrefix) + '/'];
    const prefix = prefixes.find(candidate => hash.startsWith('#' + candidate));
    if (prefix === undefined) return undefined;
    const rest = hash.slice(prefix.length + 1);
    // An operation key starts with an upper-case method and a space, so it never looks like a tag.
    if (rest.startsWith(TAG_SEGMENT)) return { kind: 'tag', group: decodeURIComponent(rest.slice(TAG_SEGMENT.length)) };
    const key = decodeURIComponent(rest);
    return key ? { kind: 'operation', key } : undefined;
  } catch {
    return undefined;
  }
}
