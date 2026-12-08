/** Clip text to at most `limit` UTF-16 code units without dividing a surrogate pair. */
export function clipText(value: string, limit: number): string {
  let end = Math.max(0, Math.min(limit, value.length));
  if (end < value.length && end > 0) {
    const last = value.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end--;
  }
  return value.slice(0, end);
}
