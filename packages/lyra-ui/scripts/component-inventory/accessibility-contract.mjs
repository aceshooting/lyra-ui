import { sameJson } from './schema.mjs';

export const ACCESSIBILITY_PROFILE_SECTIONS = [
  'semantics',
  'naming',
  'keyboard',
  'focus',
  'states',
  'announcements',
  'motion',
];

const ACCESSIBILITY_BEHAVIOR_VOCABULARY = Object.freeze({
  semantics: Object.freeze([
    'alert',
    'article',
    'button',
    'checkbox',
    'combobox',
    'composition-primitive',
    'dialog',
    'document',
    'grid',
    'group',
    'iframe',
    'img',
    'link',
    'list',
    'listbox',
    'listitem',
    'menu',
    'menuitem',
    'navigation',
    'option',
    'presentation',
    'progressbar',
    'radio',
    'radiogroup',
    'region',
    'separator',
    'slider',
    'spinbutton',
    'status',
    'switch',
    'tab',
    'table',
    'tablist',
    'tabpanel',
    'text-content',
    'textbox',
    'tooltip',
    'transparent-content',
    'tree',
    'treeitem',
    'video',
  ]),
  naming: Object.freeze([
    'alternative-text',
    'author-label-required',
    'content-derived',
    'content-or-author-label',
    'control-labels-localized',
    'current-page',
    'frame-title',
    'heading-level',
    'value-text',
    'visible-or-author-label',
  ]),
  keyboard: Object.freeze([
    'arrow-navigation',
    'data-point-navigation',
    'escape-dismiss',
    'home-end-navigation',
    'media-controls',
    'native-activation',
    'native-editing',
    'page-navigation',
    'range-adjustment',
    'spatial-adjustment',
    'tab-cycle',
    'typeahead',
  ]),
  focus: Object.freeze([
    'focus-follows-selection',
    'focus-preserved',
    'focus-return',
    'focus-trap',
    'focus-visible-on-reveal',
    'frame-focus-gated',
    'initial-focus',
    'native-focus',
    'roving-focus',
  ]),
  states: Object.freeze([
    'busy',
    'checked',
    'current',
    'disabled',
    'expanded',
    'invalid',
    'modal',
    'multiselectable',
    'orientation',
    'paused',
    'pressed',
    'readonly',
    'required',
    'selected',
    'sort',
    'value-range',
  ]),
  announcements: Object.freeze([
    'autoplay-content-change',
    'character-count',
    'content-change',
    'copy-result',
    'live-alert',
    'live-status',
    'page-change',
    'playback-state',
    'progress-value',
    'selection-change',
    'validation-message',
  ]),
  motion: Object.freeze([
    'respects-reduced-motion',
    'stops-autoplay',
    'suppresses-animation',
    'user-pause-control',
  ]),
});

const ACCESSIBILITY_EVIDENCE = Object.freeze({
  upstream: 'pinned-public-contract',
  target: 'lyra-authored-contract-and-automated-tests',
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function accessibilityBehaviorSet(profile) {
  return new Set(
    ACCESSIBILITY_PROFILE_SECTIONS.flatMap((section) =>
      (profile?.[section] ?? []).map((behavior) => `${section}:${behavior}`),
    ),
  );
}

export function compareAccessibilityProfiles(profiles, upstreamProfile, targetProfile) {
  const upstream = profiles?.[upstreamProfile];
  const target = profiles?.[targetProfile];
  if (!upstream) throw new Error(`unknown upstream accessibility profile ${String(upstreamProfile)}`);
  if (!target) throw new Error(`unknown target accessibility profile ${String(targetProfile)}`);
  const upstreamBehaviors = accessibilityBehaviorSet(upstream);
  const targetBehaviors = accessibilityBehaviorSet(target);
  const missing = [...upstreamBehaviors].filter((behavior) => !targetBehaviors.has(behavior)).sort();
  const additions = [...targetBehaviors].filter((behavior) => !upstreamBehaviors.has(behavior)).sort();
  const status =
    upstreamBehaviors.size === 0 && targetBehaviors.size === 0
      ? 'not-applicable'
      : missing.length > 0
        ? 'warning-required'
        : additions.length > 0
          ? 'target-additive'
          : 'equivalent';
  return { status, missing, additions };
}

export function validateAccessibilityProfiles(profiles, findings) {
  if (!isPlainObject(profiles) || Object.keys(profiles).length === 0) {
    findings.push('accessibilityProfiles must be a non-empty object');
    return;
  }
  for (const [profileName, profile] of Object.entries(profiles)) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(profileName)) {
      findings.push(`accessibility profile ${profileName}: invalid profile name`);
    }
    if (!isPlainObject(profile)) {
      findings.push(`accessibility profile ${profileName}: profile must be an object`);
      continue;
    }
    const allowedKeys = new Set(['description', ...ACCESSIBILITY_PROFILE_SECTIONS]);
    const unknownKeys = Object.keys(profile).filter((key) => !allowedKeys.has(key));
    if (unknownKeys.length > 0) {
      findings.push(`accessibility profile ${profileName}: unknown key(s) ${unknownKeys.join(', ')}`);
    }
    if (typeof profile.description !== 'string' || !profile.description.trim()) {
      findings.push(`accessibility profile ${profileName}: description must be non-empty`);
    }
    for (const section of ACCESSIBILITY_PROFILE_SECTIONS) {
      const behaviors = profile[section];
      if (!Array.isArray(behaviors)) {
        findings.push(`accessibility profile ${profileName}: ${section} must be an array`);
        continue;
      }
      if (new Set(behaviors).size !== behaviors.length) {
        findings.push(`accessibility profile ${profileName}: duplicate ${section} behavior`);
      }
      if (JSON.stringify(behaviors) !== JSON.stringify([...behaviors].sort())) {
        findings.push(`accessibility profile ${profileName}: ${section} behaviors must be sorted`);
      }
      const allowed = new Set(ACCESSIBILITY_BEHAVIOR_VOCABULARY[section]);
      for (const behavior of behaviors) {
        if (!allowed.has(behavior)) {
          findings.push(`accessibility profile ${profileName}: unknown ${section} behavior ${String(behavior)}`);
        }
      }
    }
  }
}

