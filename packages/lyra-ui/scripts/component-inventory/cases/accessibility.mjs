import assert from 'node:assert/strict';
import test from 'node:test';
import { compareAccessibilityProfiles, validateAccessibilityContract } from '../../component-inventory.mjs';
import {
  assertAccessibilityProfilesReferenced,
  accessibilityProfileCatalog,
  reviewedAccessibilityMetadata,
} from '../../generate-component-inventory.mjs';
import { documentAnchorTargetClassNames } from '../../../custom-elements-manifest.config.js';
import { readJson } from './manifest-fixtures.mjs';

test('document-anchor adopter discovery follows shared abstract bases transitively', () => {
  const adopters = documentAnchorTargetClassNames([
    'export abstract class SharedTarget extends DocumentAnchorTarget(Base) {}',
    'export class ConcreteTarget extends SharedTarget {}',
    'export class TextTarget extends TextViewerTarget(Base) {}',
    'const ComposedTargetBase = TextViewerTarget(Base); export class AliasedTarget extends ComposedTargetBase {}',
    'export class Unrelated extends Base {}',
  ]);
  assert.deepEqual([...adopters].sort(), [
    'AliasedTarget',
    'ComposedTargetBase',
    'ConcreteTarget',
    'SharedTarget',
    'TextTarget',
  ]);
});

test('accessibility profiles compare every structured behavior dimension', () => {
  const profiles = {
    source: {
      description: 'Synthetic source profile.',
      semantics: ['button'],
      naming: ['content-or-author-label'],
      keyboard: ['native-activation'],
      focus: ['native-focus'],
      states: ['disabled'],
      announcements: [],
      motion: [],
    },
    equivalent: {
      description: 'Synthetic equivalent profile.',
      semantics: ['button'],
      naming: ['content-or-author-label'],
      keyboard: ['native-activation'],
      focus: ['native-focus'],
      states: ['disabled'],
      announcements: [],
      motion: [],
    },
    additive: {
      description: 'Synthetic additive profile.',
      semantics: ['button'],
      naming: ['content-or-author-label'],
      keyboard: ['native-activation'],
      focus: ['focus-return', 'native-focus'],
      states: ['disabled'],
      announcements: [],
      motion: [],
    },
    missing: {
      description: 'Synthetic incomplete profile.',
      semantics: ['button'],
      naming: [],
      keyboard: ['native-activation'],
      focus: ['native-focus'],
      states: ['disabled'],
      announcements: [],
      motion: [],
    },
    inert: {
      description: 'Synthetic profile with no tag-owned behavior.',
      semantics: [],
      naming: [],
      keyboard: [],
      focus: [],
      states: [],
      announcements: [],
      motion: [],
    },
  };

  assert.deepEqual(
    compareAccessibilityProfiles(profiles, 'source', 'equivalent'),
    {
      status: 'equivalent',
      missing: [],
      additions: [],
    }
  );
  assert.deepEqual(
    compareAccessibilityProfiles(profiles, 'source', 'additive'),
    {
      status: 'target-additive',
      missing: [],
      additions: ['focus:focus-return'],
    }
  );
  assert.deepEqual(
    compareAccessibilityProfiles(profiles, 'source', 'missing'),
    {
      status: 'warning-required',
      missing: ['naming:content-or-author-label'],
      additions: [],
    }
  );
  assert.deepEqual(compareAccessibilityProfiles(profiles, 'inert', 'inert'), {
    status: 'not-applicable',
    missing: [],
    additions: [],
  });
  assert.throws(
    () => compareAccessibilityProfiles(profiles, 'source', 'absent'),
    /unknown target accessibility profile absent/
  );
});

