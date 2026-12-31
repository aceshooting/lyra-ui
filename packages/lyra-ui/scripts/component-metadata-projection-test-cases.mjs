import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readAuthoredDoc } from './lib/family-docs.mjs';
import {
  annotateComponentSource,
  applyComponentMetadataToManifest,
  applyMaturityToInventory,
  componentMetadataByTag,
  manifestComponentTags,
  UNRELEASED_VERSION,
  validateComponentMetadata,
  validateManifestMetadataProjection,
} from './component-metadata.mjs';
import cemConfig from '../custom-elements-manifest.config.js';
import { expandManifestDeprecations } from './manifest-compact.mjs';
import {
  buildComponentMetadataIndex,
  componentMetadataPresentation,
} from '../../../.storybook/component-metadata.js';
import {
  autoWidthRecord,
  currentMajor,
  deprecationFixture,
  fixture,
  packageDir,
  putDeprecation,
  validateEdited,
} from './component-metadata-test-fixtures.mjs';

test('checked-in metadata covers the current manifest and inventory', () => {
  const state = fixture();
  assert.deepEqual(validateComponentMetadata(state.metadata, state), []);
  assert.deepEqual(state.metadata.assignments['new-component-experimental'], []);
  for (const tag of ['lr-audio-player', 'lr-barcode-scanner', 'lr-org-chart', 'lr-transcript-minimap']) {
    assert.ok(state.metadata.assignments['published-experimental'].includes(tag), tag);
  }
  for (const tag of ['lr-action-bar', 'lr-barcode', 'lr-bottom-nav', 'lr-diagram-viewer', 'lr-editable', 'lr-flame-graph', 'lr-key-value-input', 'lr-masonry', 'lr-sheet', 'lr-transfer-list', 'lr-waterfall-chart']) {
    assert.ok(state.metadata.assignments['published-experimental'].includes(tag), tag);
  }
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-audio-waveform'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-gantt'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-data-view'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-pivot-table'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-kanban'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-markdown-editor'));
  for (const tag of ['lr-date-time-input', 'lr-description-list', 'lr-duration-input', 'lr-format-duration', 'lr-notification-list', 'lr-openapi-viewer', 'lr-recurrence-input', 'lr-section-nav', 'lr-tile-map']) {
    assert.ok(state.metadata.assignments['published-experimental'].includes(tag), tag);
  }
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-image-editor'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-transfer-manager'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-todo-list'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-time-strip'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-scheduler'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-period-picker'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-element-picker'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-histogram-core'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-video'));
  assert.ok(state.metadata.assignments['published-experimental'].includes('lr-video-playlist'));
  assert.equal(state.metadata.assignments['published-stable'].length, 290);
  assert.equal(state.metadata.assignments['published-experimental'].length, 57);
  assert.equal(state.metadata.assignments['compatibility-stable'].length, 1);
  assert.equal(state.metadata.assignments['introduced-stable'].length, 19);
  // Everything deprecated up to 38 was removed in 39.0.0; what is left was deprecated by it.
  assert.deepEqual(
    [...new Set(state.metadata.deprecations.map((record) => record.removalNotBefore))],
    ['41.0.0'],
  );
  assert.deepEqual(validateComponentMetadata(state.metadata, { ...state, pendingMajorRelease: true }), []);
  assert.equal(state.metadata.exportDeprecations.length, 56);
  assert.deepEqual(
    [...new Set(state.metadata.exportDeprecations.map((record) => record.removalNotBefore))],
    ['41.0.0'],
  );
});

