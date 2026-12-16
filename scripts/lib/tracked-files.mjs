import { execFileSync } from 'node:child_process';

/**
 * Tracked files, repository-relative. NUL-separated output keeps every name intact: without `-z` git
 * quotes names with special or non-ASCII characters, and those files would silently be skipped.
 */
export function trackedFiles(root, patterns = []) {
  return execFileSync('git', ['ls-files', '-z', '--', ...patterns], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }).split('\0').filter(Boolean);
}