export function validateAccessibilityParity(mapping, profiles, findings) {
  const accessibility = mapping.parity?.accessibility;
  if (!isPlainObject(accessibility)) {
    findings.push(`${mapping.upstreamTag}: missing accessibility parity review`);
    return;
  }
  const allowedKeys = new Set([
    'reviewStatus',
    'upstreamProfile',
    'targetProfile',
    'evidence',
    'comparison',
    'rationale',
  ]);
  const unknownKeys = Object.keys(accessibility).filter((key) => !allowedKeys.has(key));
  if (unknownKeys.length > 0) {
    findings.push(`${mapping.upstreamTag}: accessibility parity has unknown key(s) ${unknownKeys.join(', ')}`);
  }
  if (accessibility.reviewStatus !== 'complete') {
    findings.push(`${mapping.upstreamTag}: accessibility parity review is incomplete`);
  }
  if (!isPlainObject(accessibility.evidence) ||
      accessibility.evidence.upstream !== ACCESSIBILITY_EVIDENCE.upstream ||
      accessibility.evidence.target !== ACCESSIBILITY_EVIDENCE.target ||
      Object.keys(accessibility.evidence ?? {}).some((key) => key !== 'upstream' && key !== 'target')) {
    findings.push(`${mapping.upstreamTag}: accessibility parity evidence is invalid`);
  }
  if (typeof accessibility.rationale !== 'string' || !accessibility.rationale.trim()) {
    findings.push(`${mapping.upstreamTag}: accessibility parity rationale must be non-empty`);
  }
  let expected;
  try {
    expected = compareAccessibilityProfiles(
      profiles,
      accessibility.upstreamProfile,
      accessibility.targetProfile,
    );
  } catch (error) {
    findings.push(`${mapping.upstreamTag}: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  if (!isPlainObject(accessibility.comparison) || !sameJson(accessibility.comparison, expected)) {
    findings.push(`${mapping.upstreamTag}: stored accessibility comparison is stale`);
  }
  const hasScopedConditionalReview =
    mapping.parity?.lightDom === 'warning-required' &&
    Array.isArray(mapping.parity?.behaviorReviewFlags) &&
    mapping.parity.behaviorReviewFlags.length > 0;
  if (
    (mapping.classification === 'exact' || mapping.classification === 'rewritten') &&
    expected.status === 'warning-required' &&
    !hasScopedConditionalReview
  ) {
    findings.push(`${mapping.upstreamTag}: automatic mapping has missing accessibility behavior`);
  }
}

export function validateAccessibilityContract(profiles, mappings) {
  const findings = [];
  validateAccessibilityProfiles(profiles, findings);
  if (!Array.isArray(mappings)) {
    findings.push('accessibility mappings must be an array');
  } else {
    for (const mapping of mappings) validateAccessibilityParity(mapping, profiles, findings);
  }
  return findings.sort();
}
