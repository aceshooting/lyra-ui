import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { readAuthoredDoc } from '../packages/lyra-ui/scripts/lib/family-docs.mjs';
import { updateDocumentationCounts, updateReadmeStatusLine } from './update-readme-status.mjs';
import { repoRoot } from './release-integrity-fixtures.mjs';

test('root scripts keep canonical docs and policy entrypoints only', () => {
  const rootPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'package.json'), 'utf8')
  );

  assert.equal(rootPackage.scripts.dev, 'storybook dev -p 6006');
  assert.equal(rootPackage.scripts.docs, rootPackage.scripts.dev);
  assert.equal(rootPackage.scripts.storybook, undefined);
  assert.equal(rootPackage.scripts['build-storybook'], undefined);
  assert.equal(rootPackage.scripts['provenance:check'], undefined);
});

test('updates exactly one narrowly anchored README Status line and fails closed on drift', () => {
  const line =
    '`@aceshooting/lyra-ui` source is versioned at `8.0.0`; `@aceshooting/lyra-flags` source at `2.0.0` — releases.';
  assert.equal(
    updateReadmeStatusLine(line, {
      lyraUiVersion: '8.1.0',
      lyraFlagsVersion: '2.0.1',
    }),
    '`@aceshooting/lyra-ui` source is versioned at `8.1.0`; `@aceshooting/lyra-flags` source at `2.0.1` — releases.'
  );
  assert.throws(
    () =>
      updateReadmeStatusLine('No release status here.', {
        lyraUiVersion: '8.1.0',
        lyraFlagsVersion: '2.0.1',
      }),
    /expected exactly one source-version line, found 0/
  );
  assert.throws(
    () =>
      updateReadmeStatusLine(`${line}\n${line}`, {
        lyraUiVersion: '8.1.0',
        lyraFlagsVersion: '2.0.1',
      }),
    /expected exactly one source-version line, found 2/
  );
  assert.throws(
    () =>
      updateReadmeStatusLine(line, {
        lyraUiVersion: 'not-semver',
        lyraFlagsVersion: '2.0.1',
      }),
    /invalid version/
  );
  assert.throws(
    () =>
      updateReadmeStatusLine(
        '`@aceshooting/lyra-ui` is published at `8.0.0`; `@aceshooting/lyra-flags` at `2.0.0`.',
        { lyraUiVersion: '8.1.0', lyraFlagsVersion: '2.0.1' }
      ),
    /expected exactly one source-version line, found 0/
  );
  assert.throws(
    () =>
      updateReadmeStatusLine(line, {
        lyraUiVersion: '8.1.0+rebuild.1',
        lyraFlagsVersion: '2.0.1',
      }),
    /invalid version/
  );
  assert.throws(
    () =>
      updateReadmeStatusLine(line, {
        lyraUiVersion: '8.1.0-beta.1',
        lyraFlagsVersion: '2.0.1',
      }),
    /invalid version/
  );
});

test('updates exactly one anchored count in each authored documentation surface', () => {
  const docsIndex = '# Docs\nLibrary — 296 custom elements across 11 component families.\n';
  const introduction = '<div><strong>296</strong><span>custom elements</span></div>\n';
  const updated = updateDocumentationCounts(docsIndex, introduction, {
    tagCount: 304,
    familyCount: 11,
  });
  assert.equal(
    updated.docsIndex,
    '# Docs\nLibrary — 304 custom elements across 11 component families.\n',
  );
  assert.equal(
    updated.introduction,
    '<div><strong>304</strong><span>custom elements</span></div>\n',
  );
  assert.deepEqual(
    updateDocumentationCounts(updated.docsIndex, updated.introduction, {
      tagCount: 304,
      familyCount: 11,
    }),
    updated,
    'running the count updater again must be idempotent',
  );
});

test('documentation count updates reject missing or duplicate anchors and invalid counts', () => {
  const docsIndex = '296 custom elements across 11 component families';
  const introduction = '<strong>296</strong><span>custom elements</span>';
  const counts = { tagCount: 304, familyCount: 11 };
  assert.throws(
    () => updateDocumentationCounts('No count here.', introduction, counts),
    /docs\/index\.md catalog count, found 0/u,
  );
  assert.throws(
    () => updateDocumentationCounts(`${docsIndex}\n${docsIndex}`, introduction, counts),
    /docs\/index\.md catalog count, found 2/u,
  );
  assert.throws(
    () => updateDocumentationCounts(docsIndex, 'No count here.', counts),
    /Introduction\.mdx count, found 0/u,
  );
  assert.throws(
    () => updateDocumentationCounts(docsIndex, `${introduction}\n${introduction}`, counts),
    /Introduction\.mdx count, found 2/u,
  );
  assert.throws(
    () => updateDocumentationCounts(docsIndex, introduction, { ...counts, tagCount: 0 }),
    /custom-element count must be a positive safe integer/u,
  );
});