test('validation rejects published components left in new-component-experimental', () => {
  const state = fixture();
  const fromReleases = structuredClone(state.metadata);
  fromReleases.assignments['published-experimental'] = fromReleases.assignments['published-experimental']
    .filter((tag) => tag !== 'lr-video');
  fromReleases.assignments['new-component-experimental'] = ['lr-video'];
  assert.ok(
    validateComponentMetadata(fromReleases, { ...state, metadata: fromReleases }).some((finding) =>
      finding.includes('lr-video: published component cannot remain in new-component-experimental')),
  );

  const fromTaggedCurrent = structuredClone(state.metadata);
  fromTaggedCurrent.assignments['published-experimental'] = fromTaggedCurrent.assignments['published-experimental']
    .filter((tag) => tag !== 'lr-bottom-nav');
  fromTaggedCurrent.assignments['new-component-experimental'] = ['lr-bottom-nav'];
  assert.ok(
    validateComponentMetadata(fromTaggedCurrent, { ...state, metadata: fromTaggedCurrent }).some((finding) =>
      finding.includes('lr-bottom-nav: published component cannot remain in new-component-experimental')),
  );
});

test('a subclass records an inherited alias against its full public surface', () => {
  const state = fixture();
  const declarations = state.manifest.modules.flatMap((module) => module.declarations ?? []);
  const base = declarations.find((entry) => entry.tagName === 'lr-chart');
  const child = declarations.find((entry) => entry.tagName === 'lr-line-chart');
  // Synthetic policy keeps the inheritance regression independent of any release's alias cohort.
  const record = {
    kind: 'property', name: 'fixtureLegacy', since: state.packageJson.version,
    removalNotBefore: `${currentMajor(state) + 2}.0.0`,
    replacement: { kind: 'property', name: 'fixtureCurrent', usage: '.fixtureCurrent' },
    rationale: 'Use the canonical fixture property.',
  };
  base.members ??= [];
  base.members.push(
    { kind: 'field', name: 'fixtureLegacy', type: { text: 'boolean' }, deprecated: 'Use fixtureCurrent.' },
    { kind: 'field', name: 'fixtureCurrent', type: { text: 'boolean' } },
  );
  for (const tag of ['lr-chart', 'lr-line-chart']) putDeprecation(state.metadata, { ...record, tag });
  assert.equal(
    (child.members ?? []).some((member) => member.name === 'fixtureLegacy'),
    false,
    'the compact subclass has no own copy of its inherited member',
  );
  assert.deepEqual(validateEdited(state, state.metadata), []);
  const projected = structuredClone(state.manifest);
  applyComponentMetadataToManifest(state.metadata, projected, { packageVersion: state.packageJson.version });
  assert.deepEqual(
    validateManifestMetadataProjection(state.metadata, projected, {
      packageVersion: state.packageJson.version,
    }),
    [],
  );

  const metadata = structuredClone(state.metadata);
  putDeprecation(metadata, { ...record, tag: 'lr-line-chart', name: 'missingFixture' });
  assert.throws(
    () => validateEdited(state, metadata),
    /lr-line-chart:property:missingFixture: deprecated public member does not exist/,
  );
});

