/** Each sentence once, for the lines that a component shows and for the text that it announces. */
export function distinctNotices(notices: readonly string[]): string[] {
  return [...new Set(notices)];
}
