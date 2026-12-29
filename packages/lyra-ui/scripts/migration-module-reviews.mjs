// Reports deprecated and removed module exports, entry points, window events and root attributes of a rename profile.

import { moduleSpecifierContext, parseNamedModuleBindings, parseTagAttributes, regexEscape } from './migration-analysis.mjs';
import { blankRanges, commentRanges, mergeRanges, rangeTester, templateLiteralRanges } from './migration-lexer.mjs';
import { ALL_ENTRY } from './migration-profile-globals.mjs';
import { LISTENER_CALL_BEFORE, quotedStringRanges, stylesheetRanges } from './migration-rename-scan.mjs';

/**
 * Module migrations are semantic reviews. Only a type with `alias`, a second name for one type of the same module, is
 * edited in a named import or re-export: `New as Old` keeps the local name. Imports establish ownership for named
 * exports; window events and root attributes have global reach and need no local module import.
 * Namespace/dynamic imports remain explicit review sites because a text scanner cannot follow
 * all aliases, destructuring, callback arguments or re-exports across application modules.
 */
export function reportModuleReviews(text, file, reviews, openingTokens, inComment, rewrite, warn) {
  if (!reviews.length) return;
  const packageName = '@aceshooting/lyra-ui';
  const specifierOf = (subpath) => `${packageName}${subpath.slice(1)}`;
  const named = reviews.filter((entry) => ['function', 'type', 'constant', 'class'].includes(entry.kind));
  const report = (offset, review, context = '') => warn(offset, {
    member: review.name,
    code: 'DEPRECATED_MODULE_REVIEW',
    target: review.replacement,
    message: `${context}${review.kind} ${review.module ? `${review.module}#` : ''}${review.name} ${review.removedIn ? `was removed in ${review.removedIn}` : `is deprecated and scheduled for removal in ${review.removalNotBefore}`}; review ${review.replacement}.`,
  });
  const namedFor = (specifier) => named.filter((entry) => specifier === packageName || ALL_ENTRY.test(specifier) || specifier === specifierOf(entry.module) ||
    (entry.reexportedBy ?? []).some((subpath) => specifier === specifierOf(subpath)));
  const strings = quotedStringRanges(text, inComment);
  const templates = templateLiteralRanges(text, inComment);
  const stringStarts = new Set([...strings, ...templates.filter(([start, end]) => !text.slice(start, end).includes('${'))].map(([start]) => start));
  const inString = rangeTester(strings);
  const inLiteral = rangeTester(mergeRanges([...strings, ...templates]));
  const inCss = rangeTester(stylesheetRanges(text, file, inComment));
  const inMarkup = (offset) => openingTokens.some((token) => offset >= token.nameEnd && offset < token.end);
  const opaque = (offset, specifier, entries) => {
    if (!entries.length) return;
    warn(offset, {
      member: specifier,
      code: 'MODULE_NAMESPACE_REVIEW',
      target: [...new Set(entries.map((entry) => entry.replacement))].join('; '),
      message: `Review the namespace or dynamic import of ${specifier} for deprecated exports ${entries.map((entry) => entry.name).join(', ')}. They cannot be safely renamed through aliases; the earliest removal is ${entries.map((entry) => entry.removalNotBefore).sort()[0]}.`,
    });
  };

  // Static named imports and re-exports, including import/export type and per-binding type.
  const bindings = /\b(?:import|export)\s+(?:type\s+)?(?:[$A-Z_a-z][$\w]*\s*,\s*)?\{(?<bindings>[^{};]*)\}\s*from\s*(?<quote>['"])(?<source>@aceshooting\/lyra-ui(?:\/[^'"\s]+)?)\k<quote>/g;
  const handledSpecifiers = new Set();
  for (const match of text.matchAll(bindings)) {
    if (inComment(match.index) || inLiteral(match.index)) continue;
    const available = namedFor(match.groups.source);
    const bodyStart = match.index + match[0].indexOf('{') + 1;
    const found = new Set();
    // Without comments, at the same offsets. A statement with a name written as a string is left to the reader.
    const uncommented = blankRanges(match.groups.bindings, commentRanges(match.groups.bindings));
    const quoted = /['"]/.test(uncommented);
    const names = uncommented.replace(/['"]/g, ' ');
    for (const binding of parseNamedModuleBindings(names)) {
      const review = available.find((entry) => entry.name === binding.imported);
      if (!review) continue;
      const member = [...names.matchAll(new RegExp(`(?<![$\\w])${regexEscape(binding.imported)}(?![$\\w])`, 'g'))]
        .find(({ index }) => !found.has(index) && !/\bas\s+$/.test(names.slice(0, index)));
      if (!member) continue;
      found.add(member.index);
      const start = bodyStart + member.index;
      const end = start + review.name.length;
      if (!review.alias || quoted) report(start, review);
      else {
        const named = /^\s*as(?![$\w])/.test(names.slice(member.index + review.name.length));
        rewrite(start, end, named ? review.replacement : `${review.replacement} as ${review.name}`, {
          tag: null, member: review.name, action: 'rewrite-export', target: review.replacement,
          message: `${review.name} is a deprecated second name of the type ${review.replacement}, scheduled for removal in ${review.removalNotBefore}.`,
        });
      }
    }
    handledSpecifiers.add(match.index + match[0].lastIndexOf(match.groups.source) - 1);
  }

  for (const match of text.matchAll(/(['"])(@aceshooting\/lyra-ui(?:\/[^'"\s]+)?)\1/g)) {
    if (inComment(match.index)) continue;
    const markup = inMarkup(match.index);
    const css = inCss(match.index);
    if (!stringStarts.has(match.index) && !markup && !css) continue;
    const before = text.slice(Math.max(0, match.index - 500), match.index);
    const context = moduleSpecifierContext(text, match.index);
    const cssImport = css && /@import\s+(?:url\(\s*)?$/.test(before);
    const resource = markup && /\b(?:href|src)\s*=\s*$/.test(before);
    if (!context && !cssImport && !resource) continue;
    const specifier = match[2];
    for (const review of reviews) {
      if ((review.kind === 'entry-point' || review.kind === 'stylesheet') && specifier === specifierOf(review.name)) {
        report(match.index + 1, review);
      }
    }
    if (handledSpecifiers.has(match.index) || !context || context.sideEffect) continue;
    // A registration entry is mostly loaded with import() for its side effect: only `import('...').Name` counts.
    const typeQuery = context.kind === 'binding' ? null : /^\s*\)\s*\.\s*([$\w]+)/.exec(text.slice(match.index + match[0].length));
    const available = namedFor(specifier).filter((entry) => context.kind === 'binding' || typeQuery?.[1] === entry.name ||
      !(ALL_ENTRY.test(specifier) || (entry.kind === 'type' && entry.reexportedBy?.some((subpath) => specifier === specifierOf(subpath)))));
    if (context.kind === 'binding' && /\bexport\s+(?:type\s+)?\*\s*(?:as\s+[$A-Z_a-z][$\w]*\s*)?from\s*$/.test(before)) {
      for (const review of available) report(match.index + 1, review, 'This re-export includes ');
    } else {
      opaque(match.index + 1, specifier, available);
    }
  }

  // CSS permits unquoted url() in @import. Other URLs are ordinary caller data.
  for (const match of text.matchAll(/@import\s+url\(\s*(@aceshooting\/lyra-ui\/[^\s)'";]+)\s*\)/g)) {
    if (inComment(match.index) || !inCss(match.index)) continue;
    for (const review of reviews) {
      if (review.kind === 'stylesheet' && match[1] === specifierOf(review.name)) {
        report(match.index + match[0].indexOf(match[1]), review);
      }
    }
  }

  for (const review of reviews) {
    if (review.kind === 'window-event') {
      for (const match of text.matchAll(new RegExp(`(['"\\x60])(${regexEscape(review.name)})\\1`, 'g'))) {
        if (inComment(match.index)) continue;
        const before = text.slice(Math.max(0, match.index - 200), match.index);
        if (LISTENER_CALL_BEFORE.test(before) || /\bnew\s+(?:CustomEvent|Event)\s*(?:<[^>\n]+>)?\(\s*$/.test(before)) {
          if (stringStarts.has(match.index)) report(match.index + 1, review);
        }
      }
    } else if (review.kind === 'root-attribute') {
      const attributeOffsets = new Set();
      for (const token of openingTokens) {
        for (const attribute of parseTagAttributes(text, token)) {
          const name = attribute.rawName.replace(/^\[attr\.(.+)\]$/, '$1').replace(/^(?:v-bind:|bind:|[?:])/, '');
          if (name === review.name && !inString(attribute.nameStart)) {
            attributeOffsets.add(attribute.nameStart + attribute.rawName.indexOf(review.name));
          }
        }
      }
      for (const match of text.matchAll(new RegExp(`(?<![\\w-])${regexEscape(review.name)}(?![\\w-])`, 'g'))) {
        if (inComment(match.index)) continue;
        const offset = match.index;
        const before = text.slice(Math.max(0, offset - 180), offset);
        const after = text.slice(offset + review.name.length);
        const literalApi = /\b(?:getAttribute|setAttribute|hasAttribute|removeAttribute|toggleAttribute)\s*\(\s*['"`]$/.test(before);
        const selector = /\[\s*$/.test(before) && /^\s*(?:[~|^$*]?=|\])/.test(after);
        const markup = attributeOffsets.has(offset);
        if ((literalApi && stringStarts.has(offset - 1)) || (selector && (inCss(offset) || inString(offset))) || markup) report(offset, review);
      }
      const datasetName = review.name.slice(5).replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      const dataset = new RegExp(`\\bdataset\\s*(?:\\.\\s*${regexEscape(datasetName)}\\b|\\[\\s*(['"])${regexEscape(datasetName)}\\1\\s*\\])`, 'g');
      for (const match of text.matchAll(dataset)) {
        if (!inComment(match.index) && !inLiteral(match.index)) report(match.index, review);
      }
    }
  }
}
