import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { authorityFixture, loadChecker } from './peer-test-fixtures.mjs';

test('bounds child time and output, kills a hung process tree, and preserves primary cleanup errors', async () => {
  const {
    createConsumerFileMap,
    resolvePeerProfiles,
    runBoundedCommand,
    withTemporaryPeerWorkspace,
  } = await loadChecker();
  const root = await mkdtemp(join(tmpdir(), 'lyra-peer-process-security-'));
  try {
    const lateMarker = join(root, 'grandchild-survived');
    // The marker path travels as an argv, not interpolated into the constructed source: building
    // code from a value is the shape CodeQL js/bad-code-sanitization flags, and `process.argv[1]`
    // needs no escaping at all.
    const grandchild =
      "setTimeout(() => require('node:fs').writeFileSync(process.argv[1], 'late'), 600)";
    const parent = [
      "const { spawn } = require('node:child_process');",
      `spawn(process.execPath, ['-e', ${JSON.stringify(grandchild)}, ${JSON.stringify(lateMarker)}], { stdio: 'ignore' });`,
      'setInterval(() => {}, 1_000);',
    ].join('\n');
    await assert.rejects(
      runBoundedCommand({
        command: process.execPath,
        args: ['-e', parent],
        cwd: root,
        env: process.env,
        label: 'hung fixture',
        timeoutMs: 100,
        maxOutputBytes: 4_096,
      }),
      /hung fixture timed out/iu,
    );
    await new Promise((resolveWait) => setTimeout(resolveWait, 800));
    await assert.rejects(access(lateMarker), /ENOENT/u);

    if (process.platform !== 'win32') {
      const failedPidPath = join(root, 'failed-leader.pid');
      const failedMarker = join(root, 'failed-grandchild-survived');
      const failedGrandchild =
        "setTimeout(() => require('node:fs').writeFileSync(process.argv[1], 'late'), 600)";
      const failedParent = [
        "const { spawn } = require('node:child_process');",
        "const { writeFileSync } = require('node:fs');",
        `writeFileSync(${JSON.stringify(failedPidPath)}, String(process.pid));`,
        `spawn(process.execPath, ['-e', ${JSON.stringify(failedGrandchild)}, ${JSON.stringify(failedMarker)}], { stdio: 'ignore' });`,
        'setTimeout(() => process.exit(7), 20);',
      ].join('\n');
      let failedGroupPid;
      try {
        await assert.rejects(
          runBoundedCommand({
            command: process.execPath,
            args: ['-e', failedParent],
            cwd: root,
            env: process.env,
            label: 'nonzero tree fixture',
            timeoutMs: 2_000,
            maxOutputBytes: 4_096,
          }),
          /nonzero tree fixture failed with exit code 7/iu,
        );
        failedGroupPid = Number(await readFile(failedPidPath, 'utf8'));
        assert.throws(
          () => process.kill(-failedGroupPid, 0),
          (error) => error?.code === 'ESRCH',
        );
        await new Promise((resolveWait) => setTimeout(resolveWait, 800));
        await assert.rejects(access(failedMarker), /ENOENT/u);
      } finally {
        if (Number.isSafeInteger(failedGroupPid) && failedGroupPid > 0) {
          try {
            process.kill(-failedGroupPid, 'SIGKILL');
          } catch (error) {
            if (error?.code !== 'ESRCH') throw error;
          }
        }
      }

      const successfulMarker = join(root, 'successful-grandchild-survived');
      const successfulGrandchild =
        "setTimeout(() => require('node:fs').writeFileSync(process.argv[1], 'late'), 600)";
      const successfulParent = [
        "const { spawn } = require('node:child_process');",
        `spawn(process.execPath, ['-e', ${JSON.stringify(successfulGrandchild)}, ${JSON.stringify(successfulMarker)}], { stdio: 'ignore' }).unref();`,
        "process.stdout.write('success-output');",
      ].join('\n');
      assert.equal(
        await runBoundedCommand({
          capture: true,
          command: process.execPath,
          args: ['-e', successfulParent],
          cwd: root,
          env: process.env,
          label: 'successful tree fixture',
          timeoutMs: 2_000,
          maxOutputBytes: 4_096,
        }),
        'success-output',
      );
      await new Promise((resolveWait) => setTimeout(resolveWait, 800));
      await assert.rejects(access(successfulMarker), /ENOENT/u);
    }

    const browserHarnessRoot = join(root, 'browser-cleanup-harness');
    const browserHarnessModule = join(browserHarnessRoot, 'node_modules', 'playwright');
    await mkdir(join(browserHarnessRoot, 'dist'), { recursive: true });
    await mkdir(join(browserHarnessRoot, 'scripts'), { recursive: true });
    await mkdir(browserHarnessModule, { recursive: true });
    const authority = authorityFixture();
    const profile = resolvePeerProfiles(authority)[0];
    const tarballSpecifier =
      `http://127.0.0.1:43123/lyra-00000000-0000-4000-8000-000000000000-${'a'.repeat(64)}.tgz`;
    const browserRunner = createConsumerFileMap({
      authority,
      packageManager: 'npm',
      profile,
      tarballSpecifier,
    }).get('scripts/run-browser.mjs');
    await writeFile(join(browserHarnessRoot, 'dist', 'index.html'), '<!doctype html><title>fixture</title>');
    await writeFile(join(browserHarnessRoot, 'scripts', 'run-browser.mjs'), browserRunner);
    await writeFile(
      join(browserHarnessModule, 'package.json'),
      `${JSON.stringify({ name: 'playwright', type: 'module', exports: './index.mjs' })}\n`,
    );
    await writeFile(
      join(browserHarnessModule, 'index.mjs'),
      `export const chromium = {
  async launchServer() {
    return {
      async close() {},
      kill() { return new Promise(() => {}); },
      wsEndpoint() { return 'ws://fixture.invalid'; },
    };
  },
  async connect() {
    return {
      async close() { throw new Error('browser close sentinel'); },
      async newPage() { throw new Error('browser primary sentinel'); },
    };
  },
};
`,
    );
    await assert.rejects(
      runBoundedCommand({
        command: process.execPath,
        args: ['scripts/run-browser.mjs'],
        cwd: browserHarnessRoot,
        env: process.env,
        label: 'browser cleanup harness',
        timeoutMs: 500,
        maxOutputBytes: 16_384,
      }),
      (error) => {
        assert.match(error.message, /browser cleanup harness timed out/iu);
        assert.match(error.message, /browser primary sentinel/u);
        assert.match(error.message, /browser close sentinel/u);
        return true;
      },
    );

    await assert.rejects(
      runBoundedCommand({
        command: process.execPath,
        args: ['-e', "process.stdout.write('x'.repeat(8192))"],
        cwd: root,
        env: process.env,
        label: 'output fixture',
        timeoutMs: 2_000,
        maxOutputBytes: 1_024,
      }),
      /output fixture exceeded.*output limit/iu,
    );

    let workspace;
    const primaryError = new Error('primary profile failure');
    const cleanupError = new Error('forced cleanup diagnostic');
    await assert.rejects(
      withTemporaryPeerWorkspace(
        async (createdWorkspace) => {
          workspace = createdWorkspace;
          await writeFile(join(createdWorkspace, 'proof'), 'created');
          throw primaryError;
        },
        {
          removeWorkspace: async (createdWorkspace) => {
            await rm(createdWorkspace, { recursive: true, force: true });
            throw cleanupError;
          },
        },
      ),
      (error) => {
        assert.equal(error, primaryError);
        assert.equal(error.cleanupError, cleanupError);
        return true;
      },
    );
    await assert.rejects(access(workspace), /ENOENT/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('drains close, disposes command resources, bounds stuck Windows taskkill, and plans .cmd safely', async () => {
  const {
    createPortableSpawnPlan,
    runBoundedCommand,
    terminateProcessTree,
  } = await loadChecker();

  const windowsPlan = createPortableSpawnPlan(
    'C:\\Tools\\pnpm.CMD',
    ['install', 'C:\\Safe Path\\consumer'],
    {
      comspec: 'C:\\Windows\\System32\\cmd.exe',
      platform: 'win32',
    },
  );
  assert.equal(windowsPlan.command, 'C:\\Windows\\System32\\cmd.exe');
  assert.deepEqual(windowsPlan.args.slice(0, 4), ['/d', '/s', '/v:off', '/c']);
  assert.equal(
    windowsPlan.args[4],
    '""C:\\Tools\\pnpm.CMD" "install" "C:\\Safe Path\\consumer""',
  );
  assert.equal(windowsPlan.windowsVerbatimArguments, true);
  assert.equal(
    createPortableSpawnPlan('/usr/bin/node', ['--version'], { platform: 'linux' }).command,
    '/usr/bin/node',
  );
  for (const unsafe of [
    'bad&arg',
    'bad%PATH%',
    'bad!arg',
    'bad|arg',
    'bad<arg',
    'bad>arg',
    'bad^arg',
    'bad(arg',
    'bad)arg',
    'bad\rarg',
    'bad\narg',
    'bad\0arg',
    'bad"arg',
  ]) {
    assert.throws(
      () => createPortableSpawnPlan('C:\\Tools\\pnpm.cmd', [unsafe], {
        comspec: 'C:\\Windows\\System32\\cmd.exe',
        platform: 'win32',
      }),
      /unsafe.*cmd|metacharacter/iu,
    );
  }
  assert.throws(
    () => createPortableSpawnPlan('relative.cmd', [], {
      comspec: 'C:\\Windows\\System32\\cmd.exe',
      platform: 'win32',
    }),
    /unsafe.*cmd/iu,
  );
  assert.throws(
    () => createPortableSpawnPlan('C:\\Tools\\pnpm.cmd', [], {
      comspec: 'relative-cmd.exe',
      platform: 'win32',
    }),
    /unsafe.*ComSpec/iu,
  );

  const makeChild = (pid) => {
    const child = new EventEmitter();
    child.pid = pid;
    child.exitCode = null;
    child.signalCode = null;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.killCalls = [];
    child.unrefCalls = 0;
    child.kill = (signal) => {
      child.killCalls.push(signal);
      child.signalCode = signal;
      queueMicrotask(() => child.emit('close', null, signal));
      return true;
    };
    child.unref = () => {
      child.unrefCalls += 1;
    };
    return child;
  };

  const lateChild = makeChild(7001);
  let successfulTerminations = 0;
  const lateResult = runBoundedCommand(
    {
      capture: true,
      command: '/safe/node',
      args: [],
      cwd: resolve(tmpdir()),
      env: {},
      label: 'late close fixture',
      maxOutputBytes: 1_024,
      timeoutMs: 1_000,
    },
    {
      spawnImpl: () => lateChild,
      terminateTreeImpl: async () => {
        successfulTerminations += 1;
      },
    },
  );
  lateChild.stdout.write('before-');
  lateChild.emit('exit', 0, null);
  lateChild.stdout.write('after');
  lateChild.stdout.end();
  lateChild.stderr.end();
  lateChild.exitCode = 0;
  lateChild.emit('close', 0, null);
  assert.equal(await lateResult, 'before-after');
  assert.equal(successfulTerminations, process.platform === 'win32' ? 0 : 1);
  assert.equal(lateChild.listenerCount('close'), 0);
  assert.equal(lateChild.listenerCount('error'), 0);
  assert.equal(lateChild.stdout.listenerCount('data'), 0);
  assert.equal(lateChild.stderr.listenerCount('data'), 0);

  const timeoutChild = makeChild(7002);
  let terminationFinished = false;
  await assert.rejects(
    runBoundedCommand(
      {
        command: '/safe/node',
        args: [],
        cwd: resolve(tmpdir()),
        env: {},
        label: 'cleanup fixture',
        maxOutputBytes: 1_024,
        timeoutMs: 10,
      },
      {
        spawnImpl: () => timeoutChild,
        terminateTreeImpl: async (child) => {
          await new Promise((resolveWait) => setTimeout(resolveWait, 20));
          terminationFinished = true;
          child.signalCode = 'SIGKILL';
          child.emit('close', null, 'SIGKILL');
        },
      },
    ),
    /cleanup fixture timed out/iu,
  );
  assert.equal(terminationFinished, true);
  assert.equal(timeoutChild.listenerCount('close'), 0);
  assert.equal(timeoutChild.listenerCount('error'), 0);
  assert.equal(timeoutChild.stdout.listenerCount('data'), 0);
  assert.equal(timeoutChild.stderr.listenerCount('data'), 0);
  assert.equal(timeoutChild.stdout.destroyed, true);
  assert.equal(timeoutChild.stderr.destroyed, true);

  const preAborted = new AbortController();
  preAborted.abort(new Error('pre-abort sentinel'));
  let preAbortedSpawned = false;
  await assert.rejects(
    runBoundedCommand(
      {
        command: '/safe/node',
        args: [],
        cwd: resolve(tmpdir()),
        env: {},
        label: 'pre-abort fixture',
        maxOutputBytes: 1_024,
        signal: preAborted.signal,
        timeoutMs: 1_000,
      },
      { spawnImpl: () => { preAbortedSpawned = true; } },
    ),
    /aborted before spawn/iu,
  );
  assert.equal(preAbortedSpawned, false);

  const midAbort = new AbortController();
  const abortChild = makeChild(7005);
  let abortTerminations = 0;
  const abortResult = runBoundedCommand(
    {
      command: '/safe/node',
      args: [],
      cwd: resolve(tmpdir()),
      env: {},
      label: 'mid-abort fixture',
      maxOutputBytes: 1_024,
      signal: midAbort.signal,
      timeoutMs: 1_000,
    },
    {
      spawnImpl: () => abortChild,
      terminateTreeImpl: async (child) => {
        abortTerminations += 1;
        child.signalCode = 'SIGKILL';
        child.emit('close', null, 'SIGKILL');
      },
    },
  );
  midAbort.abort(new Error('mid-abort sentinel'));
  await assert.rejects(abortResult, /mid-abort fixture aborted/iu);
  assert.equal(abortTerminations, 1);

  const aggregateChild = makeChild(7006);
  const aggregateResult = runBoundedCommand(
    {
      command: '/safe/node',
      args: [],
      cwd: resolve(tmpdir()),
      env: {},
      label: 'aggregate output fixture',
      maxOutputBytes: 1_024,
      timeoutMs: 1_000,
    },
    {
      spawnImpl: () => aggregateChild,
      terminateTreeImpl: async (child) => child.emit('close', null, 'SIGKILL'),
    },
  );
  aggregateChild.stdout.write('o'.repeat(700));
  aggregateChild.stderr.write('e'.repeat(700));
  await assert.rejects(aggregateResult, /aggregate output fixture exceeded.*1024/iu);

  const cleanupChild = makeChild(7007);
  const cleanupFailure = new Error('termination cleanup sentinel');
  await assert.rejects(
    runBoundedCommand(
      {
        command: '/safe/node',
        args: [],
        cwd: resolve(tmpdir()),
        env: {},
        label: 'termination-error fixture',
        maxOutputBytes: 1_024,
        timeoutMs: 10,
      },
      {
        spawnImpl: () => cleanupChild,
        terminateTreeImpl: async (child) => {
          child.emit('close', null, 'SIGKILL');
          throw cleanupFailure;
        },
      },
    ),
    (error) => {
      assert.match(error.message, /termination-error fixture timed out/iu);
      assert.equal(error.cleanupError, cleanupFailure);
      return true;
    },
  );

  const posixTarget = makeChild(7008);
  let groupAlive = true;
  const groupSignals = [];
  await terminateProcessTree(posixTarget, 10, {
    killImpl: (pid, signal) => {
      assert.equal(pid, -7008);
      if (signal === 0) {
        if (groupAlive) return;
        const error = new Error('gone');
        error.code = 'ESRCH';
        throw error;
      }
      groupSignals.push(signal);
      if (signal === 'SIGTERM') {
        posixTarget.signalCode = signal;
        posixTarget.emit('close', null, signal);
      } else if (signal === 'SIGKILL') {
        groupAlive = false;
      }
    },
    platform: 'linux',
  });
  assert.deepEqual(groupSignals, ['SIGTERM', 'SIGKILL']);

  const target = makeChild(7003);
  const killer = makeChild(7004);
  let taskkillSpawn;
  killer.kill = (signal) => {
    killer.killCalls.push(signal);
    killer.signalCode = signal;
    queueMicrotask(() => killer.emit('close', null, signal));
    return true;
  };
  await assert.rejects(
    terminateProcessTree(target, 10, {
      platform: 'win32',
      spawnImpl: (command, args, options) => {
        taskkillSpawn = { args, command, options };
        return killer;
      },
      systemRoot: 'C:\\Windows',
    }),
    /taskkill helper did not complete successfully/iu,
  );
  assert.equal(taskkillSpawn.command, 'C:\\Windows\\System32\\taskkill.exe');
  assert.deepEqual(taskkillSpawn.args, ['/pid', '7003', '/t', '/f']);
  assert.deepEqual(taskkillSpawn.options, {
    detached: false,
    stdio: 'ignore',
    windowsHide: true,
  });
  assert.deepEqual(killer.killCalls, ['SIGKILL']);
  assert.deepEqual(target.killCalls, ['SIGKILL']);
  assert.equal(killer.listenerCount('close'), 0);
  assert.equal(killer.listenerCount('error'), 0);

  const successfulTarget = makeChild(7010);
  const successfulKiller = makeChild(7011);
  await terminateProcessTree(successfulTarget, 10, {
    platform: 'win32',
    spawnImpl: () => {
      queueMicrotask(() => successfulKiller.emit('close', 0, null));
      return successfulKiller;
    },
    systemRoot: 'C:\\Windows',
  });
  assert.deepEqual(successfulTarget.killCalls, ['SIGKILL']);

  const failedTarget = makeChild(7012);
  const failedKiller = makeChild(7013);
  await assert.rejects(
    terminateProcessTree(failedTarget, 10, {
      platform: 'win32',
      spawnImpl: () => {
        queueMicrotask(() => failedKiller.emit('close', 1, null));
        return failedKiller;
      },
      systemRoot: 'C:\\Windows',
    }),
    /taskkill helper did not complete successfully/iu,
  );
  assert.deepEqual(failedTarget.killCalls, ['SIGKILL']);

  const alreadyClosedTarget = makeChild(7014);
  const alreadyClosedKiller = makeChild(7015);
  await assert.rejects(
    terminateProcessTree(alreadyClosedTarget, 10, {
      platform: 'win32',
      spawnImpl: () => {
        queueMicrotask(() => {
          alreadyClosedTarget.exitCode = 0;
          alreadyClosedTarget.emit('close', 0, null);
          alreadyClosedKiller.emit('close', 1, null);
        });
        return alreadyClosedKiller;
      },
      systemRoot: 'C:\\Windows',
    }),
    /taskkill helper did not complete successfully/iu,
  );
  assert.deepEqual(alreadyClosedTarget.killCalls, []);

  const refusingTarget = makeChild(7016);
  const refusingKiller = makeChild(7017);
  refusingKiller.kill = (signal) => {
    refusingKiller.killCalls.push(signal);
    return false;
  };
  await assert.rejects(
    terminateProcessTree(refusingTarget, 10, {
      platform: 'win32',
      spawnImpl: () => refusingKiller,
      systemRoot: 'C:\\Windows',
    }),
    /taskkill helper did not complete successfully/iu,
  );
  assert.deepEqual(refusingKiller.killCalls, ['SIGKILL']);
  assert.equal(refusingKiller.unrefCalls, 1);

  const spawnFailureTarget = makeChild(7018);
  spawnFailureTarget.kill = () => {
    throw new Error('target kill throw sentinel');
  };
  await assert.rejects(
    terminateProcessTree(spawnFailureTarget, 10, {
      platform: 'win32',
      spawnImpl: () => {
        throw new Error('taskkill spawn throw sentinel');
      },
      systemRoot: 'C:\\Windows',
    }),
    (error) => {
      assert.match(error.message, /taskkill helper could not start/iu);
      assert.ok(error.cleanupError instanceof AggregateError);
      return true;
    },
  );
  assert.equal(spawnFailureTarget.unrefCalls, 1);

  const stuckTarget = makeChild(7019);
  const closedKiller = makeChild(7020);
  stuckTarget.kill = () => {
    throw new Error('target fallback throw sentinel');
  };
  await assert.rejects(
    terminateProcessTree(stuckTarget, 10, {
      platform: 'win32',
      spawnImpl: () => {
        queueMicrotask(() => closedKiller.emit('close', 0, null));
        return closedKiller;
      },
      systemRoot: 'C:\\Windows',
    }),
    /process tree did not close/iu,
  );
  assert.equal(stuckTarget.unrefCalls, 1);

  const permissionTarget = makeChild(7021);
  await assert.rejects(
    terminateProcessTree(permissionTarget, 10, {
      killImpl: () => {
        const error = new Error('group permission sentinel');
        error.code = 'EPERM';
        throw error;
      },
      platform: 'linux',
    }),
    /group permission sentinel/u,
  );
  assert.equal(permissionTarget.unrefCalls, 1);

  const invalidRootTarget = makeChild(7022);
  await assert.rejects(
    terminateProcessTree(invalidRootTarget, 10, {
      platform: 'win32',
      spawnImpl: () => {
        throw new Error('must not spawn with invalid SystemRoot');
      },
      systemRoot: 'relative-root',
    }),
    /safe absolute SystemRoot/iu,
  );
  assert.equal(invalidRootTarget.unrefCalls, 1);
});

test('exports isolated strict npm/pnpm command plans and validates both exact authorities', async () => {
  const { assertExecutionToolchain, createConsumerCommandPlan } = await loadChecker();
  const authority = authorityFixture();
  const hostileRoot = resolve(tmpdir(), 'lyra-peer-hostile-environment');
  const playwrightBrowsersPath = resolve(tmpdir(), 'ms-playwright');
  const existingXdgCache = resolve(tmpdir(), 'safe-existing-cache');
  const hostileUserConfig = join(hostileRoot, 'user.npmrc');
  const hostileEnvironment = {
    ...process.env,
    BASH_ENV: join(hostileRoot, 'inject.sh'),
    COREPACK_HOME: join(hostileRoot, 'untrusted-corepack'),
    DYLD_INSERT_LIBRARIES: join(hostileRoot, 'inject.dylib'),
    ENV: join(hostileRoot, 'inject.sh'),
    INIT_CWD: join(hostileRoot, 'untrusted-cwd'),
    LD_PRELOAD: join(hostileRoot, 'inject.so'),
    NPM_CONFIG_USERCONFIG: hostileUserConfig,
    NODE_OPTIONS: `--require=${join(hostileRoot, 'inject.cjs')}`,
    NODE_PATH: join(hostileRoot, 'injected-node-path'),
    PLAYWRIGHT_BROWSERS_PATH: playwrightBrowsersPath,
    PNPM_HOME: join(hostileRoot, 'untrusted-pnpm'),
    XDG_CACHE_HOME: existingXdgCache,
    LYRA_UNLISTED_CANARY: 'must-not-pass',
    npm_config_legacy_peer_deps: 'true',
    npm_config_force: 'true',
    npm_config_strict_peer_deps: 'false',
  };
  const workspace = resolve(tmpdir(), 'lyra-peer-plan-fixture');
  const plans = ['pnpm', 'npm'].map((packageManager) =>
    createConsumerCommandPlan({
      authority,
      baseEnvironment: hostileEnvironment,
      consumerRoot: join(workspace, 'consumers', 'chart-floor', packageManager),
      packageManager,
      profileId: 'chart-floor',
      workspace,
    }),
  );
  for (const [index, plan] of plans.entries()) {
    const packageManager = index === 0 ? 'pnpm' : 'npm';
    const install = plan.find(({ id }) => id === 'install');
    assert.ok(install);
    assert.equal(install.packageManager, packageManager);
    assert.ok(install.timeoutMs > 0);
    assert.ok(install.maxOutputBytes > 0);
    assert.notEqual(install.env.NPM_CONFIG_USERCONFIG, hostileUserConfig);
    assert.ok(install.env.NPM_CONFIG_USERCONFIG.startsWith(join(workspace, 'package-manager')));
    assert.ok(install.env.NPM_CONFIG_CACHE.startsWith(join(workspace, 'package-manager')));
    assert.equal(install.env.npm_config_legacy_peer_deps, 'false');
    assert.equal(install.env.npm_config_force, 'false');
    assert.equal(install.env.npm_config_strict_peer_deps, 'true');
    assert.equal(install.env.HOME, hostileEnvironment.HOME);
    assert.equal(install.env.PLAYWRIGHT_BROWSERS_PATH, playwrightBrowsersPath);
    assert.equal(install.env.XDG_CACHE_HOME, existingXdgCache);
    assert.ok(install.env.TMPDIR.startsWith(join(workspace, 'package-manager')));
    assert.ok(install.env.XDG_CONFIG_HOME.startsWith(join(workspace, 'package-manager')));
    for (const name of [
      'BASH_ENV',
      'COREPACK_HOME',
      'DYLD_INSERT_LIBRARIES',
      'ENV',
      'INIT_CWD',
      'LD_PRELOAD',
      'LYRA_UNLISTED_CANARY',
      'NODE_OPTIONS',
      'NODE_PATH',
      'PNPM_HOME',
    ]) {
      assert.equal(name in install.env, false, `${name} must not reach a consumer command`);
    }
    assert.ok(install.args.some((argument) => /strict-peer/u.test(argument)));
    assert.ok(install.args.some((argument) => /(?:legacy-peer-deps|force)=false/u.test(argument)));
    if (packageManager === 'pnpm') {
      assert.ok(install.args.includes('--config.auto-install-peers=false'));
      assert.ok(install.args.includes('--store-dir'));
      // `pnpm list` rejects install-only options outright ("Unknown option: 'store-dir'"), and the
      // tree it prints comes from the consumer's own node_modules, never the store.
      const tree = plan.find(({ id }) => id === 'dependency tree');
      assert.ok(tree, 'pnpm consumer plan must include a dependency tree stage');
      assert.equal(tree.args.includes('--store-dir'), false, 'pnpm list must not receive --store-dir');
    }
  }
  assert.notEqual(
    plans[0].find(({ id }) => id === 'install').env.NPM_CONFIG_CACHE,
    plans[1].find(({ id }) => id === 'install').env.NPM_CONFIG_CACHE,
  );

  const windowsInstall = createConsumerCommandPlan({
    authority,
    baseEnvironment: {
      HOME: 'C:\\Users\\fixture',
      HTTP_PROXY: 'http://proxy.fixture:8080',
      NODE_OPTIONS: '--require=C:\\inject.cjs',
      NO_PROXY: 'internal.fixture',
      Path: 'C:\\Tools',
      SystemRoot: 'C:\\Windows',
    },
    consumerRoot: 'C:\\peer-fixture\\consumers\\chart-floor\\npm',
    packageManagerCommands: {
      npm: 'C:\\Tools\\npm.cmd',
      pnpm: 'C:\\Tools\\pnpm.cmd',
    },
    packageManager: 'npm',
    platform: 'win32',
    profileId: 'chart-floor',
    workspace: 'C:\\peer-fixture',
  }).find(({ id }) => id === 'install');
  const windowsEnvironmentNames = Object.keys(windowsInstall.env).map((name) => name.toLowerCase());
  assert.equal(new Set(windowsEnvironmentNames).size, windowsEnvironmentNames.length);
  assert.equal(windowsInstall.command, 'C:\\Tools\\npm.cmd');
  assert.match(windowsInstall.command, /^[A-Z]:\\.*\.cmd$/iu);
  assert.equal(windowsInstall.env.HTTP_PROXY, 'http://proxy.fixture:8080');
  assert.equal('http_proxy' in windowsInstall.env, false);
  assert.equal(windowsInstall.env.NO_PROXY, 'internal.fixture,127.0.0.1,localhost');
  assert.equal('no_proxy' in windowsInstall.env, false);
  assert.equal('NODE_OPTIONS' in windowsInstall.env, false);
  assert.throws(
    () => createConsumerCommandPlan({
      authority,
      baseEnvironment: {
        HTTP_PROXY: 'http://first.fixture:8080',
        http_proxy: 'http://second.fixture:8080',
      },
      consumerRoot: 'C:\\peer-fixture\\consumers\\chart-floor\\npm',
      packageManagerCommands: {
        npm: 'C:\\Tools\\npm.cmd',
        pnpm: 'C:\\Tools\\pnpm.cmd',
      },
      packageManager: 'npm',
      platform: 'win32',
      profileId: 'chart-floor',
      workspace: 'C:\\peer-fixture',
    }),
    /ambiguous case-insensitive environment aliases/iu,
  );

  const versionByCommand = new Map([
    ['npm', '10.9.9'],
    ['pnpm', '12.4.2'],
  ]);
  await assertExecutionToolchain({
    actualNodeVersion: '22.23.2',
    authority,
    captureVersion: async (command) => versionByCommand.get(command),
    nvmrcText: '22.23.2\n',
    rootManifest: { packageManager: 'pnpm@12.4.2' },
  });
  await assertExecutionToolchain({
    actualNodeVersion: '22.23.2',
    authority,
    captureVersion: async (command) => versionByCommand.get(command),
    nvmrcText: '22.23.2\r\n',
    rootManifest: { packageManager: 'pnpm@12.4.2' },
  });
  await assert.rejects(
    assertExecutionToolchain({
      actualNodeVersion: '22.23.2',
      authority,
      captureVersion: async (command) => command === 'npm' ? '10.9.7' : '12.4.2',
      nvmrcText: '22.23.2\n',
      rootManifest: { packageManager: 'pnpm@12.4.2' },
    }),
    /requires npm 10\.9\.9.*10\.9\.7/iu,
  );
  await assert.rejects(
    assertExecutionToolchain({
      actualNodeVersion: '22.23.2',
      authority,
      captureVersion: async (command) => versionByCommand.get(command),
      nvmrcText: '22.23.2\n',
      rootManifest: { packageManager: 'pnpm@11.24.0' },
    }),
    /root packageManager.*pnpm@12\.4\.2/iu,
  );
});
