import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { COVERAGE_SHARD_TOTAL } from '../packages/lyra-ui/scripts/coverage-shard-runner.mjs';
import {
  exactShellCommandCount,
  exactTopLevelShellCommandIndex,
  repoRoot,
} from './release-integrity-fixtures.mjs';

function exactTopLevelShellCommandCount(source, command) {
  return source.split('\n').filter((line) => line === command).length;
}

function localCiPrimaryBlock(source) {
  const primaryStart = source.indexOf('\nrequire_primary_toolchain\n');
  const platformStart = source.indexOf('\nif [[ "$RUN_PLATFORM" == "1" ]]', primaryStart + 1);
  assert.ok(
    primaryStart >= 0 && platformStart > primaryStart,
    'local CI must expose one live top-level primary block before platform branches',
  );
  return source.slice(primaryStart + 1, platformStart);
}

function assertLocalPublicApiAggregate(source) {
  const primary = localCiPrimaryBlock(source);
  const predecessorCommands = [
    'pnpm build',
    'pnpm check:packed-consumer',
    'node scripts/check-peer-compatibility.mjs',
  ];
  const predecessorIndexes = predecessorCommands.map((command) => {
    assert.equal(
      exactTopLevelShellCommandCount(primary, command),
      1,
      `the live primary block must run exactly one ${command}`,
    );
    return exactTopLevelShellCommandIndex(primary, command);
  });

  for (const packageName of ['@aceshooting/lyra-ui', '@aceshooting/lyra-flags']) {
    const command = `pnpm --filter ${packageName} check:public-api`;
    assert.equal(
      exactShellCommandCount(source, command),
      1,
      `local CI must run exactly one ${packageName} public-API command`,
    );
    assert.equal(
      exactTopLevelShellCommandCount(primary, command),
      1,
      `${packageName} public API must run in the live top-level primary block`,
    );
    const publicApiIndex = exactTopLevelShellCommandIndex(primary, command);
    assert.ok(
      predecessorIndexes.every((index) => index >= 0 && index < publicApiIndex),
      `${packageName} public API must run after build, packed consumer, and peer profiles`,
    );
  }
}

function assertLocalPackedConsumerRouting(source) {
  const toolchainStart = source.indexOf('\nvalidate_platform_toolchain()');
  const platformFunctionStart = source.indexOf('\nrun_platform_matrix_leg()', toolchainStart + 1);
  assert.ok(
    toolchainStart >= 0 && platformFunctionStart > toolchainStart,
    'local CI must expose validate_platform_toolchain before the platform leg',
  );
  const toolchainFunction = source.slice(toolchainStart, platformFunctionStart);
  assert.equal(
    exactShellCommandCount(toolchainFunction, '"$node_bin" scripts/check-node-version.mjs || return'),
    1,
    'platform toolchain validation must contain exactly one exact-Node invocation',
  );
  assert.match(toolchainFunction, /local manifest="package\.json"/u);
  assert.doesNotMatch(toolchainFunction, /ci-pnpm10|NODE20|PNPM20/u);
  assert.match(
    toolchainFunction,
    /if \[\[ "\$node_version" != "22" \]\]; then[\s\S]*?return 1/u,
    'unsupported contributor Node majors must fail before execution',
  );

  const functionStart = source.indexOf('\nrun_platform_matrix_leg()');
  const primaryStart = source.indexOf('\nrequire_primary_toolchain', functionStart + 1);
  assert.ok(functionStart >= 0 && primaryStart > functionStart, 'local CI must expose a parseable platform leg');
  const platformFunction = source.slice(functionStart, primaryStart);
  const packedCalls = [
    ...platformFunction.matchAll(
      /run_with_toolchain "\$node_bin" "\$pnpm_bin" (check:packed-consumer(?::contracts)?) \|\| return/gu,
    ),
  ];
  assert.deepEqual(
    packedCalls.map((match) => match[1]),
    [],
    'the primary supported-Node job owns packed coverage; browser legs must not duplicate it',
  );
  assert.doesNotMatch(platformFunction, /check-peer-compatibility/u);

  const primaryEnd = source.indexOf('\nif [[ "$RUN_PLATFORM" == "1" ]]', primaryStart);
  assert.ok(primaryEnd > primaryStart, 'local CI must expose a parseable primary aggregate');
  const primary = source.slice(primaryStart, primaryEnd);
  assert.equal(exactShellCommandCount(primary, 'pnpm check:packed-consumer'), 1);
  assert.equal(exactShellCommandCount(primary, 'pnpm check:packed-consumer:contracts'), 0);
  assert.equal(
    exactShellCommandCount(primary, 'node scripts/check-peer-compatibility.mjs'),
    1,
    'only the primary Node 22 packed flow must run all peer profiles',
  );
}

