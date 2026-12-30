// Some changes affect behavior with no changed member, or a component owned by another package.
// Keep them out of the core component inventory. They are advisory; only the renamed attributes in `oldAttributes` are
// edited, on an element that the source proves.
import { camelCase, kebabCase, moduleSpecifierContext, parseNamedModuleBindings, parseTagAttributes, regexEscape, renamedBinding } from './migration-analysis.mjs';
import { closingBracket } from './migration-lexer.mjs';
import { TAG_API_CALL_BEFORE, bindsMember, indirectAccess, markupMemberBinding, mayBindMember, provenTag, receiverBefore, receiverElement } from './migration-rename-scan.mjs';
import { argumentRanges, assertsType, objectKeyOffsets, objectKeys } from './migration-static-values.mjs';

const PACKAGE = '@aceshooting/lyra-ui';
const importOf = (path) => new RegExp(`['"\`]@aceshooting/${path}(?:\\.js)?['"\`]`, 'g');

// A native input or change listener on lr-known-date, or from a script. The short name is tested first: a search
// back to the tag at every character makes the time of a run grow with the square of the file size.
const NATIVE_DATE_LISTENER = new RegExp(String.raw`(?:(?=(?:@|v-on:|on:?|\()(?:input|change)(?![\w-]))(?<=<lr-known-date\b[^<]*\s)(?:@|v-on:|on:?|\()|\baddEventListener\s*\(\s*['"\`])(?:input|change)(?![\w-])`, 'gi');

/**
 * `[component or package, member, text, sign, also]`. A note appears once when the scanned files use the component and
 * show the `sign`, in the same file or in another one; a package needs its sign only. A sign counts only in a file
 * that also contains `also`.
 */