test('package-manager documentation has one explicit write/check synchronization authority', () => {
  const synchronizer = readFileSync(
    path.join(repoRoot, 'scripts/sync-package-manager-docs.mjs'),
    'utf8'
  );
  for (const governedPath of [
    'AGENTS.md',
    'CONTRIBUTING.md',
    'docs/agents/ci-and-gates.md',
  ]) {
    assert.ok(
      synchronizer.includes(governedPath),
      `${governedPath} must remain governed by the package-manager documentation synchronizer`
    );
  }
  assert.match(synchronizer, /--write/u);
  assert.match(synchronizer, /--check/u);
});

test('contributor docs derive the local platform modes from the runner and CI matrix', () => {
  const ciScript = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  const guide = readFileSync(
    path.join(repoRoot, 'docs/agents/ci-and-gates.md'),
    'utf8'
  );
  const localAggregate = guide
    .split('## Local aggregate: `scripts/ci.sh`')[1]
    ?.split('\n## ')[0];
  assert.ok(
    localAggregate,
    'the contributor guide must document scripts/ci.sh'
  );
  const normalizedAggregate = localAggregate.replace(/\s+/gu, ' ');

  const browserLoop = ciScript.match(
    /if \[\[ "\$RUN_PLATFORM" == "1" \]\]; then\s+for browser in ([^;]+); do/u
  );
  assert.ok(
    browserLoop,
    'scripts/ci.sh must expose a parseable --platform browser loop'
  );
  const platformBrowsers = browserLoop[1].trim().split(/\s+/u);
  const displayName = (browser) => browser[0].toUpperCase() + browser.slice(1);
  const formattedBrowserList = platformBrowsers
    .map(displayName)
    .map((browser, index, all) =>
      index === all.length - 1 && all.length > 1 ? `and ${browser}` : browser
    )
    .join(platformBrowsers.length > 2 ? ', ' : ' ');
  assert.ok(
    normalizedAggregate.includes(
      `The ${platformBrowsers.length}-browser Node 22 sweep is ${formattedBrowserList}.`
    ),
    'the guide must list every browser in scripts/ci.sh --platform'
  );

  const platformStart = workflow.indexOf('\n  platform-contracts:');
  const stepsStart = workflow.indexOf('\n    steps:', platformStart);
  assert.ok(
    platformStart >= 0 && stepsStart > platformStart,
    'CI must define platform-contracts'
  );
  const platformHeader = workflow.slice(platformStart, stepsStart);
  const legs = [
    ...platformHeader.matchAll(
      /          - browser: (\S+)\n            node-version: (\d+)\n            shard_index: (\d+)\n            shard_total: (\d+)/gu
    ),
  ].map((match) => ({
    browser: displayName(match[1]),
    node: Number(match[2]),
    shard: Number(match[3]),
    total: Number(match[4]),
  }));
  assert.ok(
    legs.length > 0,
    'the CI platform matrix must have parseable include rows'
  );

  const nodeSummaries = [...new Set(legs.map(({ node }) => node))]
    .sort((a, b) => a - b)
    .map((node) => {
      const nodeLegs = legs.filter((leg) => leg.node === node);
      const browserTotals = [
        ...new Map(nodeLegs.map(({ browser, total }) => [browser, total])),
      ];
      const list = browserTotals
        .map(
          ([browser, total]) =>
            `${browser} (${total} ${total === 1 ? 'shard' : 'shards'})`
        )
        .map((entry, index, all) =>
          index === all.length - 1 && all.length > 1 ? `and ${entry}` : entry
        )
        .join(browserTotals.length > 2 ? ', ' : ' ');
      return `Node ${node} runs ${list}`;
    });
  assert.ok(
    normalizedAggregate.includes(
      `Its ${legs.length} legs are source-derived: ${nodeSummaries.join('; ')}.`
    ),
    'the guide must enumerate every CI platform leg from the workflow matrix'
  );
});

test('the README names every inventoried tag and shared docs keep the virtualizeAt rename', () => {
  const readme = readFileSync(
    path.join(repoRoot, 'packages/lyra-ui/README.md'),
    'utf8'
  );
  const shared = readFileSync(
    path.join(repoRoot, 'packages/lyra-ui/llms/shared.md'),
    'utf8'
  );
  const inventory = JSON.parse(
    readFileSync(
      path.join(repoRoot, 'packages/lyra-ui/scripts/fixtures/component-inventory.json'),
      'utf8'
    )
  );
  const missing = inventory.components
    .map(({ tag }) => tag)
    .filter((tag) => !readme.includes(`<${tag}>`));
  assert.deepEqual(missing, [], 'README catalog must name every inventoried tag');
  assert.doesNotMatch(readme, /virtualizeThreshold|^\| `<lr-playback>`/mu);
  assert.match(shared, /`virtualizeThreshold` → `virtualizeAt`/u);
});