test('budgets the platform matrix for degraded fresh-runner OS dependency setup', () => {
  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  const platformStart = workflow.indexOf('\n  platform-contracts:');
  const stepsStart = workflow.indexOf('\n    steps:', platformStart);
  assert.ok(
    platformStart >= 0 && stepsStart > platformStart,
    'CI must define the platform-contracts job'
  );
  const platformHeader = workflow.slice(platformStart, stepsStart);
  assert.match(
    platformHeader,
    /timeout-minutes: 30/,
    'platform contracts must budget the observed 15-minute install-deps path before tests begin'
  );
});

test('runs the complete lint inventory as one runner per lane behind the stable lint gate', () => {
  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  const lyraPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/lyra-ui/package.json'), 'utf8')
  );
  const laneStart = workflow.indexOf('\n  lint_lane:');
  const lintStart = workflow.indexOf('\n  lint:');
  const staticStart = workflow.indexOf('\n  static-checks:');
  assert.ok(laneStart > 0 && lintStart > laneStart && staticStart > lintStart, 'CI must keep the lint lanes and the lint gate before static-checks');
  const laneJob = workflow.slice(laneStart, lintStart);
  const lintJob = workflow.slice(lintStart, staticStart);
  assert.match(workflow.slice(workflow.lastIndexOf('\n  # release-qualification:', lintStart), lintStart + 10), /# release-qualification: required\n  lint:/u);
  assert.match(laneJob, /lane: \[1, 2, 3\]/u);
  assert.match(laneJob, /fetch-depth: 0/u);
  assert.match(laneJob, /node-version-file: \.nvmrc/u);
  assert.match(laneJob, /- run: pnpm --filter @aceshooting\/lyra-ui run lint:ci-shard --shard "\$LINT_LANE\/3"/u);
  assert.match(lintJob, /name: lint\n/u);
  assert.match(lintJob, /if: \$\{\{ always\(\) \}\}/u);
  assert.match(lintJob, /needs: lint_lane/u);
  assert.match(lintJob, /needs\.lint_lane\.result/u);
  assert.doesNotMatch(workflow, /continue-on-error/u);
  assert.equal(
    lyraPackage.scripts.lint,
    'pnpm run contract-policy && tsc --noEmit -p tsconfig.json && pnpm run test:types && pnpm run check:test-types'
  );
  assert.equal(lyraPackage.scripts['lint:parallel'], 'node scripts/lint-parallel.mjs');
  assert.equal(
    lyraPackage.scripts['lint:ci-shard'],
    'node scripts/lint-ci-shard.mjs'
  );
});

