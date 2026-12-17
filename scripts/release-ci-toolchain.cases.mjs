import assert from 'node:assert/strict';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { repoRoot, shellFunctionRange, writeFakeNode } from './release-integrity-fixtures.mjs';

/** The ambient shell may carry `CI_SH_NODE*_BIN`/`CI_SH_PNPM*_BIN` overrides (a host that drives
 *  the platform matrix exports them). They preempt PATH/NVM resolution by design, so a fixture that
 *  exercises that resolution must not inherit them. */
function withoutToolchainOverrides(env) {
  return Object.fromEntries(
    Object.entries(env).filter(([key]) => !/^CI_SH_(?:NODE|PNPM)\d+_BIN$/u.test(key)),
  );
}

function resolveNodeFromCiFixture({ root, major, pathDirectory, nvmDirectory }) {
  const source = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
  const resolverSource = shellFunctionRange(source, 'resolve_command', 'run_with_toolchain');
  const result = spawnSync(
    'bash',
    ['-c', `${resolverSource}\nresolve_node_for_version "$1"`, 'resolver-fixture', String(major)],
    {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...withoutToolchainOverrides(process.env),
        CI_SH_ROOT: root,
        NVM_DIR: nvmDirectory,
        PATH: `${pathDirectory}:/usr/bin:/bin`,
      },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function resolveCommandFromCiFixture({ cwd, pathValue, requested, shellPrelude = '' }) {
  const source = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
  const resolverSource = shellFunctionRange(source, 'resolve_command', 'run_with_toolchain');
  return spawnSync(
    'bash',
    ['-c', `${resolverSource}\n${shellPrelude}\nresolve_command "$1"`, 'resolver-fixture', requested],
    {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, PATH: pathValue },
    },
  );
}

function linkOrCopyExecutable(source, target) {
  try {
    linkSync(source, target);
  } catch {
    copyFileSync(source, target);
  }
  chmodSync(target, 0o755);
}

function exerciseSelectedToolchain({ label, selectedNode }) {
  const root = mkdtempSync(path.join(tmpdir(), `lyra-ci-${label}-toolchain-`));
  try {
    // The extensionless pnpm fixture must not inherit an enclosing repository's ESM mode.
    writeFileSync(path.join(root, 'package.json'), '{"type":"commonjs"}\n');
    const overrideDirectory = path.join(root, `${label}-override-without-node`);
    const selectedRuntimeDirectory = path.join(root, `${label}-selected-runtime`);
    const selectedPnpmDirectory = path.join(root, `${label}-pnpm-without-node`);
    const wrongNodeDirectory = path.join(root, 'wrong-node');
    const transactionTemp = path.join(root, 'tmp');
    mkdirSync(overrideDirectory, { recursive: true });
    mkdirSync(selectedRuntimeDirectory, { recursive: true });
    mkdirSync(selectedPnpmDirectory, { recursive: true });
    mkdirSync(wrongNodeDirectory, { recursive: true });
    mkdirSync(transactionTemp, { recursive: true });

    const selectedRuntime = path.join(selectedRuntimeDirectory, `runtime-${label}`);
    const wrongRuntime = path.join(wrongNodeDirectory, 'node');
    linkOrCopyExecutable(selectedNode, selectedRuntime);
    linkOrCopyExecutable(selectedNode, wrongRuntime);

    const selectedOverride = path.join(overrideDirectory, `node-${label}`);
    writeFileSync(
      selectedOverride,
      `#!/bin/sh\nexec ${JSON.stringify(selectedRuntime)} "$@"\n`,
    );
    chmodSync(selectedOverride, 0o755);

    const selectedPnpm = path.join(selectedPnpmDirectory, `pnpm-${label}`);
    writeFileSync(
      selectedPnpm,
      [
        '#!/usr/bin/env node',
        "const { spawnSync } = require('node:child_process');",
        "const { writeFileSync } = require('node:fs');",
        "const path = require('node:path');",
        "const args = process.argv.slice(2).filter((argument) => !argument.startsWith('--config.script-shell='));",
        'const mode = args[0];',
        "const observation = () => ({ cwd: process.cwd(), execPath: process.execPath, selectedPathFirst: process.env.PATH.split(path.delimiter)[0] === process.env.CI_SH_SELECTED_TOOLCHAIN_DIR });",
        "if (mode === '--nested') {",
        '  process.stdout.write(JSON.stringify(observation()));',
        "} else if (mode === '--failure') {",
        '  process.exit(17);',
        "} else if (mode === '--signal') {",
        '  process.kill(process.ppid, args[1]);',
        '  setTimeout(() => process.exit(91), 40);',
        "} else if (mode === '--top-signal') {",
        "  writeFileSync(process.env.LYRA_TEST_CHILD_PID_FILE, `${process.pid}\\n`);",
        '  process.kill(Number(process.env.LYRA_TEST_TOP_PID), args[1]);',
        '  setInterval(() => {}, 1000);',
        "} else if (mode === '--repeated-top-term') {",
        "  writeFileSync(process.env.LYRA_TEST_PROCESS_PID_FILE, JSON.stringify({ child: process.pid, worker: process.ppid }));",
        '  let handledTerm = false;',
        "  process.on('SIGTERM', () => {",
        '    if (handledTerm) return;',
        '    handledTerm = true;',
        "    process.kill(Number(process.env.LYRA_TEST_TOP_PID), 'SIGTERM');",
        '  });',
        "  process.kill(Number(process.env.LYRA_TEST_TOP_PID), 'SIGTERM');",
        '  setTimeout(() => {',
        "    writeFileSync(process.env.LYRA_TEST_SIGNAL_SAFETY_FILE, 'fired\\n');",
        '    process.exit(97);',
        '  }, 3000);',
        '  setInterval(() => {}, 1000);',
        '} else {',
        "  const lifecyclePath = `${process.env.LYRA_TEST_WRONG_NODE_DIR}${path.delimiter}${process.env.PATH}`;",
        "  const nested = spawnSync('pnpm', ['--nested'], { cwd: process.env.LYRA_TEST_NESTED_CWD, encoding: 'utf8', env: { ...process.env, PATH: lifecyclePath } });",
        "  if (nested.status !== 0) { process.stderr.write(nested.stderr); process.exit(nested.status ?? 1); }",
        '  process.stdout.write(JSON.stringify({ ...observation(), nested: JSON.parse(nested.stdout) }));',
        '}',
        '',
      ].join('\n'),
    );
    chmodSync(selectedPnpm, 0o755);
    const ciSource = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
    const functionSource = shellFunctionRange(
      ciSource,
      'run_with_toolchain',
      'validate_platform_toolchain',
    );
    const nestedCwd = path.join(root, 'nested/cwd');
    mkdirSync(nestedCwd, { recursive: true });
    const invoke = (...commandArgs) => spawnSync(
      'bash',
      [
        '-c',
        `${functionSource}\nCI_SH_ROOT="$1"\nrun_with_toolchain "$2" "$3" "\${@:4}"`,
        'toolchain-fixture',
        root,
        selectedOverride,
        selectedPnpm,
        ...commandArgs,
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          LYRA_TEST_NESTED_CWD: nestedCwd,
          LYRA_TEST_WRONG_NODE_DIR: wrongNodeDirectory,
          PATH: `${wrongNodeDirectory}:/usr/bin:/bin`,
          TMPDIR: path.relative(root, transactionTemp),
        },
      },
    );

    const result = invoke('--outer');
    assert.equal(result.status, 0, result.stderr);
    const observation = JSON.parse(result.stdout);
    assert.deepEqual(
      observation,
      {
        cwd: root,
        execPath: selectedRuntime,
        selectedPathFirst: true,
        nested: {
          cwd: nestedCwd,
          execPath: selectedRuntime,
          selectedPathFirst: true,
        },
      },
      `${label} pnpm shebang and nested lifecycle must both use the selected Node process`,
    );
    assert.deepEqual(
      readdirSync(transactionTemp),
      [],
      `${label} selected-node proxy must be cleaned after the command`,
    );

    const failure = invoke('--failure');
    assert.equal(failure.status, 17, `${label} failure status must survive cleanup: ${failure.stderr}`);
    assert.deepEqual(readdirSync(transactionTemp), [], `${label} failure must clean its proxy`);

    for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM']) {
      const signaled = invoke('--signal', signal);
      assert.notEqual(signaled.status, 0, `${label} ${signal} must not report success`);
      assert.deepEqual(
        readdirSync(transactionTemp),
        [],
        `${label} ${signal} must clean its proxy through the trapped subshell`,
      );
    }

    for (const [signal, expectedStatus] of [
      ['SIGHUP', 129],
      ['SIGINT', 130],
      ['SIGTERM', 143],
    ]) {
      const childPidFile = path.join(root, `${signal}.child-pid`);
      const signaled = spawnSync(
        'bash',
        [
          '-c',
          `${functionSource}\nCI_SH_ROOT="$1"\nexport LYRA_TEST_TOP_PID=$$\nrun_with_toolchain "$2" "$3" --top-signal "$4"`,
          'top-level-toolchain-signal-fixture',
          root,
          selectedOverride,
          selectedPnpm,
          signal,
        ],
        {
          cwd: root,
          encoding: 'utf8',
          env: {
            ...process.env,
            LYRA_TEST_CHILD_PID_FILE: childPidFile,
            PATH: `${wrongNodeDirectory}:/usr/bin:/bin`,
            TMPDIR: path.relative(root, transactionTemp),
          },
          timeout: 5000,
        },
      );
      assert.equal(
        signaled.status,
        expectedStatus,
        `${label} ${signal} to the top-level shell must be forwarded:\n${signaled.stderr}`,
      );
      const selectedChildPid = readFileSync(childPidFile, 'utf8').trim();
      const childProbe = spawnSync(
        'bash',
        ['-c', 'kill -0 "$1" 2>/dev/null', 'probe', selectedChildPid],
      );
      assert.notEqual(
        childProbe.status,
        0,
        `${label} ${signal} must not leave selected child ${selectedChildPid} alive`,
      );
      assert.deepEqual(
        readdirSync(transactionTemp),
        [],
        `${label} ${signal} to the top-level shell must clean its proxy`,
      );
    }

    const repeatedTermPidFile = path.join(root, 'repeated-term-processes.json');
    const repeatedTermSafetyFile = path.join(root, 'repeated-term-safety-fired');
    const repeatedTerm = spawnSync(
      'bash',
      [
        '-c',
        `${functionSource}\nCI_SH_ROOT="$1"\nexport LYRA_TEST_TOP_PID=$$\nrun_with_toolchain "$2" "$3" --repeated-top-term`,
        'repeated-top-level-toolchain-signal-fixture',
        root,
        selectedOverride,
        selectedPnpm,
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          LYRA_TEST_PROCESS_PID_FILE: repeatedTermPidFile,
          LYRA_TEST_SIGNAL_SAFETY_FILE: repeatedTermSafetyFile,
          PATH: `${wrongNodeDirectory}:/usr/bin:/bin`,
          TMPDIR: path.relative(root, transactionTemp),
        },
        timeout: 5000,
      },
    );
    assert.equal(
      repeatedTerm.status,
      143,
      `${label} repeated TERM must retain the outer signal status:\n${repeatedTerm.stderr}`,
    );
    assert.equal(repeatedTerm.signal, null, `${label} repeated TERM must stay trapped during teardown`);
    assert.equal(
      existsSync(repeatedTermSafetyFile),
      false,
      `${label} repeated TERM teardown must finish before the fixture safety timeout`,
    );
    const repeatedTermProcesses = JSON.parse(readFileSync(repeatedTermPidFile, 'utf8'));
    for (const [processLabel, processPid] of Object.entries(repeatedTermProcesses)) {
      const processProbe = spawnSync(
        'bash',
        ['-c', 'kill -0 "$1" 2>/dev/null', 'probe', String(processPid)],
      );
      assert.notEqual(
        processProbe.status,
        0,
        `${label} repeated TERM must not leave selected ${processLabel} ${processPid} alive`,
      );
    }
    assert.deepEqual(
      readdirSync(transactionTemp),
      [],
      `${label} repeated TERM must clean its selected-node proxy`,
    );

    const cleanupSignalMarker = path.join(root, 'cleanup-signal-sent');
    const cleanupSignalRm = path.join(wrongNodeDirectory, 'rm');
    writeFileSync(
      cleanupSignalRm,
      [
        '#!/bin/sh',
        'if mkdir "$LYRA_TEST_RM_SIGNAL_MARKER" 2>/dev/null; then',
        '  kill -TERM "$LYRA_TEST_TOP_PID"',
        '  sleep 0.25',
        'fi',
        'exec /bin/rm "$@"',
        '',
      ].join('\n'),
    );
    chmodSync(cleanupSignalRm, 0o755);
    const cleanupSignaled = spawnSync(
      'bash',
      [
        '-c',
        `${functionSource}\nCI_SH_ROOT="$1"\nexport LYRA_TEST_TOP_PID=$$\nrun_with_toolchain "$2" "$3" --nested`,
        'top-level-cleanup-signal-fixture',
        root,
        selectedOverride,
        selectedPnpm,
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          LYRA_TEST_RM_SIGNAL_MARKER: cleanupSignalMarker,
          PATH: `${wrongNodeDirectory}:/usr/bin:/bin`,
          TMPDIR: path.relative(root, transactionTemp),
        },
        timeout: 5000,
      },
    );
    assert.equal(
      cleanupSignaled.status,
      143,
      `${label} TERM during proxy cleanup must retain the outer signal status:\n${cleanupSignaled.stderr}`,
    );
    assert.deepEqual(
      readdirSync(transactionTemp),
      [],
      `${label} TERM during cleanup must not strand its selected-node proxy`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function exerciseRealPnpmLifecycle(selectedNode) {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-ci-real-pnpm-lifecycle-'));
  try {
    const selectedRuntimeDirectory = path.join(root, 'selected-runtime');
    const overrideDirectory = path.join(root, 'override-without-node');
    const packageRoot = path.join(root, 'package');
    const hostileBin = path.join(packageRoot, 'node_modules/.bin');
    const transactionTemp = path.join(root, 'tmp');
    for (const directory of [
      selectedRuntimeDirectory,
      overrideDirectory,
      hostileBin,
      transactionTemp,
    ]) {
      mkdirSync(directory, { recursive: true });
    }

    const selectedRuntime = path.join(selectedRuntimeDirectory, 'selected-runtime');
    linkOrCopyExecutable(selectedNode, selectedRuntime);
    const selectedOverride = path.join(overrideDirectory, 'node-selected');
    writeFileSync(selectedOverride, `#!/bin/sh\nexec ${JSON.stringify(selectedRuntime)} "$@"\n`);
    chmodSync(selectedOverride, 0o755);

    const pnpmResolution = spawnSync('bash', ['-c', 'type -P -- pnpm'], {
      encoding: 'utf8',
      env: process.env,
    });
    assert.equal(pnpmResolution.status, 0, pnpmResolution.stderr);
    const pnpmLauncher = pnpmResolution.stdout.trim();
    assert.ok(path.isAbsolute(pnpmLauncher), 'real pnpm fixture requires one absolute launcher');
    // A global pnpm launcher can dispatch to the repository's pinned version.
    // Resolve that effective executable before run_with_toolchain deliberately
    // disables automatic package-manager switching for nested lifecycle calls.
    const effectivePnpm = spawnSync(
      pnpmLauncher,
      ['exec', selectedNode, '-p', 'process.env.npm_execpath'],
      { cwd: repoRoot, encoding: 'utf8', env: process.env },
    );
    assert.equal(effectivePnpm.status, 0, effectivePnpm.stderr);
    const selectedPnpm = effectivePnpm.stdout.trim();
    assert.ok(path.isAbsolute(selectedPnpm), 'real pnpm fixture requires one absolute executable');
    const packageManager = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).packageManager;

    writeFileSync(
      path.join(packageRoot, 'package.json'),
      `${JSON.stringify({
        name: 'real-pnpm-lifecycle-fixture',
        packageManager,
        private: true,
        scripts: { probe: 'node probe.cjs && pnpm --version' },
      }, null, 2)}\n`,
    );
    writeFileSync(
      path.join(packageRoot, 'probe.cjs'),
      [
        "const path = require('node:path');",
        'process.stdout.write(`${JSON.stringify({',
        '  execPath: process.execPath,',
        "  selectedPathFirst: process.env.PATH.split(path.delimiter)[0] === process.env.CI_SH_SELECTED_TOOLCHAIN_DIR,",
        '})}\\n`);',
        '',
      ].join('\n'),
    );
    writeFileSync(path.join(hostileBin, 'node'), '#!/bin/sh\nprintf "HOSTILE-LOCAL-NODE\\n"\n');
    writeFileSync(path.join(hostileBin, 'pnpm'), '#!/bin/sh\nprintf "LOCAL-PNPM-BYPASS\\n"\n');
    chmodSync(path.join(hostileBin, 'node'), 0o755);
    chmodSync(path.join(hostileBin, 'pnpm'), 0o755);

    const ciSource = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
    const functionSource = shellFunctionRange(
      ciSource,
      'run_with_toolchain',
      'validate_platform_toolchain',
    );
    const result = spawnSync(
      'bash',
      [
        '-c',
        `${functionSource}\nCI_SH_ROOT="$1"\nrun_with_toolchain "$2" "$3" --dir "$4" run probe`,
        'real-pnpm-lifecycle-fixture',
        root,
        selectedOverride,
        selectedPnpm,
        packageRoot,
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: '/usr/bin:/bin',
          TMPDIR: path.relative(root, transactionTemp),
        },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /HOSTILE-LOCAL-NODE|LOCAL-PNPM-BYPASS/u);
    const observationLine = result.stdout.split('\n').find((line) => line.startsWith('{'));
    assert.ok(observationLine, `real lifecycle probe did not run:\n${result.stdout}`);
    assert.deepEqual(JSON.parse(observationLine), {
      execPath: selectedRuntime,
      selectedPathFirst: true,
    });
    assert.ok(
      result.stdout.split('\n').includes(packageManager.replace(/^pnpm@/u, '')),
      `nested pnpm must report ${packageManager}:\n${result.stdout}${result.stderr}`,
    );
    assert.deepEqual(
      readdirSync(transactionTemp).filter((entry) => entry.startsWith('lyra-ci-selected-node.')),
      [],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('local CI resolves exact Node 22 authority ahead of wrong shims and newer installs and ignores unsupported majors', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-ci-node-resolver-'));
  try {
    const pathDirectory = path.join(root, 'bin');
    const nvmDirectory = path.join(root, 'nvm');
    writeFileSync(path.join(root, '.nvmrc'), '22.23.2\n');

    const activeExact = path.join(pathDirectory, 'node');
    const wrongShim = path.join(pathDirectory, 'node22');
    const exactNvm = path.join(nvmDirectory, 'versions/node/v22.23.2/bin/node');
    const newerNvm = path.join(nvmDirectory, 'versions/node/v22.24.0/bin/node');
    writeFakeNode(activeExact, '22.23.2');
    writeFakeNode(wrongShim, '22.23.1');
    writeFakeNode(exactNvm, '22.23.2');
    writeFakeNode(newerNvm, '22.24.0');

    assert.equal(
      resolveNodeFromCiFixture({ root, major: 22, pathDirectory, nvmDirectory }),
      activeExact,
      'Node 22 must select the active exact .nvmrc patch instead of a wrong node22 shim',
    );
    rmSync(activeExact);
    writeFakeNode(activeExact, '22.23.0');
    assert.equal(
      resolveNodeFromCiFixture({ root, major: 22, pathDirectory, nvmDirectory }),
      exactNvm,
      'Node 22 must select the exact .nvmrc install instead of a newer Node 22 patch',
    );
    writeFileSync(path.join(root, '.nvmrc'), '22.23.2\r\n');
    assert.equal(
      resolveNodeFromCiFixture({ root, major: 22, pathDirectory, nvmDirectory }),
      exactNvm,
      'Node 22 must accept the same exact authority from a CRLF checkout',
    );
    assert.equal(
      resolveNodeFromCiFixture({ root, major: 20, pathDirectory, nvmDirectory }),
      '',
      'unsupported Node majors must not select an executable',
    );

  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('local CI resolves only regular external executables and always returns an absolute path', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lyra-ci-external-command-'));
  try {
    const relativeBin = path.join(root, 'relative-bin');
    const executable = path.join(relativeBin, 'fixture-command');
    const executableDirectory = path.join(root, 'executable-directory');
    mkdirSync(relativeBin);
    mkdirSync(executableDirectory);
    writeFileSync(executable, '#!/bin/sh\nexit 0\n');
    chmodSync(executable, 0o755);
    chmodSync(executableDirectory, 0o755);

    const relativePathResult = resolveCommandFromCiFixture({
      cwd: root,
      pathValue: 'relative-bin:/usr/bin:/bin',
      requested: 'fixture-command',
    });
    assert.equal(relativePathResult.status, 0, relativePathResult.stderr);
    assert.equal(relativePathResult.stdout.trim(), executable);

    const cwdPathResult = resolveCommandFromCiFixture({
      cwd: root,
      pathValue: '/usr/bin:/bin',
      requested: './relative-bin/fixture-command',
    });
    assert.equal(cwdPathResult.status, 0, cwdPathResult.stderr);
    assert.equal(cwdPathResult.stdout.trim(), executable);

    for (const [label, result] of [
      [
        'shell function',
        resolveCommandFromCiFixture({
          cwd: root,
          pathValue: '/usr/bin:/bin',
          requested: 'fixture-command',
          shellPrelude: 'fixture-command() { :; }',
        }),
      ],
      [
        'executable directory',
        resolveCommandFromCiFixture({
          cwd: root,
          pathValue: '/usr/bin:/bin',
          requested: './executable-directory',
        }),
      ],
      [
        'unresolved relative path',
        resolveCommandFromCiFixture({
          cwd: root,
          pathValue: '/usr/bin:/bin',
          requested: './missing-command',
        }),
      ],
    ]) {
      assert.equal(result.status, 0, `${label}: ${result.stderr}`);
      assert.equal(result.stdout, '', `${label} must not resolve as an external executable`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('primary CI and release qualification use the exact Node file while compatibility matrix remains explicit', () => {
  const workflow = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  const qualityStart = workflow.indexOf('\n  build_and_coverage_quality:');
  const ssrStart = workflow.indexOf('\n  build_and_coverage_ssr_hydration:', qualityStart + 1);
  const contractStart = workflow.indexOf('\n  packed_consumer_contract:');
  const attwStart = workflow.indexOf('\n  packed_consumer_attw:', contractStart + 1);
  const platformStart = workflow.indexOf('\n  platform-contracts:');
  assert.ok(qualityStart >= 0 && ssrStart > qualityStart, 'CI must expose the quality job boundary');
  assert.ok(contractStart >= 0 && attwStart > contractStart, 'CI must expose the packed contract job');
  assert.ok(platformStart >= 0, 'CI must expose the platform job');

  const qualityJob = workflow.slice(qualityStart, ssrStart);
  const contractJob = workflow.slice(contractStart, attwStart);
  const platformJob = workflow.slice(platformStart);
  assert.match(qualityJob, /node-version-file: \.nvmrc/u);
  assert.doesNotMatch(qualityJob, /node-version: 22/u);
  assert.match(workflow.slice(0, workflow.indexOf('  platform-contracts:')), /node-version-file: \.nvmrc/u);
  assert.doesNotMatch(
    workflow.slice(0, workflow.indexOf('  platform-contracts:')),
    /node-version: 22(?:\.\d+)?/u,
    'primary CI jobs must not float on an arbitrary Node 22 patch',
  );
  assert.equal(
    (contractJob.match(/node scripts\/check-peer-compatibility\.mjs/gu) ?? []).length,
    1,
    'the primary hosted packed-consumer contract job must run peer qualification exactly once',
  );
  // The peer leg takes the checksum-verified packed-attw artifact, never a copy another leg preserved.
  assert.match(contractJob, /tarballs=\(artifacts\/packed-attw\/aceshooting-lyra-ui-\*\.tgz\)/u);
  assert.doesNotMatch(contractJob, /"\$LYRA_PACKED_MIGRATION_ARTIFACTS"\/packages/u);
  assert.match(contractJob, /"\$\{#tarballs\[@\]\}" -ne 1/u);
  assert.match(contractJob, /join\(dirname\(tarball\), 'SHA256SUMS'\)/u);
  assert.match(contractJob, /assert\.equal\(fileName, `aceshooting-lyra-ui-\$\{pkg\.version\}\.tgz`\)/u);
  assert.match(contractJob, /assert\.equal\(sha256, createHash\('sha256'\)\.update\(bytes\)\.digest\('hex'\)\)/u);
  assert.match(contractJob, /node scripts\/check-peer-compatibility\.mjs --tarball "\$\{tarballs\[0\]\}"/u);
  assert.match(
    contractJob,
    /node-version-file: \.nvmrc/u,
    'the exact peer-profile checker must run under the checked-in Node patch, not a drifting Node 22 latest',
  );
  const chromiumProvisionIndex = contractJob.indexOf('image: mcr.microsoft.com/playwright:');
  const peerQualificationIndex = contractJob.indexOf('node scripts/check-peer-compatibility.mjs');
  assert.ok(
    chromiumProvisionIndex >= 0 && chromiumProvisionIndex < peerQualificationIndex,
    'the primary peer-profile runner must provision Chromium before it launches packed consumers',
  );
  assert.doesNotMatch(platformJob, /check-peer-compatibility/u);
  assert.doesNotMatch(platformJob, /node-version: 20|ci-pnpm10/u);
  assert.match(platformJob, /node-version-file: \.nvmrc/u,
    'companion engine generation must use the pinned contributor Node patch');
  const mapQualification = platformJob.slice(
    platformJob.indexOf('- name: Qualify the map companion'),
    platformJob.indexOf('- name: Archive map companion'),
  );
  assert.match(mapQualification, /WTR_BROWSER: \$\{\{ matrix\.install_browser \}\}/u,
    'the companion runner accepts engine/channel names, not the Safari display alias');

  const publishWorkflow = readFileSync(
    path.join(repoRoot, '.github/workflows/publish.yml'),
    'utf8',
  );
  assert.match(publishWorkflow, /node-version: \$\{\{ needs\.verify\.outputs\.node_version \}\}/u);
  const protectedStart = publishWorkflow.indexOf('\n  publish:');
  assert.ok(protectedStart >= 0, 'publish workflow must retain its protected signer job');
  const protectedSigner = publishWorkflow.slice(protectedStart);
  assert.doesNotMatch(protectedSigner, /actions\/checkout@|pnpm\/action-setup|pnpm install/u);
  assert.match(protectedSigner, /actions\/attest@/u);
  assert.match(protectedSigner, /npm publish "\$TARBALL" --access public/u);

  const verificationWorkflow = readFileSync(
    path.join(repoRoot, '.github/workflows/release-verification.yml'),
    'utf8',
  );
  assert.match(
    verificationWorkflow,
    /node-version-file: \.nvmrc/u,
    'the byte-compared tagged-source rebuild must use the exact checked-in Node patch',
  );
  for (const workflowName of ['test-all-browsers.yml', 'full-engine.yml', 'release.yml']) {
    const workflowSource = readFileSync(
      path.join(repoRoot, '.github/workflows', workflowName),
      'utf8',
    );
    assert.match(
      workflowSource,
      /node-version-file: \.nvmrc/u,
      `${workflowName} must use the repository's exact Node patch`,
    );
    assert.doesNotMatch(
      workflowSource,
      /node-version: 22(?:\.\d+)?/u,
      `${workflowName} must not float on an arbitrary Node 22 patch`,
    );
  }
  assert.doesNotMatch(
    verificationWorkflow,
    /node-version: 22\s*$/mu,
    'the byte-compared tagged-source rebuild must not drift with a floating Node 22 lane',
  );
  assert.match(
    verificationWorkflow,
    /name: verified-release-tarball[\s\S]*?retention-days: 14/u,
    'the protected signer must consume the retained byte-verified artifact',
  );
});

test('local platform legs execute pnpm shebangs and nested calls with the selected Node even when its override has no sibling node', () => {
  const ciScript = readFileSync(path.join(repoRoot, 'scripts/ci.sh'), 'utf8');
  const runWithToolchain = ciScript.slice(
    ciScript.indexOf('run_with_toolchain()'),
    ciScript.indexOf(
      '\nvalidate_platform_toolchain()',
      ciScript.indexOf('run_with_toolchain()')
    )
  );

  assert.match(runWithToolchain, /process\.execPath/u);
  assert.match(runWithToolchain, /mktemp -d/u);
  assert.match(runWithToolchain, /ln -s/u);
  assert.match(runWithToolchain, /run_with_toolchain\(\) \{/u);
  assert.match(runWithToolchain, /_run_with_toolchain_worker\(\) \{/u);
  assert.match(runWithToolchain, /CI_SH_ACTIVE_TOOLCHAIN_PID/u);
  assert.match(runWithToolchain, /kill -s "\$signal_name" -- "-\$selected_command_pid"/u);
  assert.match(runWithToolchain, /trap .*EXIT/u);
  for (const signal of ['HUP', 'INT', 'TERM']) {
    assert.match(runWithToolchain, new RegExp(`trap .*${signal}`, 'u'));
  }
  assert.match(runWithToolchain, /PATH="\$selected_node_proxy_dir:\$PATH"/u);
  assert.match(runWithToolchain, /CI_SH_SELECTED_TOOLCHAIN_DIR="\$selected_node_proxy_dir"/u);
  assert.match(
    runWithToolchain,
    /PATH="\$CI_SH_SELECTED_TOOLCHAIN_DIR:\$PATH"/u,
    'the nested pnpm wrapper must re-prepend the selected node/proxy directory',
  );
  assert.match(runWithToolchain, /CI_SH_SELECTED_PNPM_BIN="\$pnpm_bin"/u);
  assert.match(runWithToolchain, /npm_config_scripts_prepend_node_path=false/u);
  assert.match(runWithToolchain, /--config\.script-shell=/u);

  // This executable fixture exercises the selected contributor runtime.
  // fixtures, not source-only assertions: an intentionally wrong PATH `node`
  // must be bypassed for the first pnpm shebang and its nested pnpm call.
  for (const label of ['node22']) {
    exerciseSelectedToolchain({ label, selectedNode: process.execPath });
  }
});

test('real pnpm lifecycle scripts keep the selected node and pnpm ahead of package-local bin shims', () => {
  exerciseRealPnpmLifecycle(process.execPath);
});
