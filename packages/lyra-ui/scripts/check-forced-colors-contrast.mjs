#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import {
  compareSpecificity,
  csstree,
  formatSpecificity,
  parseStylesheetFile,
} from './lib/css-ast.mjs';
import { walk } from './lib/fs-walk.mjs';

// Detect forced-colors contrast collapses caused by selector specificity or cascade order.
// When an `@media (forced-colors: active)` rule (or `forcedColorsPart(...)` / `forcedColorsSelected`)
// paints an element with `Highlight` / `HighlightText` or `forced-color-adjust: none`, a `:hover`
// or `:active` rule targeting the same element with higher specificity (or later equal specificity)
// that sets `background` or `background-color` overrides the Highlight fill while leaving
// `HighlightText` in place (or painting raw hover colors over an opted-out surface), collapsing
// contrast in forced-colors mode unless a covering forced-colors hover/active rule restores it.

const defaultPackageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HIGHLIGHT_RE = /\bHighlight\b/i;
const HIGHLIGHT_TEXT_RE = /\bHighlightText\b/i;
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

function isHighlightOrAdjustForcedColorsRule(rule) {
  if (!rule.inForcedColors) return false;
  const bg = getBackgroundDecl(rule);
  const color = getColorDecl(rule);
  const setsHighlightBg = Boolean(bg && HIGHLIGHT_RE.test(bg.value) && !HIGHLIGHT_TEXT_RE.test(bg.value));
  const setsHighlightText = Boolean(color && HIGHLIGHT_TEXT_RE.test(color.value));
  const optsOutAdjust = hasDecl(
    rule,
    (decl) => decl.property === 'forced-color-adjust' && decl.value.trim().toLowerCase() === 'none',
  );
  return setsHighlightBg || setsHighlightText || optsOutAdjust;
}

function forcedColorsRestoresContrast(rule) {
  if (!rule.inForcedColors) return false;
  const bg = getBackgroundDecl(rule);
  if (!bg) return false;
  return (
    HIGHLIGHT_RE.test(bg.value) ||
    /\b(?:Canvas|ButtonFace|SelectedItem|Mark)\b/i.test(bg.value)
  );
}

/** A removed fill shows the surface behind it, which suits every text color but `HighlightText`. */
function forcedColorsRemovesFill(rule, anchor) {
  if (!rule.inForcedColors || getBackgroundDecl(rule)?.value.trim().toLowerCase() !== 'transparent') return false;
  const color = getColorDecl(rule) ?? getColorDecl(anchor);
  return !(color && HIGHLIGHT_TEXT_RE.test(color.value));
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
          // For `:is(a, b)` record union of pointer states and record branches so compatibility
          // can check if ANY branch matches.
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
  if (!negated.matcher) return true; // `:not([attr])` excludes any `[attr...]`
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
  // When both selectors use `[part~="..."]` with distinct tokens, only treat them as able to
  // share an element when one is a prefix modifier of the other (for example `page` and
  // `page-current`, or `checkbox__control` and `checkbox__control--checked`), or `base`/`button`.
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

function compoundFeaturesCompatible(left, right) {
  // Pseudo-elements target different sub-boxes unless identical.
  if (left.pseudoElements.size > 0 || right.pseudoElements.size > 0) {
    if (left.pseudoElements.size !== right.pseudoElements.size) return false;
    for (const pseudo of left.pseudoElements) {
      if (!right.pseudoElements.has(pseudo)) return false;
    }
  }

  // Element types conflict if both specify different tag names.
  if (left.types.size > 0 && right.types.size > 0) {
    const shared = [...left.types].some((type) => right.types.has(type));
    if (!shared) return false;
  }

  // Host selector cannot match a non-host shadow descendant.
  if (left.isHost !== right.isHost) return false;

  // Classes vs negated classes.
  for (const cls of left.classes) if (right.negatedClasses.has(cls)) return false;
  for (const cls of right.classes) if (left.negatedClasses.has(cls)) return false;

  // Pseudo-classes vs negated pseudo-classes (e.g. :disabled vs :not(:disabled), :enabled vs :disabled).
  for (const pseudo of left.pseudos) if (right.negatedPseudos.has(pseudo)) return false;
  for (const pseudo of right.pseudos) if (left.negatedPseudos.has(pseudo)) return false;
  if (
    (left.pseudos.has('disabled') && right.pseudos.has('enabled')) ||
    (right.pseudos.has('disabled') && left.pseudos.has('enabled'))
  ) {
    return false;
  }

  // A `*-disabled` part token only appears on disabled elements, so `:not(:disabled)` or `:enabled` excludes it.
  const hasDisabledPart = (feat) =>
    feat.parts.some((part) => /(?:^|[-_])disabled$/i.test(String(part.value ?? '')));
  const requiresEnabled = (feat) =>
    feat.negatedPseudos.has('disabled') || feat.pseudos.has('enabled');
  if ((hasDisabledPart(left) && requiresEnabled(right)) || (hasDisabledPart(right) && requiresEnabled(left))) {
    return false;
  }

  // Parts: check conflicts, negations, and token compatibility.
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

  // Attributes vs attributes and negated attributes.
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

  // Check `:is(...)` disjunctions: at least one branch must remain compatible.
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

  // When only one selector names a `[part]` on the subject, avoid pairing unrelated elements such
  // as `[part="toolbar"] button:hover` with `[part="progress"]`. Allow the match when the other
  // selector is a generic state-attribute rule (like `forcedColorsSelected`), shares a subject
  // class/type/attribute, or shares an ancestor `[part]`.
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
    if (!forcedColorsRestoresContrast(candidate) && !forcedColorsRemovesFill(candidate, anchor)) continue;
    const info = fcInfos[index];
    if (!info.subject.pointerStates.has(pointerState) && !info.host.pointerStates.has(pointerState)) continue;
    if (!selectorsCanMatchSameElement(info, hoverInfo)) continue;
    // The covering forced-colors interaction rule must beat or tie-later the non-forced-colors hover rule.
    if (cascadeBeats(candidate, hoverRule)) return true;
  }
  return false;
}

