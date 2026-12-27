import { moduleSpecifierContext, parseTagAttributes, regexEscape } from './migration-analysis.mjs';
import { closingBracket } from './migration-lexer.mjs';
import { receiverBefore } from './migration-rename-scan.mjs';
import { isCompound } from './migration-static-values.mjs';

const GLOBAL_REVIEW = 'GLOBAL_REVIEW';
const LYRA_PACKAGE = '@aceshooting/lyra-ui';
export const SCRIPT_FILE = /\.[cm]?[jt]sx?$/i;
const NODE_MODULES_LEAD = /(?:^|\/)node_modules\/$/;
const JSON_FILE = /\.json$/i;
const IDENTIFIER = '[$A-Za-z_][$\\w]*';
/** `all.js` and `ssr/all.js` register components and re-export the complete package root. */
export const ALL_ENTRY = /^@aceshooting\/lyra-ui\/(?:ssr\/)?all\.js$/;
const canonicalSpecifier = (specifier) => (ALL_ENTRY.test(specifier) ? LYRA_PACKAGE : specifier);
/** The specifier an `export` global's barrel is imported from: the package root, or its subpath. */
const exportSpecifier = (entry) => (entry.module === '.' ? LYRA_PACKAGE : `${LYRA_PACKAGE}${entry.module.slice(1)}`);

