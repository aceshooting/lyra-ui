/**
 * The text `*` stands for when `subpath` is matched against a one-`*` exports `pattern`, or `null`
 * when it does not match. The pattern's prefix and suffix may not overlap, and `*` never stands for
 * nothing, as in Node's own resolution.
 */
export function wildcardCapture(pattern, subpath) {
  const star = pattern.indexOf('*');
  if (star < 0) return null;
  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  if (subpath.length <= prefix.length + suffix.length) return null;
  if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix)) return null;
  return subpath.slice(prefix.length, subpath.length - suffix.length);
}

/**
 * The `exports` entry that decides `subpath`: an exact key, otherwise the most specific matching
 * pattern. Returns `{ key, target, capture }`, or `null` when nothing matches or the deciding entry
 * is `null`, which blocks the subpath even when a broader pattern would serve it.
 */
export function resolveExportEntry(exportsMap, subpath) {
  if (Object.hasOwn(exportsMap, subpath)) {
    const target = exportsMap[subpath];
    return target === null ? null : { key: subpath, target, capture: '' };
  }
  const base = (key) => key.indexOf('*');
  const [key] = Object.keys(exportsMap)
    .filter((pattern) => wildcardCapture(pattern, subpath) !== null)
    .sort((left, right) => base(right) - base(left) || right.length - left.length);
  if (key === undefined || exportsMap[key] === null) return null;
  return { key, target: exportsMap[key], capture: wildcardCapture(key, subpath) };
}
