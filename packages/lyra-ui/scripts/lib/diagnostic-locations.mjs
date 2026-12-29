/** Group identical diagnostics for the terminal. The ordered, per-site records also feed JSON and exit status. */
export function printDiagnostics(entries, describe, log) {
  const groups = new Map();
  for (const entry of entries) {
    const description = describe(entry);
    if (!groups.has(description)) groups.set(description, []);
    groups.get(description).push(`${entry.file}:${entry.line}:${entry.column}`);
  }
  for (const [description, [first, ...others]] of groups) {
    log(`${first}${description}`);
    if (others.length) log(`  Also at ${others.join(', ')}`);
  }
}