test('requires the exhaustive packed ATTW matrix in the stable release gate', () => {
  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  const rootPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'package.json'), 'utf8')
  );
  const tarballStart = workflow.indexOf('\n  packed_consumer_tarball:');
  const companionsStart = workflow.indexOf('\n  packed_consumer_companions:');
  const contractStart = workflow.indexOf('\n  packed_consumer_contract:');
  const attwStart = workflow.indexOf('\n  packed_consumer_attw:');
  const publicApiStart = workflow.indexOf('\n  packed_consumer_public_api:');
  const aggregateStart = workflow.indexOf('\n  packed-consumer:');
  const docsStart = workflow.indexOf('\n  docs_build:');
  assert.ok(
    tarballStart > 0 && companionsStart > tarballStart && contractStart > companionsStart &&
      attwStart > contractStart &&
      publicApiStart > attwStart &&
      aggregateStart > publicApiStart &&
      docsStart > aggregateStart,
    'CI must retain separate packed contract, ATTW, public-API, and aggregate jobs'
  );

  const tarballJob = workflow.slice(tarballStart, companionsStart);
  const companionsJob = workflow.slice(companionsStart, contractStart);
  const contractJob = workflow.slice(contractStart, attwStart);
  const attwJob = workflow.slice(attwStart, publicApiStart);
  const publicApiJob = workflow.slice(publicApiStart, aggregateStart);
  const aggregateJob = workflow.slice(aggregateStart, docsStart);
  const archiveGate = 'node packages/lyra-ui/scripts/check-package-size.mjs --tarball "${tarballs[0]}"';
  assert.ok(tarballJob.includes(archiveGate), 'the already-produced archive must satisfy the download and hygiene budgets');
  assert.ok(tarballJob.indexOf(archiveGate) > tarballJob.indexOf('pnpm pack --pack-destination'),
    'the archive gate must check the output of the real pack');
  assert.ok(tarballJob.indexOf(archiveGate) < tarballJob.indexOf('sha256sum'),
    'an over-budget archive must fail before checksum recording and upload');
  assert.equal([...tarballJob.matchAll(/pnpm pack --pack-destination/gu)].length, 1,
    'actual archive qualification must not repack');
  assert.match(contractJob, /^ {4}name: packed-consumer \/ \$\{\{ matrix\.lane \}\}$/mu);
  assert.match(contractJob, /^ {6}fail-fast: false$/mu);
  assert.match(contractJob, /^ {8}lane: \[contract, peers-and-frameworks\]$/mu,
    'the packed contract and the peer/framework checks run as parallel legs of one matrix');
  const contractSteps = contractJob.split(/\n(?= {6}- )/u);
  const laneStep = (command) => {
    const matches = contractSteps.filter((step) => step.includes(command));
    assert.equal(matches.length, 1, `exactly one contract step runs ${command}`);
    return matches[0];
  };
  assert.match(laneStep('pnpm check:packed-consumer:contracts'), /if: \$\{\{ matrix\.lane == 'contract' \}\}/u);
  assert.match(laneStep('pnpm check:packed-consumer:frameworks'), /if: \$\{\{ matrix\.lane == 'peers-and-frameworks' \}\}/u);
  assert.match(laneStep('node scripts/check-peer-compatibility.mjs'), /matrix\.lane == 'peers-and-frameworks'/u);
  assert.match(laneStep('name: packed-migration-evidence'), /matrix\.lane == 'contract'/u);
  assert.doesNotMatch(contractJob, /pnpm check:packed-consumer(?:\s|$)/u);
  assert.match(contractJob, /- packed_consumer_tarball\b[\s\S]*- packed_consumer_companions\b/u);
  assert.match(contractJob, /name: packed-attw-tarball/u);
  assert.match(contractJob, /name: packed-companion-tarballs/u);
  assert.equal([...contractJob.matchAll(/sha256sum --check SHA256SUMS/gu)].length, 2);
  for (const variable of ['LYRA_PACKED_UI_TARBALL', 'LYRA_PACKED_FLAGS_TARBALL', 'LYRA_PACKED_DOCS_TARBALL', 'LYRA_PACKED_GEN_TARBALL', 'LYRA_PACKED_LIVE_TARBALL']) {
    assert.match(contractJob, new RegExp(`echo "${variable}=`, 'u'));
  }
  assert.doesNotMatch(contractJob, /pnpm build|pnpm(?: --config\.ignore-scripts=true)? pack|check:package-size/u);
  assert.match(companionsJob, /needs: \[build_and_coverage_build, changes\]/u);
  assert.match(companionsJob, /name: lyra-ui-dist/u);
  assert.match(companionsJob, /cd packages\/lyra-flags && pnpm pack --pack-destination/u);
  let previousPack = companionsJob.indexOf('(cd packages/lyra-flags && pnpm pack --pack-destination');
  for (const [name, preparation] of [
    ['lyra-map', []], ['lyra-3d', []], ['lyra-gen', ['build']], ['lyra-docs', ['build']], ['lyra-live', ['build']],
    ['lyra-translations', ['assemble', 'lint']], ['lyra-ide', ['sync']], ['lyra-cdn', ['build']],
  ]) {
    for (const command of preparation) {
      const prepare = `pnpm --filter @aceshooting/${name} ${command}`;
      assert.equal(companionsJob.split('\n').filter(line => line.trim() === prepare).length, 1, prepare);
      const at = companionsJob.indexOf(prepare);
      assert.ok(at > previousPack, `${name}: explicit preparation precedes packing`);
      previousPack = at;
    }
    const pack = `(cd packages/${name} && pnpm --config.ignore-scripts=true pack --pack-destination ../../artifacts/packed-companions)`;
    assert.equal(companionsJob.split('\n').filter(line => line.trim() === pack).length, 1, pack);
    assert.ok(companionsJob.indexOf(pack) > previousPack, `${name}: pack consumes its prepared artifacts`);
    previousPack = companionsJob.indexOf(pack);
  }
  assert.equal([...companionsJob.matchAll(/pnpm --config\.ignore-scripts=true pack /gu)].length, 8);
  assert.doesNotMatch(companionsJob, /pnpm pack[^\n]*--ignore-scripts/u);
  assert.match(companionsJob, /git diff --exit-code/u);
  assert.match(companionsJob, /sha256sum "\$\{tarballs\[@\]\}" > SHA256SUMS/u);
  assert.match(companionsJob, /name: packed-companion-tarballs/u);
  assert.match(companionsJob, /pnpm --filter @aceshooting\/lyra-ui check:package-size/u);
  assert.match(attwJob, /name: packed-consumer \/ attw \/ shard \$\{\{ matrix\.shard_index \}\}\/4/u);
  assert.match(publicApiJob, /--filter @aceshooting\/lyra-ui check:public-api/u);
  assert.match(publicApiJob, /--filter @aceshooting\/lyra-flags check:public-api/u);
  assert.match(attwJob, /shard_index: \[1, 2, 3, 4\]/u);
  assert.match(
    attwJob,
    /node scripts\/check-packed-attw\.mjs --shard-index \$\{\{ matrix\.shard_index \}\} --shard-total 4 --workers 4 --tarball artifacts\/packed-attw\/aceshooting-lyra-ui-\*\.tgz/u
  );
  assert.match(tarballJob, /pnpm pack --pack-destination/u);
  assert.match(tarballJob, /git diff --exit-code/u);
  assert.match(tarballJob, /sha256sum.*> SHA256SUMS/u);
  assert.match(tarballJob, /name: packed-attw-tarball/u);
  assert.match(tarballJob, /if-no-files-found: error/u);
  assert.match(attwJob, /needs: \[packed_consumer_tarball, changes\]/u);
  assert.match(attwJob, /name: packed-attw-tarball/u);
  assert.match(attwJob, /sha256sum --check SHA256SUMS/u);
  assert.match(attwJob, /timeout-minutes: 12/u);
  assert.doesNotMatch(attwJob, /pnpm pack|pnpm build/u);
  for (const dependency of [
    'packed_consumer_contract',
    'packed_consumer_attw',
    'packed_consumer_public_api',
  ]) {
    assert.match(aggregateJob, new RegExp(`- ${dependency}\\b`, 'u'));
  }
  assert.match(aggregateJob, /ATTW_RESULT: \$\{\{ needs\.packed_consumer_attw\.result \}\}/u);
  assert.match(aggregateJob, /if \[\[ "\$ATTW_RESULT" != "success" \]\]/u);

  assert.match(
    rootPackage.scripts['check:packed-consumer:contracts'],
    /check-packed-consumer\.mjs --skip-attw/u
  );
  // The two CI legs together run every part of the full local command except ATTW.
  const commandParts = (script) => script.split(' && ').map((part) => part.trim());
  const fullParts = commandParts(rootPackage.scripts['check:packed-consumer']);
  const splitParts = [
    ...commandParts(rootPackage.scripts['check:packed-consumer:contracts']),
    ...commandParts(rootPackage.scripts['check:packed-consumer:frameworks']),
  ].map((part) => part.replace(' --skip-attw', ''));
  assert.deepEqual([...splitParts].sort(), [...fullParts].sort());
  assert.doesNotMatch(rootPackage.scripts['check:packed-consumer'], /skip-attw/u);
  assert.match(
    rootPackage.scripts['check:packed-consumer'],
    /node scripts\/check-packed-consumer\.mjs/u
  );
  assert.doesNotMatch(workflow, /node-version: 20|ci-pnpm10/u);

});