const behaviorNotes = [
  ['lr-color-picker', 'lr-hide', 'A close that is forced, because the popup cannot be placed or the control is disabled or readonly, cannot be canceled.', /lr-hide/g],
  ['lr-tree-select', 'lr-hide', 'A close that is forced, because the popup cannot be placed or the control is disabled or readonly, cannot be canceled.', /lr-hide/g],
  ['lr-command-palette', 'lr-close', "Removing an open palette from the page closes it with the reason 'unmount', unless it returns in the same task."],
  ['lr-known-date', 'hint', 'hint and error-text now appear together with content in the hint and error slots. Set only one of each pair.', /\bslot\s*=/g],
  ['lr-known-date', 'input', 'The native input and change events no longer carry detail. Listen for lr-input and lr-change, or read value.', NATIVE_DATE_LISTENER, /\bdetail\b/i],
  ['lr-log-viewer', 'regex', 'A pattern with more than one open-ended quantifier is searched as plain text.', /\bregex\b/g],
  ['lr-transfer-list', 'lr-input', 'The native input and change events now come before lr-input and lr-change.', /lr-(?:input|change)\b/g],
  ['lr-map', 'glyphs', 'glyphs and font-faces need an HTTP(S) or relative address. With another one the labels are missing, and a label in dataLayers can stop the map.', /\b(?:glyphs|font-faces|fontFaces)\b/g],
  ['lr-widget-renderer', 'markdown', 'Images in markdown nodes show their alternative text. Use an image node for an image that you trust.'],
  ['lr-app-rail-item', 'active', 'While a current item is pressed, --lr-app-rail-item-active-color wins over --lr-app-rail-item-current-color.', /--lr-app-rail-item-(?:active|current)-color/g],
  ['lr-gauge', 'variant', 'The neutral variant is grey. Set --lr-gauge-neutral-fill to var(--lr-color-neutral) for the old look.'],
  ['lr-filter-bar', 'focus', 'focus and blur of the inner controls stay inside. Listen for focusin and focusout.', /['"@.:(](?:focus|blur)\b/g],
  ['lr-stepper', 'marker-size', 'When both are set, --lr-stepper-marker-size, --lr-stepper-connector-* and --lr-stepper-step-gap now win over the names without prefix.', /--lr-stepper-(?:marker-size|connector-|step-gap)/g],
  ['lr-step', 'pulse-color', 'When both are set, --lr-step-pulse-color now wins over --pulse-color.', /--lr-step-pulse-color/g],
  ['lr-model-settings-panel', 'temperature', 'A temperature from your code that the panel corrects no longer fires lr-change. Await updateComplete and read temperature.'],
  ['lr-eval-run', 'lr-approval-open', 'lr-approval-open and lr-approval-close of a tool trace stay inside the element.', /lr-approval-(?:open|close)/g],
  ['lr-data-grid', 'editable', 'A paste of more than 1,000,000 characters or 100,000 cells is refused as a whole.', /\beditable\b/g],
  ...['lr-input', 'lr-recurrence-input'].map((tag) =>
    [tag, 'lr-change-request', 'The clear button fires lr-change-request before input and lr-input.', /lr-change-request/g]),
  ...['lr-input', 'lr-number-input', 'lr-native-time-input', 'lr-recurrence-input', 'lr-textarea'].map((tag) =>
    [tag, 'debounce', 'Setting debounce to 0 or removing it drops a waiting lr-input-settled event.', /lr-input-settled/g]),
  ['lr-live-chat', 'lr-live-save', 'The event carries the complete dashboard. liveView.exportDisplayedView() returns what the reader sees.', /lr-live-save/g],
  [PACKAGE, 'all.js', 'It registers every component. A bundler that stops at a missing optional package needs more of them installed or marked as external.', importOf('lyra-ui/all')],
  [PACKAGE, 'createScopedRegistry', 'A missing inner element is named once with console.error instead of throwing. Tests that wait for the exception must look for that message.', /\bcreateScopedRegistry\b/g],
  ['@aceshooting/lyra-live', 'server', 'GET /history/:id/export answers 404 for an unknown conversation, also without identify. A handler that stores conversations needs identify or sharedHistory.', importOf('lyra-live/server[^\'"`]*')],
  ['@aceshooting/lyra-map', 'styles', 'TileJSON and styles are checked: tile addresses, 64 levels, 50,000 TileJSON nodes and 100,000 style values. A larger or unusual source fails.', importOf('lyra-map[^\'"`]*')],
  ['@aceshooting/lyra-3d', 'graph-gl2', 'Wheel zoom needs wheelZoom. The entry exports only the engine functions and the GraphGl2* types. options takes only seed, labels needs one string per node, and nodeMeshes throws: use lyra-3d/graph for force layout and meshes. Curves bend four times as far.', importOf('lyra-3d/graph-gl2')],
  ['@aceshooting/lyra-cdn', 'start', 'start() loads the texts for the language of the page. Set lang="en" on <html> to keep English.', /lyra-ui\.loader\.js/g],
].map(([tag, member, message, sign = null, also = null]) => ({ tag, member, message, sign, also }));

/** The notes whose sign a file shows, by position in the list. */
const signsIn = (text, inComment) => behaviorNotes.flatMap(({ sign, also }, index) =>
  (sign && (!also || also.test(text)) && [...text.matchAll(sign)].some((match) => !inComment(match.index)) ? [index] : []));

/** The notes for a project: `mentioned` counts the files that use each component, `signs` the files that show each sign. */
export const upgradeNotes = ({ mentioned, signs }) => behaviorNotes.flatMap(({ tag, member, message, sign }, index) => {
  const files = tag.startsWith('@') ? signs.get(index) : mentioned.get(tag);
  return files && (!sign || signs.has(index)) ? [{ tag, member, files, message }] : [];
});

const oldAttributes = new Map([
  ['lr-live-chat', new Map([['hide-history', 'without-history'], ['hide-usage', 'without-usage'], ['show-metrics', 'with-metrics']])],
  ['lr-docx-editor', new Map([['read-only', 'readonly']])],
]);
// The new attribute of these does not reflect: a selector on it misses an element whose property a script sets.
const unreflected = new Set(['hide-history']);
export const upgradeTags = [...behaviorNotes.map(({ tag }) => tag).filter((tag) => tag.startsWith('lr-')), ...oldAttributes.keys(), 'lr-recurrence-input', 'lr-gen-view'];

/** Reports old names of companion packages and calls that fail now; returns the signs that the file shows. */
export function reportUpgradeReviews(text, { openingTokens, mentioned, inComment, inCss, inLiteral, literals, compoundTypeBefore, attributeSemantics, written, rewrite, warn }) {
  const review = (offset, tag, member, message, target = null) =>
    warn(offset, { tag, member, code: 'GLOBAL_REVIEW', target, message });
  for (const [tag, attributes] of oldAttributes) {
    if (!mentioned.has(tag)) continue;
    const seen = new Set();
    /** `edit` is `{ twice, end, replace }` for a binding whose text is more than its name, or the reason to leave the name. */
    const changed = (start, name, edit, attributeOnly = false) => {
      // HTML folds attribute case. Property names must round-trip exactly, including underscores.
      const property = !attributeOnly && !name.includes('-');
      const attribute = property ? kebabCase(name) : name.toLowerCase();
      const replacement = attributes.get(attribute);
      if (!replacement || (property && camelCase(attribute) !== name) || seen.has(start)) return;
      seen.add(start);
      const target = property ? camelCase(replacement) : replacement;
      const kept = typeof edit === 'string' ? edit
        : edit.twice?.(replacement) ? 'the element sets this option twice'
        : written(tag, attribute, replacement) && 'a script also sets the new name';
      if (!kept) {
        rewrite(start, edit.end ?? start + name.length, edit.replace?.(target) ?? target, {
          tag, member: name, action: 'rewrite-attribute', target, message: `Rename ${name} to ${target} on ${tag}.`,
        });
        return;
      }
      const reason = tag === 'lr-docx-editor' ? 'The old attribute still works but only readonly is reflected.' : 'The old name has no effect.';
      review(start, tag, name, `Use ${target} instead of ${name} on ${tag}. ${reason} Not changed: ${kept}.`, target);
    };
    const proven = (offset) => (provenTag(text, offset, inComment, inLiteral) === tag ? {} : 'the element is not selected here, or its variable is also used in another way in this file');
    const spread = (offset) => warn(offset, {
      tag, member: tag, code: 'DYNAMIC_VALUE_REVIEW', target: null,
      message: `This binding on ${tag} may set ${[...attributes.keys()].join(', ')}. Check the names where the values are defined.`,
    });
    for (const token of openingTokens) {
      if (token.tag.toLowerCase() !== tag) continue;
      const groups = [];
      // A dot names a property. Keep .read-only separate from .readOnly even for an unknown template tag.
      const own = parseTagAttributes(text, token, groups)
        .filter(({ rawName }) => !rawName.startsWith('.') || !rawName.includes('-'));
      const shorthands = groups.map((group) => group.body);
      for (const { start, body } of groups) {
        if (/^[A-Za-z_$][\w$]*$/.test(body)) changed(text.indexOf(body, start + 1), body, 'expand the shorthand to keep the original variable');
        else spread(start);
      }
      for (const attribute of own) {
        if (mayBindMember(attribute.rawName)) spread(attribute.nameStart);
        const binding = markupMemberBinding(attribute);
        if (!binding) continue;
        const start = attribute.nameStart + binding.offset;
        // Two bindings of one option, under the old or the new name, are left to the reader.
        const twice = (replacement) => [binding.name, replacement].some((name) => bindsMember(own, shorthands, name, attribute));
        const modifiers = text.slice(start + binding.name.length, attribute.nameEnd);
        const attributeOnly = binding.form === 'attribute' || (!binding.offset && attributeSemantics(token.start));
        changed(start, binding.name, { twice, end: attribute.nameEnd, replace: (target) => renamedBinding(attribute, target + modifiers, token) }, attributeOnly);
        // The dot in [attr.hideUsage] belongs to the binding, not to a JavaScript property access.
        if (attribute.rawName.startsWith('[attr.')) seen.add(start);
      }
    }
    for (const match of text.matchAll(/\[\s*([a-z][\w-]*)(?=\s*[~|^$*=\]])/gi)) {
      if (inComment(match.index) || !(inCss(match.index) || inLiteral(match.index))) continue;
      const owner = compoundTypeBefore(text, match.index);
      // Any other string that looks like a selector can be a message or an expected text.
      const string = literals.find(([start, end]) => start <= match.index && match.index < end);
      const selector = inCss(match.index) || TAG_API_CALL_BEFORE.test(text.slice(Math.max(0, string[0] - 120), string[0]));
      if (!owner || owner === tag) changed(match.index + match[0].indexOf(match[1]), match[1],
        !owner ? 'the selector names no element' : !selector ? 'this text may not be a selector' : unreflected.has(match[1].toLowerCase()) ? 'the new attribute is missing where a script sets the property' : {}, true);
    }
    for (const match of text.matchAll(/\.\s*(?:set|get|has|toggle|remove)Attribute\s*\(\s*(['"`])([\w-]+)\1/g)) {
      const end = match.index + match[0].length;
      if (!inComment(match.index) && !inLiteral(match.index)) changed(end - 1 - match[2].length, match[2], assertsType(text, end) ? 'a type assertion belongs to this name' : proven(match.index + 1), true);
    }
    // Destructuring can introduce a local binding. Report only known owners and leave the binding intact.
    const properties = new Set([...attributes.keys()].map(camelCase));
    for (const site of indirectAccess(text, properties, openingTokens, (offset) => inComment(offset) || inLiteral(offset))) {
      if (site.tag === tag) changed(site.start, site.name, 'review the property key and keep any local binding');
    }
    for (const match of text.matchAll(/\.\s*(hideHistory|hideUsage|showMetrics|readOnly)(?![$\\\p{ID_Continue}\u200C\u200D])/gu)) {
      if (inComment(match.index) || inLiteral(match.index)) continue;
      const edit = proven(match.index + 1);
      // `readOnly` is also a member of every native text field.
      const foreign = match[1] === 'readOnly' && typeof edit === 'string';
      const receiver = foreign ? receiverBefore(text, match.index + 1) : null;
      if (foreign && !new RegExp(`(['"\`])${tag}\\1`).test(receiver ?? '') && receiverElement(text, receiver, openingTokens)?.tag !== tag) continue;
      changed(match.index + match[0].indexOf(match[1]), match[1], edit);
    }
  }

  const check = (pattern, tag, message) => {
    for (const match of text.matchAll(pattern)) if (!inComment(match.index)) review(match.index, tag, match[0], message);
  };
  if (mentioned.has('lr-recurrence-input')) {
    check(/(?<![\w-])--lr-keypad-key-min-size(?![\w-])/g, 'lr-recurrence-input', 'The recurrence input no longer has a keypad. Remove its keypad size override.');
  }
  const mentions = (pattern) => [...text.matchAll(pattern)].some((match) => !inComment(match.index));
  const usesGen = mentioned.has('lr-gen-view') || mentions(/@aceshooting\/lyra-gen\b/g);
  const usesLive = mentioned.has('lr-live-chat') || mentions(/@aceshooting\/lyra-live\b/g);
  if (usesGen || usesLive) {
    check(/\bexportSnapshot(?=\s*\()/g, usesGen ? 'lr-gen-view' : 'lr-live-chat',
      'Use exportDisplayedView() for the visible result or createSnapshot() for a restorable snapshot.');
  }
  if (usesGen) {
    check(/lr-gen-error\b/g, 'lr-gen-view', 'This event now reports failures only, and warnings emit lr-gen-warning. If the listener reads detail.rejected, remove that test.');
    check(/\b(?:assertComponentContentPolicy|validateContentProperties|isContentUrlProperty|snapshotFieldPolicy|validateFieldPurpose|copyDashboardJson)\b/g, null,
      'This export was removed from lyra-gen. Use createCatalog(), validateView() or validateDashboardDefinition().');
    const seenRepairKeys = new Set();
    const reportRemovedRepairOptions = (start, end) => {
      for (const { key, offset } of objectKeyOffsets(text, start, end)) {
        if (!/^(?:recovery|maxIsolated|requireIntactSection)$/.test(key) || seenRepairKeys.has(offset) || inComment(offset)) continue;
        seenRepairKeys.add(offset);
        review(offset, null, key,
          'LyraGenRepairWorkflowOptions no longer accepts recovery, maxIsolated or requireIntactSection; repairView() validates strictly.');
      }
    };
    for (const match of text.matchAll(/\brepairView(?=\s*\()/g)) {
      if (inComment(match.index) || inLiteral(match.index)) continue;
      const [options] = argumentRanges(text, text.indexOf('(', match.index));
      if (options) reportRemovedRepairOptions(...options);
    }
    for (const match of text.matchAll(/:\s*LyraGenRepairWorkflowOptions\s*=\s*\{/g)) {
      if (inComment(match.index) || inLiteral(match.index)) continue;
      const open = match.index + match[0].length - 1;
      const close = closingBracket(text, open);
      if (close > open) reportRemovedRepairOptions(open, close + 1);
    }
  }
  check(/\bregisterLyraLocale(?=\s*\(\s*['"`]no(?:[-_][\w-]+)?['"`])/gi, null, 'Norwegian no and nb now name the same locale. Merge their messages under nb.');
  for (const match of text.matchAll(/\bcreateLocaleLoader(?=\s*\()/g)) {
    if (inComment(match.index)) continue;
    const [loaders] = argumentRanges(text, text.indexOf('(', match.index));
    const keys = loaders ? objectKeys(text, ...loaders) : [];
    if (keys.includes('no') && keys.includes('nb')) {
      review(match.index, null, match[0], 'It throws when it gets both no and nb, which now name one locale. Merge the two loaders under nb.');
    }
  }
  if (mentions(/\bLYRA_SSR_SUPPORT_MATRIX\b/g)) check(/\broot-included\b/g, null, "registrations.all of LYRA_SSR_SUPPORT_MATRIX now reads 'complete-inventory'.");
  for (const match of text.matchAll(/(['"`])(@aceshooting\/lyra-flags\/flags\/[^'"`\s]+\.(?:js|d\.ts))\1/g)) {
    if (inComment(match.index) || !moduleSpecifierContext(text, match.index)) continue;
    review(match.index + 1, null, match[2], 'lyra-flags 4 blocks direct imports of ./flags/*.js and ./flags/*.d.ts; import from @aceshooting/lyra-flags or a tier subpath such as ./standard.');
  }
  for (const match of text.matchAll(/\b(?:import|export)\s+(?:type\s+)?\{([^{};]*)\}\s*from\s*(['"])@aceshooting\/lyra-flags(?:\/(?:standard(?:\/bulk)?|compact(?:\/bulk)?|detailed))?(?:\.js)?\2/g)) {
    if (inComment(match.index) || inLiteral(match.index)) continue;
    const start = match.index + match[0].indexOf('{') + 1;
    for (const { imported } of parseNamedModuleBindings(match[1].replace(/['"]/g, ' '))) {
      if (!/^(?:FLAG_LOADERS|FLAG_LOADERS_COMPACT|FLAG_LOADERS_DETAILED|flagUrls)$/.test(imported)) continue;
      const name = [...match[1].matchAll(new RegExp(`(?<![$\\w])${regexEscape(imported)}(?![$\\w])`, 'g'))].find(({ index }) => !inComment(start + index));
      if (name) review(start + name.index, null, imported, 'In lyra-flags 4, this table is frozen and typed as Readonly<Partial<Record<...>>>; handle undefined lookups and copy before mutating.');
    }
  }
  for (const match of text.matchAll(/(['"`])(@aceshooting\/lyra-3d\/(?:core|graph|points|panorama|model|map|xr)(?:\.js)?)\1/g)) {
    if (inComment(match.index) || !moduleSpecifierContext(text, match.index)) continue;
    review(match.index + 1, null, match[2], 'lyra-3d 3 moves three (>=0.188.0 <1) to an optional peerDependency; install three in your project for this entry.');
  }
  for (const match of text.matchAll(/\b(?:import|export)\s+(?:type\s+)?\{([^{};]*)\}\s*from\s*(['"])@aceshooting\/lyra-3d\/graph-gl2(?:\.js)?\2/g)) {
    if (inComment(match.index) || inLiteral(match.index)) continue;
    const start = match.index + match[0].indexOf('{') + 1;
    for (const { imported } of parseNamedModuleBindings(match[1].replace(/['"]/g, ' '))) {
      if (/^(?:createEngine|createGraphGl2Engine|GraphGl2\w+)$/.test(imported)) continue;
      const name = [...match[1].matchAll(new RegExp(`(?<![$\\w])${regexEscape(imported)}(?![$\\w])`, 'g'))].find(({ index }) => !inComment(start + index));
      review(start + name.index, null, imported, 'This export was removed from lyra-3d/graph-gl2. Use createGraphGl2Engine().');
    }
  }
  if (mentions(/@aceshooting\/lyra-3d\/graph-gl2\b/g)) {
    const seenGl2 = new Set();
    const gl2Message = (field) => field === 'pinned'
      ? 'GraphGl2Data no longer accepts pinned; pass pins to engine.setPins().'
      : field === 'nodeMeshes'
        ? 'graph-gl2 throws on nodeMeshes; use @aceshooting/lyra-3d/graph for node meshes.'
        : `graph-gl2 removed ${field}; use @aceshooting/lyra-3d/graph if you need edge labels or particles.`;
    const reportGl2Field = (offset, field) => {
      if (seenGl2.has(offset) || inComment(offset)) return;
      seenGl2.add(offset);
      review(offset, null, field, gl2Message(field));
    };
    const scanGl2Object = (start, end) => {
      for (const { key, offset } of objectKeyOffsets(text, start, end)) {
        if (/^(?:pinned|edgeLabels|withEdgeLabels|edgeLabelMinZoom|particlesPerEdge|particleSpeed|nodeMeshes)$/.test(key)) {
          reportGl2Field(offset, key);
        }
      }
    };
    const gl2Only = !mentions(/@aceshooting\/lyra-3d\/(?!graph-gl2(?:\.js)?(?![\w-])|graph-layout(?:\.js)?(?![\w-]))[a-z0-9-]+/g);
    for (const match of text.matchAll(/:\s*GraphGl2(?:Data|DecorationData|Appearance|SpatialAppearance)\s*=\s*\{/g)) {
      if (inComment(match.index) || inLiteral(match.index)) continue;
      const open = match.index + match[0].length - 1;
      const close = closingBracket(text, open);
      if (close > open) scanGl2Object(open, close + 1);
    }
    if (gl2Only) {
      for (const match of text.matchAll(/\b(?:setData|updateData|setAppearance|setSpatialAppearance|createGraphGl2Engine|createEngine)(?=\s*\()/g)) {
        if (inComment(match.index) || inLiteral(match.index)) continue;
        for (const arg of argumentRanges(text, text.indexOf('(', match.index))) scanGl2Object(...arg);
      }
      for (const match of text.matchAll(/(?<![$\w.])(edgeLabels|withEdgeLabels|edgeLabelMinZoom|particlesPerEdge|particleSpeed|nodeMeshes)(?=\s*\??\s*:(?!:))/g)) {
        if (!inLiteral(match.index)) reportGl2Field(match.index, match[1]);
      }
      for (const match of text.matchAll(/\.\s*(edgeLabels|withEdgeLabels|edgeLabelMinZoom|particlesPerEdge|particleSpeed|nodeMeshes)(?![$\w])/g)) {
        if (!inLiteral(match.index)) reportGl2Field(match.index + match[0].indexOf(match[1]), match[1]);
      }
    }
  }
  return signsIn(text, inComment);
}