function collectStateScopedSubjects(rules, infos) {
  // Track which `[part]` / `.class` names in the stylesheet actually appear alongside a
  // generic selection attribute (`aria-selected`, `aria-current`, `aria-pressed`, `aria-checked`,
  // `data-selected`, `data-current`, `data-active`), so generic `forcedColorsSelected` rules do
  // not falsely flag unrelated parts like `[part="close-button"]:hover`.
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

  // If the hover rule itself names the attribute, it definitely targets that state.
  if (hoverInfo.subject.attrs.some((attr) => fcAttrs.includes(attr.name))) return true;

  // Otherwise check whether the hover rule's part/class is ever styled with that attribute in the stylesheet.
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

/**
 * Analyze a single `*.styles.ts` source module for forced-colors hover/active specificity traps.
 */
export function analyzeForcedColorsStylesheet(source, file = 'styles.styles.ts') {
  const { rules } = parseStylesheetFile(source, file);
  const lines = source.split('\n');
  const infos = rules.map((rule) => analyzeSelector(rule.selectorAst));

  const fcAnchorIndices = [];
  const fcAllRules = [];
  const fcAllInfos = [];
  const pointerRules = [];

  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index];
    const info = infos[index];
    if (rule.inForcedColors) {
      fcAllRules.push(rule);
      fcAllInfos.push(info);
      if (isHighlightOrAdjustForcedColorsRule(rule)) {
        fcAnchorIndices.push(index);
      }
      continue;
    }
    const pointerStates = new Set([...info.subject.pointerStates, ...info.host.pointerStates]);
    if (pointerStates.size === 0) continue;
    const bg = getBackgroundDecl(rule);
    if (!bg) continue;
    pointerRules.push({ rule, info, pointerStates });
  }

  if (fcAnchorIndices.length === 0 || pointerRules.length === 0) {
    return { findings: [], forcedColorsRules: fcAnchorIndices.length, pointerRules: pointerRules.length };
  }

  const attrToParts = collectStateScopedSubjects(rules, infos);
  const findings = [];
  const seen = new Set();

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

      const dedupeKey = `${file}:${hoverRule.line}:${hoverRule.selector}::${fcRule.line}:${fcRule.selector}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const reason =
        compareSpecificity(hoverRule.specificity, fcRule.specificity) > 0
          ? `higher specificity ${formatSpecificity(hoverRule.specificity)} > ${formatSpecificity(fcRule.specificity)}`
          : `later equal specificity ${formatSpecificity(hoverRule.specificity)}`;

      findings.push({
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
          `without restoring Highlight in @media (forced-colors: active) for :${uncoveredStates.join(', :')}`,
      });
    }
  }

  return { findings, forcedColorsRules: fcAnchorIndices.length, pointerRules: pointerRules.length };
}

/**
 * Scan all `*.styles.ts` files under `packageDir/src/{components,internal}`.
 */
export function analyzeForcedColorsContrast({
  packageDir = defaultPackageDir,
  baselinePath,
} = {}) {
  const absolutePackageDir = path.resolve(packageDir);
  const roots = [
    path.join(absolutePackageDir, 'src', 'components'),
    path.join(absolutePackageDir, 'src', 'internal'),
  ];
  const files = roots
    .flatMap((root) => (fs.existsSync(root) ? walk(root) : []))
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
    ? allFindings.filter((item) => !baseline.has(`${item.file}:${item.hoverSelector}=>${item.forcedColorsSelector}`))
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

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function runCli() {
  const packageDir = path.resolve(optionValue('--package-dir') ?? defaultPackageDir);
  const baselinePath = optionValue('--baseline') ? path.resolve(process.cwd(), optionValue('--baseline')) : undefined;
  const reportOnly = process.argv.includes('--report');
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