test('local CI aggregates both workspace public-API authorities and fails if either disappears', () => {
  const completeFixture = [
    '',
    'require_primary_toolchain',
    'pnpm build',
    'pnpm check:packed-consumer',
    'node scripts/check-peer-compatibility.mjs',
    'step "public API semver gate"',
    'pnpm --filter @aceshooting/lyra-ui check:public-api',
    'pnpm --filter @aceshooting/lyra-flags check:public-api',
    'if [[ "$RUN_PLATFORM" == "1" ]]; then',
    '  :',
    'fi',
    '',
  ].join('\n');
  assert.doesNotThrow(() => assertLocalPublicApiAggregate(completeFixture));
  for (const packageName of ['@aceshooting/lyra-ui', '@aceshooting/lyra-flags']) {
    assert.throws(
      () => assertLocalPublicApiAggregate(
        completeFixture.replace(`pnpm --filter ${packageName} check:public-api\n`, ''),
      ),
      new RegExp(`${packageName.replace('/', '\\/')} public-API command`, 'u'),
    );
  }

  assertLocalPublicApiAggregate(
    readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8'),
  );
});

test('local CI keeps packed coverage in the primary supported-Node lane', () => {
  assertLocalPackedConsumerRouting(
    readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8'),
  );
});

test('local CI structure rejects missing exact toolchain checks and dead public-API gates', () => {
  const source = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
  const missingExactCheck = source.replace(
    '  "$node_bin" scripts/check-node-version.mjs || return',
    '  :',
  );
  const acceptedUnsupportedMajor = source.replace(
    'if [[ "$node_version" != "22" ]]; then',
    'if [[ "$node_version" == "invalid" ]]; then',
  );
  const publicApiCommands =
    'pnpm --filter @aceshooting/lyra-ui check:public-api\n' +
    'pnpm --filter @aceshooting/lyra-flags check:public-api\n';
  const platformOnlyPublicApi = source
    .replace(publicApiCommands, '')
    .replace(
      'if [[ "$RUN_PLATFORM" == "1" ]]; then\n',
      `if [[ "$RUN_PLATFORM" == "1" ]]; then\n  ${publicApiCommands.replaceAll('\n', '\n  ')}`,
    );
  const deadPublicApi = source
    .replace(publicApiCommands, '')
    .replace(
      '\nrequire_primary_toolchain\n',
      `\ndead_public_api_gate() {\n  ${publicApiCommands.replaceAll('\n', '\n  ')}}\n\nrequire_primary_toolchain\n`,
    );

  for (const [label, mutation] of [
    ['missing exact-Node check', missingExactCheck],
    ['unsupported major accepted', acceptedUnsupportedMajor],
    ['platform-only public API', platformOnlyPublicApi],
    ['dead-function public API', deadPublicApi],
  ]) {
    assert.throws(
      () => {
        assertLocalPublicApiAggregate(mutation);
        assertLocalPackedConsumerRouting(mutation);
      },
      undefined,
      label,
    );
  }
});