test('the authored provider-neutral AI import example compiles against the shipped source entry', () => {
  const shared = readFileSync(
    path.join(repoRoot, 'packages/lyra-ui/llms/shared.md'),
    'utf8'
  );
  const section = shared
    .split('## Provider-neutral AI types: `@aceshooting/lyra-ui/ai`')[1]
    ?.split('\n## ')[0];
  assert.ok(section, 'shared.md must contain the provider-neutral AI section');
  assert.match(section, /monotonic `generation`/u);
  assert.match(section, /strictly increasing `sequence`/u);
  assert.match(section, /DEFAULT_AGENT_STREAM_LIMITS/u);
  assert.match(section, /success\/error\s+union/u);
  assert.doesNotMatch(
    section,
    /src\/ai\/types\.contract\.ts|adaptAiSdkStream|adaptAgUiEvents/u
  );
  const snippet = section.match(/```ts\n([\s\S]*?)\n```/u)?.[1];
  assert.ok(snippet, 'the AI section must contain a TypeScript import example');

  const tempDir = mkdtempSync(path.join(tmpdir(), 'lyra-ai-doc-example-'));
  try {
    const sourcePath = path.join(tempDir, 'example.ts');
    const configPath = path.join(tempDir, 'tsconfig.json');
    writeFileSync(sourcePath, `${snippet}\n`, 'utf8');
    // This consumer intentionally lives outside src, so the package's rootDir/outDir
    // backmapping cannot apply. Resolve its private default-condition imports to the same
    // source counterparts without requiring dist or substituting declaration stubs.
    const packageDir = path.join(repoRoot, 'packages/lyra-ui');
    const packageImports = JSON.parse(readFileSync(path.join(packageDir, 'package.json'), 'utf8')).imports;
    const sourceImportPaths = Object.fromEntries(Object.entries(packageImports).map(([name, conditions]) => {
      assert.match(conditions.default, /^\.\/dist\/.+\.js$/u, `${name} must name a compiled source module`);
      const sourceTarget = conditions.default.replace(/^\.\/dist\//u, 'src/').replace(/\.js$/u, '.ts');
      return [name, [path.relative(tempDir, path.join(packageDir, sourceTarget))]];
    }));
    writeFileSync(
      configPath,
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'bundler',
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            noUnusedLocals: false,
            noUnusedParameters: false,
            verbatimModuleSyntax: true,
            experimentalDecorators: true,
            useDefineForClassFields: false,
            paths: {
              ...sourceImportPaths,
              '@aceshooting/lyra-ui/ai': [
                path.relative(
                  tempDir,
                  path.join(repoRoot, 'packages/lyra-ui/src/ai/index.ts')
                ),
              ],
            },
          },
          files: [sourcePath],
        },
        null,
        2
      )
    );

    const tsc = path.join(repoRoot, 'packages/lyra-ui/node_modules/.bin/tsc');
    const result = spawnSync(
      tsc,
      ['--project', configPath, '--pretty', 'false'],
      {
        cwd: repoRoot,
        encoding: 'utf8',
      }
    );
    assert.equal(
      result.status,
      0,
      `shared.md AI example must compile against src/ai/index.ts:\n${result.stdout}${result.stderr}`
    );
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('policy-summary registration and authored docs match its actual composition', () => {
  const registration = readFileSync(
    path.join(
      repoRoot,
      'packages/lyra-ui/src/components/lr-policy-summary.ts'
    ),
    'utf8'
  );
  const readme = readFileSync(
    path.join(repoRoot, 'packages/lyra-ui/README.md'),
    'utf8'
  );
  const authored = readAuthoredDoc(path.join(repoRoot, 'packages/lyra-ui'), 'llms/agent-tools.md');

  assert.doesNotMatch(registration, /overlays\/callout/u);
  const catalogRow =
    readme.split('\n').find((line) => line.includes('<lr-policy-summary>')) ??
    '';
  assert.doesNotMatch(catalogRow, /lr-callout/u);
  const section =
    authored.split('## `lr-policy-summary`')[1]?.split('\n## ')[0] ?? '';
  assert.doesNotMatch(section, /tones? the badge and callout/iu);
});

test('interactive graph-legend story exposes visible feedback without a duplicate live region', () => {
  const story = readFileSync(
    path.join(
      repoRoot,
      'packages/lyra-ui/src/components/retrieval/graph-legend/graph-legend.stories.ts'
    ),
    'utf8'
  );

  assert.doesNotMatch(story, /@lr-visibility-change=\$\{[^}]*console\.log/su);
  assert.match(story, /<p data-visibility-feedback>/u);
  assert.doesNotMatch(story, /data-visibility-feedback[^>]*aria-live/u);
});
