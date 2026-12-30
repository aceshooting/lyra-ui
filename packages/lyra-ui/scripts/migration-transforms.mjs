// Upstream and local migration transformations driven by validated contracts.

import { AUTO_CLASSIFICATIONS, invariant } from './migration-contract.mjs';
import {
  assessImperativeDefaults,
  boundMemberName,
  boundTagAttributes,
  camelCase,
  commentRanges,
  defaultValueText,
  ecosystemForTag,
  finalizeEdits,
  htmlTemplateStyleRanges,
  insideRanges,
  insideTemplateExpression,
  isDynamicAttribute,
  kebabCase,
  lineStarts,
  localMigrationKey,
  namedRule,
  normalizedAttributeName,
  originLabel,
  pairedMarkupTokens,
  parseTagAttributes,
  quotedRangeContaining,
  renamedBinding,
  reportEntry,
  scanAllOpeningTags,
  scanApiTagReferences,
  scanCommentRanges,
  scanDirectElementChildren,
  scanImports,
  scanLocalMigrationHazards,
  scanMarkupTags,
  serializeAttribute,
  splitTagMessage,
  parseNamedModuleBindings,
  stripTrailingModuleTrivia,
  unquotedValueText,
} from './migration-analysis.mjs';
import { migrateRenameText } from './migration-renames.mjs';
import {
  SHOELACE_VALIDATION_STATES,
  UTILITY_SYMBOL_ROUTES,
  isUpstreamUtilitySubpath,
  lookupUpstreamClass,
  resolveUpstreamAssetRoute,
  scanClassTokens,
  scanCssUrlImports,
} from './migration-upstream-assets.mjs';
import { blankRanges, quotedEnd } from './migration-lexer.mjs';
import { lookupUpstreamToken, scanUpstreamTokenRoutes } from './migration-token-routes.mjs';

const TRANSLATIONS_PACKAGE = '@aceshooting/lyra-translations';

/**
 * Body ranges `[start, end)` of every `css` tagged template outside a comment. The tag rewriter
 * treats these bodies exactly like standalone CSS (and like `<style>` inside an `html` template),
 * so a selector keyed on a mapped upstream tag is renamed instead of silently matching nothing.
 */