test('lane groups skip only on an explicit change-scope false, and aggregates only accept that skip', () => {
  const ci = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  assert.doesNotMatch(ci, /outputs\.(?:runtime|packages|docs_site|public_api) == 'true'/u, 'an unknown scope must run the lane');
  const accepted = [...ci.matchAll(/scoped\(\) \{[^\n]*\}|"\$VISUAL_REGRESSION_RESULT" == "skipped"[^\n]*/gu)].map(([line]) => line);
  assert.equal(accepted.length, 4);
  for (const line of accepted) assert.match(line, /(?:needs\.changes\.result \}\}|\$CHANGES_RESULT)" == "success"/u);
});

test('requires complete fail-closed coverage shards before the stable build gate passes', () => {
  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  const lyraPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/lyra-ui/package.json'), 'utf8')
  );
  const ciScript = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
  const shardStart = workflow.indexOf('\n  build_and_coverage_coverage_shard:');
  const mergeStart = workflow.indexOf('\n  build_and_coverage_coverage:');
  const aggregateStart = workflow.indexOf('\n  build-and-coverage:');
  const packedStart = workflow.indexOf('\n  packed_consumer_contract:');
  assert.ok(
    shardStart > 0 &&
      mergeStart > shardStart &&
      aggregateStart > mergeStart &&
      packedStart > aggregateStart,
    'CI must retain separate coverage shard, merge/floor, and stable aggregate jobs'
  );

  const shardJob = workflow.slice(shardStart, mergeStart);
  const mergeJob = workflow.slice(mergeStart, aggregateStart);
  const aggregateJob = workflow.slice(aggregateStart, packedStart);
  const shards = Array.from({ length: COVERAGE_SHARD_TOTAL }, (_, index) => index + 1);
  assert.equal(
    shardJob.match(/^ {4}name: (.+)$/mu)?.[1],
    `build-and-coverage / coverage / shard \${{ matrix.shard }}/${COVERAGE_SHARD_TOTAL}`
  );
  assert.match(shardJob, /needs: \[build_and_coverage_build, changes\]/u);
  assert.match(shardJob, /fail-fast: false/u);
  const matrix = shardJob.match(/^ {8}shard: (\[[^\n]+\])$/mu)?.[1];
  assert.ok(matrix, 'coverage matrix declares its shard indices');
  assert.deepEqual(JSON.parse(matrix), shards);
  assert.match(
    shardJob,
    /image: mcr\.microsoft\.com\/playwright:v[0-9.]+-noble/u
  );
  assert.match(
    shardJob,
    /name: lyra-ui-dist\s+path: packages\/lyra-ui\/dist/u
  );
  assert.match(
    shardJob,
    /node scripts\/coverage-shard-runner\.mjs --shard \$\{\{ matrix\.shard \}\}/u
  );
  assert.match(
    shardJob,
    /if: \$\{\{ always\(\) \}\}[\s\S]*?uses: actions\/upload-artifact@[0-9a-f]+[\s\S]*?name: lyra-ui-coverage-shard-\$\{\{ matrix\.shard \}\}[\s\S]*?path: packages\/lyra-ui\/coverage\/shards\/coverage-shard-\$\{\{ matrix\.shard \}\}[\s\S]*?if-no-files-found: error/u
  );
  assert.equal(
    [...shardJob.matchAll(/uses: actions\/upload-artifact@/gu)].length,
    1,
    'each matrix worker must publish exactly one uniquely named shard artifact'
  );
  assert.doesNotMatch(
    shardJob,
    /coverage\/\.(?:shard|coverage)|coverage\/shards\/\.coverage/u,
    'coverage artifacts must not depend on upload-artifact hidden-file behavior'
  );

  // The condition itself is evaluated in ci-workflow-policy.test.mjs.
  assert.match(mergeJob, /if: >-\n {6}\$\{\{ !cancelled\(\) && needs\.changes\.result == 'success' && needs\.changes\.outputs\.runtime != 'false' &&/u);
  assert.match(mergeJob, /needs\.build_and_coverage_coverage_shard\.result == 'failure'/u, 'failed shards keep their diagnostics');
  assert.match(mergeJob, /- build_and_coverage_coverage_shard\b/u);
  assert.match(mergeJob, /- build_and_coverage_ssr_hydration\b/u);
  for (const shard of shards) {
    assert.match(
      mergeJob,
      new RegExp(
        `uses: actions/download-artifact@[0-9a-f]+[\\s\\S]*?name: lyra-ui-coverage-shard-${shard}\\s+path: packages/lyra-ui/coverage/shards/coverage-shard-${shard}\\b`,
        'u'
      )
    );
  }
  assert.equal(
    [...mergeJob.matchAll(/uses: actions\/download-artifact@/gu)].length,
    COVERAGE_SHARD_TOTAL + 1,
    'the merge job must download every individually named browser artifact and the SSR artifact'
  );
  assert.match(mergeJob, /name: lyra-ui-coverage-ssr\s+path: packages\/lyra-ui\/coverage\/ssr\b/u);
  const ssrJob = workflow.slice(workflow.indexOf('\n  build_and_coverage_ssr_hydration:'), shardStart);
  assert.match(ssrJob, /run: pnpm --filter @aceshooting\/lyra-ui test:ssr\s/u);
  assert.match(ssrJob, /run: pnpm --filter @aceshooting\/lyra-ui test:coverage:ssr\s/u);
  assert.match(ssrJob, /name: lyra-ui-coverage-ssr[\s\S]*?coverage\/ssr\/coverage-final\.json[\s\S]*?coverage\/ssr\/provenance\.json[\s\S]*?if-no-files-found: error/u);
  assert.doesNotMatch(mergeJob, /pattern:|merge-multiple:/u);
  assert.match(mergeJob, /node scripts\/coverage-shard-runner\.mjs --merge/u);
  assert.match(
    mergeJob,
    /pnpm --filter @aceshooting\/lyra-ui check:coverage-floors/u
  );
  assert.match(
    mergeJob,
    /COVERAGE_SHARD_RESULT: \$\{\{ needs\.build_and_coverage_coverage_shard\.result \}\}/u
  );
  assert.match(
    mergeJob,
    /if \[\[ "\$COVERAGE_SHARD_RESULT" != "success" \]\]/u
  );

  for (const dependency of [
    'build_and_coverage_coverage_shard',
    'build_and_coverage_coverage',
  ]) {
    assert.match(aggregateJob, new RegExp(`- ${dependency}\\b`, 'u'));
    assert.match(
      aggregateJob,
      new RegExp(`needs\\.${dependency}\\.result`, 'u')
    );
  }

  assert.equal(
    lyraPackage.scripts['test:coverage'],
    'node scripts/coverage-shard-runner.mjs'
  );
  assert.match(ciScript, /@aceshooting\/lyra-ui test:coverage/u);
  assert.doesNotMatch(ciScript, /coverage-shard-runner\.mjs --(?:shard|merge)/u);
});

test('deploys the docs CI built and checked, only after that CI run succeeded, with scoped Pages credentials', () => {
  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/deploy-docs.yml'),
    'utf8'
  );
  const rootPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'package.json'), 'utf8')
  );
  const workflowPermissions = workflow.slice(
    workflow.indexOf('\npermissions:'),
    workflow.indexOf('\nconcurrency:')
  );
  const buildJob = workflow.slice(
    workflow.indexOf('  build:'),
    workflow.indexOf('\n  deploy:')
  );
  const deployJob = workflow.slice(workflow.indexOf('\n  deploy:'));

  assert.match(workflowPermissions, /contents: read/u);
  assert.doesNotMatch(workflowPermissions, /pages: write|id-token: write/u);
  assert.doesNotMatch(buildJob, /pages: write|id-token: write/u);
  assert.match(deployJob, /permissions:\n\s+pages: write\n\s+id-token: write/u);
  assert.doesNotMatch(buildJob, /pnpm docs:build|pnpm install|actions\/checkout/u);
  assert.match(workflow, /on:\n  workflow_run:\n    workflows: \[CI\]\n    types: \[completed\]\n    branches: \[main\]/u);
  // Only a successful push run of CI on main from this repository may reach the privileged Pages path.
  assert.match(
    buildJob,
    /github\.event\.workflow_run\.conclusion == 'success'\s+&& github\.event\.workflow_run\.event == 'push'\s+&& github\.event\.workflow_run\.head_branch == 'main'\s+&& github\.event\.workflow_run\.head_repository\.full_name == github\.repository/u,
  );
  assert.match(buildJob, /name: storybook-static[\s\S]*run-id: \$\{\{ github\.event\.workflow_run\.id \}\}/u);
  assert.match(buildJob, /permissions:\n\s+actions: read\n\s+contents: read/u);
  assert.match(buildJob, /commits\/main" --jq \.sha/u);
  assert.match(deployJob, /if: \$\{\{ needs\.build\.outputs\.current == 'true' \}\}/u);
  assert.match(rootPackage.scripts['docs:build'], /^pnpm manifest:check &&/u);
  const ci = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  const docsBuild = ci.slice(ci.indexOf('\n  docs_build:'), ci.indexOf('\n  docs_storybook_contract:'));
  const packageBuild = docsBuild.indexOf('- run: pnpm build\n');
  assert.ok(packageBuild >= 0 && packageBuild < docsBuild.indexOf('- run: pnpm docs:build'),
    'Storybook must build its worker and document engine package exports first');
  assert.match(docsBuild, /- run: pnpm docs:build[\s\S]*LYRA_DOCS_BASE_URL: https:\/\/www\.lyra-ui\.com\/docs\//u);
  assert.match(docsBuild, /name: storybook-static/u);
});

