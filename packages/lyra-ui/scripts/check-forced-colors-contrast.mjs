#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { parseCheckerCliOptions, resolvePackageSourceRoots } from './lib/checker-cli.mjs';
import {
  compareSpecificity,
  csstree,
  formatSpecificity,
  parseStylesheetFile,
} from './lib/css-ast.mjs';
import { walk } from './lib/fs-walk.mjs';

// Detect forced-colors contrast and visibility regressions in component and shared stylesheets:
//   1. `pointer-override`: a `:hover`/`:active` rule beats a forced-colors Highlight or
//      `forced-color-adjust: none` rule without restoring a valid `(background, color)` contrast pair.
//   2. `missing-forced-color-adjust`: a forced-colors rule paints a `Highlight`/`SelectedItem`
//      background without declaring `forced-color-adjust: none` (triggering dark-theme backplates).
//   3. `disabled-highlight-conflict`: a forced-colors `Highlight` rule fails to exclude disabled
//      states (or a disabled rule sets `GrayText` without clearing `Highlight` background).
//   4. `descendant-forced-color-leak`: an inherited `forced-color-adjust: none` Highlight parent
//      contains a descendant declaring an explicit non-inherited color (or `CanvasText`/`LinkText`)
//      without resetting text to `inherit`/`HighlightText` or painting its own system surface.
//   5. `missing-forced-colors-rules`: an interactive stylesheet (declaring `:hover`/`:active` paint
//      or `cursor: pointer`) carries zero `@media (forced-colors: active)` rules.

const defaultPackageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HIGHLIGHT_RE = /\bHighlight\b/i;
const HIGHLIGHT_TEXT_RE = /\bHighlightText\b/i;
const SELECTED_ITEM_RE = /\bSelectedItem\b/i;
const SELECTED_ITEM_TEXT_RE = /\bSelectedItemText\b/i;
const MARK_RE = /\bMark\b/i;
const MARK_TEXT_RE = /\bMarkText\b/i;
const SURFACE_BG_RE = /\b(?:Canvas|ButtonFace|Field)\b/i;
const NON_HIGHLIGHT_TEXT_RE = /\b(?:CanvasText|ButtonText|FieldText|LinkText|VisitedText|ActiveText|GrayText)\b/i;
const GRAY_TEXT_RE = /\bGrayText\b/i;
const INHERITED_TEXT_RE = /^(?:inherit|currentcolor)$/i;
const POINTER_PAINT_PROPS = new Set([
  'background',
  'background-color',
  'color',
  'border',
  'border-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-inline-start-color',
  'border-inline-end-color',
  'border-block-start-color',
  'border-block-end-color',
]);
const OPT_OUT_RE = /forced-colors-contrast-ok:\s*(\S.+?)(?:\*\/|$)/;

function hasDecl(rule, predicate) {
  return rule.declarations.some(predicate);
}

function getBackgroundDecl(rule) {
  let found = null;
  for (const decl of rule.declarations) {
    if (decl.property === 'background' || decl.property === 'background-color') {
      found = decl;
    }
  }
  return found;
}

function getColorDecl(rule) {
  let found = null;
  for (const decl of rule.declarations) {
    if (decl.property === 'color') found = decl;
  }
  return found;
}

function getForcedColorAdjustDecl(rule) {
  let found = null;
  for (const decl of rule.declarations) {
    if (decl.property === 'forced-color-adjust') found = decl;
  }
  return found;
}

function paintsHighlightFill(rule) {
  const bg = getBackgroundDecl(rule);
  if (!bg) return false;
  const val = bg.value.trim();
  if (/^(?:transparent|none)$/i.test(val)) return false;
  return (HIGHLIGHT_RE.test(val) && !HIGHLIGHT_TEXT_RE.test(val)) ||
    (SELECTED_ITEM_RE.test(val) && !SELECTED_ITEM_TEXT_RE.test(val));
}

function paintsHighlightText(rule) {
  const color = getColorDecl(rule);
  return Boolean(color && (HIGHLIGHT_TEXT_RE.test(color.value) || SELECTED_ITEM_TEXT_RE.test(color.value)));
}

function optsOutForcedColorAdjust(rule) {
  const adjust = getForcedColorAdjustDecl(rule);
  return Boolean(adjust && adjust.value.trim().toLowerCase() === 'none');
}

function isHighlightOrAdjustForcedColorsRule(rule) {
  if (!rule.inForcedColors) return false;
  return paintsHighlightFill(rule) || paintsHighlightText(rule) || optsOutForcedColorAdjust(rule);
}

/**
 * Check whether a forced-colors interaction rule restores a valid `(background, color)` contrast
 * pair (never leaving `HighlightText` on `Canvas`/`ButtonFace`, or `CanvasText`/`GrayText` on
 * `Highlight`).
 */
function forcedColorsRestoresContrast(rule, anchor) {
  if (!rule.inForcedColors) return false;
  const bg = getBackgroundDecl(rule);
  if (!bg) return false;
  const bgVal = bg.value.trim();
  const effectiveColor = (getColorDecl(rule) ?? getColorDecl(anchor))?.value?.trim() ?? '';

  if (paintsHighlightFill(rule)) {
    if (!effectiveColor) return false;
    return (
      (HIGHLIGHT_TEXT_RE.test(effectiveColor) || SELECTED_ITEM_TEXT_RE.test(effectiveColor)) &&
      !NON_HIGHLIGHT_TEXT_RE.test(effectiveColor)
    );
  }
  if (MARK_RE.test(bgVal) && !MARK_TEXT_RE.test(bgVal)) {
    return Boolean(effectiveColor && MARK_TEXT_RE.test(effectiveColor));
  }
  if (SURFACE_BG_RE.test(bgVal)) {
    // Clearing to Canvas/ButtonFace/Field must not leave HighlightText/SelectedItemText behind.
    if (HIGHLIGHT_TEXT_RE.test(effectiveColor) || SELECTED_ITEM_TEXT_RE.test(effectiveColor)) {
      return false;
    }
    return true;
  }
  return false;
}

