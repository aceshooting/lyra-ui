// Versioned Lyra rename and semantic-review transformations.

import {
  camelCase,
  finalizeEdits,
  insideTemplateExpression,
  kebabCase,
  lineStarts,
  localMigrationKey,
  locationAt,
  memberStyle,
  openingTagBraceGroups,
  parseTagAttributes,
  regexEscape,
  reportEntry,
  renamedBinding,
  scanAllOpeningTags,
  scanLocalMigrationHazards,
  serializeAttribute,
  splitTagMessage,
} from './migration-analysis.mjs';
import { formerNames } from './lyra-rename-ledger.mjs';
import { invariant } from './migration-contract.mjs';
import { mergeRanges, rangeTester, templateLiteralRanges } from './migration-lexer.mjs';
import { reportUpgradeReviews, upgradeTags } from './migration-upgrade-reviews.mjs';
import { reportModuleReviews } from './migration-module-reviews.mjs';
import { SCRIPT_FILE, applyGlobals } from './migration-profile-globals.mjs';
import {
  LISTENER_CALL_BEFORE,
  TAG_API_CALL_BEFORE,
  ackName,
  attributeEnd,
  attributeStrings,
  bindingForms,
  bindsMember,
  boundMemberNames,
  childSlot,
  collectEventSources,
  compoundTypeBefore,
  constructedEventNames,
  directChildTokens,
  elementPairs,
  expressionBinding,
  indirectAccess,
  listenerCalls,
  markupEventName,
  markupMemberBinding,
  maySet,
  mentionedTags,
  nestedTags,
  quotedStringRanges,
  receiverBefore,
  provenTag,
  receiverElement,
  reliedOnSites,
  renameIgnoredRanges,
  scanReviewAcknowledgements,
  scriptWrites,
  scriptedDefaults,
  stylesheetRanges,
  subclassSites,
  taggedTemplateRanges,
  tagsInside,
} from './migration-rename-scan.mjs';
import { assertsType } from './migration-static-values.mjs';
import { analyzeThemeScopes } from './migration-theme-scopes.mjs';

// Lyra-to-Lyra rename and module-review profiles.
//
// Lyra-only names are short and shared: `open`, `base`, `lr-close` and many `--lr-*` properties
// each belong to several components, so a rewrite must never change what a site reaches.
//
// - Attributes, properties and slots are rewritten on a proven owner: the element carrying the
//   binding, the type selector in front of `[attr]`, or a `querySelector('lr-*')`-rooted call.
// - `::part()` is rewritten only when its compound selector names the owning component; a part
//   reached through a class, a foreign element or an `exportparts` forward is reported.
// - Events bubble and custom properties inherit, so ownership alone does not bound their reach.
//   A listener moves to the new name only when no other component already dispatches it, and an
//   unowned listener or any custom-property occurrence only when, in addition, every component
//   exposing the old name renamed it to that one target.
// - A boolean replaced by its inverse is rewritten only from a static attribute that reaches the
//   element as an attribute (HTML files and Lit templates); frameworks that assign properties
//   would receive the string.
//
// Everything else is reported with a location. During the alias window an old name keeps working,
// so a report avoids an unsafe rewrite. Already retired aliases get a separate removal report,
// without a promise that the old name still works. A report is acknowledged in place with a
// `lyra-migrate-reviewed: CODE:name` comment, which keeps `--check` usable as a CI gate.