test('new mirrors of experimental upstream media surfaces remain experimental everywhere authored', () => {
  const state = fixture();
  const maturity = componentMetadataByTag(state.metadata, {
    tags: ['lr-video', 'lr-video-playlist'],
    packageVersion: state.packageJson.version,
  });

  for (const tag of ['lr-video', 'lr-video-playlist']) {
    assert.equal(maturity.get(tag).status, 'experimental', `${tag} status`);
    assert.equal(
      maturity.get(tag).profile,
      'published-experimental',
      `${tag} profile`
    );
  }

  for (const relativePath of [
    'src/components/media/video/video.class.ts',
    'src/components/media/video-playlist/video-playlist.class.ts',
  ]) {
    assert.match(
      fs.readFileSync(path.join(packageDir, relativePath), 'utf8'),
      /@status experimental/
    );
  }
  for (const relativePath of [
    'src/components/media/video/video.stories.ts',
    'src/components/media/video-playlist/video-playlist.stories.ts',
  ]) {
    assert.match(
      fs.readFileSync(path.join(packageDir, relativePath), 'utf8'),
      /tags: \['autodocs', 'experimental'\]/
    );
  }

  const mediaDocs = readAuthoredDoc(packageDir, 'llms/media.md');
  assert.match(mediaDocs, /## `lr-video`\n\n/);
  assert.match(mediaDocs, /## `lr-video-playlist`\n\n/);
  const declarations = state.manifest.modules.flatMap((module) => module.declarations ?? []);
  for (const tag of ['lr-video', 'lr-video-playlist']) {
    assert.equal(
      declarations.find((entry) => entry.tagName === tag)?.status,
      'experimental',
      `${tag} manifest status`,
    );
    assert.match(
      fs.readFileSync(path.join(packageDir, `llms/components/${tag}.md`), 'utf8'),
      /- \*\*Status\*\* `experimental` since `/,
      `${tag} generated llms status`,
    );
  }
});

test('manifest tag discovery ignores non-elements and sorts exact public tags', () => {
  const manifest = {
    modules: [
      {
        declarations: [
          { customElement: true, tagName: 'lr-z' },
          { customElement: false, tagName: 'lr-hidden' },
          { customElement: true, tagName: 'lr-a' },
          { kind: 'class', name: 'Helper' },
        ],
      },
    ],
  };
  assert.deepEqual(manifestComponentTags(manifest), ['lr-a', 'lr-z']);
});

test('validation fails closed on missing assignments and experimental semver exemptions', () => {
  const state = fixture();
  const metadata = structuredClone(state.metadata);
  metadata.assignments['published-stable'].splice(
    metadata.assignments['published-stable'].indexOf('lr-graph'),
    1
  );
  metadata.policy.semverCoverage.experimental = 'best-effort';

  const findings = validateComponentMetadata(metadata, { ...state, metadata });
  assert.ok(
    findings.some((finding) =>
      finding.includes('lr-graph: no authored maturity assignment')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes(
        'experimental APIs must both retain full semver coverage'
      )
    )
  );
});

test('validation rejects a removal in the immediately following major and a missing replacement', () => {
  const state = deprecationFixture();
  const metadata = structuredClone(state.metadata);
  const icon = autoWidthRecord(metadata);
  icon.removalNotBefore = '9.0.0';
  icon.replacement.name = 'missingCanvas';

  const findings = validateComponentMetadata(metadata, { ...state, metadata });
  assert.ok(
    findings.some((finding) =>
      finding.includes('complete subsequent major release')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('replacement property missingCanvas does not exist')
    )
  );
});

test('validation rejects unsorted, pre-introduction, and future deprecation records', () => {
  const state = deprecationFixture();
  const metadata = structuredClone(state.metadata);
  metadata.deprecations.reverse();
  const icon = autoWidthRecord(metadata);
  icon.since = '3.0.0';
  const knownDate = metadata.deprecations.find(
    (entry) => entry.tag === 'lr-known-date' && entry.name === 'label'
  );
  // A version that will realistically never be the real current package version -- this test
  // broke the day the real version became exactly '9.0.0' (the literal it used to hardcode here),
  // since a deprecation dated to exactly the current release is valid, not "after" it.
  knownDate.since = '999.0.0';
  knownDate.removalNotBefore = '1001.0.0';

  const findings = validateComponentMetadata(metadata, { ...state, metadata });
  assert.ok(
    findings.includes('deprecations must be sorted by tag, kind, and name')
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes(
        "lr-icon:property:autoWidth: deprecation cannot predate the component's 4.0.0 introduction"
      )
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes(
        'lr-known-date:part:label: deprecation cannot start after the current package version'
      )
    )
  );
});

test('validation covers prose-only part deprecations', () => {
  const state = deprecationFixture();
  const metadata = structuredClone(state.metadata);
  metadata.deprecations = metadata.deprecations.filter(
    (entry) => entry.tag !== 'lr-sparkline'
  );

  const findings = validateComponentMetadata(metadata, { ...state, metadata });
  assert.ok(
    findings.includes(
      'lr-sparkline:part:base: manifest deprecation has no policy record'
    )
  );
});

test('applying metadata changes only maturity records and remains deterministic', () => {
  const state = deprecationFixture();
  const stripped = structuredClone(state.inventory);
  for (const component of stripped.components) {
    component.maturity = {
      status: 'unclassified',
      since: null,
      deprecated: null,
    };
  }
  stripped.pins.lyraVersion = '7.8.1';
  const applied = applyMaturityToInventory(state.metadata, stripped);
  const second = applyMaturityToInventory(state.metadata, applied);
  assert.deepEqual(second, applied);
  assert.equal(
    applied.components.find((entry) => entry.tag === 'lr-graph').maturity.since,
    '4.0.0'
  );
  assert.equal(
    applied.components.find((entry) => entry.tag === 'lr-page').maturity.since,
    '8.0.0'
  );
  assert.equal(
    applied.components.find((entry) => entry.tag === 'lr-icon').maturity
      .deprecations.length,
    1
  );
  assert.equal(applied.pins.lyraVersion, state.packageJson.version);
});

test('validation rejects a stale component-inventory Lyra version pin', () => {
  const state = fixture();
  const inventory = structuredClone(state.inventory);
  inventory.pins.lyraVersion = '7.8.1';
  assert.ok(
    validateComponentMetadata(state.metadata, { ...state, inventory }).includes(
      'inventory.pins.lyraVersion must match package.json'
    )
  );
});

test('CEM projection surfaces status, since, policy, and structured member deprecation metadata', () => {
  const state = deprecationFixture();
  const manifest = structuredClone(state.manifest);
  applyComponentMetadataToManifest(state.metadata, manifest, {
    packageVersion: state.packageJson.version,
  });

  const declarations = manifest.modules.flatMap(
    (module) => module.declarations ?? []
  );
  const graph = declarations.find((entry) => entry.tagName === 'lr-graph');
  assert.equal(graph.status, 'stable');
  assert.equal(graph.since, '4.0.0');
  assert.equal(graph.maturity.profile, 'published-stable');
  assert.match(graph.maturity.graduationCriteria, /Already stable/);

  const icon = declarations.find((entry) => entry.tagName === 'lr-icon');
  const autoWidth = icon.members.find(
    (entry) => entry.kind === 'field' && entry.name === 'autoWidth'
  );
  const autoWidthAttribute = icon.attributes.find(
    (entry) => entry.name === 'auto-width'
  );
  assert.equal(icon.deprecations.length, 1);
  assert.equal(autoWidth.deprecation.since, '8.0.0');
  assert.deepEqual(autoWidth.deprecation.replacement, {
    kind: 'property',
    name: 'canvas',
    usage: 'canvas="auto"',
  });
  assert.equal(autoWidth.deprecation.removalNotBefore, '10.0.0');
  assert.deepEqual(autoWidthAttribute.deprecation, autoWidth.deprecation);

  const knownDate = declarations.find(
    (entry) => entry.tagName === 'lr-known-date'
  );
  const knownDateLabelPart = knownDate.cssParts.find(
    (entry) => entry.name === 'label'
  );
  assert.deepEqual(knownDateLabelPart.deprecation.replacement, {
    kind: 'part',
    name: 'form-control-label',
    usage: '::part(form-control-label)',
  });
  assert.equal(knownDateLabelPart.deprecation.removalNotBefore, '10.0.0');
  assert.deepEqual(
    validateManifestMetadataProjection(state.metadata, manifest, {
      packageVersion: state.packageJson.version,
    }),
    []
  );
});

test('authored component parts carry no retired deprecation markers', () => {
  // Committed custom-elements.json is byte-freshness-gated against a live analyzer run by manifest:check.
  const compact = JSON.parse(fs.readFileSync(path.join(packageDir, 'custom-elements.json'), 'utf8'));
  const manifest = expandManifestDeprecations(compact);
  for (const declaration of manifest.modules.flatMap(module => module.declarations ?? [])) {
    if (!declaration.tagName) continue;
    for (const part of declaration.cssParts ?? []) {
      assert.doesNotMatch(part.description ?? '', /^Deprecated\b/i, `${declaration.tagName}::part(${part.name})`);
      assert.equal(part.deprecation, undefined);
    }
  }
});

test('Storybook presentation exposes central maturity and structured deprecations', () => {
  const state = deprecationFixture();
  const manifest = structuredClone(state.manifest);
  applyComponentMetadataToManifest(state.metadata, manifest, {
    packageVersion: state.packageJson.version,
  });
  const index = buildComponentMetadataIndex(manifest);
  const presentation = componentMetadataPresentation(
    index.get('lr-date-input')
  );

  assert.equal(presentation.status, 'stable');
  assert.equal(presentation.since, '4.0.0');
  assert.match(
    presentation.rationale,
    /appears in a published Lyra release manifest/
  );
  assert.match(
    presentation.graduationCriteria,
    /Already stable/
  );
  assert.deepEqual(
    presentation.deprecations.map((entry) => entry.subject),
    []
  );

  const knownDatePresentation = componentMetadataPresentation(
    index.get('lr-known-date')
  );
  assert.deepEqual(
    knownDatePresentation.deprecations.map((entry) => ({
      subject: entry.subject,
      since: entry.since,
      replacement: entry.replacement,
      removalNotBefore: entry.removalNotBefore,
    })),
    [
      {
        subject: 'part label',
        since: '8.0.0',
        replacement: '::part(form-control-label)',
        removalNotBefore: '10.0.0',
      },
    ]
  );
  assert.equal(componentMetadataPresentation({ status: 'stable' }), null);
});

test('CEM projection reports drift and marks a new assigned tag unreleased once current is tagged', () => {
  const state = fixture();
  const metadata = structuredClone(state.metadata);
  // Insert in sorted position, not merely appended: the fixture's own validation requires each
  // assignment list to stay sorted, so an append that happens to land last only passes while the
  // real list's final entry sorts before this one.
  metadata.assignments['new-component-experimental'] = [
    ...metadata.assignments['new-component-experimental'],
    'lr-new-component',
  ].sort((left, right) => String(left).localeCompare(String(right)));
  const resolved = componentMetadataByTag(metadata, {
    tags: ['lr-new-component'],
    packageVersion: state.packageJson.version,
  });
  assert.equal(resolved.get('lr-new-component').status, 'experimental');
  // The checked-in fixture's history.taggedCurrent is the persisted immutable snapshot of what
  // actually shipped at the current package version's release tag. A brand-new tag that isn't
  // part of that snapshot hasn't shipped yet -- it's unreleased until the next version bump, not
  // retroactively "since" a version that already went out without it. That only holds once
  // taggedCurrent is actually populated, though: CI runs this exact suite on the release commit,
  // between bumping package.json and creating the release tag, a window where
  // generate-component-metadata.mjs --write deliberately nulls taggedCurrent out (the just-bumped
  // version genuinely isn't tagged yet -- see reconcileCurrentReleaseHistory's rolloverCurrent
  // branch). In that transient state a brand-new tag is correctly stamped "since: packageVersion"
  // instead (it's shipping in the release being prepared) -- mirror the same taggedCurrent check
  // componentMetadataByTag itself branches on rather than hardcoding the steady-state-only answer.
  assert.equal(
    resolved.get('lr-new-component').since,
    metadata.history?.taggedCurrent
      ? UNRELEASED_VERSION
      : state.packageJson.version
  );

  const manifest = structuredClone(state.manifest);
  applyComponentMetadataToManifest(state.metadata, manifest, {
    packageVersion: state.packageJson.version,
  });
  const graph = manifest.modules
    .flatMap((module) => module.declarations ?? [])
    .find((entry) => entry.tagName === 'lr-graph');
  graph.since = '8.0.0';
  assert.deepEqual(
    validateManifestMetadataProjection(state.metadata, manifest, {
      packageVersion: state.packageJson.version,
    }),
    ['lr-graph: manifest maturity/deprecation projection drifted']
  );
});

test('the final analyzer plugin projects central metadata into generated CEM', () => {
  const plugin = cemConfig.plugins.find(
    (entry) => entry.name === 'lr-component-maturity-metadata'
  );
  assert.ok(plugin);
  const manifest = {
    modules: [
      {
        declarations: [
          {
            kind: 'class',
            name: 'LyraCard',
            customElement: true,
            tagName: 'lr-card',
          },
        ],
      },
    ],
  };
  plugin.packageLinkPhase({ customElementsManifest: manifest });
  assert.equal(manifest.modules[0].declarations[0].status, 'stable');
  assert.equal(manifest.modules[0].declarations[0].since, '4.0.0');
});

test('message-parts exposes native aria-label without a retired property mapping', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, 'custom-elements.json'), 'utf8'));
  const declaration = manifest.modules.flatMap((module) => module.declarations ?? [])
    .find((entry) => entry.tagName === 'lr-message-parts');
  assert.ok(declaration);
  const attribute = declaration.attributes?.find((entry) => entry.name === 'aria-label');
  assert.ok(attribute);
  assert.equal(attribute.type.text, 'string | null');
  assert.equal(Boolean(attribute.deprecated), false);
  assert.equal(attribute.fieldName, undefined);
  assert.equal(declaration.members?.some((entry) => entry.name === 'accessibleLabel'), false);
});

test('the registration analyzer records module-evaluation definitions but ignores lazy helper calls', () => {
  const plugin = cemConfig.plugins.find(
    (entry) => entry.name === 'lr-define-element-registration'
  );
  assert.ok(plugin);
  const SyntaxKind = {
    CallExpression: 1,
    SourceFile: 2,
    FunctionDeclaration: 3,
  };
  const sourceFile = { kind: SyntaxKind.SourceFile, parent: null };
  const expressionStatement = { kind: 99, parent: sourceFile };
  const helperFunction = {
    kind: SyntaxKind.FunctionDeclaration,
    parent: sourceFile,
  };
  const lazyExpressionStatement = { kind: 99, parent: helperFunction };
  const call = (parent) => ({
    kind: SyntaxKind.CallExpression,
    parent,
    expression: { getText: () => 'defineElement' },
    arguments: [{ text: 'fixture' }, { getText: () => 'LyraFixture' }],
  });

  const moduleDoc = { exports: [] };
  plugin.analyzePhase({
    ts: { SyntaxKind },
    node: call(lazyExpressionStatement),
    moduleDoc,
  });
  assert.deepEqual(
    moduleDoc.exports,
    [],
    'a function-scoped helper call is not an import-time definition'
  );

  plugin.analyzePhase({
    ts: { SyntaxKind },
    node: call(expressionStatement),
    moduleDoc,
  });
  assert.deepEqual(moduleDoc.exports, [
    {
      kind: 'custom-element-definition',
      name: 'lr-fixture',
      declaration: { name: 'LyraFixture' },
    },
  ]);
});

test('generated CSS custom-property names are concrete valid identifiers', () => {
  const state = fixture();
  const graph = state.manifest.modules
    .flatMap((module) => module.declarations ?? [])
    .find((entry) => entry.tagName === 'lr-graph');
  const names = graph.cssProperties.map((entry) => entry.name);

  assert.equal(
    names.some((name) => name.includes('..')),
    false
  );
  for (let index = 1; index <= 8; index += 1) {
    assert.ok(
      names.includes(`--lr-graph-cat-${index}`),
      `missing concrete graph palette slot ${index}`
    );
  }
});

test('source annotations replace stale tags on the exact component JSDoc idempotently', () => {
  const source = `/** Helper documentation. */
export class Helper {}

/**
 * Component documentation.
 * @customElement lr-example
 * @status experimental
 * @since 3.8
 */
export class LyraExample {}
`;
  const expected = `/** Helper documentation. */
export class Helper {}

/**
 * Component documentation.
 * @customElement lr-example
 * @status stable
 * @since 4.0.0
 */
export class LyraExample {}
`;
  const annotated = annotateComponentSource(source, {
    tag: 'lr-example',
    status: 'stable',
    since: '4.0.0',
  });
  assert.equal(annotated, expected);
  assert.equal(
    annotateComponentSource(annotated, {
      tag: 'lr-example',
      status: 'stable',
      since: '4.0.0',
    }),
    expected
  );
});

test('source annotation fails closed when the component JSDoc is detached', () => {
  assert.throws(
    () =>
      annotateComponentSource(
        `/**
 * @customElement lr-example
 */
const detached = true;
export class LyraExample {}
`,
        {
          tag: 'lr-example',
          status: 'stable',
          since: '4.0.0',
        }
      ),
    /directly above/
  );
});