test('spinner accessibility review records non-live indeterminate progress semantics', () => {
  const profiles = accessibilityProfileCatalog();

  assert.equal(
    profiles['busy-status'],
    undefined,
    'the superseded live-status spinner profile is not retained as dead review metadata'
  );

  assert.deepEqual(profiles['indeterminate-progress'], {
    description:
      'An indeterminate operation is exposed as progress without creating a live status announcement.',
    semantics: ['progressbar'],
    naming: [],
    keyboard: [],
    focus: [],
    states: ['busy'],
    announcements: [],
    motion: [],
  });
  assert.deepEqual(profiles['localized-indeterminate-progress'], {
    description:
      'A non-live indeterminate progressbar has a localized or authored name and suppresses ambient motion.',
    semantics: ['progressbar'],
    naming: ['content-or-author-label', 'control-labels-localized'],
    keyboard: [],
    focus: [],
    states: ['busy'],
    announcements: [],
    motion: ['respects-reduced-motion', 'suppresses-animation'],
  });

  for (const upstreamTag of ['sl-spinner', 'wa-spinner']) {
    const metadata = reviewedAccessibilityMetadata(upstreamTag, 'lr-spinner');
    assert.equal(metadata.upstreamProfile, 'indeterminate-progress');
    assert.equal(metadata.targetProfile, 'localized-indeterminate-progress');
    assert.deepEqual(metadata.comparison, {
      status: 'target-additive',
      missing: [],
      additions: [
        'motion:respects-reduced-motion',
        'motion:suppresses-animation',
        'naming:content-or-author-label',
        'naming:control-labels-localized',
      ],
    });
  }

  const metadata = reviewedAccessibilityMetadata('wa-spinner', 'lr-spinner');
  profiles['localized-indeterminate-progress'].semantics = ['status'];
  const findings = validateAccessibilityContract(profiles, [
    {
      upstreamTag: 'wa-spinner',
      classification: 'exact',
      parity: { accessibility: metadata },
    },
  ]);
  assert.ok(
    findings.some((finding) =>
      finding.includes('stored accessibility comparison is stale')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('automatic mapping has missing accessibility behavior')
    )
  );
});

test('accessibility profile assignments fail closed on unreferenced review profiles', () => {
  const profiles = {
    source: { description: 'Source profile.' },
    target: { description: 'Target profile.' },
  };
  const assignments = new Map([
    ['wa-example', { upstreamProfile: 'source', targetProfile: 'target' }],
  ]);

  assert.doesNotThrow(() =>
    assertAccessibilityProfilesReferenced(profiles, assignments)
  );
  assert.throws(
    () =>
      assertAccessibilityProfilesReferenced(
        {
          ...profiles,
          stale: { description: 'No assignment reaches this profile.' },
        },
        assignments
      ),
    /unreferenced accessibility profile stale/u
  );
});

test('callout accessibility review records optional grouping and post-mount announcements as additions', () => {
  const profiles = accessibilityProfileCatalog();

  assert.deepEqual(profiles.callout, {
    description:
      'A callout preserves the semantics and reading order of its authored content.',
    semantics: ['transparent-content'],
    naming: [],
    keyboard: [],
    focus: [],
    states: [],
    announcements: [],
    motion: [],
  });
  assert.deepEqual(profiles['reactive-callout'], {
    description:
      'Callout content remains readable, gains an optional authored group name, and announces only post-mount content changes.',
    semantics: ['group', 'transparent-content'],
    naming: ['content-or-author-label'],
    keyboard: [],
    focus: [],
    states: [],
    announcements: ['content-change', 'live-alert', 'live-status'],
    motion: [],
  });

  const metadata = reviewedAccessibilityMetadata('wa-callout', 'lr-callout');
  assert.equal(metadata.upstreamProfile, 'callout');
  assert.equal(metadata.targetProfile, 'reactive-callout');
  assert.deepEqual(metadata.comparison, {
    status: 'target-additive',
    missing: [],
    additions: [
      'announcements:content-change',
      'announcements:live-alert',
      'announcements:live-status',
      'naming:content-or-author-label',
      'semantics:group',
    ],
  });

  profiles['reactive-callout'].announcements = [];
  const findings = validateAccessibilityContract(profiles, [
    {
      upstreamTag: 'wa-callout',
      classification: 'exact',
      parity: { accessibility: metadata },
    },
  ]);
  assert.ok(
    findings.some((finding) =>
      finding.includes('stored accessibility comparison is stale')
    )
  );
});

test('checked-in accessibility profiles cover all 157 upstream mappings', () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  assert.equal(inventory.mappings.length, 157);
  assert.deepEqual(
    inventory.accessibilityProfiles,
    accessibilityProfileCatalog()
  );
  assert.deepEqual(
    validateAccessibilityContract(
      inventory.accessibilityProfiles,
      inventory.mappings
    ),
    []
  );
  assert.equal(
    inventory.mappings.filter(
      (mapping) => mapping.parity.accessibility.reviewStatus === 'complete'
    ).length,
    157
  );
});