/** A removed fill shows the surface behind it, which suits every text color but `HighlightText`. */
function forcedColorsRemovesFill(rule, anchor) {
  if (!rule.inForcedColors) return false;
  const bgVal = getBackgroundDecl(rule)?.value.trim().toLowerCase();
  if (bgVal !== 'transparent' && bgVal !== 'none') return false;
  const color = getColorDecl(rule) ?? getColorDecl(anchor);
  return !(color && (HIGHLIGHT_TEXT_RE.test(color.value) || SELECTED_ITEM_TEXT_RE.test(color.value)));
}

function splitIntoCompoundSegments(selectorAst) {
  const segments = [];
  let current = [];
  selectorAst.children?.forEach((node) => {
    if (node.type === 'Combinator') {
      if (current.length > 0) segments.push(current);
      current = [];
    } else {
      current.push(node);
    }
  });
  if (current.length > 0) segments.push(current);
  return segments;
}

function unquoteAttrValue(node) {
  if (!node) return null;
  if (node.type === 'String') return node.value;
  if (node.type === 'Identifier') return node.name;
  return csstree.generate(node).replace(/^['"]|['"]$/g, '');
}

function extractSimpleFeatures(nodes, target, negated = false) {
  for (const node of nodes) {
    if (!node) continue;
    if (node.type === 'TypeSelector') {
      const name = node.name.toLowerCase();
      if (name !== '*' && !negated) target.types.add(name);
    } else if (node.type === 'ClassSelector') {
      (negated ? target.negatedClasses : target.classes).add(node.name);
    } else if (node.type === 'AttributeSelector') {
      const attrName = node.name?.name?.toLowerCase();
      if (!attrName) continue;
      const matcher = node.matcher ?? '';
      const value = unquoteAttrValue(node.value);
      const entry = { name: attrName, matcher, value };
      if (attrName === 'part') {
        if (negated) target.negatedParts.push(entry);
        else target.parts.push(entry);
      } else if (negated) {
        target.negatedAttrs.push(entry);
      } else {
        target.attrs.push(entry);
      }
    } else if (node.type === 'PseudoElementSelector') {
      const name = node.name.toLowerCase();
      if (name === 'part') {
        const raw = csstree.generate(node).slice(7, -1).trim();
        for (const token of raw.split(/\s+/).filter(Boolean)) {
          if (negated) target.negatedParts.push({ name: 'part', matcher: '~=', value: token });
          else target.parts.push({ name: 'part', matcher: '~=', value: token });
        }
      } else if (!negated) {
        target.pseudoElements.add(name);
      }
    } else if (node.type === 'PseudoClassSelector') {
      const name = node.name.toLowerCase();
      if (name === 'hover' || name === 'active') {
        if (!negated) target.pointerStates.add(name);
        else target.negatedPseudos.add(name);
      } else if (name === 'not') {
        // Only record single-condition negations for mutual-exclusion checks so compound `:not(a.b)`
        // does not falsely claim `a` alone is excluded.
        walkSelectorListArgs(node.children, (selectorNode) => {
          const innerSegments = splitIntoCompoundSegments(selectorNode);
          if (innerSegments.length !== 1) return;
          const items = innerSegments[0];
          if (items.length === 1) {
            extractSimpleFeatures(items, target, !negated);
          } else if (items.every((item) => item.type === 'PseudoClassSelector' && item.name.toLowerCase() === 'not')) {
            extractSimpleFeatures(items, target, !negated);
          }
        });
      } else if (name === 'where' || name === 'is') {
        const alternatives = [];
        walkSelectorListArgs(node.children, (selectorNode) => {
          const innerSegments = splitIntoCompoundSegments(selectorNode);
          if (innerSegments.length === 1) alternatives.push(innerSegments[0]);
        });
        if (alternatives.length === 1) {
          extractSimpleFeatures(alternatives[0], target, negated);
        } else if (alternatives.length > 1) {
          const branchFeatures = alternatives.map((alt) => {
            const branch = emptyFeatures();
            extractSimpleFeatures(alt, branch, negated);
            return branch;
          });
          for (const branch of branchFeatures) {
            for (const state of branch.pointerStates) target.pointerStates.add(state);
          }
          if (!negated) target.disjunctions.push(branchFeatures);
        }
      } else if (name === 'host') {
        target.isHost = true;
        if (node.children) {
          walkSelectorListArgs(node.children, (selectorNode) => {
            const innerSegments = splitIntoCompoundSegments(selectorNode);
            if (innerSegments.length === 1) extractSimpleFeatures(innerSegments[0], target, negated);
          });
        }
      } else if (name === 'disabled' || name === 'enabled' || name === 'checked' || name === 'focus-visible' || name === 'focus') {
        (negated ? target.negatedPseudos : target.pseudos).add(name);
      } else if (name === 'state') {
        const stateName = node.children ? csstree.generate(node).toLowerCase() : name;
        (negated ? target.negatedPseudos : target.pseudos).add(stateName);
      }
    }
  }
}

function walkSelectorListArgs(children, callback) {
  if (!children) return;
  children.forEach((child) => {
    if (child.type === 'SelectorList') {
      child.children?.forEach((selectorNode) => callback(selectorNode));
    } else if (child.type === 'Selector') {
      callback(child);
    } else if (child.type === 'Raw') {
      try {
        const parsed = csstree.parse(child.value, { context: 'selectorList' });
        parsed.children?.forEach((selectorNode) => callback(selectorNode));
      } catch {
        // Ignore unparseable selector arguments.
      }
    }
  });
}

function emptyFeatures() {
  return {
    types: new Set(),
    classes: new Set(),
    negatedClasses: new Set(),
    parts: [],
    negatedParts: [],
    attrs: [],
    negatedAttrs: [],
    pseudos: new Set(),
    negatedPseudos: new Set(),
    pseudoElements: new Set(),
    pointerStates: new Set(),
    disjunctions: [],
    isHost: false,
  };
}

function analyzeSelector(selectorAst) {
  const segments = splitIntoCompoundSegments(selectorAst);
  const subject = emptyFeatures();
  const host = emptyFeatures();
  const ancestors = [];

  if (segments.length > 0) {
    extractSimpleFeatures(segments[segments.length - 1], subject, false);
    for (let index = 0; index < segments.length - 1; index += 1) {
      const segFeatures = emptyFeatures();
      extractSimpleFeatures(segments[index], segFeatures, false);
      if (segFeatures.isHost) {
        extractSimpleFeatures(segments[index], host, false);
      } else {
        ancestors.push(segFeatures);
      }
    }
  }
  return { subject, host, ancestors };
}

function attrImpliesNegated(positive, negated) {
  if (positive.name !== negated.name) return false;
  if (!negated.matcher) return true;
  if (negated.matcher === '=' && positive.matcher === '=' && positive.value === negated.value) return true;
  if (negated.matcher === '~=' && (positive.matcher === '=' || positive.matcher === '~=')) {
    const tokens = String(positive.value ?? '').split(/\s+/);
    if (tokens.includes(negated.value)) return true;
  }
  return false;
}

function attrsConflict(leftAttr, rightAttr) {
  if (leftAttr.name !== rightAttr.name) return false;
  if (leftAttr.matcher === '=' && rightAttr.matcher === '=' && leftAttr.value !== rightAttr.value) return true;
  if (leftAttr.matcher === '=' && rightAttr.matcher === '~=') {
    const tokens = String(leftAttr.value ?? '').split(/\s+/);
    if (!tokens.includes(rightAttr.value)) return true;
  }
  if (rightAttr.matcher === '=' && leftAttr.matcher === '~=') {
    const tokens = String(rightAttr.value ?? '').split(/\s+/);
    if (!tokens.includes(leftAttr.value)) return true;
  }
  return false;
}

function partTokenOverlap(leftPart, rightPart) {
  if (attrsConflict(leftPart, rightPart)) return false;
  if (leftPart.value === rightPart.value) return true;
  if (leftPart.matcher === '~=' && rightPart.matcher === '~=') {
    const a = String(leftPart.value ?? '');
    const b = String(rightPart.value ?? '');
    if (a === 'button' || b === 'button' || a === 'base' || b === 'base') return true;
    return (
      b.startsWith(`${a}-`) ||
      b.startsWith(`${a}__`) ||
      a.startsWith(`${b}-`) ||
      a.startsWith(`${b}__`)
    );
  }
  return true;
}

function isDisabledFeature(feat) {
  if (feat.pseudos.has('disabled')) return true;
  if (feat.attrs.some((attr) => attr.name === 'disabled')) return true;
  if (feat.attrs.some((attr) => attr.name === 'aria-disabled' && attr.value === 'true')) return true;
  if (feat.parts.some((part) => /(?:^|[-_])disabled$/i.test(String(part.value ?? '')))) return true;
  return false;
}

function excludesDisabledFeature(feat) {
  if (feat.negatedPseudos.has('disabled') || feat.pseudos.has('enabled')) return true;
  if (feat.negatedAttrs.some((attr) => attr.name === 'disabled')) return true;
  if (feat.negatedAttrs.some((attr) => attr.name === 'aria-disabled' && (!attr.matcher || attr.value === 'true'))) {
    return true;
  }
  if (feat.negatedParts.some((part) => /(?:^|[-_])disabled$/i.test(String(part.value ?? '')))) return true;
  return false;
}

function isDisabledSelector(info) {
  return isDisabledFeature(info.subject) || isDisabledFeature(info.host);
}

function selectorExcludesDisabled(info) {
  return excludesDisabledFeature(info.subject) || excludesDisabledFeature(info.host);
}

function compoundFeaturesCompatible(left, right) {
  if (left.pseudoElements.size > 0 || right.pseudoElements.size > 0) {
    if (left.pseudoElements.size !== right.pseudoElements.size) return false;
    for (const pseudo of left.pseudoElements) {
      if (!right.pseudoElements.has(pseudo)) return false;
    }
  }

  if (left.types.size > 0 && right.types.size > 0) {
    const shared = [...left.types].some((type) => right.types.has(type));
    if (!shared) return false;
  }

  if (left.isHost !== right.isHost) return false;

  for (const cls of left.classes) if (right.negatedClasses.has(cls)) return false;
  for (const cls of right.classes) if (left.negatedClasses.has(cls)) return false;

  for (const pseudo of left.pseudos) if (right.negatedPseudos.has(pseudo)) return false;
  for (const pseudo of right.pseudos) if (left.negatedPseudos.has(pseudo)) return false;
  if (
    (left.pseudos.has('disabled') && right.pseudos.has('enabled')) ||
    (right.pseudos.has('disabled') && left.pseudos.has('enabled'))
  ) {
    return false;
  }

  const hasDisabledPart = (feat) =>
    feat.parts.some((part) => /(?:^|[-_])disabled$/i.test(String(part.value ?? '')));
  const requiresEnabled = (feat) =>
    feat.negatedPseudos.has('disabled') || feat.pseudos.has('enabled');
  if ((hasDisabledPart(left) && requiresEnabled(right)) || (hasDisabledPart(right) && requiresEnabled(left))) {
    return false;
  }

  for (const leftPart of left.parts) {
    for (const negPart of right.negatedParts) {
      if (attrImpliesNegated(leftPart, negPart)) return false;
    }
    for (const rightPart of right.parts) {
      if (!partTokenOverlap(leftPart, rightPart)) return false;
    }
  }
  for (const rightPart of right.parts) {
    for (const negPart of left.negatedParts) {
      if (attrImpliesNegated(rightPart, negPart)) return false;
    }
  }

  for (const leftAttr of left.attrs) {
    for (const negAttr of right.negatedAttrs) {
      if (attrImpliesNegated(leftAttr, negAttr)) return false;
    }
    for (const rightAttr of right.attrs) {
      if (attrsConflict(leftAttr, rightAttr)) return false;
    }
  }
  for (const rightAttr of right.attrs) {
    for (const negAttr of left.negatedAttrs) {
      if (attrImpliesNegated(rightAttr, negAttr)) return false;
    }
  }

  for (const branches of left.disjunctions) {
    if (!branches.some((branch) => compoundFeaturesCompatible(branch, right))) return false;
  }
  for (const branches of right.disjunctions) {
    if (!branches.some((branch) => compoundFeaturesCompatible(left, branch))) return false;
  }

  return true;
}

function hostFeaturesCompatible(leftHost, rightHost) {
  if (!leftHost.isHost || !rightHost.isHost) return true;
  return compoundFeaturesCompatible(leftHost, rightHost);
}

function hasSharedAncestorPart(leftAncestors, rightAncestors) {
  if (leftAncestors.length === 0 || rightAncestors.length === 0) return false;
  const leftParts = new Set(leftAncestors.flatMap((ancestor) => ancestor.parts.map((part) => part.value).filter(Boolean)));
  for (const ancestor of rightAncestors) {
    for (const part of ancestor.parts) {
      if (part.value && leftParts.has(part.value)) return true;
    }
  }
  return false;
}

function isGenericAttributeOnlySelector(info) {
  return (
    info.subject.parts.length === 0 &&
    info.subject.classes.size === 0 &&
    info.subject.types.size === 0 &&
    info.ancestors.length === 0 &&
    !info.subject.isHost &&
    info.subject.attrs.length > 0
  );
}

function hasSubjectPart(subject) {
  if (subject.parts.length > 0) return true;
  return subject.disjunctions.some((branches) => branches.length > 0 && branches.every((branch) => branch.parts.length > 0));
}

function selectorsCanMatchSameElement(fcInfo, hoverInfo) {
  if (!compoundFeaturesCompatible(fcInfo.subject, hoverInfo.subject)) return false;
  if (!hostFeaturesCompatible(fcInfo.host, hoverInfo.host)) return false;

  const fcHasPart = hasSubjectPart(fcInfo.subject);
  const hoverHasPart = hasSubjectPart(hoverInfo.subject);
  if (fcHasPart && hoverHasPart) return true;

  if (fcHasPart !== hoverHasPart) {
    const nonParted = fcHasPart ? hoverInfo : fcInfo;
    if (isGenericAttributeOnlySelector(nonParted)) return true;
    const sharedClass = [...fcInfo.subject.classes].some((cls) => hoverInfo.subject.classes.has(cls));
    if (sharedClass) return true;
    const sharedType = [...fcInfo.subject.types].some((type) => hoverInfo.subject.types.has(type));
    if (sharedType) return true;
    const sharedAttr = fcInfo.subject.attrs.some((left) =>
      hoverInfo.subject.attrs.some((right) => left.name === right.name && !attrsConflict(left, right)),
    );
    if (sharedAttr) return true;
    if (hasSharedAncestorPart(fcInfo.ancestors, hoverInfo.ancestors)) return true;
    return false;
  }

  const fcHasClass = fcInfo.subject.classes.size > 0;
  const hoverHasClass = hoverInfo.subject.classes.size > 0;
  if (fcHasClass && hoverHasClass) {
    const sharedClass = [...fcInfo.subject.classes].some((cls) => hoverInfo.subject.classes.has(cls));
    if (!sharedClass) return false;
  }

  return true;
}

function hasRuleOptOut(lines, lineNumber) {
  for (let index = lineNumber - 1; index >= 0 && lineNumber - 1 - index <= 8; index -= 1) {
    const text = lines[index] ?? '';
    if (OPT_OUT_RE.test(text)) return true;
    if (index < lineNumber - 1 && text.trim() !== '' && !/^\s*(?:\/\*|\*|\/\/)/.test(text)) break;
  }
  return false;
}

function hasFileOptOut(source) {
  return OPT_OUT_RE.test(source);
}

function cascadeBeats(challenger, defender) {
  const challengerBg = getBackgroundDecl(challenger);
  const defenderBg = getBackgroundDecl(defender);
  if (defenderBg?.important && !challengerBg?.important) return false;
  if (challengerBg?.important && !defenderBg?.important) return true;
  const cmp = compareSpecificity(challenger.specificity, defender.specificity);
  if (cmp > 0) return true;
  if (cmp === 0 && challenger.order > defender.order) return true;
  return false;
}

function isCoveredByForcedColorsInteractionRule(hoverRule, hoverInfo, pointerState, anchor, fcRules, fcInfos) {
  for (let index = 0; index < fcRules.length; index += 1) {
    const candidate = fcRules[index];
    if (!forcedColorsRestoresContrast(candidate, anchor) && !forcedColorsRemovesFill(candidate, anchor)) continue;
    const info = fcInfos[index];
    if (!info.subject.pointerStates.has(pointerState) && !info.host.pointerStates.has(pointerState)) continue;
    if (!selectorsCanMatchSameElement(info, hoverInfo)) continue;
    if (cascadeBeats(candidate, hoverRule)) return true;
  }
  return false;
}

function collectStateScopedSubjects(rules, infos) {
  const attrToParts = new Map();
  for (let index = 0; index < rules.length; index += 1) {
    const info = infos[index];
    const subjectParts = info.subject.parts.map((part) => part.value).filter(Boolean);
    const subjectClasses = [...info.subject.classes];
    if (subjectParts.length === 0 && subjectClasses.length === 0) continue;
    const allAttrs = [
      ...info.subject.attrs,
      ...info.subject.disjunctions.flat().flatMap((branch) => branch.attrs),
    ];
    for (const attr of allAttrs) {
      let set = attrToParts.get(attr.name);
      if (!set) {
        set = new Set();
        attrToParts.set(attr.name, set);
      }
      for (const part of subjectParts) set.add(`part:${part}`);
      for (const cls of subjectClasses) set.add(`class:${cls}`);
    }
  }
  return attrToParts;
}

function genericForcedColorsMatchesTarget(fcInfo, hoverInfo, attrToParts) {
  if (fcInfo.subject.parts.length > 0 || fcInfo.subject.classes.size > 0 || fcInfo.subject.types.size > 0) {
    return true;
  }
  if (fcInfo.subject.isHost) return true;
  const fcAttrs = fcInfo.subject.attrs.map((attr) => attr.name);
  if (fcAttrs.length === 0) return true;

  if (hoverInfo.subject.attrs.some((attr) => fcAttrs.includes(attr.name))) return true;

  const hoverKeys = [
    ...hoverInfo.subject.parts.map((part) => `part:${part.value}`),
    ...[...hoverInfo.subject.classes].map((cls) => `class:${cls}`),
  ];
  if (hoverKeys.length === 0) return true;

  for (const attrName of fcAttrs) {
    const known = attrToParts.get(attrName);
    if (!known) continue;
    for (const key of hoverKeys) {
      if (known.has(key)) return true;
    }
  }
  return false;
}

function ruleHasForcedColorAdjustCoverage(targetRule, targetInfo, fcAllRules, fcAllInfos) {
  if (optsOutForcedColorAdjust(targetRule)) return true;
  for (let index = 0; index < fcAllRules.length; index += 1) {
    const candidate = fcAllRules[index];
    if (!optsOutForcedColorAdjust(candidate)) continue;
    const candidateInfo = fcAllInfos[index];
    if (!selectorsCanMatchSameElement(candidateInfo, targetInfo)) continue;
    // A narrower state selector (e.g. `:hover`) cannot cover a resting selector unless the target
    // also requires that pointer state.
    const candidateRequiresExtraPointer = [...candidateInfo.subject.pointerStates].some(
      (state) => !targetInfo.subject.pointerStates.has(state),
    );
    if (candidateRequiresExtraPointer) continue;
    return true;
  }
  return false;
}

function ruleTargetsDescendantOf(descendantInfo, parentInfo) {
  if (descendantInfo.ancestors.length === 0) return false;
  if (!hostFeaturesCompatible(parentInfo.host, descendantInfo.host)) return false;
  if (parentInfo.subject.isHost) return false;
  if (
    parentInfo.subject.parts.length === 0 &&
    parentInfo.subject.classes.size === 0 &&
    parentInfo.subject.types.size === 0
  ) {
    return false;
  }
  return descendantInfo.ancestors.some((ancestor) => {
    if (!compoundFeaturesCompatible(parentInfo.subject, ancestor)) return false;
    const parentParts = parentInfo.subject.parts.map((part) => part.value).filter(Boolean);
    const ancestorParts = ancestor.parts.map((part) => part.value).filter(Boolean);
    if (parentParts.length > 0 && ancestorParts.length > 0) {
      return parentParts.some((p) => ancestorParts.some((a) => partTokenOverlap(
        { name: 'part', matcher: '~=', value: p },
        { name: 'part', matcher: '~=', value: a },
      )));
    }
    const sharedClass = [...parentInfo.subject.classes].some((cls) => ancestor.classes.has(cls));
    const sharedType = [...parentInfo.subject.types].some((type) => ancestor.types.has(type));
    return sharedClass || sharedType;
  });
}

function ruleRestoresDescendantColor(fcRule, fcInfo, descInfo) {
  if (!fcRule.inForcedColors) return false;
  if (!selectorsCanMatchSameElement(fcInfo, descInfo)) return false;
  const color = getColorDecl(fcRule)?.value?.trim() ?? '';
  const bg = getBackgroundDecl(fcRule)?.value?.trim() ?? '';
  if (INHERITED_TEXT_RE.test(color) || HIGHLIGHT_TEXT_RE.test(color) || SELECTED_ITEM_TEXT_RE.test(color)) {
    return true;
  }
  if (SURFACE_BG_RE.test(bg) && (!color || !HIGHLIGHT_TEXT_RE.test(color))) {
    return true;
  }
  return false;
}

function isInteractiveStylesheet(rules, infos) {
  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index];
    if (rule.inForcedColors) continue;
    const info = infos[index];
    if (hasDecl(rule, (decl) => decl.property === 'cursor' && /\bpointer\b/i.test(decl.value))) {
      return true;
    }
    if (info.subject.pointerStates.size > 0 || info.host.pointerStates.size > 0) {
      if (hasDecl(rule, (decl) => POINTER_PAINT_PROPS.has(decl.property))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Analyze a single `*.styles.ts` source module for forced-colors contrast & visibility defects.
 */
export function analyzeForcedColorsStylesheet(source, file = 'styles.styles.ts') {
  const { rules } = parseStylesheetFile(source, file);
  const lines = source.split('\n');
  const infos = rules.map((rule) => analyzeSelector(rule.selectorAst));

  const fcAnchorIndices = [];
  const fcAllRules = [];
  const fcAllInfos = [];
  const pointerRules = [];
  const disabledRules = [];

  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index];
    const info = infos[index];
    if (rule.inForcedColors) {
      fcAllRules.push(rule);
      fcAllInfos.push(info);
      if (isHighlightOrAdjustForcedColorsRule(rule)) {
        fcAnchorIndices.push(index);
      }
      if (isDisabledSelector(info)) {
        disabledRules.push({ rule, info });
      }
      continue;
    }
    if (isDisabledSelector(info)) {
      disabledRules.push({ rule, info });
    }
    const pointerStates = new Set([...info.subject.pointerStates, ...info.host.pointerStates]);
    if (pointerStates.size === 0) continue;
    const bg = getBackgroundDecl(rule);
    if (!bg) continue;
    pointerRules.push({ rule, info, pointerStates });
  }

  const findings = [];
  const seen = new Set();
  const pushFinding = (key, entry) => {
    if (seen.has(key)) return;
    seen.add(key);
    findings.push(entry);
  };

  // Rule 5: Interactive stylesheet with zero @media (forced-colors: active) rules.
  if (fcAllRules.length === 0) {
    if (isInteractiveStylesheet(rules, infos) && !hasFileOptOut(source)) {
      pushFinding(`missing-fc:${file}`, {
        rule: 'missing-forced-colors-rules',
        file,
        hoverLine: 1,
        hoverSelector: '*',
        forcedColorsLine: 0,
        forcedColorsSelector: '',
        message:
          `[missing-forced-colors-rules] ${file}:1 interactive stylesheet has pointer/hover paint rules ` +
          'but zero @media (forced-colors: active) rules',
      });
    }
    return { findings, forcedColorsRules: 0, pointerRules: pointerRules.length };
  }

  const attrToParts = collectStateScopedSubjects(rules, infos);

  // Rule 1: Pointer :hover/:active background overrides over forced-colors Highlight/adjust rules.
  for (const { rule: hoverRule, info: hoverInfo, pointerStates } of pointerRules) {
    if (hasRuleOptOut(lines, hoverRule.line)) continue;
    for (const fcIndex of fcAnchorIndices) {
      const fcRule = rules[fcIndex];
      const fcInfo = infos[fcIndex];

      if (!cascadeBeats(hoverRule, fcRule)) continue;
      if (!selectorsCanMatchSameElement(fcInfo, hoverInfo)) continue;
      if (!genericForcedColorsMatchesTarget(fcInfo, hoverInfo, attrToParts)) continue;

      const uncoveredStates = [...pointerStates].filter(
        (state) => !isCoveredByForcedColorsInteractionRule(hoverRule, hoverInfo, state, fcRule, fcAllRules, fcAllInfos),
      );
      if (uncoveredStates.length === 0) continue;

      const dedupeKey = `pointer:${file}:${hoverRule.line}:${hoverRule.selector}::${fcRule.line}:${fcRule.selector}`;
      const reason =
        compareSpecificity(hoverRule.specificity, fcRule.specificity) > 0
          ? `higher specificity ${formatSpecificity(hoverRule.specificity)} > ${formatSpecificity(fcRule.specificity)}`
          : `later equal specificity ${formatSpecificity(hoverRule.specificity)}`;

      pushFinding(dedupeKey, {
        rule: 'pointer-override',
        file,
        hoverLine: hoverRule.line,
        hoverSelector: hoverRule.selector,
        hoverSpecificity: hoverRule.specificity,
        forcedColorsLine: fcRule.line,
        forcedColorsSelector: fcRule.selector,
        forcedColorsSpecificity: fcRule.specificity,
        uncoveredStates,
        message:
          `[forced-colors-contrast] ${file}:${hoverRule.line} \`${hoverRule.selector}\` (${reason}) ` +
          `writes background over forced-colors rule \`${fcRule.selector}\` (line ${fcRule.line}) ` +
          `without restoring a valid forced-colors contrast pair for :${uncoveredStates.join(', :')}`,
      });
    }
  }

  // Rule 2: Forced-colors Highlight background painted without `forced-color-adjust: none`.
  for (let index = 0; index < fcAllRules.length; index += 1) {
    const fcRule = fcAllRules[index];
    const fcInfo = fcAllInfos[index];
    if (!paintsHighlightFill(fcRule)) continue;
    if (hasRuleOptOut(lines, fcRule.line)) continue;
    if (ruleHasForcedColorAdjustCoverage(fcRule, fcInfo, fcAllRules, fcAllInfos)) continue;

    pushFinding(`adjust:${file}:${fcRule.line}:${fcRule.selector}`, {
      rule: 'missing-forced-color-adjust',
      file,
      hoverLine: fcRule.line,
      hoverSelector: fcRule.selector,
      forcedColorsLine: fcRule.line,
      forcedColorsSelector: fcRule.selector,
      message:
        `[missing-forced-color-adjust] ${file}:${fcRule.line} \`${fcRule.selector}\` paints a ` +
        'Highlight background in @media (forced-colors: active) without `forced-color-adjust: none`',
    });
  }

  // Rule 3: Disabled controls conflicting with forced-colors Highlight rules (or GrayText on Highlight).
  const fcDisabledRules = fcAllRules
    .map((rule, index) => ({ rule, info: fcAllInfos[index] }))
    .filter(({ info }) => isDisabledSelector(info));

  for (let index = 0; index < fcAllRules.length; index += 1) {
    const fcRule = fcAllRules[index];
    const fcInfo = fcAllInfos[index];
    if (!paintsHighlightFill(fcRule) && !paintsHighlightText(fcRule)) continue;
    if (hasRuleOptOut(lines, fcRule.line)) continue;

    // 3a: A forced-colors Highlight rule directly targeting a disabled selector.
    if (isDisabledSelector(fcInfo)) {
      pushFinding(`disabled-direct:${file}:${fcRule.line}:${fcRule.selector}`, {
        rule: 'disabled-highlight-conflict',
        file,
        hoverLine: fcRule.line,
        hoverSelector: fcRule.selector,
        forcedColorsLine: fcRule.line,
        forcedColorsSelector: fcRule.selector,
        message:
          `[disabled-highlight-conflict] ${file}:${fcRule.line} \`${fcRule.selector}\` paints ` +
          'Highlight on a disabled control instead of GrayText on Canvas/ButtonFace',
      });
      continue;
    }

    // 3b: Highlight rule fails to exclude disabled when the same element has disabled styles.
    if (selectorExcludesDisabled(fcInfo)) continue;
    const matchingDisabled = disabledRules.find(({ info: disInfo }) =>
      selectorsCanMatchSameElement(fcInfo, disInfo) &&
      genericForcedColorsMatchesTarget(fcInfo, disInfo, attrToParts),
    );
    if (!matchingDisabled) continue;

    // Check if a winning forced-colors disabled rule clears BOTH background and sets GrayText.
    const clearedByFcDisabled = fcDisabledRules.some(({ rule: disRule, info: disInfo }) => {
      if (!selectorsCanMatchSameElement(fcInfo, disInfo)) return false;
      if (!cascadeBeats(disRule, fcRule)) return false;
      const disBg = getBackgroundDecl(disRule)?.value?.trim() ?? '';
      const disColor = getColorDecl(disRule)?.value?.trim() ?? '';
      const clearsBg = SURFACE_BG_RE.test(disBg) || /^(?:transparent|none)$/i.test(disBg);
      return clearsBg && GRAY_TEXT_RE.test(disColor);
    });
    if (clearedByFcDisabled) continue;

    // Check specifically for GrayText-on-Highlight when a disabled forced-colors rule sets GrayText
    // without clearing the Highlight background.
    const grayOnHighlight = fcDisabledRules.find(({ rule: disRule, info: disInfo }) => {
      if (!selectorsCanMatchSameElement(fcInfo, disInfo)) return false;
      const disBg = getBackgroundDecl(disRule)?.value?.trim() ?? '';
      const disColor = getColorDecl(disRule)?.value?.trim() ?? '';
      const clearsBg = SURFACE_BG_RE.test(disBg) || /^(?:transparent|none)$/i.test(disBg);
      return GRAY_TEXT_RE.test(disColor) && !clearsBg;
    });

    const detail = grayOnHighlight
      ? `leaving GrayText on Highlight with disabled rule \`${grayOnHighlight.rule.selector}\` (line ${grayOnHighlight.rule.line})`
      : `without excluding disabled states or clearing Highlight in a winning @media (forced-colors: active) disabled rule`;

    pushFinding(`disabled-conflict:${file}:${fcRule.line}:${fcRule.selector}`, {
      rule: 'disabled-highlight-conflict',
      file,
      hoverLine: matchingDisabled.rule.line,
      hoverSelector: matchingDisabled.rule.selector,
      forcedColorsLine: fcRule.line,
      forcedColorsSelector: fcRule.selector,
      message:
        `[disabled-highlight-conflict] ${file}:${fcRule.line} \`${fcRule.selector}\` paints Highlight ${detail}`,
    });
  }

  // Rule 4: Descendant color leaks inside a `forced-color-adjust: none` Highlight parent.
  const highlightAdjustParents = [];
  for (let index = 0; index < fcAllRules.length; index += 1) {
    const fcRule = fcAllRules[index];
    const fcInfo = fcAllInfos[index];
    if (paintsHighlightFill(fcRule) && ruleHasForcedColorAdjustCoverage(fcRule, fcInfo, fcAllRules, fcAllInfos)) {
      highlightAdjustParents.push({ rule: fcRule, info: fcInfo });
    }
  }

  if (highlightAdjustParents.length > 0) {
    for (let index = 0; index < rules.length; index += 1) {
      const rule = rules[index];
      const info = infos[index];
      const colorDecl = getColorDecl(rule);
      if (!colorDecl) continue;
      const colorVal = colorDecl.value.trim();
      if (INHERITED_TEXT_RE.test(colorVal)) continue;
      if (hasRuleOptOut(lines, rule.line)) continue;

      const parent = highlightAdjustParents.find(({ info: parentInfo }) =>
        ruleTargetsDescendantOf(info, parentInfo),
      );
      if (!parent) continue;

      if (rule.inForcedColors) {
        // Explicit CanvasText/LinkText/ButtonText on a descendant inside a Highlight parent without
        // painting its own system-color background collapses contrast on Highlight.
        const bgVal = getBackgroundDecl(rule)?.value?.trim() ?? '';
        if (NON_HIGHLIGHT_TEXT_RE.test(colorVal) && !SURFACE_BG_RE.test(bgVal)) {
          pushFinding(`descendant-fc:${file}:${rule.line}:${rule.selector}`, {
            rule: 'descendant-forced-color-leak',
            file,
            hoverLine: rule.line,
            hoverSelector: rule.selector,
            forcedColorsLine: parent.rule.line,
            forcedColorsSelector: parent.rule.selector,
            message:
              `[descendant-forced-color-leak] ${file}:${rule.line} \`${rule.selector}\` sets \`color: ${colorVal}\` ` +
              `inside Highlight parent \`${parent.rule.selector}\` (line ${parent.rule.line}) without painting its own system surface`,
          });
        }
        continue;
      }

      // Non-forced-colors rule painting an explicit color on a descendant of a `forced-color-adjust: none`
      // Highlight parent leaks raw RGB unless reset in @media (forced-colors: active).
      const bgVal = getBackgroundDecl(rule)?.value?.trim() ?? '';
      if (HIGHLIGHT_TEXT_RE.test(colorVal) || SELECTED_ITEM_TEXT_RE.test(colorVal)) continue;
      const restored = fcAllRules.some((fcRule, fcIdx) =>
        ruleRestoresDescendantColor(fcRule, fcAllInfos[fcIdx], info),
      );
      if (restored) continue;

      pushFinding(`descendant-raw:${file}:${rule.line}:${rule.selector}`, {
        rule: 'descendant-forced-color-leak',
        file,
        hoverLine: rule.line,
        hoverSelector: rule.selector,
        forcedColorsLine: parent.rule.line,
        forcedColorsSelector: parent.rule.selector,
        message:
          `[descendant-forced-color-leak] ${file}:${rule.line} \`${rule.selector}\` sets \`color: ${colorVal}\`` +
          `${bgVal ? ` (background: ${bgVal})` : ''} inside \`forced-color-adjust: none\` Highlight parent ` +
          `\`${parent.rule.selector}\` (line ${parent.rule.line}) without a forced-colors reset to inherit/HighlightText`,
      });
    }
  }

  return { findings, forcedColorsRules: fcAnchorIndices.length, pointerRules: pointerRules.length };
}

/**
 * Scan all `*.styles.ts` files under `packageDir` (`src/{components,internal}` for lyra-ui, or `src/` for companions).
 */
export function analyzeForcedColorsContrast({
  packageDir = defaultPackageDir,
  baselinePath,
} = {}) {
  const absolutePackageDir = path.resolve(packageDir);
  const roots = resolvePackageSourceRoots(absolutePackageDir);
  const files = roots
    .flatMap((root) => walk(root))
    .filter((file) => file.endsWith('.styles.ts'))
    .sort();

  const baseline = baselinePath && fs.existsSync(baselinePath)
    ? new Set(JSON.parse(fs.readFileSync(baselinePath, 'utf8')))
    : null;

  const allFindings = [];
  let forcedColorsRules = 0;
  let pointerRules = 0;

  for (const absoluteFile of files) {
    const relativeFile = path.relative(absolutePackageDir, absoluteFile).split(path.sep).join('/');
    const source = fs.readFileSync(absoluteFile, 'utf8');
    const result = analyzeForcedColorsStylesheet(source, relativeFile);
    forcedColorsRules += result.forcedColorsRules;
    pointerRules += result.pointerRules;
    allFindings.push(...result.findings);
  }

  const findings = baseline
    ? allFindings.filter((item) => {
      const legacyKey = `${item.file}:${item.hoverSelector}=>${item.forcedColorsSelector}`;
      const ruleKey = `${item.rule}:${legacyKey}`;
      return !baseline.has(legacyKey) && !baseline.has(ruleKey);
    })
    : allFindings;

  return {
    findings,
    allFindings,
    stats: {
      files: files.length,
      forcedColorsRules,
      pointerRules,
      findings: findings.length,
      totalFindings: allFindings.length,
    },
  };
}

function runCli() {
  const { packageDir, baselinePath, reportOnly } = parseCheckerCliOptions(defaultPackageDir);
  const { findings, stats } = analyzeForcedColorsContrast({ packageDir, baselinePath });

  if (findings.length > 0) {
    const out = reportOnly ? console.log : console.error;
    out(`Forced-colors contrast specificity check found ${findings.length} issue(s):`);
    for (const finding of findings) out(`- ${finding.message}`);
    out(
      `Scanned ${stats.files} stylesheets (${stats.forcedColorsRules} forced-colors highlight/adjust rules, ` +
        `${stats.pointerRules} pointer background rules).`,
    );
    if (!reportOnly) process.exitCode = 1;
    return;
  }

  console.log(
    `Forced-colors contrast specificity check passed: ${stats.files} stylesheets, ` +
      `${stats.forcedColorsRules} forced-colors highlight/adjust rules, ${stats.pointerRules} pointer background rules.`,
  );
}

if (isMainModule(import.meta.url)) runCli();
