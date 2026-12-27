import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SHARED_COMPAT_ORDER, SHARED_TOPICS } from '../shared-topics.mjs';
import { headingAnchors } from './heading-anchors.mjs';
import { createFenceTracker } from './markdown-fences.mjs';

export function splitSharedSections(text, sourcePath) {
  const sections = new Map();
  const fence = createFenceTracker();
  let title = null;
  let section = '';
  const finish = () => {
    if (title === null) return;
    if (sections.has(title)) throw new Error(`${sourcePath} repeats shared section "${title}".`);
    sections.set(title, section.trimEnd() + '\n');
  };
  for (const line of text.split(/(?<=\n)/u)) {
    const match = fence(line).fenced ? null : line.match(/^## (.+?)\s*\n$/u);
    if (match) {
      finish();
      title = match[1];
      section = line;
    } else if (title !== null) {
      section += line;
    } else if (line.trim()) {
      throw new Error(`${sourcePath} has content before its first H2 section.`);
    }
  }
  finish();
  return sections;
}

// The focused guides keep old deep links as pointers. The combined text keeps the original
// sections instead, including the style subsections at their original heading depth.
function replacePointer(source, name, content = '') {
  const start = `<!-- focused-${name}:start -->`;
  const end = `<!-- focused-${name}:end -->`;
  const [before, block, ...duplicates] = source.split(start);
  if (!block?.includes(end) || duplicates.length || source.split(end).length !== 2) {
    throw new Error(`Expected exactly one focused ${name} pointer block.`);
  }
  return before + content + block.slice(block.indexOf(end) + end.length);
}

function nestSubsections(source) {
  const fence = createFenceTracker();
  return source.split('\n').map(line => fence(line).fenced ? line : line.replace(/^##/u, '###')).join('\n');
}

function detachTail(sections, title, heading) {
  const parts = sections.get(title)?.split(`\n${heading}\n`);
  if (parts?.length !== 2) throw new Error(`Expected one ${heading} under ${title}.`);
  sections.set(title, parts[0].trimEnd() + '\n');
  return `${heading}\n${parts[1]}`;
}

export function assembleSharedGuides(readGuide) {
  const sections = new Map();
  const read = (name, title) => {
    const source = readGuide(name).trimEnd();
    const heading = `# ${title}\n`;
    if (!source.startsWith(heading)) throw new Error(`llms/shared/${name}.md must start with "${heading.trimEnd()}".`);
    return source.slice(heading.length).trimStart();
  };
  for (const [name, title, mode] of SHARED_TOPICS) {
    if (mode) continue;
    let source = read(name, title);
    if (name === 'events-and-types') {
      const contracts = SHARED_TOPICS
        .filter(([, , route]) => route === 'contract-subsections')
        .map(([guide, label]) => read(guide, label))
        .join('\n\n');
      source = replacePointer(
        source,
        'exported-contracts',
        `## Exported TypeScript contracts\n\nThese public interfaces and helpers are grouped by capability.\n\n${contracts}`,
      );
    }
    if (name === 'styles-and-tokens') {
      source = replacePointer(source, 'native-styles');
      for (const [guide, label, route] of SHARED_TOPICS) {
        if (route === 'style-subsections') source = replacePointer(source, guide, nestSubsections(read(guide, label)));
      }
    }
    if (name === 'testing-and-utilities') source = replacePointer(source, 'utilities');
    for (const [key, section] of splitSharedSections(source, `llms/shared/${name}.md`)) {
      if (sections.has(key)) throw new Error(`Shared section "${key}" is authored more than once.`);
      sections.set(key, section);
    }
  }

  const missing = SHARED_COMPAT_ORDER.filter(title => !sections.has(title));
  const extra = [...sections.keys()].filter(title => !SHARED_COMPAT_ORDER.includes(title));
  if (missing.length || extra.length) {
    throw new Error(`Shared sections differ from the compatibility inventory. Missing [${missing}]. Extra [${extra}].`);
  }
  const styles = detachTail(sections, 'Theming and design tokens', '### Composing looks, surfaces and density');
  const access = detachTail(sections, 'Accessibility contract', '### Host accessible names and compatibility properties');
  return [...SHARED_COMPAT_ORDER.map(title => sections.get(title)), styles, access]
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .replace(/\]\(\.\/(?:styles-and-tokens|token-contracts|theme-runtime|utilities|data-and-ai-contracts|runtime-and-component-contracts)\.md#/gu, '](#')
    .trimEnd();
}

const readGuideOf = (packageDir) => (name) => readFileSync(path.join(packageDir, 'llms', 'shared', `${name}.md`), 'utf8');

/** The text `llms/shared.md` stands for, from the guides; undefined for a package without them. */
export function readSharedGuides(packageDir) {
  return existsSync(path.join(packageDir, 'llms', 'shared')) ? assembleSharedGuides(readGuideOf(packageDir)) : undefined;
}

const outsideFences = (source) => {
  const fence = createFenceTracker();
  return source.split('\n').filter((line) => !fence(line).fenced);
};
const isHeading = (line) => /^#{1,6} /u.test(line);
const headingText = (line) => line.replace(/^#+ /u, '').trim();
const ANCHOR_ALIAS = /^<a id="([^"]+)"><\/a>$/u;

/**
 * `llms/shared.md`: every heading of the combined text, each with a link to the guide that holds the
 * section, so that a link to an anchor of the former combined guide still leads to its text.
 * `publishedAnchors` are the anchors that page has already been published with.
 */
export function buildSharedIndex(readGuide, publishedAnchors) {
  const guideByHeading = new Map();
  for (const [name] of SHARED_TOPICS) {
    // A pointer block repeats the headings of the guide it points to.
    const own = readGuide(name).replace(/<!-- focused-([a-z-]+):start -->[\s\S]*?<!-- focused-\1:end -->/gu, '');
    for (const line of outsideFences(own).filter(isHeading)) {
      if (!guideByHeading.has(headingText(line))) guideByHeading.set(headingText(line), name);
    }
  }
  const available = new Set();
  const lines = [
    '# Shared guides: index',
    '',
    'This page lists every section of the shared guides with a link to the guide that holds its text.',
    '',
  ];
  for (const line of outsideFences(assembleSharedGuides(readGuide))) {
    const alias = ANCHOR_ALIAS.exec(line)?.[1];
    if (alias) {
      available.add(alias);
      lines.push(line, '');
    }
    if (!isHeading(line)) continue;
    const guide = guideByHeading.get(headingText(line)) ?? (headingText(line) === 'Exported TypeScript contracts' ? 'events-and-types' : undefined);
    const [anchor] = headingAnchors(line);
    if (!guide || available.has(anchor)) throw new Error(`llms/shared.md cannot link "${headingText(line)}" to one guide.`);
    available.add(anchor);
    lines.push(line, '', `[${guide}.md](./shared/${guide}.md#${anchor})`, '');
  }
  const missing = publishedAnchors.filter((anchor) => !available.has(anchor));
  if (missing.length) {
    throw new Error(`llms/shared.md loses published anchors: ${missing.join(', ')}. ` +
      'Put `<a id="old-anchor"></a>` above the renamed heading in its guide.');
  }
  return lines.join('\n').trimEnd();
}