/** The `lr-` tag whose `strings` the object literal around `offset` sets, or null when the source does not name it. */
function stringsOwner(text, offset, openingTokens) {
  const element = openingTokens.find((token) => offset > token.nameEnd && offset < token.end);
  if (element) return element.tag.toLowerCase();
  let open = text.lastIndexOf('{', offset);
  while (open > 0 && closingBracket(text, open) < offset) open = text.lastIndexOf('{', open - 1);
  const lead = /([^;\n]*?)\s*[!?]*\.\s*strings\s*=\s*\(?\s*$/.exec(text.slice(Math.max(0, open - 300), Math.max(0, open)));
  if (!lead?.[1]) return null;
  const target = receiverBefore(text, open - lead[0].length + lead[0].lastIndexOf('strings')) ?? lead[1];
  const anchored = /\b(?:querySelector|closest|createElement)\s*(?:<[^>\n]+>)?\(\s*(['"`])(lr-[a-z0-9-]+)\1/;
  // `phone ?? date` can be either of the two.
  const named = (expression) => (isCompound(expression) ? null : anchored.exec(expression)?.[2] ?? null);
  const variable = /(?<![$\w.])([$A-Za-z_][$\w]*)$/.exec(target)?.[1];
  if (!variable) return named(target);
  // A name declared or assigned more than once can be another element here.
  const values = [...text.matchAll(new RegExp(`(?<![$\\w.])${regexEscape(variable)}\\s*(?::[^=;\\n]+)?=(?![=>])\\s*((?:[^;\\n]|\\n\\s*(?=[?:|&.]))*)`, 'g'))];
  return values.length === 1 ? named(values[0][1]) : null;
}

/**
 * Profile `globals`: entries no `lr-*` tag owns. A `module` entry rewrites a package specifier where
 * it is provably a specifier (import/export-from, dynamic import, require, CSS @import, `<link href>`
 * and `<script src>`, a `node_modules/...` path, any string in a JSON file) and reports it anywhere
 * else; without `to` it reports every use. An `export` entry rewrites a named import or re-export from its barrel (the package root, or
 * the `./components/<family>` barrel or exact module its `module` names) to `New as Old` (or `New as
 * Local` when already aliased), so no scope analysis is needed, and reports every other use, except in
 * the `keptBy` modules, whose export of the same name stays.
 * A `css-property` entry whose `to` is one custom property rewrites the exact name; a prefix or prose
 * guidance reports. A `slot` entry is reported by the slot scan of migration-renames.mjs. An `attribute-selector` entry
 * reports attribute selectors and `getAttribute()`/`hasAttribute()` reads, never the markup that sets the attribute. A `locale-key` entry only reports, and so does a `retired-export` entry, for
 * imports from its own `module` only.
 */
export function applyGlobals(text, file, entries, { inComment, inCss, inLiteral, openingTokens, compoundTypeBefore, mentioned, project, rewrite, warn }) {
  const modules = entries.filter((entry) => entry.kind === 'module');
  const exported = entries.filter((entry) => entry.kind === 'export');
  const localeKeys = entries.filter((entry) => entry.kind === 'locale-key');
  const review = (offset, entry, member, message) =>
    warn(offset, { member, code: GLOBAL_REVIEW, target: entry.to, message });

  if (modules.length) {
    const inMarkup = (offset) => openingTokens.some((token) => offset >= token.nameEnd && offset < token.end);
    const handle = (entry, specifierStart, specifier, safe) => {
      if (entry.to === undefined) {
        review(specifierStart, entry, specifier, `${specifier} is no longer exported: ${entry.summary}`);
      } else if (safe) {
        rewrite(specifierStart, specifierStart + entry.from.length, entry.to, {
          tag: null, member: specifier, action: 'rewrite-module', target: entry.to,
          message: `Rewrite ${entry.from} to ${entry.to}: ${entry.summary}`,
        });
      } else {
        review(specifierStart, entry, specifier,
          `${specifier} is not provably a module specifier here (or is computed): ${entry.summary} Use ${entry.to}${entry.prefix ? '...' : ''} instead.`);
      }
    };
    const entryFor = (specifier) => modules.find((entry) => entry.prefix
      ? specifier.startsWith(entry.from) && !(entry.except ?? []).some((prefix) => specifier.startsWith(prefix))
      : specifier === entry.from);
    for (const match of text.matchAll(/(['"`])([^'"`\n]*?@aceshooting\/lyra-ui\/[^'"`\n]*)\1/g)) {
      if (inComment(match.index)) continue;
      const at = match[2].indexOf('@aceshooting/');
      const lead = match[2].slice(0, at);
      if (lead && !NODE_MODULES_LEAD.test(lead)) continue;
      const specifier = match[2].slice(at);
      const entry = entryFor(specifier);
      if (!entry) continue;
      const specifierStart = match.index + 1 + at;
      const before = text.slice(Math.max(0, match.index - 500), match.index);
      const context = moduleSpecifierContext(text, match.index);
      const cssImport = inCss(match.index) && /@import\s+(?:url\(\s*)?$/.test(before);
      const resource = inMarkup(match.index) && /\b(?:href|src)\s*=\s*$/.test(before);
      const safe = !specifier.includes('${') && Boolean(lead || JSON_FILE.test(file) || context || cssImport || resource);
      handle(entry, specifierStart, specifier, safe);
    }
    for (const match of text.matchAll(/@import\s+url\(\s*(@aceshooting\/lyra-ui\/[^\s)'";]+)\s*\)/g)) {
      const entry = entryFor(match[1]);
      if (inComment(match.index) || !inCss(match.index) || !entry) continue;
      handle(entry, match.index + match[0].indexOf(match[1]), match[1], true);
    }
  }

  if (exported.length) {
    const bindingsPattern = new RegExp(
      `\\b(?:import|export)\\s+(?:type\\s+)?(?:${IDENTIFIER}\\s*,\\s*)?\\{(?<body>[^{};]*)\\}\\s*from\\s*(?<quote>['"])(?<source>${regexEscape(LYRA_PACKAGE)}(?:\\/[^'"\\s]+)?)\\k<quote>`, 'g');
    const segment = new RegExp(`^(\\s*(?:type\\s+)?)(${IDENTIFIER})(\\s+as\\s+${IDENTIFIER})?\\s*$`, 'd');
    for (const match of text.matchAll(bindingsPattern)) {
      if (inComment(match.index)) continue;
      const source = canonicalSpecifier(match.groups.source);
      const bodyStart = match.index + match[0].indexOf('{') + 1;
      for (const part of match.groups.body.matchAll(/[^,]+/g)) {
        const parsed = segment.exec(part[0]);
        const named = parsed ? exported.filter((candidate) => candidate.from === parsed[2]) : [];
        const entry = named.find((candidate) => source === exportSpecifier(candidate)) ?? named[0];
        if (!entry || named.some((candidate) => candidate.keptBy?.some((module) => source === exportSpecifier({ module })))) continue;
        const nameStart = bodyStart + part.index + parsed.indices[2][0];
        if (inComment(nameStart)) continue;
        if (source === exportSpecifier(entry)) {
          rewrite(nameStart, nameStart + entry.from.length, parsed[3] ? entry.to : `${entry.to} as ${entry.from}`, {
            tag: null, member: entry.from, action: 'rewrite-export', target: entry.to,
            message: `${entry.from} no longer exists; import ${entry.to}${parsed[3] ? '' : ` as ${entry.from}`}: ${entry.summary}`,
          });
        } else {
          review(nameStart, entry, entry.from,
            `${entry.from} is not exported by ${match.groups.source} any more: ${entry.summary} Import ${entry.to} from ${exportSpecifier(entry)}.`);
        }
      }
    }
    for (const entry of exported) {
      const specifier = `${regexEscape(exportSpecifier(entry))}${entry.module === '.' ? '(?:\\/(?:ssr\\/)?all\\.js)?' : ''}`;
      const aliases = [...text.matchAll(new RegExp(`import\\s+(?:type\\s+)?\\*\\s+as\\s+(${IDENTIFIER})\\s+from\\s*(['"])${specifier}\\2`, 'g'))].map((match) => match[1]);
      const receivers = [...aliases.map(regexEscape), `import\\(\\s*['"]${specifier}['"]\\s*\\)`];
      for (const match of text.matchAll(new RegExp(`(?<![$\\w.])(?:${receivers.join('|')})\\s*\\.\\s*${regexEscape(entry.from)}(?![$\\w])`, 'g'))) {
        if (!inComment(match.index)) review(match.index + match[0].lastIndexOf(entry.from), entry, entry.from, `${entry.from} no longer exists: ${entry.summary} Use ${entry.to}.`);
      }
    }
  }

  const exportNotices = entries.filter((entry) => entry.kind === 'retired-export' || entry.kind === 'changed-export');
  if (exportNotices.length) {
    const report = (offset, entry) =>
      review(offset, entry, entry.from,
        `${exportSpecifier(entry)} ${entry.kind === 'changed-export' ? 'changed' : 'no longer exports'} ${entry.from}: ${entry.summary}`);
    const nameIn = (source, name, start) =>
      [...source.matchAll(new RegExp(`(?<![$\\w])${regexEscape(name)}(?![$\\w])`, 'g'))].find((match) => !inComment(start + match.index));
    for (const match of text.matchAll(/(['"`])(@aceshooting\/lyra-ui(?:\/[^'"`\s]+)?)\1/g)) {
      const candidates = inComment(match.index) ? [] : exportNotices.filter((entry) => exportSpecifier(entry) === canonicalSpecifier(match[2]));
      const context = candidates.length ? moduleSpecifierContext(text, match.index) : null;
      if (!context || context.sideEffect) continue;
      const before = text.slice(0, match.index);
      const clause = /\b(?:import|export)\s+(?:type\s+)?(?:[$A-Za-z_][$\w]*\s*,\s*)?\{([^{};]*)\}\s*from\s*$/.exec(before);
      const everything = /\bexport\s+(?:type\s+)?\*\s*(?:as\s+[$A-Za-z_][$\w]*\s*)?from\s*$/.test(before);
      for (const entry of candidates) {
        if (clause) {
          const start = clause.index + clause[0].indexOf('{') + 1;
          // Only the imported name counts: `other as retired` binds a name that still exists.
          for (const part of clause[1].matchAll(/[^,]+/g)) {
            const partStart = start + part.index;
            const name = nameIn(part[0].replace(/\sas\s[\s\S]*$/, ''), entry.from, partStart);
            if (name) report(partStart + name.index, entry);
          }
        } else if (everything || nameIn(text, entry.from, 0)) {
          // A namespace, dynamic import or require() can reach the name anywhere in the file.
          report(match.index + 1, entry);
        }
      }
    }
  }

  const members = entries.filter((entry) => entry.kind === 'retired-member' || entry.kind === 'deprecated-member');
  if (members.length && /\bLyraElement\b/.test(text)) {
    for (const entry of members) {
      for (const match of text.matchAll(new RegExp(`(?<![$\\w])${regexEscape(entry.from)}(?![$\\w])`, 'g'))) {
        if (inComment(match.index)) continue;
        review(match.index, entry, entry.from, `${entry.kind === 'deprecated-member' ? `LyraElement keeps ${entry.from} only for now` : `LyraElement no longer defines ${entry.from}`}: ${entry.summary}`);
      }
    }
  }

  for (const entry of entries.filter((candidate) => candidate.kind === 'css-property')) {
    const pattern = new RegExp(`${regexEscape(entry.from)}${entry.prefix ? '[\\w-]*' : '(?![\\w-])'}`, 'g');
    // An exact removed name whose guidance is itself one custom property is a mechanical rename:
    // custom properties inherit, so the replacement keeps the declaration's reach.
    const exact = !entry.prefix && /^--[\w-]+$/.test(entry.to);
    for (const match of text.matchAll(pattern)) {
      if (inComment(match.index)) continue;
      if (exact) {
        rewrite(match.index, match.index + match[0].length, entry.to, {
          tag: null, member: match[0], action: 'rewrite-css-property', target: entry.to,
          message: `Rewrite ${entry.from} to ${entry.to}: ${entry.summary}`,
        });
      } else {
        review(match.index, entry, match[0], `The custom property ${match[0]} was removed: ${entry.summary} Use ${entry.to}.`);
      }
    }
  }
  const parts = entries.filter((candidate) => candidate.kind === 'part');
  if (parts.length) {
    for (const match of text.matchAll(/::part\(([^)]*)\)/g)) {
      if (inComment(match.index)) continue;
      const names = [...match[1].matchAll(/\S+/g)];
      const type = compoundTypeBefore(text, match.index);
      for (const entry of parts) {
        const name = names.find((candidate) => candidate[0] === entry.from);
        if (!name || !(type === entry.tag || (!type && mentioned.has(entry.tag)))) continue;
        review(match.index + '::part('.length + name.index, entry, entry.from, `The ${entry.tag} part ${entry.from} changed: ${entry.summary} ${entry.to}`);
      }
    }
  }

  for (const entry of entries.filter((candidate) => candidate.kind === 'attribute-selector')) {
    const name = regexEscape(entry.from);
    const report = (offset) => review(offset, entry, entry.from, `${entry.tag} no longer writes the attribute ${entry.from} itself: ${entry.summary} ${entry.to}`);
    for (const match of text.matchAll(new RegExp(`\\[\\s*${name}(?=\\s*(?:[~|^$*]?=|\\]))`, 'g'))) {
      // In a script, `[name]` outside a string is an array; in a tag it is an Angular binding, which sets the property.
      if (inComment(match.index) || (SCRIPT_FILE.test(file) && !inLiteral(match.index) && !inCss(match.index))) continue;
      const element = openingTokens.find((token) => match.index >= token.nameEnd && match.index < token.end);
      if (element && parseTagAttributes(text, element).some((attribute) => attribute.nameStart === match.index)) continue;
      const type = compoundTypeBefore(text, match.index);
      if (type === entry.tag || (!type && mentioned.has(entry.tag))) report(match.index + match[0].length - entry.from.length);
    }
    for (const match of text.matchAll(new RegExp(`\\.\\s*(?:get|has)Attribute\\s*\\(\\s*(['"\`])${name}\\1`, 'g'))) {
      if (!inComment(match.index) && mentioned.has(entry.tag)) report(match.index + match[0].length - 1 - entry.from.length);
    }
  }

  const ownStrings = [...text.matchAll(/\b(?:registerLyraLocale|bridgeLyraLocale)\b|\.strings\b|@aceshooting\/lyra-ui/g)].some((match) => !inComment(match.index));
  if (localeKeys.length && (ownStrings || project?.registersLocale)) {
    // Several components can move one key to keys of their own, so one place gets one report for all of them.
    for (const from of new Set(localeKeys.map((entry) => entry.from))) {
      // A tag-scoped key is still read by other components, so it counts where the scanned files use that tag.
      // Its catalog can be a file of its own that names neither the tag nor the package.
      const candidates = localeKeys.filter((entry) => entry.from === from && (entry.tag ? (project?.mentioned ?? mentioned).has(entry.tag) : ownStrings));
      if (!candidates.length) continue;
      for (const match of text.matchAll(new RegExp(`(?<![$\\w.-])${regexEscape(from)}(?![$\\w-])`, 'g'))) {
        const before = text[match.index - 1] ?? '';
        const after = text.slice(match.index + from.length, match.index + from.length + 12);
        const quoted = /['"`]/.test(before) && /^['"`]/.test(after);
        if (inComment(match.index) || !(quoted || /^\s*:/.test(after))) continue;
        const owner = candidates.length > 1 ? stringsOwner(text, match.index, openingTokens) : null;
        const own = candidates.filter((entry) => entry.tag === owner);
        const entries = own.length ? own : candidates;
        const targets = entries.flatMap((entry) => entry.to ?? []);
        review(match.index, { to: targets.length ? targets.join(' | ') : undefined }, from, entries.map((entry) => {
          const instead = entry.to ? `use ${entry.to}` : 'it has no replacement';
          return entry.tag
            ? `${entry.tag} no longer reads the localization key ${from}; ${instead}: ${entry.summary}`
            : `The localization key ${from} was removed; ${instead}: ${entry.summary}`;
        }).join(' '));
      }
    }
  }
}