const RENAME_REVIEW = 'RENAME_REVIEW';
const RENAME_TARGET_SHARED_REVIEW = 'RENAME_TARGET_SHARED_REVIEW';
const NAME_GAINED_OWNER_REVIEW = 'NAME_GAINED_OWNER_REVIEW';
const POLARITY_REVIEW = 'POLARITY_REVIEW';
const DETAIL_SHAPE_REVIEW = 'DETAIL_SHAPE_REVIEW';
const DETAIL_FIELD_REVIEW = 'DETAIL_FIELD_REVIEW';
const DEPRECATED_MEMBER_REVIEW = 'DEPRECATED_MEMBER_REVIEW';
const DEPRECATED_CONTENT_REVIEW = 'DEPRECATED_CONTENT_REVIEW';
const RENAME_CONFLICT_REVIEW = 'RENAME_CONFLICT_REVIEW';
const UNUSED_ACKNOWLEDGEMENT = 'UNUSED_ACKNOWLEDGEMENT';
const ANCHORED_MEMBER =
  /\b(?:querySelector|closest|createElement)\s*(?:<[^>\n]+>)?\(\s*(['"`])(lr-[a-z0-9]+(?:-[a-z0-9]+)*)\1\s*\)\s*!?\s*(?:\?\.|\.)\s*([A-Za-z_$][\w$]*)/g;
const ATTRIBUTE_METHODS = new Set(['setAttribute', 'getAttribute', 'hasAttribute', 'removeAttribute', 'toggleAttribute']);
const LISTENER_ON_RECEIVER = /\b(?:add|remove)EventListener\s*\(\s*$/;
const LISTENER_METHODS = new Set(['addEventListener', 'removeEventListener']);
// Static attribute strings reach the element as attributes only in plain HTML (including Angular
// templates and Markdown) and in Lit `html` templates. React 19, Vue and Svelte assign a string to
// a same-named property, where "false" is truthy.
const ATTRIBUTE_SEMANTICS_FILE = /\.(?:html?|xhtml|md|markdown)$/i;
const LIT_TEMPLATE_FILE = /\.(?:[cm]?[jt]s)$/i;

function sortReportEntries(entries, codeKey) {
  return entries.sort((left, right) =>
    left.line - right.line || left.column - right.column || String(left[codeKey]).localeCompare(String(right[codeKey])));
}

export function migrateRenameText(original, contract, options) {
  const file = options.file ?? '<memory>';
  const origin = options.origin;
  const profile = contract.renameProfiles.get(origin);
  invariant(profile, `unknown migration origin ${String(origin)}`);
  const result = {
    content: original,
    changes: [],
    warnings: [],
    acknowledged: 0,
    usage: {
      webawesome: { automatic: 0, manual: 0 },
      shoelace: { automatic: 0, manual: 0 },
    },
    blockedMappings: new Set(),
    blockedEcosystems: new Set(),
    bareImportEcosystems: new Set(),
    blockedLocalMigrations: new Set(),
    constructedEvents: new Set(),
    looseEvents: new Set(),
    scriptedDefaults: new Set(),
    mentioned: new Set(),
    nesting: new Map(),
    registersLocale: false,
  };
  if (profile.isEmpty) return result;

  const starts = lineStarts(original);
  const ignoredRanges = renameIgnoredRanges(original, file);
  const inComment = rangeTester(ignoredRanges);
  const unsafe = [];
  const openingTokens = scanAllOpeningTags(original, ignoredRanges, { unsafe, file, inside: inComment });
  const mentioned = mentionedTags(original, new Set([...profile.tags, ...(profile.reviewUpgrade ? upgradeTags : []), ...profile.data.globals.flatMap((entry) => entry.tag ?? [])]), inComment);
  // What the other scanned files show: the first pass collects it, a single text only knows itself.
  const project = options.project ?? null;
  if (options.collectEventSources) collectEventSources(original, inComment, options.collectEventSources);
  const nesting = project?.nesting ?? (profile.data.detailChanges.length || profile.data.retiredEvents.length
    ? nestedTags(original, openingTokens, profile.tags, inComment)
    : new Map());
  const registersLocale = [...original.matchAll(/\b(?:registerLyraLocale|bridgeLyraLocale)\b|\.strings\b/g)].some((match) => !inComment(match.index));
  Object.assign(result, { mentioned, nesting, registersLocale });
  const acknowledgements = scanReviewAcknowledgements(original, ignoredRanges, starts, openingTokens);
  const litTemplates = LIT_TEMPLATE_FILE.test(file) ? rangeTester(taggedTemplateRanges(original, ['html', 'svg'], inComment)) : () => false;
  const templates = templateLiteralRanges(original, inComment);
  const literals = mergeRanges([...quotedStringRanges(original, inComment), ...templates]);
  const inLiteral = rangeTester(literals);
  const inCss = rangeTester(stylesheetRanges(original, file, inComment));
  const attributeSemantics = (offset) => ATTRIBUTE_SEMANTICS_FILE.test(file) || litTemplates(offset);
  const formsOf = (binding, attribute, token) =>
    bindingForms(binding, attribute, !attributeSemantics(token.start));
  const release = `Lyra ${profile.toMajor}`;
  const removal = `${profile.aliasRemovalMajor}.0.0`;
  /** The names that an old event name can become in a rewrite. */
  const newEventNames = (name) => [...profile.renamesNamed('event', name).map((entry) => entry.to),
    ...profile.retiredEventsNamed(name).filter((entry) => entry.sameDetail).map((entry) => entry.replacement)];
  // An application that constructs a Lyra event itself (tests, adapters, re-dispatch) keeps sending
  // the name it wrote; moving that name's listeners anywhere in the scanned set would disconnect them.
  for (const name of constructedEventNames(original, inComment)) {
    if (newEventNames(name).length) result.constructedEvents.add(name);
  }
  const constructedEvents = new Set([...(options.constructedEvents ?? []), ...result.constructedEvents]);
  // Listener calls by receiver and handler. One handler added for both an old name and its
  // new name on one receiver runs twice per activation while both names fire; renamed, the DOM
  // keeps only one of the two identical registrations and the handler would silently run once.
  const listeners = profile.data.renames.some((entry) => entry.kind === 'event') || profile.data.retiredEvents.some((entry) => entry.sameDetail) ? listenerCalls(original, inComment) : [];
  /** Whether this listener call's receiver already adds or removes the same handler for a new name of `name`, or may do so. */
  const listenerConflict = (quote, name) => {
    const own = listeners.find((call) => call.names?.some((entry) => entry.start === quote + 1));
    const same = own ? listeners.filter((call) => call.identity === own.identity) : [];
    if (same.some((call) => call.names?.some(({ value }) => newEventNames(name).includes(value)))) return 'same-handler';
    if (same.some((call) => !call.names)) return 'computed-name';
    return assertsType(original, quote + name.length + 2) && 'typed-name';
  };
  // An event name that any scanned file also holds outside a listener call that can be rewritten: renamed at one place
  // only, the listener would no longer be removed.
  const inQuotes = rangeTester(mergeRanges(quotedStringRanges(original, inComment)));
  const unproven = new Set();
  for (const match of original.matchAll(/(['"`])(?:(?:window|document|body):)?(lr-[a-z0-9]+(?:-[a-z0-9]+)*)\1/g)) {
    const retired = profile.retiredEventsNamed(match[2]).filter((entry) => entry.sameDetail);
    if (!retired.length || inComment(match.index)) continue;
    const call = LISTENER_ON_RECEIVER.exec(original.slice(Math.max(0, match.index - 120), match.index));
    if (!call && match[1] === '`' && (inQuotes(match.index) || /\.(?:md|markdown)$/i.test(file))) continue;
    const tag = call ? provenTag(original, match.index - call[0].length, inComment, inLiteral) : null;
    if (retired.some((entry) => entry.tag !== tag)) unproven.add(match.index);
    if (unproven.has(match.index) || listenerConflict(match.index, match[2])) result.looseEvents.add(match[2]);
  }
  const loose = new Set([...(options.looseEvents ?? []), ...result.looseEvents]);
  const sameHandlerListens = (quote, name) => (unproven.has(quote) ? 'unproven' : loose.has(name) ? 'other-use' : listenerConflict(quote, name));
  const written = scriptWrites(original, inComment);
  const edits = [];
  const seenWarnings = new Set();
  const handledStrings = new Set();
  const handledMembers = new Set();
  const unique = (values) => [...new Set(values)];
  const list = (values) => unique(values).join(', ');
  const soleTag = (entries) => (unique(entries.map((entry) => entry.tag)).length === 1 ? entries[0].tag : null);
  const hint = (code, member) => `After review, mark the site with a "lyra-migrate-reviewed: ${code}:${ackName(member)}" comment.`;

  const rewrite = (start, end, replacement, { tag, member, action, target, message }) => {
    edits.push({ start, end, replacement });
    result.changes.push(reportEntry({
      textStarts: starts,
      file,
      offset: start,
      origin,
      upstreamTag: tag,
      upstreamMember: member,
      action,
      target,
      message,
    }));
  };
  const warn = (offset, { tag = null, member, code, target = null, message }) => {
    const key = `${offset}:${code}:${member}`;
    if (seenWarnings.has(key)) return;
    seenWarnings.add(key);
    if (acknowledgements.consume(locationAt(starts, offset).line, code, member)) {
      result.acknowledged += 1;
      return;
    }
    result.warnings.push(reportEntry({
      textStarts: starts,
      file,
      offset,
      origin,
      upstreamTag: tag,
      upstreamMember: member,
      action: 'manual-review',
      target,
      warningCode: code,
      message: `${message} ${hint(code, member)}`,
    }));
  };
  /** Whether the name that ends at `end` is only assigned to there. */
  const assigns = (end) => /^\s*=(?![=>])/.test(original.slice(end, end + 64));
  const reviewMessage = (review) => {
    const subject = review.kind === 'component'
      ? `<${review.tag}>`
      : review.kind === 'slot' && review.name === ''
        ? `Content in the default slot of ${review.tag}`
        : `The ${review.tag} ${review.kind} ${review.name}`;
    return `${subject} ${review.removedIn ? `was removed in ${review.removedIn}` : `is deprecated and scheduled for removal in ${review.removalNotBefore}`}; migrate to ${review.replacement} by hand.`;
  };
  const reportReview = (offset, review) =>
    warn(offset, { tag: review.tag, member: review.name, code: DEPRECATED_MEMBER_REVIEW, target: review.replacement, message: reviewMessage(review) });
  /** `write` marks a site that only sets the property; an entry can leave those out, or name other sites instead. */
  const reportPropertyChange = (offset, entry, write = false) => (entry.reliesOn || (write && entry.reads)) || warn(offset, {
    tag: entry.tag, member: entry.property, code: 'PROPERTY_CHANGE_REVIEW', target: entry.property,
    message: `Review ${entry.tag}.${entry.property}${entry.method ? '()' : ''} for ${release}: ${entry.summary}`,
  });
  reportModuleReviews(original, file, profile.data.moduleReviews, openingTokens, inComment, rewrite, warn);
  if (profile.reviewUpgrade) result.signs = reportUpgradeReviews(original, { openingTokens, mentioned, inComment, inCss, inLiteral, literals, compoundTypeBefore, attributeSemantics, written, rewrite, warn });
  applyGlobals(original, file, profile.data.globals, { inComment, inCss, inLiteral, openingTokens, compoundTypeBefore, mentioned, project, rewrite, warn });
  if (profile.data.rules.includes('theme-scopes')) {
    const analysis = analyzeThemeScopes(original, { file });
    for (const { offset, change } of analysis.insertions) {
      rewrite(offset, offset, analysis.marker, {
        tag: change.upstreamTag, member: change.upstreamMember, action: change.action, target: change.target, message: change.message,
      });
    }
    for (const entry of analysis.warnings) {
      warn(starts[entry.line - 1] + entry.column - 1, {
        tag: entry.upstreamTag, member: entry.upstreamMember ?? entry.upstreamTag ?? entry.target, code: entry.warningCode, target: entry.target, message: entry.message,
      });
    }
  }
  const unownedReviews = (kind, name, offset, owner) => {
    const own = owner ? profile.reviewFor(owner, kind, name) : null;
    if (own) reportReview(offset, own);
    else if (!profile.exposes(kind, name, owner)) {
      for (const review of profile.reviewsNamed(kind, name)) reportReview(offset, review);
    }
  };
  const label = (kind) => (kind === 'css-property' ? 'custom property' : kind);
  const detailNote = (name) => {
    const details = profile.detailsNamed(name);
    return details.length ? ` Its ${release} detail also changed: ${details.map((entry) => `${entry.tag}: ${entry.summary}`).join(' ')}` : '';
  };

  /**
   * An old name at a site that does not bound its reach: an unowned listener, a listener on an
   * element that does not dispatch it, or any custom-property occurrence. Rewrites only a global
   * rename; otherwise reports which components moved and which did not.
   */
  const unownedMove = ({ kind, name, start, context, rewritable, action }) => {
    const renames = profile.renamesNamed(kind, name);
    const targets = unique(renames.map((entry) => entry.to));
    const constructed = kind === 'event' && constructedEvents.has(name);
    if (rewritable && !constructed && profile.isGlobal(kind, name)) {
      rewrite(start, start + name.length, targets[0], {
        tag: soleTag(renames),
        member: name,
        action,
        target: targets[0],
        message: `Rename ${name} to ${targets[0]}; every component exposing it renamed it, and no other component uses ${targets[0]}.`,
      });
      return targets[0];
    }
    const sourceKeepers = unique(targets.flatMap((to) => profile.sourceKeepers(kind, name, to)))
      .filter((tag) => !renames.some((entry) => entry.tag === tag));
    const targetKeepers = unique(targets.flatMap((to) => profile.targetKeepers(kind, name, to)));
    const shared = targets.length === 1 && !sourceKeepers.length && targetKeepers.length > 0 && !renames.some((entry) => entry.polarity);
    warn(start, {
      tag: soleTag(renames),
      member: name,
      code: shared ? RENAME_TARGET_SHARED_REVIEW : RENAME_REVIEW,
      target: targets.join(' | '),
      message:
        (kind === 'css-property'
          ? 'Custom properties inherit into nested components. '
          : context === 'listener'
            ? 'This listener does not prove which element it listens to. '
            : 'This string may name an event of any component. ') +
        `${list(renames.map((entry) => entry.tag))} renamed the ${label(kind)} ${name} to ${targets.join(' or ')}` +
        (sourceKeepers.length ? `, while ${list(sourceKeepers)} still ${sourceKeepers.length === 1 ? 'uses' : 'use'} ${name}` : '') +
        (targetKeepers.length ? `; ${list(targetKeepers)} already ${targetKeepers.length === 1 ? 'uses' : 'use'} ${targets.join(' and ')}, which this site would start reaching` : '') +
        (constructed ? `; the scanned code also dispatches ${name} itself, so its listeners and dispatches must move together` : '') +
        `. Update it by hand for the components it is meant for; ${name} has a recorded removal floor of ${removal}; check the installed release migration guide.` +
        (kind === 'event' ? detailNote(targets[0]) : ''),
    });
    return null;
  };

  /** What an event listener on `owner` (or an unowned listener) would be rewritten to, without side effects. */
  const eventMove = (name, owner, rewritable = true) => {
    if (constructedEvents.has(name)) return null;
    const retired = owner ? profile.retiredEventFor(owner, name) : null;
    if (retired?.sameDetail) return retired.replacement;
    const own = owner ? profile.renameFor(owner, 'event', name) : null;
    if (own) return profile.targetKeepers('event', name, own.to).length ? null : own.to;
    if (!rewritable || !profile.renamesNamed('event', name).length || profile.exposes('event', name, owner)) return null;
    return profile.isGlobal('event', name) ? profile.renamesNamed('event', name)[0].to : null;
  };

  /**
   * `conflict` is true when the element binds the new name too, `'same-handler'` when the listener
   * call's receiver already adds or removes this same handler for the new name, and `'computed-name'`
   * when it does so for a name that the source does not show.
   */
  const conflictMessage = (conflict, subject, to) =>
    conflict === 'typed-name'
      ? `A type assertion belongs to this event name, which is now ${to}; update both by hand.`
    : conflict === 'same-handler'
      ? `${subject} already listens to ${to} with this same handler; renamed, the two identical registrations would ` +
        `collapse into one, so the handler would run once per activation instead of twice. Rename or remove this ` +
        `call, and its add or remove counterpart, together by hand.`
      : conflict === 'computed-name'
        ? `${subject} also adds or removes this same handler for a computed event name. If that name can be ${to}, the two ` +
          'registrations would collapse into one; check it, then rename this call by hand.'
        : `${subject} already listens to ${to}; merge the two handlers by hand.`;

  /** A Lyra element with text content only: no nested component can send an event through it. */
  const holdsOnlyText = (token) =>
    /^lr-/i.test(token.tag) &&
    (token.selfClosing || new RegExp(`^[^<{]*</${regexEscape(token.tag)}\\s*>`, 'i').test(original.slice(token.end + 1)));

  /**
   * The entries whose events a listener on `owner` can hear. One that dispatches the event itself is
   * assumed to be listened to for its own, unless the markup shows a changed component inside it.
   */
  const heardFrom = (entries, own, name, owner, nested) => {
    if (!entries.length) return entries;
    if (own || profile.exposes('event', name, owner)) return entries.filter((entry) => entry === own || nested().has(entry.tag));
    // Narrow only speculative reviews, never a rewrite. A fragment with no identifiable
    // sender for this event, an incomplete scan or a computed tag still needs review.
    const sources = project?.eventSources;
    if (!sources || sources.dynamic) return entries;
    const used = entries.filter(({ tag }) => sources.tags.has(tag) || sources.possible.has(tag));
    return used.length || profile.exposers('event', name).some((tag) => sources.tags.has(tag)) ? used : entries;
  };
  const noTags = () => new Set();
  const inside = (token) => tagsInside(original, token, openingTokens, inComment);
  /** What a listener on an element that a script names can hear from: the markup shows it, or else every component of this file counts. */
  const insideElement = (element) => () => (element?.token ? inside(element.token) : (!element?.created && nesting.get(element?.tag)) || mentioned);

  /** Why a listener that the tool renames elsewhere stays as it is here. */
  const whyKept = (context, conflict) =>
    context === 'event name string' ? ' Not changed: the tool does not follow an event name outside a listener call.'
    : conflict === 'unproven' ? ' Not changed: the element is not selected here, or its variable is also used in another way in this file.'
    : conflict === 'other-use' ? ' Not changed: this event name is also used in another way in the scanned files, and both ends of a listener need one name.'
    : conflict ? ' Not changed: this element also listens to the new name.' : '';

  const eventSite = ({ name, start, owner, context, rewritable = true, conflict = false, ownOnly = false, nested = noTags }) => {
    const retired = owner ? profile.retiredEventFor(owner, name) : null;
    if (retired?.sameDetail && rewritable && !conflict && eventMove(name, owner)) {
      rewrite(start, start + name.length, retired.replacement, {
        tag: owner, member: name, action: 'rewrite-event', target: retired.replacement,
        message: `Rename the ${owner} event ${name} to ${retired.replacement}. ${retired.summary}`,
      });
      return;
    }
    const retiredCandidates = heardFrom(profile.retiredEventsNamed(name), retired, name, owner, nested);
    if (retiredCandidates.length) {
      warn(start, {
        tag: soleTag(retiredCandidates),
        member: name,
        code: 'RETIRED_EVENT_REVIEW',
        target: unique(retiredCandidates.map((entry) => entry.replacement)).join(', '),
        message: `${name} is no longer dispatched by ${list(retiredCandidates.map((entry) => entry.tag))} in ${release}. ` +
          retiredCandidates.map((entry) => `${entry.tag}: use ${entry.replacement}. ${entry.summary}`).join(' ') +
          (retiredCandidates.some((entry) => entry.sameDetail) ? whyKept(context, conflict) : '') +
          ' Review this listener and its matching removal together; keep unrelated events with the same spelling, ' +
          'check nested event targets, and merge any existing canonical listener without dropping or duplicating handler calls.',
      });
    }
    const own = owner ? profile.renameFor(owner, 'event', name) : null;
    let current = name;
    if (own) {
      const keepers = profile.targetKeepers('event', name, own.to);
      if (constructedEvents.has(name)) {
        warn(start, {
          tag: owner,
          member: name,
          code: RENAME_REVIEW,
          target: own.to,
          message:
            `Not renamed: the scanned code dispatches ${name} itself, so this listener would stop hearing it. Rename the ` +
            `dispatch and its listeners to ${own.to} together; ${name} has a recorded removal floor of ${removal}; check the installed release migration guide.${detailNote(own.to)}`,
        });
      } else if (keepers.length) {
        warn(start, {
          tag: owner,
          member: name,
          code: RENAME_TARGET_SHARED_REVIEW,
          target: own.to,
          message:
            `Not renamed: ${list(keepers)} also ${keepers.length === 1 ? 'dispatches' : 'dispatch'} ${own.to}, so this listener would ` +
            `start receiving their events when they are nested inside this ${owner}. Rename it by hand and ignore events whose ` +
            `target is not this ${owner}; ${name} has a recorded removal floor of ${removal}; check the installed release migration guide.${detailNote(own.to)}`,
        });
      } else if (conflict) {
        warn(start, {
          tag: owner,
          member: name,
          code: RENAME_CONFLICT_REVIEW,
          target: own.to,
          message: `${conflictMessage(conflict, `This ${owner}`, own.to)} ${name} has a recorded removal floor of ${removal}; check the installed release migration guide.`,
        });
      } else {
        const narrowed = profile.sourceKeepers('event', name, own.to).filter((tag) => tag !== owner);
        rewrite(start, start + name.length, own.to, {
          tag: owner,
          member: name,
          action: 'rewrite-event',
          target: own.to,
          message:
            `Rename the ${owner} event ${name} to ${own.to}.` +
            (narrowed.length
              ? ` ${list(narrowed)} still ${narrowed.length === 1 ? 'dispatches' : 'dispatch'} ${name}; this listener stops hearing theirs from nested elements.`
              : ''),
        });
        current = own.to;
      }
    } else if (profile.renamesNamed('event', name).length && !profile.exposes('event', name, owner)) {
      if (conflict) {
        warn(start, {
          tag: soleTag(profile.renamesNamed('event', name)),
          member: name,
          code: RENAME_CONFLICT_REVIEW,
          target: profile.renamesNamed('event', name)[0].to,
          message: conflictMessage(conflict, conflict === true ? 'This element' : 'This receiver', profile.renamesNamed('event', name)[0].to),
        });
      } else {
        current = unownedMove({ kind: 'event', name, start, context, rewritable, action: 'rewrite-event' }) ?? name;
      }
    }
    const ownDetail = owner ? profile.detailFor(owner, current) : null;
    const affected = ownOnly ? [ownDetail].filter(Boolean) : heardFrom(profile.detailsNamed(current), ownDetail, current, owner, nested);
    if (affected.length) {
      warn(start, {
        tag: soleTag(affected),
        member: current,
        code: DETAIL_SHAPE_REVIEW,
        target: current,
        message:
          `The ${current} event detail changed in ${release} and cannot be aliased: ` +
          affected.map((entry) => `${entry.tag}: ${entry.summary}`).join(' ') +
          ` Update this handler if it ${affected.some((entry) => /move preventDefault\(\)/i.test(entry.summary)) ? 'calls preventDefault(), which no longer has an effect, or ' : ''}reads the detail of ${affected.length === 1 && ownDetail ? `the ${owner} event` : 'one of these components'}.`,
      });
    }
    const gained = current === name && !ownOnly
      ? heardFrom(profile.gainedOwners('event', name).map((tag) => ({ tag })), null, name, owner, nested).map(({ tag }) => tag) : [];
    if (gained.length) {
      warn(start, {
        tag: soleTag(gained.map((tag) => ({ tag }))),
        member: name,
        code: NAME_GAINED_OWNER_REVIEW,
        target: name,
        message:
          `In ${release}, ${list(gained)} also ${gained.length === 1 ? 'dispatches' : 'dispatch'} ${name}. This ${context} does not prove ` +
          'which element it listens to, so it may start receiving those events; ignore them by event target if it should not.',
      });
    }
    unownedReviews('event', name, start, owner);
  };

  const reportMirroredDetail = (entry, start) => warn(start, {
    tag: entry.tag,
    member: entry.mirror,
    code: DETAIL_SHAPE_REVIEW,
    target: entry.mirror,
    message: `If this listens to an ${entry.tag}, its ${entry.mirror} event detail changed in ${release} and cannot be aliased: ${entry.summary}`,
  });

  const reportedDetailFieldOffsets = new Set();
  const detailFieldAccess = /\b([A-Za-z_$][\w$]*)\s*(?:\?\.|\.)\s*detail\s*(?:\?\.|\.)\s*(open|collapsed)\b/g;
  const reportDetailField = (field, start, owner = null, event = null) => {
    if (reportedDetailFieldOffsets.has(start)) return;
    const exact = owner && event ? profile.detailFieldFor(owner, event) : null;
    if (exact && exact.field === field) {
      const target = exact.relation === 'equal' ? 'detail.expanded' : '!detail.expanded';
      const relation = exact.relation === 'equal' ? 'carries the same value as' : 'is the inverse of';
      const removal = exact.removedIn
        ? ` It was removed in ${exact.removedIn}.`
        : ' This notice does not assert that the field was removed.';
      warn(start, {
        tag: owner,
        member: field,
        code: DETAIL_FIELD_REVIEW,
        target,
        message: `The ${owner} ${event} detail field ${field} is deprecated: it ${relation} detail.expanded (${exact.notice}). Read ${target} in this handler by hand; no field rewrite was applied.${removal}`,
      });
      reportedDetailFieldOffsets.add(start);
      return;
    }
    const candidates = event ? profile.detailFieldsNamed(event).filter((entry) => entry.field === field) : [];
    const possible = candidates.length ? candidates : (profile.data.detailFields ?? []).filter((entry) => entry.field === field);
    if (!possible.length) return;
    const possibilities = [...new Set(possible.map((entry) => `${entry.tag}/${entry.event} (${entry.relation})`))];
    warn(start, {
      tag: null,
      member: field,
      code: DETAIL_FIELD_REVIEW,
      target: null,
      message: `This detail.${field} read has no proven Lyra tag and event. Matching published field contracts are ${possibilities.join(', ')}; identify the runtime detail type and migrate it by hand. No field rewrite was applied.`,
    });
    reportedDetailFieldOffsets.add(start);
  };
  const inspectMarkupDetailFields = (owner, event, attribute) => {
    if (attribute.valueStart === null || attribute.valueEnd === null) return;
    const value = original.slice(attribute.valueStart, attribute.valueEnd);
    for (const match of value.matchAll(detailFieldAccess)) {
      const start = attribute.valueStart + match.index + match[0].lastIndexOf(match[2]);
      reportDetailField(match[2], start, owner, event);
    }
  };
  for (const { tag, nameStart } of unsafe) {
    const owner = tag.toLowerCase();
    if (profile.tags.has(owner)) warn(nameStart, {
      tag: owner, member: owner, code: 'DYNAMIC_VALUE_REVIEW', target: owner, message: splitTagMessage,
    });
  }
  // Inspect every event binding, including owners/events that have no rename or shape-migration
  // row. These are precisely the cases where the field report must preserve ownership ambiguity.
  for (const token of openingTokens) {
    const owner = token.tag.toLowerCase();
    for (const attribute of parseTagAttributes(original, token)) {
      const event = markupEventName(attribute.rawName);
      if (event && event.name.startsWith('lr-')) inspectMarkupDetailFields(owner, event.name, attribute);
    }
  }

  /**
   * Reports a member rename whose new name a script in this file writes too: `setAttribute(old, 'x')` and
   * `removeAttribute(new)` are two attributes before the rename, and one that ends up removed after it.
   */
  const writtenByScript = (owner, rule, start) => {
    const write = written(owner, rule.from, rule.to);
    if (!write) return false;
    warn(start, {
      tag: owner,
      member: rule.from,
      code: RENAME_CONFLICT_REVIEW,
      target: rule.to,
      message: write === 'written'
        ? `A script in this file also writes ${rule.to}, and may do so on this ${owner}. Renamed, ${rule.from} and ${rule.to} are one ` +
          'member, and the last write wins. Decide which value stays, then rename by hand.'
        : `A script in this file writes a computed attribute of ${owner}. If its name can be ${rule.to}, that write and this one would ` +
          'meet in one attribute; check it, then rename by hand.',
    });
    return true;
  };

  const memberSite = ({ owner, kind, name, start, forms, dynamic, removal: removalRange, staticValue, write = true }) => {
    const propertyMatch = forms.filter(([candidateKind]) => candidateKind === 'property' || candidateKind === 'attribute')
      .map(([candidateKind, candidate]) => ({ candidateKind, candidate, entry: profile.propertyChangeFor(owner, candidate, candidateKind) }))
      .find((item) => item.entry);
    if (propertyMatch) {
      const preservedDefault = propertyMatch.candidateKind === 'attribute' && staticValue !== undefined &&
        profile.defaultsFor(owner).some((entry) => entry.attribute === propertyMatch.candidate &&
          (entry.value === true ? staticValue === '' || staticValue === propertyMatch.candidate : String(entry.value) === staticValue));
      if (!preservedDefault) reportPropertyChange(start, propertyMatch.entry, write);
    }
    const review = forms.map(([candidateKind, candidate]) => profile.reviewFor(owner, candidateKind, candidate)).find(Boolean);
    if (review) reportReview(start, review);
    const rule = forms.map(([candidateKind, candidate]) => profile.renameFor(owner, candidateKind, candidate)).find(Boolean);
    if (!rule) return null;
    if (rule.polarity === 'inverted' && (dynamic || !removalRange)) {
      const target = kind === 'binding' ? memberStyle(name, rule.to) : rule.to;
      warn(start, {
        tag: owner,
        member: rule.from,
        code: POLARITY_REVIEW,
        target: rule.to,
        message:
          `${target} is the inverse of ${name} on ${owner}, and this ${kind === 'binding' ? 'binding' : kind === 'property' ? 'property access' : 'attribute binding'} ` +
          'is not a static attribute. ' +
          `Bind the negated value to ${target} by hand; ${name} has a recorded removal floor of ${removal}; check the installed release migration guide.`,
      });
      return null;
    }
    return rule;
  };
  const renamedMembers = (owner) => unique([
    ...profile.data.renames.filter((entry) => entry.tag === owner && ['attribute', 'property', 'event'].includes(entry.kind)).map((entry) => entry.from),
    ...profile.data.reviews.filter((entry) => entry.tag === owner && ['attribute', 'property', 'event'].includes(entry.kind)).map((entry) => entry.name),
    ...profile.data.retiredEvents.filter((entry) => entry.tag === owner).map((entry) => entry.event),
    ...profile.data.propertyChanges.filter((entry) => entry.tag === owner && !entry.method && !entry.reads && !entry.reliesOn).flatMap((entry) => [
      entry.property,
      ...(entry.attribute ? [entry.attribute] : []),
      ...formerNames(entry),
      ...(entry.attributes ?? []),
    ]),
  ]);

  // --- Markup: event listeners on any element; attributes, properties, spreads and exportparts on the owner.
  const mirroredDetails = profile.data.detailChanges.filter((entry) => entry.mirror);
  const defaultTokens = [];
  for (const token of openingTokens) {
    const owner = token.tag.toLowerCase();
    const attributes = parseTagAttributes(original, token);
    const lyraOwner = profile.tags.has(owner);
    // Svelte's `{name}` binds the member of that name.
    const shorthands = lyraOwner ? openingTagBraceGroups(original, token).map((group) => group.body).filter((body) => /^[A-Za-z_$][\w$]*$/.test(body)) : [];
    const bound = lyraOwner ? boundMemberNames(attributes, shorthands) : null;
    // The mirrored events that a listener here can hear: from the element itself or from one inside it.
    const named = mirroredDetails.filter((entry) => attributes.some(({ rawName }) => rawName.includes(entry.mirror)));
    const nestedHere = named.some((entry) => entry.tag !== owner) ? inside(token) : noTags();
    const heardMirrors = named.filter((entry) => entry.tag === owner || nestedHere.has(entry.tag));
    const mirrors = heardMirrors.map((entry) => entry.mirror);

    // Plan first: a rename that binds one name twice on an element breaks the template (Lit throws
    // on duplicate bindings, Vue and Svelte refuse to compile, TSX reports a duplicate prop).
    const finalNames = new Map();
    const planned = attributes.map((attribute) => {
      const event = markupEventName(attribute.rawName, mirrors);
      let finalRaw = attribute.rawName;
      if (event && event.name.startsWith('lr-')) {
        const to = eventMove(event.name, owner);
        if (to) finalRaw = attribute.rawName.slice(0, event.offset) + to + attribute.rawName.slice(event.offset + event.name.length);
      } else if (lyraOwner) {
        const binding = markupMemberBinding(attribute);
        const rule = binding && binding.form !== 'member' &&
          formsOf(binding, attribute, token).map(([kind, name]) => profile.renameFor(owner, kind, name)).find(Boolean);
        if (rule && !rule.polarity) finalRaw = attribute.rawName.slice(0, binding.offset) + rule.to + attribute.rawName.slice(binding.offset + binding.name.length);
      }
      // Vue's `v-on:` and `v-bind:` are the long forms of `@` and `:`.
      const key = finalRaw.toLowerCase().replace(/^v-on:/, '@').replace(/^v-bind:/, ':');
      finalNames.set(key, (finalNames.get(key) ?? 0) + 1);
      return { attribute, event, key, renamed: finalRaw !== attribute.rawName };
    });

    if (lyraOwner && renamedMembers(owner).length) {
      for (const group of openingTagBraceGroups(original, token)) {
        const shorthand = /^[A-Za-z_$][\w$]*$/.exec(group.body)?.[0];
        if (!shorthand) {
          warn(group.start, {
            tag: owner,
            member: owner,
            code: 'DYNAMIC_VALUE_REVIEW',
            target: null,
            message: `This spread on ${owner} may carry renamed or deprecated members (${list(renamedMembers(owner))}); rename them where the object is built.`,
          });
          continue;
        }
        const forms = [['property', camelCase(shorthand)], ['attribute', kebabCase(shorthand)]];
        const review = forms.map(([kind, name]) => profile.reviewFor(owner, kind, name)).find(Boolean);
        if (review) reportReview(group.start + 1, review);
        const propertyChange = profile.propertyChangeFor(owner, camelCase(shorthand));
        if (propertyChange) reportPropertyChange(group.start + 1, propertyChange, true);
        const rule = forms.map(([kind, name]) => profile.renameFor(owner, kind, name)).find(Boolean);
        if (rule) {
          warn(group.start + 1, {
            tag: owner,
            member: rule.from,
            code: rule.polarity ? POLARITY_REVIEW : RENAME_REVIEW,
            target: rule.to,
            message: `The shorthand {${shorthand}} binds the deprecated ${owner} ${rule.kind} ${rule.from}; write ${memberStyle(shorthand, rule.to)}={${rule.polarity ? `!${shorthand}` : shorthand}} by hand.`,
          });
        }
      }
    }

    for (const { attribute, event, key, renamed } of planned) {
      if (event) {
        if (event.name.startsWith('lr-')) {
          inspectMarkupDetailFields(owner, event.name, attribute);
          eventSite({
            name: event.name,
            start: attribute.nameStart + event.offset,
            owner,
            context: 'listener',
            conflict: renamed && finalNames.get(key) > 1,
            ownOnly: holdsOnlyText(token),
            nested: () => inside(token),
          });
        } else {
          for (const entry of heardMirrors) {
            if (entry.mirror === event.name) reportMirroredDetail(entry, attribute.nameStart + event.offset);
          }
        }
        continue;
      }
      if (!lyraOwner) continue;
      // A Lit element binding other than ref() may be a spread directive that sets members.
      if (/^(?:v-(?:bind|on)$|(?:v-bind:|v-on:|v-model:|[:@])\[)/.test(attribute.rawName) || (attribute.rawName.startsWith('${') && !/^\$\{\s*ref\s*\(/.test(attribute.rawName))) {
        if (renamedMembers(owner).length) {
          warn(attribute.nameStart, {
            tag: owner,
            member: owner,
            code: 'DYNAMIC_VALUE_REVIEW',
            target: null,
            message: `This object binding on ${owner} may carry renamed or deprecated members (${list(renamedMembers(owner))}); rename them where the object is built.`,
          });
        }
        continue;
      }
      const exported = expressionBinding(attribute.rawName, 'exportparts|exportParts');
      if (exported) {
        const lists = attributeStrings(original, attribute, Boolean(exported[1]));
        const source = original.slice(attribute.valueStart ?? attribute.nameEnd, attribute.valueEnd ?? attribute.nameEnd);
        const moved = lists ? [] : [...profile.data.renames.map((entry) => [entry, entry.from]), ...profile.data.reviews.map((entry) => [entry, entry.name])]
          .filter(([entry, name]) => entry.tag === owner && entry.kind === 'part' && new RegExp(`(?<![\\w-])${regexEscape(name)}(?![\\w-])`).test(source))
          .map(([, name]) => name);
        if (moved.length) {
          warn(attribute.nameStart, {
            tag: owner, member: owner, code: 'DYNAMIC_VALUE_REVIEW', target: null,
            message: `This exportparts of ${owner} is computed and names changed parts (${list(moved)}); update them by hand.`,
          });
        }
        for (const match of (lists ?? []).flatMap((entry) => [...(entry.value ?? '').matchAll(/([^,\s:]+)(\s*:\s*[^,\s]+)?/g)].map((found) => Object.assign(found, { listStart: entry.start, typed: entry.typed })))) {
          const inner = match[1];
          const start = match.listStart + match.index;
          const review = profile.reviewFor(owner, 'part', inner);
          if (review) reportReview(start, review);
          const rule = profile.renameFor(owner, 'part', inner);
          if (!rule) continue;
          if (match.typed) {
            warn(start, {
              tag: owner, member: inner, code: RENAME_REVIEW, target: rule.to,
              message: `The ${owner} part ${inner} is now ${rule.to}. A type assertion belongs to this list; update both by hand.`,
            });
            continue;
          }
          rewrite(start, start + inner.length, match[2] ? rule.to : `${rule.to}:${inner}`, {
            tag: owner,
            member: inner,
            action: 'rewrite-part',
            target: rule.to,
            message: match[2]
              ? `Forward the renamed ${owner} part ${rule.to} under the same exported name.`
              : `Forward the renamed ${owner} part ${rule.to} under its previous exported name ${inner}.`,
          });
        }
        continue;
      }
      const binding = markupMemberBinding(attribute);
      if (!binding) continue;
      const forms = formsOf(binding, attribute, token);
      const start = attribute.nameStart + binding.offset;
      const staticAttribute = binding.form === 'attribute' && binding.offset === 0 && !binding.dynamic;
      const rule = memberSite({
        owner,
        kind: binding.form === 'member' ? 'binding' : binding.form,
        name: binding.name,
        start,
        forms,
        dynamic: binding.dynamic,
        removal: staticAttribute,
        staticValue: staticAttribute ? (attribute.value ?? '') : undefined,
        write: !binding.twoWay,
      });
      if (!rule) continue;
      if (bindsMember(attributes, shorthands, rule.to, attribute) || (renamed && finalNames.get(key) > 1)) {
        warn(start, {
          tag: owner,
          member: rule.from,
          code: RENAME_CONFLICT_REVIEW,
          target: rule.to,
          message: `This ${owner} already binds ${rule.to}; remove the deprecated ${rule.from} binding by hand.`,
        });
        continue;
      }
      if (writtenByScript(owner, rule, start)) continue;
      if (rule.polarity === 'inverted') {
        if (!attributeSemantics(token.start)) {
          warn(start, {
            tag: owner,
            member: rule.from,
            code: POLARITY_REVIEW,
            target: rule.to,
            message:
              `${rule.to} is the inverse of ${rule.from}. In this template syntax a static value may be assigned to the ` +
              `${camelCase(rule.from)} property as a string, where "false" is truthy, so set ${rule.to} by hand.`,
          });
          continue;
        }
        if (profile.preservedDefaultsFor(owner).some((entry) => entry.attribute === rule.to && entry.value === true)) {
          warn(start, {
            tag: owner,
            member: rule.from,
            code: POLARITY_REVIEW,
            target: rule.to,
            message:
              `${rule.from} has a preserved absent default, so removing an explicit attribute would let a later run insert ${rule.to}. ` +
              `Review this value using the old converter (a presence boolean treats even "false" as true), then migrate it by hand ` +
              'after the default migration is complete.',
          });
          continue;
        }
        // HTML keeps the first of two attributes and drops the rest, so rewriting both could keep the
        // one that was ignored.
        if (attributes.filter((candidate) => candidate.rawName === attribute.rawName).length > 1) {
          warn(start, {
            tag: owner,
            member: rule.from,
            code: POLARITY_REVIEW,
            target: rule.to,
            message: `This ${owner} sets ${rule.from} more than once; keep one value, then set ${rule.to} to its inverse by hand.`,
          });
          continue;
        }
        // The true-defaulting converter recognizes only the exact literal 'false'. Trimming or
        // folding case here would invert values that the component still treats as true.
        const value = attribute.value ?? '';
        const end = attributeEnd(attribute);
        if (value === '' || value === 'true' || value === rule.from) {
          let removeFrom = attribute.nameStart;
          while (removeFrom > 0 && /\s/.test(original[removeFrom - 1])) removeFrom -= 1;
          rewrite(removeFrom, end, '', {
            tag: owner,
            member: rule.from,
            action: 'remove-attribute',
            target: rule.to,
            message: `Remove ${rule.from}: it restated the ${owner} default, and ${rule.to} is off by default.`,
          });
        } else if (value === 'false') {
          rewrite(attribute.nameStart, end, rule.to, {
            tag: owner,
            member: rule.from,
            action: 'rewrite-attribute',
            target: rule.to,
            message: `Replace ${rule.from}="false" with the presence of ${rule.to}.`,
          });
        } else {
          warn(start, {
            tag: owner,
            member: rule.from,
            code: POLARITY_REVIEW,
            target: rule.to,
            message: `${rule.from}="${attribute.value}" is not a boolean literal; set ${rule.to} to its inverse by hand.`,
          });
        }
        continue;
      }
      const modifiers = original.slice(start + binding.name.length, attribute.nameEnd);
      const target = binding.form !== 'member' ? rule.to
        : /\.prop\b/.test(modifiers) && !/\.camel\b/.test(modifiers) ? camelCase(rule.to) : memberStyle(binding.name, rule.to);
      const renamedName = renamedBinding(attribute, target + modifiers, token);
      rewrite(start, attribute.nameEnd, renamedName, {
        tag: owner,
        member: rule.from,
        action: `rewrite-${rule.kind}`,
        target: rule.to,
        message: `Rename the ${owner} ${rule.kind} ${rule.from} to ${rule.to}.`,
      });
    }
    if (lyraOwner && profile.defaultsFor(owner).length) defaultTokens.push({ token, owner, bound });
  }

  // --- Slots: named-slot renames and reviews, default-slot reviews and deprecated slot content,
  // on the direct children of the owning element.
  const retiredSlots = profile.data.globals.filter((entry) => entry.kind === 'slot');
  const slotTags = [...new Set([...profile.tags, ...retiredSlots.map((entry) => entry.tag)])].filter((tag) =>
    profile.slotContentFor(tag).length || retiredSlots.some((entry) => entry.tag === tag) ||
    [...profile.data.renames, ...profile.data.reviews].some((entry) => entry.tag === tag && entry.kind === 'slot'));
  for (const tag of slotTags) {
    for (const pair of elementPairs(original, tag, inComment)) {
      const children = directChildTokens(original, pair.opening.end + 1, pair.closingStart, inComment).map((child) => childSlot(original, child));
      const slotRenames = profile.data.renames.filter((entry) => entry.tag === tag && entry.kind === 'slot');
      for (const { unknown } of children) {
        for (const [from, to] of unknown) {
          for (const entry of slotRenames.filter(({ from: name }) => new RegExp(`(['"\`])${regexEscape(name)}\\1`).test(original.slice(from, to)))) {
            warn(from, {
              tag, member: entry.from, code: RENAME_REVIEW, target: entry.to,
              message: `The slot name of this child of ${tag} is computed and can be ${entry.from}, which is now ${entry.to}; update it by hand.`,
            });
          }
        }
      }
      for (const entry of children) for (const { value: slot, start, typed } of entry.names) {
        const { child } = entry;
        const review = profile.reviewFor(tag, 'slot', slot);
        if (review) reportReview(start, review);
        const retired = retiredSlots.find((entry) => entry.tag === tag && entry.from === slot);
        if (retired) {
          warn(start, {
            tag, member: slot, code: 'GLOBAL_REVIEW', target: retired.to,
            message: `${tag} no longer has the slot ${slot}: ${retired.summary} ${retired.to}`,
          });
        }
        const rule = slot === '' ? null : profile.renameFor(tag, 'slot', slot);
        const taken = rule && children.some((other) => other !== entry && other.names.some((name) => name.value === rule.to));
        if (rule && !taken && (typed || children.some((other) => other !== entry && other.unknown.length))) {
          warn(start, {
            tag, member: slot, code: typed ? RENAME_REVIEW : RENAME_CONFLICT_REVIEW, target: rule.to,
            message: `The ${tag} slot ${slot} is now ${rule.to}. ` + (typed
              ? 'A type assertion belongs to this name; update both by hand.'
              : `Another child of this ${tag} has a computed slot name or a spread. If it can fill ${rule.to}, merge the two; otherwise rename this slot by hand.`),
          });
        } else if (taken) {
          // Renamed, the two would share one slot: a duplicate in Vue, other content everywhere else.
          warn(start, {
            tag,
            member: slot,
            code: RENAME_CONFLICT_REVIEW,
            target: rule.to,
            message: `This ${tag} already fills the slot ${rule.to}; merge the content of ${slot} into it by hand. ${slot} has a recorded removal floor of ${removal}; check the installed release migration guide.`,
          });
        } else if (rule) {
          rewrite(start, start + slot.length, rule.to, {
            tag,
            member: slot,
            action: 'rewrite-slot',
            target: rule.to,
            message: `Rename the ${tag} slot ${slot} to ${rule.to}.`,
          });
        }
        if (child.tag === 'template') continue;
        for (const content of profile.slotContentFor(tag)) {
          if (content.slot !== slot) continue;
          const listed = (content.report ?? content.allow).includes(child.tag);
          if (content.report ? !listed : listed) continue;
          warn(child.nameStart, {
            tag,
            member: child.tag,
            code: DEPRECATED_CONTENT_REVIEW,
            target: null,
            message: `<${child.tag}> in ${slot === '' ? 'the default slot' : `the ${slot} slot`} of ${tag}: ${content.summary}`,
          });
        }
      }
    }
  }

  // --- Stylesheets: `::part()`, custom properties, attribute selectors and custom states.
  for (const match of original.matchAll(/::part\(([^)]*)\)/g)) {
    if (inComment(match.index)) continue;
    const owner = compoundTypeBefore(original, match.index);
    const listStart = match.index + '::part('.length;
    for (const nameMatch of match[1].matchAll(/\S+/g)) {
      const name = nameMatch[0];
      const start = listStart + nameMatch.index;
      const own = owner ? profile.renameFor(owner, 'part', name) : null;
      if (own) {
        rewrite(start, start + name.length, own.to, {
          tag: owner,
          member: name,
          action: 'rewrite-part',
          target: own.to,
          message: `Rename the ${owner} part ${name} to ${own.to}.`,
        });
      } else if (profile.renamesNamed('part', name).length && !profile.exposes('part', name, owner)) {
        const renames = profile.renamesNamed('part', name);
        const keepers = profile.exposers('part', name).filter((tag) => !renames.some((entry) => entry.tag === tag));
        warn(start, {
          tag: soleTag(renames),
          member: name,
          code: RENAME_REVIEW,
          target: list(renames.map((entry) => entry.to)),
          message:
            `This ::part() selector does not name the component that owns the part. ${list(renames.map((entry) => entry.tag))} ` +
            `renamed the part ${name} to ${list(renames.map((entry) => entry.to))}` +
            (keepers.length ? `, while ${list(keepers)} still ${keepers.length === 1 ? 'exposes' : 'expose'} ${name}` : '') +
            '. Rename it where the selector reaches a renamed component directly; a part forwarded through exportparts keeps its exported name.',
        });
      } else if (profile.gainedOwners('part', name).length && !owner?.startsWith('lr-')) {
        const gained = profile.gainedOwners('part', name);
        warn(start, {
          tag: soleTag(gained.map((tag) => ({ tag }))),
          member: name,
          code: NAME_GAINED_OWNER_REVIEW,
          target: name,
          message: `In ${release}, ${list(gained)} also ${gained.length === 1 ? 'exposes' : 'expose'} the part ${name}, so this selector may start matching it.`,
        });
      }
      unownedReviews('part', name, start, owner);
    }
  }

  const cssNames = new Set([
    ...profile.data.renames.filter((entry) => entry.kind === 'css-property').flatMap((entry) => [entry.from, entry.to]),
    ...profile.data.reviews.filter((entry) => entry.kind === 'css-property').map((entry) => entry.name),
  ]);
  if (cssNames.size) {
    for (const match of original.matchAll(/(?<![\w-])--[A-Za-z0-9_-]+/g)) {
      const name = match[0];
      if (!cssNames.has(name) || inComment(match.index)) continue;
      if (profile.renamesNamed('css-property', name).length) {
        unownedMove({ kind: 'css-property', name, start: match.index, context: 'custom property', rewritable: true, action: 'rewrite-css-property' });
      }
      const declaration = /^\s*['"]?\s*:/.test(original.slice(match.index + name.length, match.index + name.length + 16)) ||
        /setProperty\s*\(\s*['"`]$/.test(original.slice(Math.max(0, match.index - 24), match.index));
      const gained = profile.gainedOwners('css-property', name);
      if (declaration && gained.length) {
        warn(match.index, {
          tag: soleTag(gained.map((tag) => ({ tag }))),
          member: name,
          code: NAME_GAINED_OWNER_REVIEW,
          target: name,
          message: `In ${release}, ${list(gained)} also ${gained.length === 1 ? 'reads' : 'read'} ${name}, so this declaration now reaches them when they are nested below it.`,
        });
      }
      for (const review of profile.reviewsNamed('css-property', name)) reportReview(match.index, review);
    }
  }

  for (const match of original.matchAll(/\[\s*([A-Za-z_][\w-]*)(?=\s*(?:[~|^$*]?=|\]))/g)) {
    if (inComment(match.index)) continue;
    const owner = compoundTypeBefore(original, match.index);
    const name = match[1];
    const start = match.index + match[0].length - name.length;
    if (!owner && (inCss(start) || (SCRIPT_FILE.test(file) && inLiteral(start) && !openingTokens.some((token) => start > token.start && start < token.end)))) {
      // `.warning[variant="primary"]` names no element, so each component of this file with such an attribute counts.
      for (const tag of mentioned) {
        const change = profile.propertyChangeFor(tag, name, 'attribute');
        if (change) reportPropertyChange(start, change);
        const moved = profile.renameFor(tag, 'attribute', name);
        if (moved) {
          warn(start, {
            tag, member: name, code: moved.polarity ? POLARITY_REVIEW : RENAME_REVIEW, target: moved.to,
            message: `If this selector is meant for ${tag}, its attribute ${name} is now ${moved.polarity ? `the inverse ${moved.to}` : moved.to}; update it by hand.`,
          });
        }
      }
    }
    if (!owner || !profile.tags.has(owner)) continue;
    const review = profile.reviewFor(owner, 'attribute', name);
    if (review) reportReview(start, review);
    const propertyChange = profile.propertyChangeFor(owner, name, 'attribute');
    if (propertyChange) reportPropertyChange(start, propertyChange);
    const rule = profile.renameFor(owner, 'attribute', name);
    if (!rule) continue;
    if (rule.polarity === 'inverted') {
      warn(start, {
        tag: owner,
        member: name,
        code: POLARITY_REVIEW,
        target: rule.to,
        message: `${rule.to} is the inverse of ${name}; rewrite this ${owner} selector to test the opposite state (for example :not([${rule.to}])).`,
      });
      continue;
    }
    if (!rule.reflects) {
      warn(start, {
        tag: owner,
        member: name,
        code: RENAME_REVIEW,
        target: rule.to,
        message:
          `${owner} does not reflect ${rule.to}, so [${rule.to}] matches only where markup sets it. Rename this selector once every ` +
          `place that sets ${name} (markup, setAttribute) sets ${rule.to} instead.`,
      });
      continue;
    }
    rewrite(start, start + name.length, rule.to, {
      tag: owner,
      member: name,
      action: 'rewrite-attribute',
      target: rule.to,
      message: `Rename the ${owner} attribute selector [${name}] to [${rule.to}]; ${owner} reflects ${rule.to}.`,
    });
  }

  for (const match of original.matchAll(/:state\(\s*([a-z][a-z0-9-]*)\s*\)/g)) {
    if (inComment(match.index)) continue;
    const owner = compoundTypeBefore(original, match.index);
    const review = owner ? profile.reviewFor(owner, 'css-state', match[1]) : null;
    if (review) reportReview(match.index + match[0].indexOf(match[1]), review);
  }

  for (const review of profile.data.reviews.filter((entry) => entry.kind === 'component')) {
    for (const match of original.matchAll(new RegExp(`(?<![\\w-])${review.tag}(?![\\w-])`, 'g'))) {
      if (inComment(match.index) || original.slice(match.index - 2, match.index) === '</') continue;
      reportReview(match.index, review);
    }
  }

  // Deprecated detail fields are never textually rewritten. A template binding proves its owner
  // and event above; direct script reads are matched to an anchored querySelector listener when
  // that shape is visible. Everything else stays an explicit ownership/type review.
  const anchoredDetailListener = /(?:document\.)?querySelector\(\s*(['"])(lr-[a-z0-9-]+)\1\s*\)\s*!?\s*\.\s*addEventListener\(\s*(['"])(lr-[a-z0-9-]+)\3\s*,/g;
  const unownedDetailListener = /[A-Za-z_$][\w$]*\s*\.\s*addEventListener\(\s*(['"])(lr-[a-z0-9-]+)\1\s*,/g;
  const scriptListenerAt = (offset) => {
    const start = Math.max(0, offset - 4096);
    const prefix = original.slice(start, offset);
    let result = null;
    for (const pattern of [anchoredDetailListener, unownedDetailListener]) {
      pattern.lastIndex = 0;
      for (const match of prefix.matchAll(pattern)) {
        const event = pattern === anchoredDetailListener ? match[4] : match[2];
        const callbackStart = match.index + match[0].length;
        const callback = prefix.slice(callbackStart);
        if (!/=>|\bfunction\b/u.test(callback) || /\)\s*;/u.test(callback)) continue;
        if (!result || match.index >= result.index) result = { owner: pattern === anchoredDetailListener ? match[2] : null, event, index: match.index };
      }
    }
    return result;
  };
  for (const match of original.matchAll(detailFieldAccess)) {
    const offset = match.index + match[0].lastIndexOf(match[2]);
    if (reportedDetailFieldOffsets.has(offset) || inComment(offset) || inLiteral(offset) || inCss(offset)) continue;
    const listener = scriptListenerAt(offset);
    reportDetailField(match[2], offset, listener?.owner ?? null, listener?.event ?? null);
  }

  // --- Scripts: calls rooted at querySelector/closest/createElement('lr-*') prove their element.
  for (const match of original.matchAll(ANCHORED_MEMBER)) {
    if (inComment(match.index)) continue;
    const owner = match[2];
    const member = match[3];
    const start = match.index + match[0].length - member.length;
    const after = start + member.length;
    handledMembers.add(start);
    if (LISTENER_METHODS.has(member) || ATTRIBUTE_METHODS.has(member)) {
      const call = /^\s*\(\s*(['"`])([^'"`\n]+)\1/.exec(original.slice(after, after + 200));
      if (!call) continue;
      const valueStart = after + call[0].length - 1 - call[2].length;
      handledStrings.add(valueStart - 1);
      if (LISTENER_METHODS.has(member)) {
        eventSite({ name: call[2], start: valueStart, owner, context: 'listener', conflict: sameHandlerListens(valueStart - 1, call[2]), nested: insideElement({ tag: owner }) });
        continue;
      }
      const rule = memberSite({ owner, kind: 'attribute', name: call[2], start: valueStart, forms: [['attribute', call[2]]], dynamic: true, write: !/^(?:get|has)/.test(member) });
      if (rule && assertsType(original, after + call[0].length)) {
        warn(valueStart, {
          tag: owner, member: rule.from, code: RENAME_REVIEW, target: rule.to,
          message: `The ${owner} attribute ${rule.from} is now ${rule.to}. A type assertion belongs to this name; update both by hand.`,
        });
      } else if (rule && !writtenByScript(owner, rule, valueStart)) {
        rewrite(valueStart, valueStart + call[2].length, rule.to, {
          tag: owner,
          member: rule.from,
          action: 'rewrite-attribute',
          target: rule.to,
          message: `Rename the ${owner} attribute ${rule.from} to ${rule.to}.`,
        });
      }
      continue;
    }
    if (!profile.tags.has(owner)) continue;
    if (/^\s*\(/.test(original.slice(after, after + 64))) {
      const review = profile.reviewFor(owner, 'method', member);
      if (review) reportReview(start, review);
      const change = profile.propertyChangeFor(owner, member);
      if (change?.method) reportPropertyChange(start, change);
      continue;
    }
    const rule = memberSite({ owner, kind: 'property', name: member, start, forms: [['property', member]], dynamic: true, write: assigns(after) });
    if (rule && !writtenByScript(owner, rule, start)) {
      rewrite(start, after, rule.to, {
        tag: owner,
        member: rule.from,
        action: 'rewrite-property',
        target: rule.to,
        message: `Rename the ${owner} property ${rule.from} to ${rule.to}.`,
      });
    }
  }

  // Event names held in string literals outside an anchored call. A listener call on an unproven
  // receiver -- including Angular's `@HostListener('document:lr-…')` -- may be rewritten globally;
  // any other string (a constant, an event map key) is only reported, because the same text can
  // be a tag name passed to a DOM API.
  const eventNameMatters = (name) =>
    profile.renamesNamed('event', name).length || profile.detailsNamed(name).length || profile.retiredEventsNamed(name).length ||
    profile.reviewsNamed('event', name).length || profile.gainedOwners('event', name).length;
  for (const match of original.matchAll(/(['"`])(?:(window|document|body):)?(lr-[a-z0-9]+(?:-[a-z0-9]+)*)\1/g)) {
    const name = match[3];
    if (handledStrings.has(match.index) || inComment(match.index) || !eventNameMatters(name)) continue;
    const before = original.slice(Math.max(0, match.index - 120), match.index);
    if (!match[2] && TAG_API_CALL_BEFORE.test(before)) continue;
    const listener = LISTENER_CALL_BEFORE.test(before);
    const call = LISTENER_ON_RECEIVER.exec(before);
    // `name` in a sentence: inside a quoted string, or outside a listener call in Markdown.
    if (match[1] === '`' && (inQuotes(match.index) || (!listener && /\.(?:md|markdown)$/i.test(file)))) continue;
    const element = call ? receiverElement(original, receiverBefore(original, match.index - call[0].length), openingTokens) : null;
    eventSite({
      name,
      start: match.index + 1 + (match[2] ? match[2].length + 1 : 0),
      owner: element?.tag ?? null,
      nested: insideElement(element),
      context: listener ? 'listener' : 'event name string',
      rewritable: listener,
      conflict: listener && !match[2] && sameHandlerListens(match.index, name),
    });
  }

  // Member access on an unproven receiver, only in files that use a component renaming it.
  for (const { entry, offset } of reliedOnSites(original, profile.data.propertyChanges, mentioned, inComment)) {
    reportPropertyChange(offset, { ...entry, reliesOn: undefined });
  }
  // An event without the prefix is a common word, so only a listener in a file that uses its component counts.
  for (const entry of profile.data.detailChanges) {
    if (!entry.mirror || !mentioned.has(entry.tag)) continue;
    for (const match of original.matchAll(new RegExp(`(['"\`])${entry.mirror}\\1`, 'g'))) {
      if (!inComment(match.index) && LISTENER_CALL_BEFORE.test(original.slice(Math.max(0, match.index - 120), match.index))) {
        reportMirroredDetail(entry, match.index + 1);
      }
    }
  }
  const accessRules = new Map();
  const addAccess = (name, candidate) => accessRules.set(name, [...(accessRules.get(name) ?? []), candidate]);
  for (const entry of profile.data.renames) {
    if (entry.kind === 'property' && mentioned.has(entry.tag)) addAccess(entry.from, { tag: entry.tag, rule: entry, call: false });
  }
  for (const entry of profile.data.reviews) {
    if ((entry.kind === 'property' || entry.kind === 'method') && mentioned.has(entry.tag)) {
      addAccess(entry.name, { tag: entry.tag, review: entry, call: entry.kind === 'method' });
    }
  }
  for (const entry of profile.data.propertyChanges) {
    if (!mentioned.has(entry.tag)) continue;
    for (const name of [entry.property, ...formerNames(entry)]) addAccess(name, { tag: entry.tag, propertyChange: entry, call: entry.method === true });
  }
  const changed = (name) => (accessRules.get(name) ?? []).filter((candidate) => candidate.propertyChange && !candidate.call);
  for (const { name, start, write, tag } of indirectAccess(original, new Set([...accessRules.keys()].filter((name) => changed(name).length)), openingTokens, inComment)) {
    for (const candidate of changed(name)) if (!tag || tag === candidate.tag) reportPropertyChange(start, candidate.propertyChange, write);
  }
  if (accessRules.size) {
    const inString = rangeTester(mergeRanges(quotedStringRanges(original, inComment)));
    const inStylesheet = rangeTester(stylesheetRanges(original, file, inComment));
    const inToken = rangeTester(mergeRanges(openingTokens.map((token) => [token.start + 1, token.end])));
    for (const match of original.matchAll(/(?<=[\w$)\]])\s*(?:\?\.|!?\.)\s*([A-Za-z_$][\w$]*)/g)) {
      const name = match[1];
      const candidates = accessRules.get(name);
      if (!candidates) continue;
      const start = match.index + match[0].length - name.length;
      // A reported event-detail field belongs to the event payload, not the mentioned host's
      // property surface; its owner-aware field review already names the right replacement.
      if (handledMembers.has(start) || reportedDetailFieldOffsets.has(start) || inComment(start) || inString(start) || inStylesheet(start) || inToken(start)) continue;
      const call = /^\s*\(/.test(original.slice(start + name.length, start + name.length + 64));
      for (const candidate of candidates) {
        if (candidate.call !== call) continue;
        if (candidate.propertyChange) {
          // `this.setState()` is the method of the class around it, such as a React component.
          if (call && /(?<![\w$.])this$/.test(original.slice(0, match.index))) continue;
          reportPropertyChange(start, candidate.propertyChange, !call && assigns(start + name.length));
          continue;
        }
        if (candidate.review) {
          reportReview(start, candidate.review);
          continue;
        }
        const { rule } = candidate;
        warn(start, {
          tag: rule.tag,
          member: name,
          code: rule.polarity ? POLARITY_REVIEW : RENAME_REVIEW,
          target: rule.to,
          message:
            `If this reads or writes an ${rule.tag}, ${rule.polarity ? `use the inverse property .${rule.to}` : `rename .${name} to .${rule.to}`}; ` +
            `.${name} has a recorded removal floor of ${removal}; check the installed release migration guide.`,
        });
      }
    }
  }

  for (const match of original.matchAll(/\.\s*(set|get|has|remove|toggle)Attribute\s*\(\s*(['"`])([a-z][a-z0-9-]*)\2/g)) {
    const name = match[3];
    const start = match.index + match[0].length - 1 - name.length;
    if (handledStrings.has(start - 1) || inComment(match.index)) continue;
    for (const tag of mentioned) {
      const review = profile.reviewFor(tag, 'attribute', name);
      if (review) reportReview(start, review);
      const propertyChange = profile.propertyChangeFor(tag, name, 'attribute');
      if (propertyChange) reportPropertyChange(start, propertyChange, !/^(?:get|has)$/.test(match[1]));
      const rule = profile.renameFor(tag, 'attribute', name);
      if (!rule) continue;
      warn(start, {
        tag,
        member: name,
        code: rule.polarity ? POLARITY_REVIEW : RENAME_REVIEW,
        target: rule.to,
        message:
          `If this element is an ${tag}, ${rule.polarity ? `use the inverse attribute ${rule.to}` : `rename ${name} to ${rule.to}`}; ` +
          `${name} has a recorded removal floor of ${removal}; check the installed release migration guide.`,
      });
    }
  }

  // --- Defaults that changed in the target release: insert the previous value when absent,
  // exactly as the Lyra 7 profile does, blocked by the same alias and spread hazards. A default with a
  // summary is a safer one, so its old value is never inserted, only reported.
  const absent = (owner, bound, entry) => !profile.defaultAliasesFor(owner, entry.attribute).some((name) => bound.has(name));
  for (const { token, owner, bound } of defaultTokens) {
    for (const entry of profile.defaultsFor(owner)) {
      if (!entry.summary || !absent(owner, bound, entry)) continue;
      warn(token.nameStart, {
        tag: owner,
        member: entry.attribute,
        code: 'DEFAULT_CHANGE_REVIEW',
        target: `${entry.attribute}=${String(entry.value)}`,
        message: `The default of ${owner} ${entry.attribute} changed in ${release}: ${entry.summary}`,
      });
    }
  }
  const insertedDefaults = (tag) => profile.defaultsFor(tag).filter((entry) => !entry.summary);
  const ignoreWrite = (offset) => {
    if (inComment(offset) || inCss(offset)) return true;
    if (!SCRIPT_FILE.test(file) || !inLiteral(offset)) return false;
    // A listener in a Lit expression is executable code inside the template literal.
    const template = templates.find(([start, end]) => start < offset && offset < end);
    return !template || !insideTemplateExpression(original, template[0], offset);
  };
  const scripted = scriptedDefaults(original, file, profile.data.defaults, openingTokens, ignoreWrite);
  result.scriptedDefaults = scripted.elsewhere;
  const byScript = new Set([...(options.scriptedDefaults ?? []), ...scripted.elsewhere, ...scripted.here]);
  const applies = (token, owner, bound, { when }) => !when || byScript.has(`${owner} ${when}`) || maySet(original, token, bound, when);
  // A tag cannot carry the old default for a class that extends the component.
  for (const { tag, start } of subclassSites(original, new Set(profile.data.defaults.map((entry) => entry.tag)), inComment)) {
    for (const entry of insertedDefaults(tag)) {
      warn(start, {
        tag, member: entry.attribute, code: 'DEFAULT_CHANGE_REVIEW', target: `${entry.attribute}=${String(entry.value)}`,
        message: `This class inherits the new default of ${tag} ${entry.attribute}. Set ${camelCase(entry.attribute)} to ${JSON.stringify(entry.value)} in it to keep the Lyra ${profile.fromMajor} default.`,
      });
    }
  }
  if (profile.data.defaults.some((entry) => !entry.summary)) {
    const defaultProfiles = new Map(
      [...new Set(profile.data.defaults.filter((entry) => !entry.summary).map((entry) => entry.tag))].map((tag) => [
        tag,
        {
          origin,
          tag,
          defaults: insertedDefaults(tag).map((entry) => ({ member: entry.attribute, value: entry.value })),
        },
      ]),
    );
    const hazards = scanLocalMigrationHazards(
      original,
      defaultProfiles,
      ignoredRanges,
      defaultTokens.map(({ token }) => ({ ...token, tag: token.tag.toLowerCase() })),
    );
    const blocked = new Set([...(options.blockedLocalMigrations ?? []), ...hazards.blocked]);
    result.blockedLocalMigrations = hazards.blocked;
    for (const use of hazards.uses) {
      warn(use.offset, { tag: use.tag, member: use.tag, code: use.warningCode, target: use.tag, message: use.message });
    }
    for (const { token, owner, bound } of defaultTokens) {
      const missing = insertedDefaults(owner).filter((entry) => absent(owner, bound, entry) && applies(token, owner, bound, entry));
      if (!missing.length) continue;
      if (blocked.has(localMigrationKey(origin, owner))) {
        warn(token.nameStart, {
          tag: owner,
          member: owner,
          code: 'MAPPING_REVIEW_BLOCKED',
          target: owner,
          message:
            `${owner} did not receive its Lyra ${profile.fromMajor} defaults ` +
            `(${missing.map((entry) => `${entry.attribute}=${String(entry.value)}`).join(', ')}) because the scanned target set ` +
            'accesses it through a DOM alias or an opaque attribute spread. Add them by hand where the previous default matters.',
        });
        continue;
      }
      const insertions = [];
      for (const entry of missing) {
        insertions.push(serializeAttribute(entry.attribute, entry.value, token));
        result.changes.push(reportEntry({
          textStarts: starts,
          file,
          offset: token.end,
          origin,
          upstreamTag: owner,
          upstreamMember: entry.attribute,
          action: 'insert-default',
          target: `${entry.attribute}=${String(entry.value)}`,
          message: `Insert ${entry.attribute} to preserve the Lyra ${profile.fromMajor} default.`,
        }));
      }
      if (insertions.length) {
        const insertionOffset = original[token.end - 1] === '/' ? token.end - 1 : token.end;
        // `<lr-x a={b} />` gains `a={b} size="s" />`, not a doubled space before the slash.
        const replacement = /\s/.test(original[insertionOffset - 1])
          ? `${insertions.join(' ')} `
          : ` ${insertions.join(' ')}`;
        edits.push({ start: insertionOffset, end: insertionOffset, replacement });
      }
    }
  }

  // An acknowledgement that matches nothing is stale or malformed; report it so it cannot hide a
  // later report of a different kind. Entries withheld for an older installed release would make
  // their acknowledgements look stale, so that run skips the check.
  if (!profile.skipped.length) {
    for (const { offset, entry } of acknowledgements.unused()) {
      const key = `${offset}:${UNUSED_ACKNOWLEDGEMENT}:${entry.token}`;
      if (seenWarnings.has(key)) continue;
      seenWarnings.add(key);
      result.warnings.push(reportEntry({
        textStarts: starts,
        file,
        offset,
        origin,
        upstreamTag: null,
        upstreamMember: entry.token,
        action: 'manual-review',
        target: null,
        warningCode: UNUSED_ACKNOWLEDGEMENT,
        message: entry.code
          ? `The acknowledgement ${entry.token} matches no report on the lines it covers; remove it.`
          : `The acknowledgement ${entry.token} is not of the form CODE:name, for example DETAIL_SHAPE_REVIEW:lr-close.`,
      }));
    }
  }

  result.content = finalizeEdits(original, edits);
  sortReportEntries(result.changes, 'action');
  sortReportEntries(result.warnings, 'warningCode');
  return result;
}