test('runs a checksum-pinned actionlint in CI and the local aggregate', () => {
  const rootPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'package.json'), 'utf8')
  );
  const workflowCheck = readFileSync(
    path.join(repoRoot, 'scripts/check-workflows.sh'),
    'utf8'
  );
  const ciWorkflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  const ciScript = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');

  assert.equal(
    rootPackage.scripts['check:workflows'],
    './scripts/check-workflows.sh'
  );
  assert.match(workflowCheck, /ACTIONLINT_VERSION="1\.7\.12"/u);
  assert.match(
    workflowCheck,
    /ACTIONLINT_SHA256="8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8"/u
  );
  assert.match(workflowCheck, /sha256sum --check/u);
  assert.doesNotMatch(workflowCheck, /releases\/latest|:latest/u);
  assert.match(ciWorkflow, /- run: pnpm check:workflows/u);
  assert.match(
    ciScript,
    /step "workflow syntax and policy"\s+pnpm check:workflows/u
  );
});

test('checker self-tests and the strict test-tree type gate stay blocking', () => {
  const lyraPackage = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/lyra-ui/package.json'), 'utf8')
  );
  const policy = lyraPackage.scripts['contract-policy'];
  for (const sequence of [
    'pnpm run provenance-policy && pnpm run test:provenance',
    'pnpm run test:tag-aliases && pnpm run test:registrations',
    'pnpm run check:form-associated && pnpm run test:form-associated',
    'pnpm run check:numeric-guards && pnpm run test:numeric-guards',
  ]) {
    assert.ok(policy.includes(sequence), `${sequence} must remain in contract-policy`);
  }

  assert.match(
    lyraPackage.scripts.lint,
    /pnpm run contract-policy && tsc --noEmit -p tsconfig\.json && pnpm run test:types && pnpm run check:test-types$/u,
    'the complete test tree must remain a blocking lint suffix'
  );

  const workflow = readFileSync(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    'utf8'
  );
  assert.doesNotMatch(
    workflow,
    /Report test-tree TypeScript diagnostics|continue-on-error: true[\s\S]*?check:test-types/u,
    'CI must not demote the strict test-tree type gate to a diagnostic'
  );

  const knipConfig = readFileSync(path.join(repoRoot, 'knip.config.js'), 'utf8');
  assert.doesNotMatch(
    knipConfig,
    /['"]scripts\/\*\.mjs['"]/u,
    'package scripts and workflow commands, not a blanket wildcard, must establish Knip entries'
  );
});