function cssTemplateRanges(text, ignoredRanges) {
  const ranges = [];
  for (const match of text.matchAll(/\bcss\s*`/g)) {
    if (insideRanges(match.index, ignoredRanges)) continue;
    const backtick = match.index + match[0].length - 1;
    const quoted = quotedRangeContaining(text, backtick);
    if (!quoted || quoted[0] !== backtick) continue;
    ranges.push([backtick + 1, quoted[1] - 1]);
  }
  return ranges;
}

/** CSS comments inside the given template bodies, which `commentRanges()` reads as string text. */
function templateCssCommentRanges(text, ranges) {
  const comments = [];
  for (const [start, end] of ranges) {
    const body = text.slice(start, end);
    for (const match of body.matchAll(/\/\*[\s\S]*?(?:\*\/|$)/g)) {
      comments.push([start + match.index, start + match.index + match[0].length]);
    }
  }
  return comments;
}

/** A tag in type-selector position: not part of a class, id, attribute value or longer name. */
const TYPE_SELECTOR_TAG = /(?<![\w\-.#:=["'\\])(?<tag>(?:wa|sl)-[a-z][a-z0-9-]*)(?![\w-])/g;

/**
 * Element-scoped selector calls with a receiver (`el.closest('wa-dialog')`,
 * `this.shadowRoot?.querySelectorAll('wa-tab-group > wa-tab')`). A bare or `document`-rooted call
 * is the API-reference scanner's, which proves that `document`/`querySelector` is not a shadowing
 * local binding; a member call on any other receiver is always a DOM query.
 */
const RECEIVER_SELECTOR_CALL =
  /(?:\?\.|\.)\s*(?:querySelector|querySelectorAll|closest|matches)\s*(?:<[^>\n]+>)?\(\s*(?<quote>['"`])(?<selector>[^'"`$\\\n]*)\k<quote>/g;
const DOCUMENT_RECEIVER = /(?<![\w$.])(?:(?:window|globalThis)\s*\.\s*)?document\s*[?!]?\s*$/;

/**
 * The validation-attribute selectors (`[data-user-invalid]`) attached to the compound selector that
 * starts at `tagEnd` and stops at the first combinator, comma, block or pseudo-element at depth 0.
 */
function compoundValidationAttributes(text, tagEnd, limit) {
  const found = [];
  let depth = 0;
  for (let index = tagEnd; index < limit; index += 1) {
    const char = text[index];
    if (char === '(') depth += 1;
    else if (char === ')') {
      if (depth === 0) break;
      depth -= 1;
    } else if (depth === 0 && (/[\s,>+~{]/.test(char) || text.startsWith('::', index))) break;
    else if (char === '[') {
      const close = text.indexOf(']', index);
      if (close === -1 || close >= limit) break;
      const match = /^\[\s*(?<attribute>data-[a-z-]+)\s*\]$/.exec(text.slice(index, close + 1));
      if (match && Object.hasOwn(SHOELACE_VALIDATION_STATES, match.groups.attribute)) {
        found.push({ start: index, end: close + 1, attribute: match.groups.attribute });
      }
      index = close;
    }
  }
  return found;
}

/** The CSS custom state names a migration target documents. */
function documentedStates(mapping) {
  return new Set((mapping.target?.surface?.cssStates ?? []).map((state) => state.name));
}

/** Whether an import names the package itself or an entry that registers every component. */
function isRegistrationRoot(imported) {
  // A stylesheet cannot register elements, whatever it names.
  if (imported.kind === 'css-import') return false;
  return !imported.subpath || resolveUpstreamAssetRoute(imported.subpath)?.kind === 'registry';
}


/**
 * Tags whose migrated Lyra target intentionally diverges from upstream at the *runtime default*
 * level in a way no static surface/member diff can see: `<lr-animation>`/`<lr-animated-image>`
 * respect prefers-reduced-motion by default and therefore freeze/snap their animation whenever
 * the OS/browser reports `prefers-reduced-motion: reduce`, while the mirrored upstream component
 * does not add that behavior. The divergence applies to every migrated instance unconditionally
 * (it does not depend on the markup's attributes the way `wa-random-content`'s multi-flag review
 * does), so this is a flat tag set rather than a contextual scanner, and it is intentionally kept
 * independent of `CONDITIONAL_BEHAVIOR_REVIEW_TAGS`/the inventory's `parity.behaviorReviewFlags`
 * gate -- see `reducedMotionReviewMessage()`.
 */
const REDUCED_MOTION_REVIEW_TAGS = new Set([
  'wa-animation',
  'sl-animation',
  'wa-animated-image',
  'sl-animated-image',
]);

const ICON_VOCABULARY_REVIEW_TAGS = new Set([
  'wa-icon',
  'sl-icon',
  'sl-icon-button',
]);

function reducedMotionReviewMessage(upstreamTag) {
  return (
    `${upstreamTag} does not freeze or snap its animation under prefers-reduced-motion: reduce. ` +
    'The migrated Lyra target respects prefers-reduced-motion by default and does exactly that ' +
    'automatically. Review whether the migrated element should keep animating for users who asked ' +
    'for less motion, or set ignore-reduced-motion to preserve upstream playback under ' +
    'that preference.'
  );
}

/**
 * The opt-in resolver preset that restores each upstream's default icon vocabulary: Shoelace
 * resolves Bootstrap Icons by default, Web Awesome resolves Font Awesome. Registering it under
 * `'default'` is an application-level decision (CDN or self-hosted, kit code), so the codemod
 * names the call instead of inserting it.
 */
function iconVocabularyPreset(upstreamTag) {
  return upstreamTag.startsWith('sl-')
    ? {
        vocabulary: 'Bootstrap Icons',
        call: "registerBootstrapIconLibrary({ name: 'default' })",
        module: '@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js',
        extra: ' (pass basePath to self-host)',
      }
    : {
        vocabulary: 'Font Awesome',
        call: "registerFontAwesomeIconLibrary({ name: 'default' })",
        module: '@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js',
        extra: ' (add kitCode for Pro families)',
      };
}

function iconVocabularyReviewMessage(upstreamTag) {
  const preset = iconVocabularyPreset(upstreamTag);
  return (
    `${upstreamTag}'s icon-name vocabulary is not bundled with Lyra. The default library includes ` +
    'only add, check, close, search, menu, chevron-left, chevron-right, chevron-down, calendar, ' +
    'command, and trash; any other migrated name renders no glyph. To keep the upstream ' +
    `${preset.vocabulary} names, call ${preset.call} from ${preset.module} once at startup` +
    `${preset.extra}; otherwise register the required vocabulary with ` +
    `registerIconLibrary('default', { resolver }) or replace each name explicitly.`
  );
}

function warningCode(mapping) {
  if (!mapping) return 'UNKNOWN_UPSTREAM_TAG';
  if (mapping.classification === 'warning-required') return 'WARNING_REQUIRED';
  if (mapping.classification === 'conceptual-only') return 'CONCEPTUAL_MAPPING';
  return 'UNSUPPORTED_MAPPING';
}

function scanAliasedRewriteReviews(text, contract, ignoredRanges) {
  const reviews = new Map();
  const addUse = (mapping, tagStart, alias, offset, upstreamMember, target, message) => {
    const record = reviews.get(mapping.upstreamTag) ?? { mapping, aliases: [], uses: [] };
    if (!reviews.has(mapping.upstreamTag)) reviews.set(mapping.upstreamTag, record);
    if (!record.aliases.some((entry) => entry.tagStart === tagStart)) {
      record.aliases.push({ tagStart, alias });
    }
    const key = `${offset}:${upstreamMember}:${target}`;
    if (!record.uses.some((entry) => entry.key === key)) {
      record.uses.push({ key, offset, alias, upstreamMember, target, message });
    }
  };

  for (const mapping of contract.mappings.values()) {
    if (!AUTO_CLASSIFICATIONS.has(mapping.classification)) continue;
    const escapedTag = mapping.upstreamTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const declaration = new RegExp(
      `\\b(?:const|let|var)\\s+(?<alias>[$A-Z_a-z][$\\w]*)\\s*=\\s*` +
        `(?:document\\.)?querySelector(?:<[^>\\n]+>)?\\(\\s*(['"])${escapedTag}\\2\\s*\\)`,
      'g',
    );
    for (const match of text.matchAll(declaration)) {
      if (insideRanges(match.index, ignoredRanges)) continue;
      const alias = match.groups.alias;
      const tagStart = match.index + match[0].lastIndexOf(mapping.upstreamTag);
      const afterDeclaration = match.index + match[0].length;
      const escapedAlias = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const owner = `(?<![$\\w])${escapedAlias}\\s*(?:\\?\\.|!\\s*\\.|\\.)\\s*`;

      for (const [section, suffix] of [
        ['methods', '(?=\\s*\\()'],
        ['properties', '(?=\\s*(?:=|\\.|\\?|;|$))'],
      ]) {
        for (const rule of mapping.rewrites[section]) {
          const member = rule.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const regex = new RegExp(`${owner}(?<member>${member})${suffix}`, 'g');
          regex.lastIndex = afterDeclaration;
          for (let use = regex.exec(text); use; use = regex.exec(text)) {
            const offset = use.index + use[0].lastIndexOf(use.groups.member);
            if (insideRanges(offset, ignoredRanges)) continue;
            addUse(
              mapping,
              tagStart,
              alias,
              offset,
              rule.from,
              rule.to,
              `Aliased ${section} member ${alias}.${rule.from} must be migrated with its selector.`,
            );
          }
        }
      }

      for (const rule of mapping.rewrites.events) {
        const member = rule.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(
          `${owner}(?:add|remove)EventListener\\(\\s*(['"])(?<member>${member})\\1`,
          'g',
        );
        regex.lastIndex = afterDeclaration;
        for (let use = regex.exec(text); use; use = regex.exec(text)) {
          const offset = use.index + use[0].lastIndexOf(use.groups.member);
          if (insideRanges(offset, ignoredRanges)) continue;
          addUse(
            mapping,
            tagStart,
            alias,
            offset,
            rule.from,
            rule.to,
            `Aliased event ${alias}.${rule.from} must be migrated with its selector.`,
          );
        }
      }

      for (const rule of mapping.rewrites.attributes) {
        const member = rule.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(
          `${owner}(?:get|set|has|toggle|remove)Attribute\\(\\s*(['"])(?<member>${member})\\1`,
          'g',
        );
        regex.lastIndex = afterDeclaration;
        for (let use = regex.exec(text); use; use = regex.exec(text)) {
          const offset = use.index + use[0].lastIndexOf(use.groups.member);
          if (insideRanges(offset, ignoredRanges)) continue;
          addUse(
            mapping,
            tagStart,
            alias,
            offset,
            rule.from,
            rule.to,
            `Aliased attribute ${alias}.${rule.from} must be migrated with its selector.`,
          );
        }
      }
    }
  }
  return reviews;
}

function scanDynamicDefaultReviews(text, markupTokens, contract, unsafe) {
  const reviews = new Map();
  for (const token of [...markupTokens, ...unsafe]) {
    if (token.closing) continue;
    const mapping = contract.mappings.get(token.tag);
    if (!AUTO_CLASSIFICATIONS.has(mapping?.classification)) continue;
    if (token.attributeQuote === null) {
      const record = reviews.get(mapping.upstreamTag) ?? { mapping, uses: [] };
      reviews.set(mapping.upstreamTag, record);
      record.uses.push({
        offset: token.nameStart, upstreamMember: null, target: mapping.targetTag, message: splitTagMessage,
      });
      continue;
    }
    if (!mapping.rewrites.defaults.length) continue;
    const attributes = boundTagAttributes(text, token);
    for (const rule of mapping.rewrites.defaults) {
      if (rule.action !== 'replace-value') continue;
      const variants = new Set([rule.member, kebabCase(rule.member), camelCase(rule.member)]);
      const attribute = attributes.find((entry) =>
        variants.has(boundMemberName(entry.rawName)),
      );
      if (!attribute || !isDynamicAttribute(attribute)) continue;
      const record = reviews.get(mapping.upstreamTag) ?? { mapping, uses: [] };
      if (!reviews.has(mapping.upstreamTag)) reviews.set(mapping.upstreamTag, record);
      record.uses.push({
        offset: attribute.valueStart ?? attribute.nameStart,
        upstreamMember: rule.member,
        target: String(rule.to),
        message:
          `The ${rule.member} value is dynamic; migrate ${String(rule.from)} to ${String(rule.to)} ` +
          'at its source before changing this component mapping.',
      });
    }
  }
  return reviews;
}

/** Writes that a renamed element accepts only in part. The tag is renamed; each write is reported. */
const MEMBER_WRITE_REVIEWS = Object.freeze([
  {
    upstreamTag: 'wa-popover',
    className: 'WaPopover',
    member: 'anchor',
    target: 'virtualElement',
    message:
      'lr-popover takes only an element or null in anchor. Assign a virtual element, an object with getBoundingClientRect(), to virtualElement; leave a DOM element on anchor.',
  },
]);

function scanMemberWriteReviews(text, markupTokens, contract, ignoredRanges) {
  return MEMBER_WRITE_REVIEWS.flatMap((review) => {
    const { upstreamTag, className, member } = review;
    if (!AUTO_CLASSIFICATIONS.has(contract.mappings.get(upstreamTag)?.classification)) return [];
    if (!new RegExp(`(?<![\\w-])${upstreamTag}(?![\\w-])|\\b${className}\\b`).test(text)) return [];
    const offsets = [];
    const ignoredWrites = [...ignoredRanges];
    for (const token of markupTokens) {
      if (token.closing) continue;
      const attributes = token.tag === upstreamTag ? boundTagAttributes(text, token) : parseTagAttributes(text, token);
      for (const attribute of attributes) {
        const { rawName, nameStart, nameEnd } = attribute;
        // A binding name like .anchor is not a script write. Keep inline handlers and Lit expressions visible.
        if (!rawName.startsWith('${')) ignoredWrites.push([nameStart, nameEnd]);
        if (token.tag !== upstreamTag || rawName.startsWith('?') || boundMemberName(rawName) !== member) continue;
        if (attribute.valueKind !== 'boolean' || isDynamicAttribute(attribute)) offsets.push(nameStart);
      }
    }
    const script = blankRanges(text, ignoredWrites.sort((left, right) => left[0] - right[0]));
    const bracket = `(?<=[\\w$)\\]!])\\s*\\[\\s*(['"\`])${member}\\1\\s*\\]`;
    const write = new RegExp(`(?:\\.\\s*${member}|${bracket})\\s*=(?![=>])`, 'g');
    // Quoted examples are reported too: an apostrophe in text and a handler attribute look the same as a string.
    for (const match of script.matchAll(write)) {
      offsets.push(match.index + match[0].search(/\S/));
    }
    return offsets.map((offset) => ({ ...review, offset }));
  });
}

const RANDOM_CONTENT_BEHAVIOR_MESSAGES = Object.freeze({
  'host-layout':
    'Web Awesome uses display: contents while Lyra uses a block host with a shadow base; review inline placement and host-authored layout CSS.',
  'multi-item-layout':
    'Lyra owns the simultaneous-item flex/wrap/gap context inside its shadow base instead of leaving it on the host.',
  'unique-retry-bound':
    'Web Awesome promises non-repeating unique selection while Lyra uses a bounded retry and can eventually repeat.',
  'forwarded-slot-candidates':
    'Lyra flattens a direct forwarding slot into projected candidates while Web Awesome treats only its direct element child as the candidate.',
  'autoplay-semantics':
    'Lyra stops autoplay for reduced motion, keeps timer ticks silent, does not pause on hover, and exposes a localized paused control/state/event absent upstream.',
});

function scanConditionalBehaviorReviews(text, markupTokens, ignoredRanges, contract) {
  const reviews = new Map();
  const pairs = pairedMarkupTokens(markupTokens);
  for (const opening of markupTokens) {
    if (opening.closing || opening.tag !== 'wa-random-content') continue;
    const mapping = contract.mappings.get(opening.tag);
    if (!AUTO_CLASSIFICATIONS.has(mapping?.classification) || !mapping.parity.behaviorReviewFlags.length) continue;

    const attributes = parseTagAttributes(text, opening);
    const attribute = (name) => attributes.find((candidate) => normalizedAttributeName(candidate) === name);
    const closing = pairs.get(opening.start);
    const children = closing
      ? scanDirectElementChildren(text, opening.end + 1, closing.start, ignoredRanges)
      : { directTags: [], dynamicDirectContent: !opening.selfClosing };
    const flags = [];
    const hasCandidates = children.directTags.length > 0 || children.dynamicDirectContent;
    if (hasCandidates) flags.push('host-layout');

    const items = attribute('items');
    const dynamicItems = items ? isDynamicAttribute(items) : false;
    const itemCount = !items || items.value === null ? 1 : Number(items.value);
    if (dynamicItems || (Number.isFinite(itemCount) && itemCount > 1)) {
      flags.push('multi-item-layout');
    }

    const mode = attribute('mode');
    const dynamicMode = mode ? isDynamicAttribute(mode) : false;
    const effectiveItems = Number.isFinite(itemCount) ? Math.max(1, Math.trunc(itemCount)) : 1;
    const uniqueMode = !mode || dynamicMode || mode.value === 'unique';
    if (
      uniqueMode &&
      (dynamicMode || children.dynamicDirectContent || children.directTags.length > effectiveItems)
    ) {
      flags.push('unique-retry-bound');
    }
    if (children.directTags.includes('slot') || children.dynamicDirectContent) {
      flags.push('forwarded-slot-candidates');
    }
    if (attribute('autoplay')) flags.push('autoplay-semantics');

    const uniqueFlags = flags.filter(
      (flag, index) =>
        mapping.parity.behaviorReviewFlags.includes(flag) && flags.indexOf(flag) === index,
    );
    if (!uniqueFlags.length) continue;
    reviews.set(opening.start, {
      flags: uniqueFlags,
      message:
        `Review ${mapping.upstreamTag} before relying on the migrated behavior: ` +
        uniqueFlags.map((flag) => `${flag}: ${RANDOM_CONTENT_BEHAVIOR_MESSAGES[flag]}`).join(' '),
    });
  }
  return reviews;
}

function memberAction(section) {
  const singular = {
    attributes: 'attribute',
    properties: 'property',
    events: 'event',
    slots: 'slot',
    parts: 'part',
    cssProperties: 'css-property',
    methods: 'method',
  };
  return `rewrite-${singular[section]}`;
}

function targetImport(component) {
  if (typeof component.registrationRoute === 'string') {
    return `@aceshooting/lyra-ui/${component.registrationRoute.slice(2)}`;
  }
  return `@aceshooting/lyra-ui/${component.registrationModule
    .replace(/^src\//, '')
    .replace(/\.ts$/, '.js')}`;
}

function registrationClosure(contract, upstreamTags) {
  const targets = new Map();
  for (const upstreamTag of upstreamTags ?? []) {
    const mapping = contract.mappings.get(upstreamTag);
    if (!mapping || !AUTO_CLASSIFICATIONS.has(mapping.classification) || !mapping.target) continue;
    targets.set(mapping.targetTag, mapping.target);
  }
  const rootIncluded = [...targets.values()].some((component) => component.rootIncluded !== false);
  const granular = [...targets.values()]
    .filter((component) => component.rootIncluded === false)
    .map(targetImport)
    .sort();
  return [...(rootIncluded ? ['@aceshooting/lyra-ui/all.js'] : []), ...granular];
}

function deepImportTag(specifier, ecosystem) {
  const match = specifier.match(/\/components\/([a-z0-9-]+)\/(?:\1(?:\.component)?|index)\.(?:js|mjs)$/);
  return match ? `${ecosystem === 'webawesome' ? 'wa' : 'sl'}-${match[1]}` : null;
}

function packageProvidesMapping(imported, mapping) {
  return Boolean(
    mapping &&
    (!mapping.source?.tier || imported.tiers.has(mapping.source.tier)),
  );
}

function mappingMessage(mapping) {
  if (!mapping) return 'No pinned inventory mapping exists for this upstream tag.';
  return mapping.rationale || `The ${mapping.classification} mapping requires manual review.`;
}

function migrateLocalText(original, contract, options) {
  const file = options.file ?? '<memory>';
  const origin = options.origin;
  const profiles = contract.localMigrations.get(origin);
  invariant(profiles, `unknown local migration origin ${String(origin)}`);
  const starts = lineStarts(original);
  const ignoredRanges = scanCommentRanges(original, file);
  const unsafe = [];
  const openingTokens = scanAllOpeningTags(original, ignoredRanges, { unsafe, file }).filter((token) => profiles.has(token.tag));
  const hazards = scanLocalMigrationHazards(original, profiles, ignoredRanges, openingTokens);
  const blocked = new Set([...(options.blockedLocalMigrations ?? []), ...hazards.blocked]);
  const edits = [];
  const changes = [];
  const warnings = [];
  const entry = (offset, tag, action, target, message, warningCode = null, upstreamMember = null) =>
    reportEntry({
      textStarts: starts,
      file,
      offset,
      origin,
      upstreamTag: tag,
      upstreamMember,
      action,
      target,
      warningCode,
      message,
    });

  for (const use of hazards.uses) {
    warnings.push(entry(use.offset, use.tag, 'manual-review', use.tag, use.message, use.warningCode));
  }
  for (const { tag, nameStart } of unsafe) {
    if (profiles.has(tag)) warnings.push(entry(nameStart, tag, 'manual-review', tag, splitTagMessage, 'DYNAMIC_VALUE_REVIEW'));
  }
  for (const token of openingTokens) {
    const profile = profiles.get(token.tag);
    const key = localMigrationKey(origin, token.tag);
    if (blocked.has(key)) {
      warnings.push(
        entry(
          token.nameStart,
          token.tag,
          'manual-review',
          token.tag,
          `${token.tag} remains unchanged because the scanned target set contains an aliased or dynamic value requiring review.`,
          'MAPPING_REVIEW_BLOCKED',
        ),
      );
      continue;
    }
    const attributes = boundTagAttributes(original, token);
    const present = new Set(attributes.map(normalizedAttributeName));
    const insertions = [];
    for (const rule of profile.defaults) {
      if (present.has(rule.member.toLowerCase())) continue;
      insertions.push(serializeAttribute(rule.member, rule.value, token));
      changes.push(
        entry(
          token.end,
          token.tag,
          'insert-default',
          `${rule.member}=${String(rule.value)}`,
          `Insert ${rule.member} to preserve the Lyra ${originLabel(origin)} default.`,
          null,
          rule.member,
        ),
      );
    }
    if (insertions.length > 0) {
      const insertionOffset = original[token.end - 1] === '/' ? token.end - 1 : token.end;
      edits.push({ start: insertionOffset, end: insertionOffset, replacement: ` ${insertions.join(' ')}` });
    }
  }

  changes.sort((left, right) => left.line - right.line || left.column - right.column || left.action.localeCompare(right.action));
  warnings.sort((left, right) => left.line - right.line || left.column - right.column || left.warningCode.localeCompare(right.warningCode));
  return {
    content: finalizeEdits(original, edits),
    changes,
    warnings,
    usage: {
      webawesome: { automatic: 0, manual: 0 },
      shoelace: { automatic: 0, manual: 0 },
    },
    blockedMappings: new Set(),
    blockedEcosystems: new Set(),
    bareImportEcosystems: new Set(),
    blockedLocalMigrations: blocked,
  };
}

/**
 * Finds `wa-*`/`sl-*` references in the four places `migrateText()` deliberately does not rewrite,
 * so they can at least be reported. See the call site for why each one is dangerous when silent.
 *
 * Scoped narrowly on purpose: every pattern here targets a context the tag rewriter provably skips
 * (CSS-in-JS template bodies, `::slotted()`, a selector string reached through a receiver, and
 * custom-property names), so a reference is never both rewritten and warned about.
 */
export function scanUnrewrittenUpstreamReferences(text) {
  const found = [];
  const seen = new Set();
  const cssBlocks = [...text.matchAll(/\bcss`/g)].map((match) => {
    const backtick = match.index + match[0].length - 1;
    const end = quotedEnd(text, backtick);
    return [backtick + 1, text[end - 1] === '`' ? end - 1 : end];
  }).filter(([start, end]) => end > start);
  // Names in comments (JavaScript, HTML, and CSS ones inside a css`` template) reach nothing.
  const comments = [...commentRanges(text), ...templateCssCommentRanges(text, cssBlocks)];
  const push = (offset, upstreamTag, member, code, target, message) => {
    const key = `${offset}:${code}`;
    if (seen.has(key) || insideRanges(offset, comments)) return;
    seen.add(key);
    found.push({ offset, upstreamTag, member, code, target, message });
  };
  // Type-selector position only, so an author's `.wa-card` class or `#wa-card` id is not a tag.
  const TAG = TYPE_SELECTOR_TAG;

  // 1. Tag selectors inside a `css` tagged template. Lit is this library's own idiom, so
  //    `static styles = css\`\`` is exactly where a migrating consumer's tag selectors live --
  //    "standalone CSS is in scope but CSS-in-JS is not" inverts the likelihood.
  for (const [bodyStart, bodyEnd] of cssBlocks) {
    for (const match of text.slice(bodyStart, bodyEnd).matchAll(TAG)) {
      const tag = match.groups.tag;
      push(
        bodyStart + match.index,
        tag,
        'css-template',
        'CSS_IN_JS_SELECTOR_REVIEW',
        tag,
        `\`${tag}\` appears in a css\`\` template and was NOT rewritten. A rule keyed on a tag that no longer exists matches nothing, silently. Rename the selector by hand.`,
      );
    }
  }

  // 2. ::slotted(wa-*) anywhere, including standalone CSS.
  for (const match of text.matchAll(/::slotted\(\s*([^)]*)\)/g)) {
    for (const inner of match[1].matchAll(TAG)) {
      const tag = inner.groups.tag;
      push(
        match.index + match[0].indexOf(inner.groups.tag),
        tag,
        '::slotted',
        'SLOTTED_SELECTOR_REVIEW',
        tag,
        `\`::slotted(${tag})\` was NOT rewritten and will match nothing after the migration. Rename it by hand.`,
      );
    }
  }

  // 3. Selector strings reached through a `this`-rooted receiver. The rewriter anchors on a bare or
  //    `document.`-prefixed call, so `this.querySelectorAll('wa-option')` and
  //    `this.shadowRoot?.querySelector('wa-card')` -- the two commonest forms inside a component --
  //    slipped through and would start returning null.
  //
  //    Deliberately restricted to `this`, `this.shadowRoot` and `this.renderRoot` rather than any
  //    receiver. The rewriter refuses a SHADOWED `document`/`querySelector` binding on purpose (a
  //    local named `document` is provably not a DOM query), and warning there would be a false
  //    positive on correct code. `this` is the one receiver that can never be a local binding, so
  //    a query through it is always a real DOM query.
  const CALL = /\bthis(?:\s*\??\.\s*(?:shadowRoot|renderRoot))?\s*\??\.\s*(?:querySelector|querySelectorAll|closest|matches)\s*(?:<[^>\n]+>)?\(\s*(['"`])(?<selector>[^'"`]*)\1/g;
  for (const match of text.matchAll(CALL)) {
    const selectorOffset = match.index + match[0].lastIndexOf(match.groups.selector);
    for (const inner of match.groups.selector.matchAll(TAG)) {
      const tag = inner.groups.tag;
      push(
        selectorOffset + inner.index,
        tag,
        'selector-string',
        'SELECTOR_STRING_REVIEW',
        tag,
        `\`${tag}\` appears in a DOM selector string that was NOT rewritten. The query will return null after the migration rather than throwing. Rename it by hand.`,
      );
    }
  }

  // 4. Upstream custom properties without a reviewed route (fixtures/upstream-token-routes.json).
  //    Routed ones are rewritten by migrateText() and filtered out at the call site.
  //    A name the file also DECLARES is the consumer's own property that merely happens to share
  //    the prefix, not an upstream token they are consuming; warning on it would be a false
  //    positive. Same "reads but never declares" discriminator check-manifest-coverage.mjs uses.
  const declaredHere = new Set(
    [...text.matchAll(/(?<![\w-])(--(?:wa|sl)-[a-z0-9-]+)\s*:/g)]
      .filter((match) => !insideRanges(match.index, comments))
      .map((match) => match[1]),
  );
  // Not preceded by a word character: `card--wa-large` is the author's own BEM modifier.
  for (const match of text.matchAll(/(?<![\w-])--(?<ecosystem>wa|sl)-[a-z0-9-]+/g)) {
    const token = match[0];
    if (declaredHere.has(token)) continue;
    const hint = lookupUpstreamToken(token)?.note;
    push(
      match.index,
      `${match.groups.ecosystem}-tokens`,
      'custom-property',
      'UPSTREAM_TOKEN_REVIEW',
      token,
      `\`${token}\` is an upstream design token with no exact Lyra equivalent, and was left as-is${hint ? `: ${hint}` : ''}. A var() naming a token that no longer exists falls back to its second argument, or to nothing -- silently. Map it by hand against llms/tokens.md; note the spacing scales are offset by one step, so renaming by name alone tightens every gap.`,
    );
  }

  return found;
}

export function migrateText(original, contract, options = {}) {
  if (options.origin && contract.renameProfiles?.has(options.origin)) return migrateRenameText(original, contract, options);
  if (options.origin) return migrateLocalText(original, contract, options);
  const file = options.file ?? '<memory>';
  const rewriteBarePackages = options.rewriteBarePackages ?? new Set();
  const rootRegistrationMappings = options.rootRegistrationMappings ?? new Map();
  const starts = lineStarts(original);
  const ignoredRanges = scanCommentRanges(original, file);
  const htmlStyleRanges = htmlTemplateStyleRanges(original);
  const cssTemplates = cssTemplateRanges(original, ignoredRanges);
  const cssTemplateComments = templateCssCommentRanges(original, cssTemplates);
  const unsafe = [];
  const markupTokens = scanMarkupTags(original, ignoredRanges, { unsafe, file });
  const allOpeningTokens = scanAllOpeningTags(original, ignoredRanges);
  const apiReferences = scanApiTagReferences(original, ignoredRanges, options.domFactoryBindings);
  const aliasReviews = scanAliasedRewriteReviews(original, contract, ignoredRanges);
  const dynamicDefaultReviews = scanDynamicDefaultReviews(original, markupTokens, contract, unsafe);
  const conditionalBehaviorReviews = scanConditionalBehaviorReviews(
    original,
    markupTokens,
    ignoredRanges,
    contract,
  );
  const imports = [
    ...scanImports(original, ignoredRanges, contract),
    ...scanCssUrlImports(original, contract, (offset) => insideRanges(offset, ignoredRanges)),
  ].sort((left, right) => left.start - right.start);
  const bareImportPackages = new Set(
    imports.filter((imported) => imported.sideEffect && isRegistrationRoot(imported)).map((imported) => imported.packageName),
  );
  const blockedMappings = new Set([
    ...(options.blockedMappings ?? []),
    ...aliasReviews.keys(),
    ...dynamicDefaultReviews.keys(),
  ]);
  const imperativeDefaultReviews = apiReferences.flatMap((reference) => {
    if (reference.kind !== 'construction') return [];
    const mapping = contract.mappings.get(reference.tag);
    const defaults = mapping?.rewrites.defaults.filter((rule) => rule.action === 'insert-if-absent') ?? [];
    if (!mapping || !AUTO_CLASSIFICATIONS.has(mapping.classification) || defaults.length === 0) return [];
    const assessment = assessImperativeDefaults(original, reference, defaults);
    if (assessment.safe) return [];
    blockedMappings.add(mapping.upstreamTag);
    return [{ reference, mapping, defaults, missing: assessment.missing }];
  });
  const registrationBlockedMappings = new Set(options.registrationBlockedMappings ?? []);
  const blockedEcosystems = new Set(options.blockedEcosystems ?? []);
  for (const imported of imports) {
    if (imported.sideEffect) continue;
    const upstreamTag = imported.subpath
      ? deepImportTag(imported.specifier, imported.ecosystem)
      : null;
    const mapping = upstreamTag ? contract.mappings.get(upstreamTag) : null;
    if (mapping && AUTO_CLASSIFICATIONS.has(mapping.classification)) {
      blockedMappings.add(mapping.upstreamTag);
    } else if (isRegistrationRoot(imported)) {
      blockedEcosystems.add(imported.ecosystem);
    }
  }
  // An item works only inside the parent of its own library, so it waits for a parent that is renamed by hand.
  for (const tag of new Set([...markupTokens, ...apiReferences].map((use) => use.tag))) {
    const parent = contract.mappings.get(tag);
    const item = contract.mappings.get(tag.endsWith('-radio-group') ? tag.slice(0, -'-group'.length) : `${tag}-item`);
    if (!parent || !AUTO_CLASSIFICATIONS.has(item?.classification)) continue;
    if (!AUTO_CLASSIFICATIONS.has(parent.classification) || blockedMappings.has(tag)) blockedMappings.add(item.upstreamTag);
  }
  const edits = [];
  const changes = [];
  const warnings = [];
  const usage = {
    webawesome: { automatic: 0, manual: 0 },
    shoelace: { automatic: 0, manual: 0 },
  };
  const automaticMappings = new Set();
  const deepRegistrationMappings = new Set();
  const reportedOptionalPeers = new Set();
  // Offsets a pass below already rewrote or reported, so the unrewritten-reference sweep at the end
  // never adds a second, vaguer warning for the same tag.
  const handledOffsets = new Set();

  const reportOrigin = (upstreamTag, origin) =>
    origin ?? (upstreamTag?.startsWith('wa-') ? 'webawesome' : upstreamTag?.startsWith('sl-') ? 'shoelace' : null);
  const change = (offset, upstreamTag, upstreamMember, action, target, message, origin = null) => {
    changes.push(reportEntry({
      textStarts: starts,
      file,
      offset,
      origin: reportOrigin(upstreamTag, origin),
      upstreamTag,
      upstreamMember,
      action,
      target,
      message,
    }));
  };
  const warn = (
    offset,
    upstreamTag,
    upstreamMember,
    code,
    target,
    message,
    origin = null,
    behaviorReviewFlags = null,
  ) => {
    warnings.push(
      reportEntry({
        textStarts: starts,
        file,
        offset,
        origin: reportOrigin(upstreamTag, origin),
        upstreamTag,
        upstreamMember,
        action: 'manual-review',
        target,
        warningCode: code,
        behaviorReviewFlags,
        message,
      }),
    );
  };
  const noteRuntimeRequirements = (mapping, offset) => {
    for (const peer of mapping.target?.optionalPeers ?? []) {
      const key = `${mapping.targetTag}:${peer}`;
      if (reportedOptionalPeers.has(key)) continue;
      reportedOptionalPeers.add(key);
      warn(
        offset,
        mapping.upstreamTag,
        'runtime',
        'OPTIONAL_PEER_REQUIRED',
        peer,
        `${mapping.targetTag} requires the optional peer package ${peer}; install a compatible version before relying on the migrated component.`,
      );
    }
  };
  const noteAutomatic = (mapping, offset) => {
    automaticMappings.add(mapping.upstreamTag);
    noteRuntimeRequirements(mapping, offset);
  };
  const addEdit = (start, end, replacement, details) => {
    edits.push({ start, end, replacement });
    change(
      start,
      details.upstreamTag,
      details.upstreamMember,
      details.action,
      details.target,
      details.message,
      details.origin,
    );
  };
  const isBlocked = (mapping) =>
    Boolean(mapping) &&
    (blockedMappings.has(mapping.upstreamTag) ||
      registrationBlockedMappings.has(mapping.upstreamTag) ||
      blockedEcosystems.has(mapping.upstream));
  const isBlockedAutomatic = (mapping) =>
    AUTO_CLASSIFICATIONS.has(mapping?.classification) && isBlocked(mapping);
  const isAutomatic = (mapping) =>
    AUTO_CLASSIFICATIONS.has(mapping?.classification) && !isBlocked(mapping);
  const blockedMessage = (mapping) => {
    if (registrationBlockedMappings.has(mapping.upstreamTag)) {
      return (
        `${mapping.upstreamTag} remains unchanged because the scanned target set does not prove ` +
        `registration for ${mapping.targetTag}. Include ${targetImport(mapping.target)} in the scan ` +
        'or migrate the file that owns its supported root registration import.'
      );
    }
    return `${mapping.upstreamTag} remains unchanged because the scanned target set contains a use that requires manual member, default, or import review, or its parent element is renamed by hand. Settle that, then run the tool again.`;
  };
  const blockedWarningCode = (mapping) =>
    registrationBlockedMappings.has(mapping.upstreamTag)
      ? 'REGISTRATION_CLOSURE_REQUIRED'
      : 'MAPPING_REVIEW_BLOCKED';
  // Shoelace reflects validation as data attributes; Lyra publishes the same conditions as CSS
  // custom states. Only a selector whose tag was just renamed is touched, and only to a state the
  // target documents; anything else is reported because the attribute will never be set again.
  const migrateValidationAttributes = (mapping, tagEnd, limit) => {
    if (mapping.upstream !== 'shoelace') return;
    const states = documentedStates(mapping);
    for (const found of compoundValidationAttributes(original, tagEnd, limit)) {
      if (insideRanges(found.start, ignoredRanges) || insideRanges(found.start, cssTemplateComments)) continue;
      const state = SHOELACE_VALIDATION_STATES[found.attribute];
      if (states.has(state)) {
        addEdit(found.start, found.end, `:state(${state})`, {
          upstreamTag: mapping.upstreamTag,
          upstreamMember: found.attribute,
          action: 'rewrite-validation-state',
          target: `:state(${state})`,
          message: `Rewrite the [${found.attribute}] selector to the ${mapping.targetTag} :state(${state}) custom state.`,
        });
      } else {
        warn(
          found.start,
          mapping.upstreamTag,
          found.attribute,
          'VALIDATION_STATE_REVIEW',
          mapping.targetTag,
          `${mapping.targetTag} documents no :state(${state}) custom state, so the [${found.attribute}] selector was left as-is and will not match after the migration; restyle this validation state by hand.`,
        );
      }
    }
  };

  for (const { mapping, uses } of aliasReviews.values()) {
    for (const use of uses) {
      warn(
        use.offset,
        mapping.upstreamTag,
        use.upstreamMember,
        'ALIASED_MEMBER_REVIEW',
        use.target,
        use.message,
      );
    }
  }
  for (const { mapping, uses } of dynamicDefaultReviews.values()) {
    for (const use of uses) {
      warn(
        use.offset,
        mapping.upstreamTag,
        use.upstreamMember,
        'DYNAMIC_VALUE_REVIEW',
        use.target,
        use.message,
      );
    }
  }
  for (const { reference, mapping, defaults, missing } of imperativeDefaultReviews) {
    warn(
      reference.start,
      mapping.upstreamTag,
      null,
      'IMPERATIVE_DEFAULT_REVIEW',
      mapping.targetTag,
      `${mapping.upstreamTag} is constructed imperatively and requires explicit migrated defaults ` +
        `(${defaults.map((rule) => `${rule.member}=${String(rule.value)}`).join(', ')}); review the ` +
        `created element before renaming this mapping. No unconditional immediate assignment was ` +
        `proven for ${missing.map((rule) => rule.member).join(', ')}.`,
    );
  }

  for (const { offset, upstreamTag, member, target, message } of
    scanMemberWriteReviews(original, markupTokens, contract, ignoredRanges)) {
    warn(offset, upstreamTag, member, 'BEHAVIOR_REVIEW_REQUIRED', target, message);
  }

  const openingTokens = [];
  const manualOpeningTags = new Set();
  for (const token of markupTokens) {
    const mapping = contract.mappings.get(token.tag);
    const ecosystem = ecosystemForTag(token.tag);
    if (!isAutomatic(mapping)) {
      if (mapping) noteRuntimeRequirements(mapping, token.nameStart);
      if (token.closing && manualOpeningTags.has(token.tag)) continue;
      if (!token.closing) manualOpeningTags.add(token.tag);
      usage[ecosystem].manual += 1;
      warn(
        token.nameStart,
        token.tag,
        null,
        isBlockedAutomatic(mapping) ? blockedWarningCode(mapping) : warningCode(mapping),
        mapping?.targetTag ?? null,
        isBlockedAutomatic(mapping) ? blockedMessage(mapping) : mappingMessage(mapping),
        null,
        mapping?.parity?.behaviorReviewFlags,
      );
      continue;
    }
    usage[ecosystem].automatic += 1;
    noteAutomatic(mapping, token.nameStart);
    addEdit(token.nameStart, token.nameEnd, mapping.targetTag, {
      upstreamTag: token.tag,
      upstreamMember: null,
      action: 'rewrite-tag',
      target: mapping.targetTag,
      message: `Rename ${token.tag} to ${mapping.targetTag}.`,
    });
    const behaviorReview = conditionalBehaviorReviews.get(token.start);
    if (behaviorReview) {
      warn(
        token.nameStart,
        mapping.upstreamTag,
        null,
        'BEHAVIOR_REVIEW_REQUIRED',
        mapping.targetTag,
        behaviorReview.message,
        null,
        behaviorReview.flags,
      );
    }
    if (!token.closing && REDUCED_MOTION_REVIEW_TAGS.has(token.tag)) {
      warn(
        token.nameStart,
        mapping.upstreamTag,
        null,
        'BEHAVIOR_REVIEW_REQUIRED',
        mapping.targetTag,
        reducedMotionReviewMessage(mapping.upstreamTag),
        null,
        ['reduced-motion-default'],
      );
    }
    if (!token.closing && ICON_VOCABULARY_REVIEW_TAGS.has(token.tag)) {
      warn(
        token.nameStart,
        mapping.upstreamTag,
        null,
        'BEHAVIOR_REVIEW_REQUIRED',
        mapping.targetTag,
        iconVocabularyReviewMessage(mapping.upstreamTag),
        null,
        ['icon-name-vocabulary'],
      );
    }
    if (!token.closing) openingTokens.push({ token, mapping, attributes: boundTagAttributes(original, token) });
  }

  for (const reference of apiReferences) {
    const mapping = contract.mappings.get(reference.tag);
    const ecosystem = ecosystemForTag(reference.tag);
    if (!isAutomatic(mapping)) {
      if (mapping) noteRuntimeRequirements(mapping, reference.start);
      usage[ecosystem].manual += 1;
      warn(
        reference.start,
        reference.tag,
        null,
        isBlockedAutomatic(mapping) ? blockedWarningCode(mapping) : warningCode(mapping),
        mapping?.targetTag ?? null,
        isBlockedAutomatic(mapping) ? blockedMessage(mapping) : mappingMessage(mapping),
        null,
        mapping?.parity?.behaviorReviewFlags,
      );
      continue;
    }
    usage[ecosystem].automatic += 1;
    noteAutomatic(mapping, reference.start);
    addEdit(reference.start, reference.end, mapping.targetTag, {
      upstreamTag: reference.tag,
      upstreamMember: null,
      action: 'rewrite-tag',
      target: mapping.targetTag,
      message: `Rename ${reference.tag} to ${mapping.targetTag}.`,
    });
    if (REDUCED_MOTION_REVIEW_TAGS.has(reference.tag)) {
      warn(
        reference.start,
        mapping.upstreamTag,
        null,
        'BEHAVIOR_REVIEW_REQUIRED',
        mapping.targetTag,
        reducedMotionReviewMessage(mapping.upstreamTag),
        null,
        ['reduced-motion-default'],
      );
    }
    if (ICON_VOCABULARY_REVIEW_TAGS.has(reference.tag)) {
      warn(
        reference.start,
        mapping.upstreamTag,
        null,
        'BEHAVIOR_REVIEW_REQUIRED',
        mapping.targetTag,
        iconVocabularyReviewMessage(mapping.upstreamTag),
        null,
        ['icon-name-vocabulary'],
      );
    }
  }

  for (const { token, mapping, attributes } of openingTokens) {
    for (const attribute of attributes) {
      const rule = namedRule(attribute.rawName, mapping);
      if (!rule) continue;
      if (rule.value !== undefined) {
        // The upstream member is a boolean spelling of `to="value"`: only a bare static attribute
        // maps mechanically; every other form (bound, valued, property) is reviewed by hand.
        if (rule.prefix === '' && attribute.valueKind === 'boolean' &&
          !attributes.some(candidate => candidate !== attribute &&
            [rule.to, `.${rule.to}`, `:${rule.to}`, `v-bind:${rule.to}`].includes(candidate.rawName))) {
          addEdit(attribute.nameStart, attribute.nameEnd, serializeAttribute(rule.to, String(rule.value), token), {
            upstreamTag: mapping.upstreamTag,
            upstreamMember: rule.from,
            action: memberAction(rule.section),
            target: `${rule.to}="${rule.value}"`,
            message: `Rewrite ${rule.section} member ${rule.from} to ${rule.to}="${rule.value}".`,
          });
        } else {
          usage[mapping.upstream].manual += 1;
          warn(
            attribute.nameStart,
            mapping.upstreamTag,
            rule.from,
            'DYNAMIC_VALUE_REVIEW',
            rule.to,
            `${rule.from} is a boolean spelling of ${rule.to}="${rule.value}"; set ${rule.to} to "${rule.value}" when it is true and leave it unset otherwise.`,
          );
        }
        continue;
      }
      addEdit(attribute.nameStart, attribute.nameEnd, renamedBinding(attribute, rule.replacement, token), {
        upstreamTag: mapping.upstreamTag,
        upstreamMember: rule.from,
        action: memberAction(rule.section),
        target: rule.to,
        message: `Rewrite ${rule.section} member ${rule.from} to ${rule.to}.`,
      });
    }

    const insertions = [];
    for (const rule of mapping.rewrites.defaults) {
      const variants = new Set([rule.member, kebabCase(rule.member), camelCase(rule.member)]);
      const attribute = attributes.find((entry) => variants.has(boundMemberName(entry.rawName)));
      if (rule.action === 'insert-if-absent') {
        if (attribute) continue;
        insertions.push(serializeAttribute(kebabCase(rule.member), String(rule.value), token));
        change(
          token.end,
          mapping.upstreamTag,
          rule.member,
          'insert-default',
          `${rule.member}=${String(rule.value)}`,
          `Insert ${rule.member} to preserve the upstream default.`,
        );
        continue;
      }
      if (!attribute || (attribute.valueKind === 'boolean' && !isDynamicAttribute(attribute))) continue;
      if (isDynamicAttribute(attribute)) {
        usage[mapping.upstream].manual += 1;
        warn(
          attribute.valueStart ?? attribute.nameStart,
          mapping.upstreamTag,
          rule.member,
          'DYNAMIC_VALUE_REVIEW',
          String(rule.to),
          `The ${rule.member} value is dynamic; replace ${String(rule.from)} with ${String(rule.to)} at its source.`,
        );
      } else if (attribute.value === String(rule.from)) {
        const value = attribute.quoteLength ? defaultValueText(rule.to) : unquotedValueText(rule.to);
        // Without a value, an unquoted attribute must lose its equals sign too.
        addEdit(value || attribute.quoteLength ? attribute.valueStart : attribute.nameEnd, attribute.valueEnd, value, {
          upstreamTag: mapping.upstreamTag,
          upstreamMember: rule.member,
          action: 'replace-default',
          target: String(rule.to),
          message: `Replace ${rule.member} value ${String(rule.from)} with ${String(rule.to)}.`,
        });
      }
    }
    if (insertions.length) {
      const insertionOffset = original[token.end - 1] === '/' ? token.end - 1 : token.end;
      edits.push({ start: insertionOffset, end: insertionOffset, replacement: ` ${insertions.join(' ')}` });
    }
  }

  // Pair matching upstream elements so named slot rewrites stay scoped to the component that owns
  // the slot instead of changing an unrelated `slot="..."` elsewhere in the file.
  const stack = [];
  const pairs = [];
  for (const token of markupTokens) {
    if (!token.closing && !token.selfClosing) stack.push(token);
    else if (token.closing) {
      for (let index = stack.length - 1; index >= 0; index -= 1) {
        if (stack[index].tag !== token.tag) continue;
        const [opening] = stack.splice(index, 1);
        pairs.push({ opening, closing: token });
        break;
      }
    }
  }
  const openingIndex = new Map(allOpeningTokens.map((token, position) => [token.start, position]));
  for (const { opening, closing } of pairs) {
    const mapping = contract.mappings.get(opening.tag);
    if (!isAutomatic(mapping) || !mapping.rewrites.slots.length) continue;
    for (let at = (openingIndex.get(opening.start) ?? -1) + 1; at < allOpeningTokens.length; at += 1) {
      const descendant = allOpeningTokens[at];
      if (descendant.start >= closing.start) break;
      if (descendant.start <= opening.end || descendant.end >= closing.start) continue;
      for (const attribute of parseTagAttributes(original, descendant)) {
        if (attribute.rawName === 'slot' && attribute.valueKind === 'literal') {
          const rule = mapping.rewrites.slots.find((entry) => entry.from === attribute.value);
          if (rule) {
            addEdit(attribute.valueStart, attribute.valueEnd, rule.to, {
              upstreamTag: mapping.upstreamTag,
              upstreamMember: rule.from,
              action: 'rewrite-slot',
              target: rule.to,
              message: `Rewrite slot ${rule.from} to ${rule.to}.`,
            });
          }
        } else {
          const prefix = attribute.rawName.startsWith('v-slot:') ? 'v-slot:' : attribute.rawName.startsWith('#') ? '#' : null;
          if (!prefix) continue;
          const name = attribute.rawName.slice(prefix.length);
          const rule = mapping.rewrites.slots.find((entry) => entry.from === name);
          if (rule) {
            addEdit(attribute.nameStart, attribute.nameEnd, `${prefix}${rule.to}`, {
              upstreamTag: mapping.upstreamTag,
              upstreamMember: rule.from,
              action: 'rewrite-slot',
              target: rule.to,
              message: `Rewrite slot ${rule.from} to ${rule.to}.`,
            });
          }
        }
      }
    }
  }

  // CSS changes are limited to rules whose selector names the mapped upstream component.
  // A selector starts at a rule boundary; trying every later character too would be quadratic.
  const cssRule = /(?<=^|[{}])(?<selector>[^{}]+)\{(?<body>[^{}]*)\}/g;
  const standardTags = [...contract.mappings.values()].every(({ upstreamTag }) => /^(?:wa|sl)-[a-z0-9-]+$/.test(upstreamTag));
  for (const match of original.matchAll(cssRule)) {
    if (standardTags && !/(?:wa|sl)-/.test(match.groups.selector)) continue;
    // The selector text may start with a comment, so the opening brace decides whether the rule is live.
    const openBrace = match.index + match.groups.selector.length;
    if (insideRanges(openBrace, ignoredRanges)) continue;
    const selectorStart = match.index;
    const bodyStart = openBrace + 1;
    for (const mapping of contract.mappings.values()) {
      // Type-selector position only: `.wa-card`, `#wa-card` and `[x=wa-card]` name the author's own
      // class, id or value, which no rewrite of the markup's tag would keep in step.
      const tagPattern = new RegExp(`(?<![\\w.#=\\["'\\\\-])${mapping.upstreamTag}(?![a-z0-9-])`, 'g');
      const selectorMatches = [...match.groups.selector.matchAll(tagPattern)].filter(
        (tagMatch) => {
          const offset = selectorStart + tagMatch.index;
          if (insideRanges(offset, ignoredRanges) || insideRanges(offset, cssTemplateComments)) return false;
          const quoted = quotedRangeContaining(original, offset);
          if (!quoted) return true;
          return (insideRanges(offset, htmlStyleRanges) || insideRanges(offset, cssTemplates))
            && !insideTemplateExpression(original, quoted[0], offset);
        },
      );
      if (!selectorMatches.length) continue;
      if (!isAutomatic(mapping)) {
        usage[mapping.upstream].manual += selectorMatches.length;
        for (const tagMatch of selectorMatches) {
          const offset = selectorStart + tagMatch.index;
          handledOffsets.add(offset);
          noteRuntimeRequirements(mapping, offset);
          warn(
            offset,
            mapping.upstreamTag,
            null,
            isBlockedAutomatic(mapping) ? blockedWarningCode(mapping) : warningCode(mapping),
            mapping.targetTag,
            isBlockedAutomatic(mapping) ? blockedMessage(mapping) : mappingMessage(mapping),
            null,
            mapping?.parity?.behaviorReviewFlags,
          );
        }
        continue;
      }
      for (const tagMatch of selectorMatches) {
        const offset = selectorStart + tagMatch.index;
        noteAutomatic(mapping, offset);
        if (mapping.upstreamTag === 'wa-random-content') {
          const flags = ['host-layout', 'multi-item-layout'];
          warn(
            offset,
            mapping.upstreamTag,
            'selector',
            'BEHAVIOR_REVIEW_REQUIRED',
            mapping.targetTag,
            'Review this selector after migration: Web Awesome lays candidates out through the host, while Lyra uses a block host and owns simultaneous-item flex layout inside its shadow base.',
            null,
            flags,
          );
        }
        addEdit(offset, offset + mapping.upstreamTag.length, mapping.targetTag, {
          upstreamTag: mapping.upstreamTag,
          upstreamMember: null,
          action: 'rewrite-tag',
          target: mapping.targetTag,
          message: `Rename ${mapping.upstreamTag} selector to ${mapping.targetTag}.`,
        });
        migrateValidationAttributes(
          mapping,
          offset + mapping.upstreamTag.length,
          selectorStart + match.groups.selector.length,
        );
      }
      for (const rule of mapping.rewrites.parts) {
        const pattern = new RegExp(`(?<=::part\\()${rule.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\))`, 'g');
        for (const partMatch of match.groups.selector.matchAll(pattern)) {
          const offset = selectorStart + partMatch.index;
          if (insideRanges(offset, ignoredRanges) || insideRanges(offset, cssTemplateComments)) continue;
          addEdit(offset, offset + rule.from.length, rule.to, {
            upstreamTag: mapping.upstreamTag,
            upstreamMember: rule.from,
            action: 'rewrite-part',
            target: rule.to,
            message: `Rewrite CSS part ${rule.from} to ${rule.to}.`,
          });
        }
      }
      for (const rule of mapping.rewrites.cssProperties) {
        const pattern = new RegExp(`${rule.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9-])`, 'g');
        for (const propertyMatch of match.groups.body.matchAll(pattern)) {
          const offset = bodyStart + propertyMatch.index;
          if (insideRanges(offset, ignoredRanges) || insideRanges(offset, cssTemplateComments)) continue;
          addEdit(offset, offset + rule.from.length, rule.to, {
            upstreamTag: mapping.upstreamTag,
            upstreamMember: rule.from,
            action: 'rewrite-css-property',
            target: rule.to,
            message: `Rewrite CSS custom property ${rule.from} to ${rule.to}.`,
          });
        }
      }
    }
  }

  // Tags inside selector strings passed to an element-scoped query (`this.querySelectorAll(...)`,
  // `el.closest(...)`, `host.shadowRoot?.querySelector(...)`, `node.matches(...)`). A query keyed on
  // a tag that no longer exists returns null instead of throwing, so a 1:1 mapping is renamed in
  // place; a manual mapping is reported here, and an unknown tag is left to the sweep below.
  const apiReferenceStarts = new Set(apiReferences.map((reference) => reference.start));
  for (const call of original.matchAll(RECEIVER_SELECTOR_CALL)) {
    if (insideRanges(call.index, ignoredRanges)) continue;
    if (DOCUMENT_RECEIVER.test(original.slice(Math.max(0, call.index - 64), call.index))) continue;
    const selectorStart = call.index + call[0].length - 1 - call.groups.selector.length;
    const selectorEnd = selectorStart + call.groups.selector.length;
    for (const inner of call.groups.selector.matchAll(TYPE_SELECTOR_TAG)) {
      const tag = inner.groups.tag;
      const offset = selectorStart + inner.index;
      const mapping = contract.mappings.get(tag);
      if (!mapping || apiReferenceStarts.has(offset)) continue;
      handledOffsets.add(offset);
      const ecosystem = ecosystemForTag(tag);
      if (!isAutomatic(mapping)) {
        noteRuntimeRequirements(mapping, offset);
        usage[ecosystem].manual += 1;
        warn(
          offset,
          tag,
          'selector-string',
          isBlockedAutomatic(mapping) ? blockedWarningCode(mapping) : warningCode(mapping),
          mapping.targetTag,
          isBlockedAutomatic(mapping) ? blockedMessage(mapping) : mappingMessage(mapping),
          null,
          mapping.parity?.behaviorReviewFlags,
        );
        continue;
      }
      usage[ecosystem].automatic += 1;
      noteAutomatic(mapping, offset);
      addEdit(offset, offset + tag.length, mapping.targetTag, {
        upstreamTag: tag,
        upstreamMember: 'selector-string',
        action: 'rewrite-tag',
        target: mapping.targetTag,
        message: `Rename ${tag} to ${mapping.targetTag} in a DOM selector string.`,
      });
      migrateValidationAttributes(mapping, offset + tag.length, selectorEnd);
    }
  }

  // Method/property/event changes in scripts require an exact querySelector(tag) ownership anchor.
  // Aliased values are deliberately left alone: without data-flow analysis their component type is
  // not knowable, and an over-broad member rename is worse than a visible manual action.
  for (const mapping of contract.mappings.values()) {
    if (!isAutomatic(mapping)) continue;
    const tag = mapping.upstreamTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const owner = `(?:document\\.)?querySelector(?:<[^>\\n]+>)?\\(\\s*(['"])${tag}\\1\\s*\\)`;
    for (const [section, suffix] of [
      ['methods', '(?=\\s*\\()'],
      ['properties', '(?=\\s*(?:=|\\.|\\?|;|$))'],
    ]) {
      for (const rule of mapping.rewrites[section]) {
        const escaped = rule.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`${owner}\\s*(?:\\?\\.|!\\s*\\.|\\.)\\s*(?<member>${escaped})${suffix}`, 'g');
        for (const memberMatch of original.matchAll(regex)) {
          if (insideRanges(memberMatch.index, ignoredRanges)) continue;
          const relative = memberMatch[0].lastIndexOf(memberMatch.groups.member);
          const offset = memberMatch.index + relative;
          if (rule.value !== undefined) {
            usage[mapping.upstream].manual += 1;
            warn(offset, mapping.upstreamTag, rule.from, 'DYNAMIC_VALUE_REVIEW', rule.to,
              `${rule.from} is a boolean spelling of ${rule.to}="${rule.value}"; preserve explicit ${rule.to} values and review the boolean expression.`);
            continue;
          }
          addEdit(offset, offset + rule.from.length, rule.to, {
            upstreamTag: mapping.upstreamTag,
            upstreamMember: rule.from,
            action: memberAction(section),
            target: rule.to,
            message: `Rewrite ${section} member ${rule.from} to ${rule.to}.`,
          });
        }
      }
    }
    for (const rule of mapping.rewrites.attributes.filter(entry => entry.value !== undefined)) {
      const escaped = rule.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`${owner}\\s*(?:\\?\\.|!\\s*\\.|\\.)\\s*(?:get|set|has|toggle|remove)Attribute\\(\\s*(['"])(?<member>${escaped})\\2`, 'g');
      for (const attributeMatch of original.matchAll(regex)) {
        if (insideRanges(attributeMatch.index, ignoredRanges)) continue;
        const offset = attributeMatch.index + attributeMatch[0].lastIndexOf(attributeMatch.groups.member);
        usage[mapping.upstream].manual += 1;
        warn(offset, mapping.upstreamTag, rule.from, 'DYNAMIC_VALUE_REVIEW', rule.to,
          `${rule.from} is a boolean spelling of ${rule.to}="${rule.value}"; review this attribute operation before migrating it.`);
      }
    }
    for (const rule of mapping.rewrites.events) {
      const escaped = rule.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`${owner}\\s*(?:\\?\\.|!\\s*\\.|\\.)\\s*(?:add|remove)EventListener\\(\\s*(['"])(?<member>${escaped})\\2`, 'g');
      for (const eventMatch of original.matchAll(regex)) {
        if (insideRanges(eventMatch.index, ignoredRanges)) continue;
        const relative = eventMatch[0].lastIndexOf(eventMatch.groups.member);
        const offset = eventMatch.index + relative;
        addEdit(offset, offset + rule.from.length, rule.to, {
          upstreamTag: mapping.upstreamTag,
          upstreamMember: rule.from,
          action: 'rewrite-event',
          target: rule.to,
          message: `Rewrite event ${rule.from} to ${rule.to}.`,
        });
      }
    }
  }

  const reportAsset = (imported, route, code) =>
    warn(imported.start, null, 'module', code, null, route.note, imported.ecosystem);
  const lineEnding = original.includes('\r\n') ? '\r\n' : '\n';
  /** `[start, end)` of the whole statement owning a module specifier, or null when not provable. */
  const importStatementStart = (imported) => {
    const prefix = stripTrailingModuleTrivia(original.slice(0, imported.start - 1));
    if (imported.kind === 'css-import') return /@import(?:\s+url\s*\()?$/i.exec(prefix)?.index ?? null;
    return /\bimport$/.test(prefix) ? prefix.length - 'import'.length : null;
  };
  /**
   * Rewrites `import { a, b as c } from '<pkg>/dist/utilities/x.js'` symbol by symbol. Returns
   * true when rewritten, a review message naming what blocked it, or false when not a utility.
   */
  const rewriteUtilityImport = (imported) => {
    if (imported.kind !== 'binding' || !isUpstreamUtilitySubpath(imported.subpath)) return false;
    const blocked = (names) =>
      `No Lyra counterpart is recorded for ${names.join(', ')} from ${imported.specifier}; the import was left unchanged. Recorded utilities: ${Object.keys(UTILITY_SYMBOL_ROUTES).join(', ')}.`;
    const clause = /\bimport\s*\{(?<bindings>[^{}]*)\}\s*from\s*$/.exec(original.slice(0, imported.start - 1));
    if (!clause || insideRanges(clause.index, ignoredRanges)) return false;
    const raw = clause.groups.bindings.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n\r]*/g, '');
    const entries = raw.split(',').map((entry) => entry.trim()).filter(Boolean);
    const bindings = parseNamedModuleBindings(clause.groups.bindings);
    // A type-only entry, a default/namespace form or any unlisted name keeps the whole statement
    // in manual review; a partial rewrite would leave a binding pointing at a module that is gone.
    if (!bindings.length || bindings.length !== entries.length || entries.some((entry) => /^type\s/.test(entry))) return false;
    const unknown = bindings.filter((binding) => !Object.hasOwn(UTILITY_SYMBOL_ROUTES, binding.imported));
    if (unknown.length) return blocked(unknown.map((binding) => binding.imported));
    const byTarget = new Map();
    for (const binding of bindings) {
      const { target } = UTILITY_SYMBOL_ROUTES[binding.imported];
      const list = byTarget.get(target) ?? [];
      list.push(binding.imported === binding.local ? binding.imported : `${binding.imported} as ${binding.local}`);
      byTarget.set(target, list);
    }
    const semicolon = original[imported.statementEnd - 1] === ';' ? ';' : '';
    const replacement = [...byTarget]
      .map(([target, names]) => `import { ${names.join(', ')} } from ${imported.quote}${target}${imported.quote}${semicolon}`)
      .join(lineEnding);
    edits.push({ start: clause.index, end: imported.statementEnd, replacement });
    for (const binding of bindings) {
      const route = UTILITY_SYMBOL_ROUTES[binding.imported];
      change(clause.index, null, binding.imported, 'rewrite-import', route.target,
        `Import ${binding.imported} from its Lyra subpath ${route.target}.`, imported.ecosystem);
      if (route.review) {
        warn(clause.index, null, binding.imported, 'UTILITY_BEHAVIOR_REVIEW', route.target, route.review, imported.ecosystem);
      }
    }
    return true;
  };
  for (const imported of imports) {
    const { ecosystem } = imported;
    const route = imported.subpath ? resolveUpstreamAssetRoute(imported.subpath) : null;
    if (!imported.sideEffect && route?.kind === 'none') {
      reportAsset(imported, route, 'UPSTREAM_ASSET_REVIEW');
      continue;
    }
    const utility = imported.sideEffect ? false : rewriteUtilityImport(imported);
    if (utility === true) continue;
    if (!imported.sideEffect) {
      usage[ecosystem].manual += 1;
      warn(
        imported.start,
        imported.subpath ? deepImportTag(imported.specifier, ecosystem) : null,
        'module',
        'IMPORT_BINDING_REVIEW_REQUIRED',
        null,
        typeof utility === 'string'
          ? utility
          : `The ${imported.kind} import has runtime/type bindings whose exported names cannot be inferred safely.`,
        ecosystem,
      );
      continue;
    }
    if (route?.kind === 'drop') {
      const statementStart = importStatementStart(imported);
      if (statementStart === null) {
        reportAsset(imported, route, 'UPSTREAM_ASSET_REVIEW');
        continue;
      }
      // Take the line with it when the statement is the only thing on that line.
      const lineStart = original.lastIndexOf('\n', statementStart - 1) + 1;
      const lineBreak = original.indexOf('\n', imported.statementEnd);
      const lineEnd = lineBreak === -1 ? original.length : lineBreak + 1;
      const alone = /^[ \t]*$/.test(original.slice(lineStart, statementStart)) &&
        /^[ \t]*\r?\n?$/.test(original.slice(imported.statementEnd, lineEnd));
      edits.push(alone
        ? { start: lineStart, end: lineEnd, replacement: '' }
        : { start: statementStart, end: imported.statementEnd, replacement: '' });
      change(imported.start, null, 'module', 'remove-import', null, route.note, ecosystem);
      continue;
    }
    if (route?.kind === 'translation') {
      addEdit(imported.start, imported.end, route.targets[0], {
        upstreamTag: null,
        origin: ecosystem,
        upstreamMember: 'module',
        action: 'rewrite-import',
        target: route.targets[0],
        message: `Rewrite the ${imported.packageName} translation import to the Lyra ${route.locale} catalog.`,
      });
      if (route.note) reportAsset(imported, route, 'TRANSLATION_LOCALE_REVIEW');
      if (!reportedOptionalPeers.has(TRANSLATIONS_PACKAGE)) {
        reportedOptionalPeers.add(TRANSLATIONS_PACKAGE);
        warn(imported.start, null, 'module', 'OPTIONAL_PEER_REQUIRED', TRANSLATIONS_PACKAGE,
          `Lyra locale catalogs ship in the optional peer package ${TRANSLATIONS_PACKAGE}; install it at the same version as @aceshooting/lyra-ui.`,
          ecosystem);
      }
      continue;
    }
    if (route && route.kind !== 'registry') {
      const canRewrite = rewriteBarePackages.has(ecosystem) || rewriteBarePackages.has(imported.packageName);
      if (route.kind === 'none') {
        reportAsset(imported, route, 'UPSTREAM_ASSET_REVIEW');
      } else if (route.kind === 'loader' && !canRewrite) {
        warn(
          imported.start,
          null,
          'module',
          'PACKAGE_IMPORT_BLOCKED',
          route.targets[0],
          `The ${ecosystem} autoloader import remains because this scan contains manual uses; the Lyra autoloader registers only migrated tags.`,
          ecosystem,
        );
      } else {
        addEdit(imported.start, imported.end, route.targets[0], {
          upstreamTag: null,
          origin: ecosystem,
          upstreamMember: 'module',
          action: 'rewrite-import',
          target: route.targets[0],
          message: `Rewrite the ${imported.packageName} ${route.kind === 'style' ? 'stylesheet' : 'loader'} import to its Lyra counterpart.`,
        });
        // Layer, supports and media conditions written after a CSS import apply to every stylesheet
        // that replaces it.
        const tail = imported.kind === 'css-import' ? original.slice(imported.end + 1, imported.statementEnd) : '';
        const trimmed = (imported.cssUrl ? tail.replace(/^\s*\)/, '') : tail).trimEnd();
        const conditions = trimmed.endsWith(';') ? trimmed.slice(0, -1) : trimmed;
        for (const specifier of route.targets.slice(1).reverse()) {
          const quoted = `${imported.quote}${specifier}${imported.quote}`;
          edits.push({
            start: imported.statementEnd,
            end: imported.statementEnd,
            replacement:
              imported.kind === 'css-import'
                ? `${lineEnding}@import ${imported.cssUrl ? `url(${quoted})` : quoted}${conditions};`
                : `${lineEnding}import ${quoted};`,
          });
          change(imported.start, null, 'module', 'insert-registration', specifier,
            'Insert the Lyra stylesheet that replaces the rest of the upstream bundle.', ecosystem);
        }
        if (route.note) reportAsset(imported, route, 'UPSTREAM_ASSET_REVIEW');
      }
      continue;
    }
    if (isRegistrationRoot(imported)) {
      const canRewrite = rewriteBarePackages.has(ecosystem) || rewriteBarePackages.has(imported.packageName);
      const registeredMappings =
        rootRegistrationMappings.get(imported.packageName) ?? rootRegistrationMappings.get(ecosystem) ?? new Set();
      const closure = registrationClosure(contract, registeredMappings);
      if (canRewrite && closure.length > 0) {
        addEdit(imported.start, imported.end, closure[0], {
          upstreamTag: null,
          origin: ecosystem,
          upstreamMember: 'module',
          action: 'rewrite-import',
          target: closure[0],
          message: `Rewrite ${imported.packageName} root registration import to its proven Lyra registration closure.`,
        });
        // Edits at one offset are applied last to first, so insert in reverse to keep the closure order.
        for (const specifier of closure.slice(1).reverse()) {
          edits.push({
            start: imported.statementEnd,
            end: imported.statementEnd,
            replacement: `${lineEnding}import ${imported.quote}${specifier}${imported.quote};`,
          });
        }
        for (const specifier of closure.slice(1)) {
          change(
            imported.start,
            null,
            'module',
            'insert-registration',
            specifier,
            `Insert granular registration for a root-excluded Lyra target.`,
            ecosystem,
          );
        }
      } else {
        warn(
          imported.start,
          null,
          'module',
          'PACKAGE_IMPORT_BLOCKED',
          '@aceshooting/lyra-ui/all.js',
          `The ${ecosystem} package import remains because this scan contains manual uses or no proven registration closure.`,
          ecosystem,
        );
      }
      continue;
    }

    const upstreamTag = deepImportTag(imported.specifier, ecosystem);
    const mapping = upstreamTag ? contract.mappings.get(upstreamTag) : null;
    if (mapping && !packageProvidesMapping(imported, mapping)) {
      usage[ecosystem].manual += 1;
      noteRuntimeRequirements(mapping, imported.start);
      warn(
        imported.start,
        upstreamTag,
        'module',
        'PACKAGE_TIER_MISMATCH',
        mapping.targetTag,
        `${imported.packageName} does not provide the ${mapping.source.tier} ${upstreamTag} registration entry; use a package identity that provides that tier before migrating it.`,
        ecosystem,
      );
      continue;
    }
    if (!upstreamTag || !isAutomatic(mapping)) {
      usage[ecosystem].manual += 1;
      if (mapping) noteRuntimeRequirements(mapping, imported.start);
      warn(
        imported.start,
        upstreamTag,
        'module',
        isBlockedAutomatic(mapping)
          ? blockedWarningCode(mapping)
          : mapping
            ? warningCode(mapping)
            : 'UNRESOLVED_DEEP_IMPORT',
        mapping?.targetTag ?? null,
        isBlockedAutomatic(mapping)
          ? blockedMessage(mapping)
          : upstreamTag
            ? mappingMessage(mapping)
            : `No component registration entry can be derived from ${imported.specifier}.`,
        ecosystem,
        mapping?.parity?.behaviorReviewFlags,
      );
      continue;
    }
    usage[ecosystem].automatic += 1;
    noteAutomatic(mapping, imported.start);
    deepRegistrationMappings.add(mapping.upstreamTag);
    const target = targetImport(mapping.target);
    addEdit(imported.start, imported.end, target, {
      upstreamTag,
      upstreamMember: 'module',
      action: 'rewrite-import',
      target,
      message: `Rewrite the ${upstreamTag} registration entry to its checked Lyra package route.`,
    });
  }

  // Utility and theme classes in class positions. Whole tokens only; see migration-upstream-assets.mjs.
  for (const { token, start, end } of scanClassTokens(original, (offset) => insideRanges(offset, ignoredRanges))) {
    const hit = lookupUpstreamClass(token);
    if (!hit) continue;
    const origin = token.startsWith('sl-') ? 'shoelace' : 'webawesome';
    if (hit.kind === 'review') {
      warn(start, null, token, 'UPSTREAM_CLASS_REVIEW', null,
        `The ${token} class has no automatic Lyra equivalent: ${hit.hint}.`, origin);
      continue;
    }
    addEdit(start, end, hit.target, {
      upstreamTag: null,
      origin,
      upstreamMember: token,
      action: 'rewrite-class',
      target: hit.target,
      message: `Rewrite the ${token} class to ${hit.target}.`,
    });
    if (hit.kind === 'approximate') {
      warn(start, null, token, 'UPSTREAM_CLASS_APPROXIMATE_REVIEW', hit.target,
        `${token} was rewritten to the nearest Lyra class ${hit.target}; the type and radius scales are not value-aligned, so check the rendered size.`, origin);
    }
  }

  // Upstream design tokens with a reviewed route (fixtures/upstream-token-routes.json). Exact routes
  // share the role and, on a metric scale, the documented value; approximate ones share the role
  // only, so they are rewritten and still reported. Everything else falls to the review scan below.
  for (const hit of scanUpstreamTokenRoutes(original, (offset) => insideRanges(offset, ignoredRanges))) {
    // A range an earlier pass already rewrote (an inventory member rename) keeps that rewrite.
    if (edits.some((edit) => hit.start < edit.end && edit.start < hit.end)) continue;
    addEdit(hit.start, hit.end, hit.target, {
      upstreamTag: null,
      origin: hit.origin,
      upstreamMember: hit.token,
      action: 'rewrite-token',
      target: hit.target,
      message: `Rewrite the ${hit.token} design token to ${hit.target}.`,
    });
    if (hit.kind === 'approximate') {
      warn(hit.start, null, hit.token, 'UPSTREAM_TOKEN_APPROXIMATE_REVIEW', hit.target,
        `${hit.token} was rewritten to the nearest Lyra token ${hit.target}; ${hit.note}.`, hit.origin);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Reference classes this codemod does NOT rewrite. Each one fails SILENTLY at runtime after a
  // migration: a CSS rule keyed on a tag that no longer exists simply matches nothing, ::slotted()
  // likewise, querySelector returns null, and a var() naming a removed token falls back to whatever
  // literal is in its second argument -- or to nothing. None of it throws, none of it fails a build,
  // and a typechecker cannot see inside a template literal. Leaving them unwarned meant `--check`
  // reported a clean migration over visibly broken styling, which is the actual defect: the tool is
  // documented as a CI gate, so silence there is certification.
  //
  // These are warnings, never rewrites. Tokens are only rewritten through the reviewed route table
  // above, never by name: the two spacing scales are offset by one step (Web Awesome `m` is 1rem,
  // Lyra `m` is 0.75rem), so a blind --wa-X -> --lr-X rename silently tightens every gap, and a
  // value with no Lyra step (2.5rem) has no target. Naming each occurrence beats a guess.
  //
  // Filtered against the rewrite ranges this pass actually produced, so a reference the inventory
  // DOES map (a `--wa-old-color` with a declared `--lr-*` target, say) is never both rewritten and
  // warned about. Deriving that from the edits rather than from a second copy of the inventory
  // keeps it correct for free as the inventory grows.
  const rewrittenRanges = edits.map((edit) => [edit.start, edit.end]);
  const wasRewritten = (offset) =>
    rewrittenRanges.some(([start, end]) => offset >= start && offset < end);
  for (const scan of scanUnrewrittenUpstreamReferences(original)) {
    if (wasRewritten(scan.offset) || handledOffsets.has(scan.offset)) continue;
    warn(
      scan.offset,
      scan.upstreamTag,
      scan.member,
      scan.code,
      scan.target,
      scan.message,
    );
  }

  const content = finalizeEdits(original, edits);
  changes.sort((left, right) => left.line - right.line || left.column - right.column || left.action.localeCompare(right.action));
  warnings.sort((left, right) => left.line - right.line || left.column - right.column || left.warningCode.localeCompare(right.warningCode));
  return {
    content,
    changes,
    warnings,
    usage,
    blockedMappings,
    blockedEcosystems,
    bareImportPackages,
    automaticMappings,
    deepRegistrationMappings,
  };
}
