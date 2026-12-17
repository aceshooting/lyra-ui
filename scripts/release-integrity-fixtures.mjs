import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const sha = '0123456789abcdef0123456789abcdef01234567';

export function exactShellCommandCount(source, command) {
  return source
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line === command).length;
}

export function exactTopLevelShellCommandIndex(source, command) {
  return source.split('\n').findIndex((line) => line === command);
}

export function shellFunctionRange(source, startName, endName) {
  const starts = [
    source.indexOf(`\n${startName}() {`),
    source.indexOf(`\n${startName}() (`),
  ].filter((index) => index >= 0);
  const ends = [
    source.indexOf(`\n${endName}() {`, Math.min(...starts) + 1),
    source.indexOf(`\n${endName}() (`, Math.min(...starts) + 1),
  ].filter((index) => index >= 0);
  const start = starts.length > 0 ? Math.min(...starts) : -1;
  const end = ends.length > 0 ? Math.min(...ends) : -1;
  assert.ok(start >= 0 && end > start, `expected ${startName} before ${endName}`);
  return source.slice(start + 1, end);
}

export function writeFakeNode(executablePath, version) {
  mkdirSync(path.dirname(executablePath), { recursive: true });
  writeFileSync(
    executablePath,
    `#!/usr/bin/env sh\nif [ "\${1:-}" = "-p" ]; then printf '%s\\n' '${version}'; else printf 'v%s\\n' '${version}'; fi\n`,
  );
  chmodSync(executablePath, 0o755);
}