test('static and local CI run the release-tooling self-tests and package-manager documentation check', () => {
  const rootPackage = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const toolingCommand = rootPackage.scripts['check:release-tooling'];
  assert.equal(
    toolingCommand,
    'node --test scripts/prepare-artifacts.test.mjs scripts/prepare-source-contracts.test.mjs scripts/prepare-candidate-source.test.mjs scripts/release-prepare.test.mjs scripts/release-integrity.test.mjs scripts/verify-npm-publication.test.mjs scripts/check-peer-compatibility.test.mjs scripts/check-node-version.test.mjs scripts/sync-package-manager-docs.test.mjs scripts/sync-playwright-images.test.mjs scripts/upgrade-rust-packages.test.mjs scripts/update-framework-recipe-versions.test.mjs scripts/ci-workflow-policy.test.mjs scripts/browser-sweep-scripts.test.mjs scripts/prepare-codecov-lcov.test.mjs scripts/prepare-codecov-lcov.property.test.mjs scripts/quality-tools.test.mjs scripts/release-sbom.test.mjs scripts/lib/pinned-tool.test.mjs scripts/lib/companion/package-scripts.test.mjs && node scripts/sync-package-manager-docs.mjs --check',
    'one root command must keep all release-tooling unit tests and synchronized package-manager prose together',
  );

  const workflow = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  const staticStart = workflow.indexOf('\n  static-checks:');
  const buildStart = workflow.indexOf('\n  build_and_coverage_build:', staticStart + 1);
  assert.ok(staticStart >= 0 && buildStart > staticStart, 'CI must retain the static-checks job boundary');
  assert.match(
    workflow.slice(staticStart, buildStart),
    /pnpm check:release-tooling/u,
    'the static release gate must run the release-tooling command',
  );

  const localCi = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
  assert.match(
    localCi,
    /step "release tooling checks"\npnpm check:release-tooling/u,
    'the local CI reproduction must run the same release-tooling command',
  );
});
