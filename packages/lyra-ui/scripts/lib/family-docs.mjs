// The authored component reference is one directory per family, `llms/<family>/`, with one Markdown file
// per section and continuation files for the few sections too large to edit whole. `order.json` lists
// them in reading order. Every consumer works on the assembled family text, so a file boundary never
// changes what is generated or checked.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { readSharedGuides } from './shared-references.mjs';

const ORDER_FILE = 'order.json';

const familyDirectory = (packageDir, family) => path.join(packageDir, 'llms', family);

/** Whether `family` is authored as a directory of section files. */
export function hasFamilyDocs(packageDir, family) {
  return existsSync(path.join(familyDirectory(packageDir, family), ORDER_FILE));
}

/**
 * The section files of one family in reading order, as `{ path, text }` with package-relative paths.
 * Throws when the directory and its order list disagree, so a new file can never be silently dropped.
 */
export function readFamilyDocFiles(packageDir, family) {
  const directory = familyDirectory(packageDir, family);
  const order = JSON.parse(readFileSync(path.join(directory, ORDER_FILE), 'utf8'));
  const present = readdirSync(directory).filter((name) => name.endsWith('.md')).sort();
  const listed = order.map((name) => `${name}.md`);
  const missing = listed.filter((name) => !present.includes(name));
  const unlisted = present.filter((name) => !listed.includes(name));
  if (missing.length || unlisted.length || new Set(listed).size !== listed.length) {
    throw new Error(`llms/${family}/${ORDER_FILE} disagrees with its directory` +
      `${missing.length ? `; missing: ${missing.join(', ')}` : ''}` +
      `${unlisted.length ? `; not listed: ${unlisted.join(', ')}` : ''}`);
  }
  return listed.map((name) => ({
    path: `llms/${family}/${name}`,
    text: readFileSync(path.join(directory, name), 'utf8'),
  }));
}

/** A file opening with a list item continues the list its predecessor ended in; others start a block. */
const gapBefore = (file) => (file.text.startsWith('- ') ? 0 : 1);

/**
 * Joins section files with one blank line between blocks. A link to a sibling section becomes an anchor
 * and any other relative link is written from `llms/`, the directory the assembled text stands for.
 */
export const assembleFamilyDoc = (files) => files.map((file, index) => (index ? '\n'.repeat(gapBefore(file)) : '') +
  `${file.text.trimEnd()}\n`
    .replace(/\]\(\.\/[a-z0-9-]+\.md(#[^)\s]+)\)/gu, ']($1)')
    .replace(/\]\(\.\.\//gu, '](')).join('');

/**
 * Reads an authored document by its logical path. `llms/<family>.md` names the assembled family
 * reference when the family is a directory, and `llms/shared.md` the text of all shared guides, whose
 * published page is only an index; any other path, or a single-file family, is read as is.
 */
export function readAuthoredDoc(packageDir, documentPath) {
  if (documentPath === 'llms/shared.md') {
    const text = readSharedGuides(packageDir);
    if (text !== undefined) return text;
  }
  const family = /^llms\/([a-z-]+)\.md$/u.exec(documentPath)?.[1];
  return family && hasFamilyDocs(packageDir, family)
    ? assembleFamilyDoc(readFamilyDocFiles(packageDir, family))
    : readFileSync(path.join(packageDir, documentPath), 'utf8');
}

/** Maps a 1-based line of the assembled family text to the section file and line it came from. */
export function locateFamilyDocLine(files, line) {
  let first = 1;
  for (const [index, file] of files.entries()) {
    if (index) first += gapBefore(file);
    const length = file.text.trimEnd().split('\n').length;
    if (line < first + length) return { path: file.path, line: Math.max(1, line - first + 1) };
    first += length;
  }
  throw new Error(`Line ${line} lies past the end of the assembled reference`);
}
