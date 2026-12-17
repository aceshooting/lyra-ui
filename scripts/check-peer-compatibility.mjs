import { realpathSync, statSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, posix as pathPosix, resolve, win32 as pathWin32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNvmrcVersion } from './check-node-version.mjs';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { PROFILE_IDS, stableVersion, validateAuthorityShape } from './peer-profiles.mjs';
import { withTemporaryPeerWorkspace, writeConsumerFiles } from './peer-workspace.mjs';
import { DEFAULT_COMMAND_OUTPUT_BYTES, runBoundedCommand } from './peer-command.mjs';
import { stagePeerTarball, withPeerTarballServer, verifyInstalledPeerInstallation } from './peer-tarball.mjs';
import { createConsumerFileMap } from './peer-consumer-files.mjs';
import {
  validatePeerCompatibilityDocuments,
  assertNoManagedPeerRangeRewrites,
  writeSynchronizedAuthority,
} from './peer-authority.mjs';
import { verifyConsumerTarballLock } from './peer-consumer-lock.mjs';

export { CANONICAL_MANAGED_PEER_RANGES, resolvePeerProfiles } from './peer-profiles.mjs';
export {
  parsePnpmLockState,
  parsePnpmLockImporter,
  verifyPnpmConsumerTarballLock,
} from './peer-pnpm-lock.mjs';
export { withTemporaryPeerWorkspace } from './peer-workspace.mjs';
export { terminateProcessTree, createPortableSpawnPlan, runBoundedCommand } from './peer-command.mjs';
export {
  inspectPeerTarballArchive,
  assertStagedTarballIntegrity,
  stagePeerTarball,
  withPeerTarballServer,
  verifyInstalledPeerInstallation,
} from './peer-tarball.mjs';
export { createConsumerFileMap } from './peer-consumer-files.mjs';
export {
  validatePeerCompatibilityDocuments,
  assertNoManagedPeerRangeRewrites,
  synchronizeAuthorityCurrentVersions,
  writeSynchronizedAuthority,
} from './peer-authority.mjs';
export { verifyConsumerTarballLock } from './peer-consumer-lock.mjs';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));
const packageRoot = join(repositoryRoot, 'packages', 'lyra-ui');
const authorityPath = join(repositoryRoot, 'scripts', 'peer-compatibility-profiles.json');
const packageManifestPath = join(packageRoot, 'package.json');
const lockfilePath = join(repositoryRoot, 'pnpm-lock.yaml');
function resolveWindowsExecutable(name) {
  const pathValue = process.env.Path ?? process.env.PATH;
  if (!pathValue) throw new Error(`Cannot resolve ${name} without Windows PATH.`);
  for (const directory of pathValue.split(';')) {
    if (!directory || /[\u0000\r\n]/u.test(directory)) continue;
    const candidate = pathWin32.resolve(directory, name);
    try {
      if (statSync(candidate).isFile()) return realpathSync(candidate);
    } catch {
      // Continue through the finite PATH authority.
    }
  }
  throw new Error(`Cannot resolve required Windows executable ${name}.`);
}

const pnpmCommand = process.platform === 'win32' ? resolveWindowsExecutable('pnpm.cmd') : 'pnpm';
const npmCommand = process.platform === 'win32' ? resolveWindowsExecutable('npm.cmd') : 'npm';
const binName = (name, platform = process.platform) => (platform === 'win32' ? `${name}.cmd` : name);
const COMMAND_TIMEOUTS = Object.freeze({
  browser: 120_000,
  build: 180_000,
  install: 600_000,
  list: 120_000,
  node: 120_000,
  // Standalone packing runs metadata generation, type generation and the full build via prepack.
  pack: 600_000,
  toolchain: 15_000,
  typescript: 180_000,
});

function runCommand(command, args, cwd, label, options = {}) {
  return runBoundedCommand({
    command,
    args,
    cwd,
    env: options.env ?? { ...process.env, CI: 'true' },
    label,
    maxOutputBytes: options.maxOutputBytes ?? DEFAULT_COMMAND_OUTPUT_BYTES,
    timeoutMs: options.timeoutMs ?? COMMAND_TIMEOUTS.node,
  });
}

function captureCommand(command, args, cwd, label, options = {}) {
  return runBoundedCommand({
    command,
    args,
    capture: true,
    cwd,
    env: options.env ?? { ...process.env, CI: 'true' },
    label,
    maxOutputBytes: options.maxOutputBytes ?? 64 * 1024,
    timeoutMs: options.timeoutMs ?? COMMAND_TIMEOUTS.toolchain,
  });
}

async function packLyraUi(destination) {
  await mkdir(destination, { recursive: true });
  const before = new Set((await readdir(destination)).filter((entry) => entry.endsWith('.tgz')));
  await runCommand(
    pnpmCommand,
    ['pack', '--pack-destination', destination],
    packageRoot,
    'Lyra UI peer-compatibility pack',
    { timeoutMs: COMMAND_TIMEOUTS.pack },
  );
  const created = (await readdir(destination)).filter(
    (entry) => entry.endsWith('.tgz') && !before.has(entry),
  );
  if (created.length !== 1) {
    throw new Error(
      `Peer-compatibility pack must create exactly one tarball; found ${created.join(', ') || 'none'}.`,
    );
  }
  return join(destination, created[0]);
}

async function verifyInstalledVersions(consumerRoot, versions) {
  for (const [name, expected] of Object.entries(versions)) {
    const manifestPath = join(consumerRoot, 'node_modules', ...name.split('/'), 'package.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (manifest.name !== name || manifest.version !== expected) {
      throw new Error(
        `Resolved ${name} as ${JSON.stringify(manifest.version)}; profile requires exact ${expected}.`,
      );
    }
  }
  const lyraManifest = JSON.parse(
    await readFile(join(consumerRoot, 'node_modules', '@aceshooting', 'lyra-ui', 'package.json'), 'utf8'),
  );
  if (lyraManifest.name !== '@aceshooting/lyra-ui') {
    throw new Error('Actual tarball did not install as @aceshooting/lyra-ui.');
  }
}

function isolatedPackageManagerEnvironment({
  baseEnvironment,
  packageManager,
  platform,
  profileId,
  workspace,
}) {
  const pathApi = platform === 'win32' ? pathWin32 : pathPosix;
  const isolationRoot = pathApi.join(workspace, 'package-manager', profileId, packageManager);
  const allowedNames = [
    'ALL_PROXY',
    'ComSpec',
    'HOME',
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'LANG',
    'LC_ALL',
    'LC_CTYPE',
    'NODE_EXTRA_CA_CERTS',
    'NO_PROXY',
    'PATH',
    'PATHEXT',
    'PLAYWRIGHT_BROWSERS_PATH',
    'SSL_CERT_DIR',
    'SSL_CERT_FILE',
    'SystemRoot',
    'TZ',
    'USERPROFILE',
    'WINDIR',
    'XDG_CACHE_HOME',
    'all_proxy',
    'https_proxy',
    'http_proxy',
    'no_proxy',
  ];
  const env = {};
  const sourceEntries = Object.entries(baseEnvironment).filter(([, value]) => typeof value === 'string');
  const caseInsensitive = platform === 'win32';
  const seenAllowedNames = new Set();
  for (const canonicalName of allowedNames) {
    const normalizedAllowedName = caseInsensitive ? canonicalName.toLowerCase() : canonicalName;
    if (seenAllowedNames.has(normalizedAllowedName)) continue;
    seenAllowedNames.add(normalizedAllowedName);
    const matches = sourceEntries.filter(([name]) =>
      caseInsensitive ? name.toLowerCase() === canonicalName.toLowerCase() : name === canonicalName,
    );
    if (matches.length > 1) {
      throw new Error(`Ambiguous case-insensitive environment aliases for ${canonicalName}.`);
    }
    if (matches.length === 1) env[canonicalName] = matches[0][1];
  }
  for (const pathName of ['PLAYWRIGHT_BROWSERS_PATH', 'XDG_CACHE_HOME']) {
    if (
      env[pathName] !== undefined &&
      (!pathApi.isAbsolute(env[pathName]) || /[\u0000\r\n]/u.test(env[pathName]))
    ) {
      throw new Error(`${pathName} must be one safe absolute path when provided.`);
    }
  }
  const temporaryDirectory = pathApi.join(isolationRoot, 'tmp');
  const noProxy = [env.NO_PROXY, env.no_proxy, '127.0.0.1', 'localhost']
    .filter(Boolean)
    .join(',');
  const proxyBypass = caseInsensitive
    ? { NO_PROXY: noProxy }
    : { NO_PROXY: noProxy, no_proxy: noProxy };
  return {
    env: Object.freeze({
      ...env,
      CI: 'true',
      NPM_CONFIG_CACHE: pathApi.join(isolationRoot, 'cache'),
      NPM_CONFIG_GLOBALCONFIG: pathApi.join(isolationRoot, 'global.npmrc'),
      NPM_CONFIG_PREFIX: pathApi.join(isolationRoot, 'prefix'),
      NPM_CONFIG_USERCONFIG: pathApi.join(isolationRoot, 'user.npmrc'),
      ...proxyBypass,
      TEMP: temporaryDirectory,
      TMP: temporaryDirectory,
      TMPDIR: temporaryDirectory,
      XDG_CONFIG_HOME: pathApi.join(isolationRoot, 'xdg-config'),
      XDG_DATA_HOME: pathApi.join(isolationRoot, 'xdg-data'),
      XDG_STATE_HOME: pathApi.join(isolationRoot, 'xdg-state'),
      npm_config_audit: 'false',
      npm_config_auto_install_peers: 'false',
      npm_config_force: 'false',
      npm_config_fund: 'false',
      npm_config_ignore_scripts: 'true',
      npm_config_legacy_peer_deps: 'false',
      npm_config_strict_peer_dependencies: 'true',
      npm_config_strict_peer_deps: 'true',
      npm_config_update_notifier: 'false',
    }),
    isolationRoot,
    storeDirectory: pathApi.join(isolationRoot, 'pnpm-store'),
  };
}

export function createConsumerCommandPlan({
  authority,
  baseEnvironment = process.env,
  consumerRoot,
  packageManagerCommands = Object.freeze({ npm: npmCommand, pnpm: pnpmCommand }),
  packageManager,
  platform = process.platform,
  profileId,
  workspace,
}) {
  validateAuthorityShape(authority);
  if (packageManager !== 'pnpm' && packageManager !== 'npm') {
    throw new Error(`Consumer package manager must be pnpm or npm; found ${JSON.stringify(packageManager)}.`);
  }
  const pathApi = platform === 'win32' ? pathWin32 : pathPosix;
  if (!pathApi.isAbsolute(consumerRoot) || !pathApi.isAbsolute(workspace)) {
    throw new Error('Consumer command-plan paths must be absolute.');
  }
  if (!PROFILE_IDS.includes(profileId)) throw new Error(`Unknown peer profile ${JSON.stringify(profileId)}.`);
  const { env, isolationRoot, storeDirectory } = isolatedPackageManagerEnvironment({
    baseEnvironment,
    packageManager,
    platform,
    profileId,
    workspace,
  });
  const label = `${profileId}/${packageManager}`;
  const command = packageManagerCommands[packageManager];
  if (typeof command !== 'string' || command.length === 0) {
    throw new Error(`Consumer command plan has no ${packageManager} executable.`);
  }
  if (
    platform === 'win32' &&
    (!pathWin32.isAbsolute(command) || !/\.(?:cmd|bat)$/iu.test(command))
  ) {
    throw new Error(`Windows consumer command plan requires an absolute cmd shim for ${packageManager}.`);
  }
  const installArgs = packageManager === 'pnpm'
    ? [
        'install',
        '--ignore-scripts',
        '--strict-peer-dependencies',
        '--config.auto-install-peers=false',
        '--config.force=false',
        '--config.strict-peer-dependencies=true',
        '--store-dir',
        storeDirectory,
      ]
    : [
        'install',
        '--ignore-scripts',
        '--strict-peer-deps',
        '--legacy-peer-deps=false',
        '--force=false',
        '--no-audit',
        '--no-fund',
      ];
  // `pnpm list` reads the consumer's own node_modules and lockfile; install-only options such as
  // `--store-dir` are rejected as unknown by the list command.
  const listArgs = packageManager === 'pnpm'
    ? [
        'list',
        '--depth',
        '0',
        '--config.auto-install-peers=false',
        '--config.force=false',
      ]
    : ['ls', '--depth=0', '--strict-peer-deps', '--legacy-peer-deps=false', '--force=false'];
  const stage = (id, stageCommand, args, timeoutMs) => Object.freeze({
    args: Object.freeze(args),
    command: stageCommand,
    cwd: consumerRoot,
    env,
    id,
    isolationRoot,
    label: `${label} ${id}`,
    maxOutputBytes: DEFAULT_COMMAND_OUTPUT_BYTES,
    packageManager,
    timeoutMs,
  });
  return Object.freeze([
    stage('install', command, installArgs, COMMAND_TIMEOUTS.install),
    stage('dependency tree', command, listArgs, COMMAND_TIMEOUTS.list),
    stage(
      'TypeScript contract',
      pathApi.join(consumerRoot, 'node_modules', '.bin', binName('tsc', platform)),
      ['--noEmit', '--skipLibCheck', 'false', '-p', 'tsconfig.json'],
      COMMAND_TIMEOUTS.typescript,
    ),
    stage(
      'Vite production build',
      pathApi.join(consumerRoot, 'node_modules', '.bin', binName('vite', platform)),
      ['build', '--config', 'vite.config.mjs'],
      COMMAND_TIMEOUTS.build,
    ),
    stage('Node capability contract', process.execPath, ['src/node-contract.mjs'], COMMAND_TIMEOUTS.node),
    stage(
      'Chromium capability/security contract',
      process.execPath,
      ['scripts/run-browser.mjs'],
      COMMAND_TIMEOUTS.browser,
    ),
  ]);
}

async function materializePackageManagerIsolation(plan) {
  const install = plan.find(({ id }) => id === 'install');
  await mkdir(install.isolationRoot, { recursive: true, mode: 0o700 });
  await Promise.all([
    mkdir(install.env.NPM_CONFIG_CACHE, { recursive: true, mode: 0o700 }),
    mkdir(install.env.NPM_CONFIG_PREFIX, { recursive: true, mode: 0o700 }),
    mkdir(install.env.TMPDIR, { recursive: true, mode: 0o700 }),
    mkdir(install.env.XDG_CONFIG_HOME, { recursive: true, mode: 0o700 }),
    mkdir(install.env.XDG_DATA_HOME, { recursive: true, mode: 0o700 }),
    mkdir(install.env.XDG_STATE_HOME, { recursive: true, mode: 0o700 }),
    mkdir(join(install.isolationRoot, 'pnpm-store'), { recursive: true, mode: 0o700 }),
    writeFile(install.env.NPM_CONFIG_USERCONFIG, '', { flag: 'wx', mode: 0o600 }),
    writeFile(install.env.NPM_CONFIG_GLOBALCONFIG, '', { flag: 'wx', mode: 0o600 }),
  ]);
}

async function runConsumer({ authority, packageManager, profile, stagedTarball, transport, workspace }) {
  const consumerRoot = join(workspace, 'consumers', profile.id, packageManager);
  const label = `${profile.id}/${packageManager}`;
  const tarballUrl = transport.specifierFor(label);
  const files = createConsumerFileMap({
    authority,
    packageManager,
    profile,
    tarballSpecifier: tarballUrl,
  });
  await writeConsumerFiles(consumerRoot, files);
  const plan = createConsumerCommandPlan({
    authority,
    consumerRoot,
    packageManager,
    profileId: profile.id,
    workspace,
  });
  await materializePackageManagerIsolation(plan);
  for (const stage of plan) {
    await runBoundedCommand(stage);
    if (stage.id === 'install') {
      transport.assertConsumed(label);
      await verifyConsumerTarballLock(
        consumerRoot,
        packageManager,
        tarballUrl,
        stagedTarball,
        { authority, profile },
      );
      await verifyInstalledPeerInstallation(
        join(consumerRoot, 'node_modules', '@aceshooting', 'lyra-ui'),
        stagedTarball,
      );
    } else if (stage.id === 'dependency tree') {
      await verifyInstalledVersions(consumerRoot, profile.versions);
    }
  }
  console.log(`Peer compatibility profile passed: ${label}.`);
}

export async function assertExecutionToolchain({
  actualNodeVersion = process.versions.node,
  authority,
  captureVersion = (command, label) =>
    captureCommand(command, ['--version'], repositoryRoot, label, {
      timeoutMs: COMMAND_TIMEOUTS.toolchain,
    }),
  nvmrcText,
  rootManifest,
}) {
  validateAuthorityShape(authority);
  const source = nvmrcText ?? await readFile(join(repositoryRoot, '.nvmrc'), 'utf8');
  const nvmrc = parseNvmrcVersion(source);
  stableVersion(nvmrc, '.nvmrc Node authority');
  if (actualNodeVersion !== nvmrc) {
    throw new Error(
      `Peer compatibility must run with exact .nvmrc Node ${nvmrc}; active Node is ${actualNodeVersion}.`,
    );
  }
  const expectedPnpm = authority.packageManagers.pnpm;
  if (rootManifest?.packageManager !== `pnpm@${expectedPnpm}`) {
    throw new Error(
      `Root packageManager must match authority pnpm@${expectedPnpm}; found ${JSON.stringify(rootManifest?.packageManager)}.`,
    );
  }
  const [actualPnpm, actualNpm] = await Promise.all([
    captureVersion(pnpmCommand, 'pnpm version check'),
    captureVersion(npmCommand, 'npm version check'),
  ]);
  if (actualPnpm !== expectedPnpm) {
    throw new Error(`Peer compatibility requires pnpm ${expectedPnpm}; active pnpm is ${actualPnpm}.`);
  }
  const expectedNpm = authority.packageManagers.npm;
  if (actualNpm !== expectedNpm) {
    throw new Error(`Peer compatibility requires npm ${expectedNpm}; active npm is ${actualNpm}.`);
  }
}

export async function runPeerConsumers(profiles, operation) {
  const cases = profiles.flatMap((profile) =>
    ['pnpm', 'npm'].map((packageManager) => ({ profile, packageManager })),
  );
  const failures = [];
  let nextCase = 0;
  const worker = async () => {
    while (nextCase < cases.length) {
      const index = nextCase;
      nextCase += 1;
      const consumer = cases[index];
      try {
        await operation(consumer);
      } catch (error) {
        failures[index] = { error, label: `${consumer.profile.id}/${consumer.packageManager}` };
      }
    }
  };
  // Workers retain each failure so both finish before their shared resources can be cleaned up.
  await Promise.all([worker(), worker()]);
  const rejected = failures.filter(Boolean);
  if (rejected.length > 0) {
    const details = rejected.map(({ error, label }) =>
      `${label}: ${error instanceof Error ? error.message : String(error)}`,
    );
    throw new AggregateError(
      rejected.map(({ error }) => error),
      `Peer compatibility consumers failed:\n${details.join('\n')}`,
    );
  }
}

async function runAllProfiles({ authority, packageManifest, profiles, tarball: suppliedTarball }) {
  await withTemporaryPeerWorkspace(async (workspace) => {
    const sourceTarball = suppliedTarball
      ? resolve(suppliedTarball)
      : await packLyraUi(join(workspace, 'packages'));
    const stagedTarball = await stagePeerTarball({
      expectedPackage: {
        name: packageManifest.name,
        version: packageManifest.version,
      },
      sourcePath: sourceTarball,
      workspace,
    });
    await withPeerTarballServer(stagedTarball, async (transport) => {
      await runPeerConsumers(profiles, ({ profile, packageManager }) => runConsumer({
        authority,
        packageManager,
        profile,
        stagedTarball,
        transport,
        workspace,
      }));
    });
    console.log('All four peer-compatibility profiles passed through strict pnpm and npm consumers.');
  });
}

export function parsePeerCompatibilityArguments(args) {
  const parsed = { mode: 'run', tarball: undefined, beforeManifest: undefined };
  const seen = new Set();
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (seen.has(argument)) throw new Error(`Peer-compatibility argument ${argument} may appear only once.`);
    seen.add(argument);
    if (argument === '--tarball') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) throw new Error('--tarball requires one path.');
      parsed.tarball = value;
      index += 1;
      continue;
    }
    if (argument === '--check-authority') {
      if (parsed.mode !== 'run') throw new Error('Peer-compatibility modes are mutually exclusive.');
      parsed.mode = 'check';
      continue;
    }
    if (argument === '--write-current-versions') {
      if (parsed.mode !== 'run') throw new Error('Peer-compatibility modes are mutually exclusive.');
      parsed.mode = 'write-current';
      continue;
    }
    if (argument === '--check-managed-peer-rewrites') {
      if (parsed.mode !== 'run') throw new Error('Peer-compatibility modes are mutually exclusive.');
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('--check-managed-peer-rewrites requires the before-upgrade package.json path.');
      }
      parsed.mode = 'check-rewrites';
      parsed.beforeManifest = value;
      index += 1;
      continue;
    }
    throw new Error(`Unknown peer-compatibility argument ${argument}.`);
  }
  if (parsed.tarball && parsed.mode !== 'run') {
    throw new Error('--tarball is valid only for an actual profile run.');
  }
  return parsed;
}

async function readRepositoryDocuments() {
  const [authorityText, packageManifestText, lockfileText, rootManifestText] = await Promise.all([
    readFile(authorityPath, 'utf8'),
    readFile(packageManifestPath, 'utf8'),
    readFile(lockfilePath, 'utf8'),
    readFile(join(repositoryRoot, 'package.json'), 'utf8'),
  ]);
  return {
    authority: JSON.parse(authorityText),
    authorityText,
    lockfileText,
    packageManifest: JSON.parse(packageManifestText),
    rootManifest: JSON.parse(rootManifestText),
  };
}

async function main() {
  const options = parsePeerCompatibilityArguments(process.argv.slice(2));
  const documents = await readRepositoryDocuments();
  if (options.mode === 'check-rewrites') {
    const beforeManifest = JSON.parse(await readFile(resolve(options.beforeManifest), 'utf8'));
    assertNoManagedPeerRangeRewrites({
      authority: documents.authority,
      beforeManifest,
      afterManifest: documents.packageManifest,
    });
    console.log('Authority-managed peer ranges were not rewritten; dev-pin changes are permitted.');
    return;
  }
  if (options.mode === 'write-current') {
    await writeSynchronizedAuthority({
      authority: documents.authority,
      authorityPath,
      authorityText: documents.authorityText,
      lockfileText: documents.lockfileText,
      packageManifest: documents.packageManifest,
      rootManifest: documents.rootManifest,
    });
    console.log('Peer-compatibility current versions now match dev-range bases and lock resolutions.');
    return;
  }

  const validated = validatePeerCompatibilityDocuments(documents);
  if (options.mode === 'check') {
    console.log('Peer-compatibility authority matches package metadata and the current lock.');
    return;
  }
  await assertExecutionToolchain({
    authority: documents.authority,
    rootManifest: documents.rootManifest,
  });
  await runAllProfiles({
    authority: validated.authority,
    packageManifest: validated.packageManifest,
    profiles: validated.profiles,
    tarball: options.tarball,
  });
}

const isMain = isMainModule(import.meta.url);
/**
 * Strips environment-variable VALUES out of text bound for the log. A fatal error here can carry
 * an env-derived path (this script resolves Windows executables by walking `PATH`), and on CI the
 * same environment holds registry tokens and signing secrets, so a stack trace is the last place
 * either should surface -- CodeQL js/clear-text-logging flags exactly that flow. Values shorter
 * than eight characters are left alone: `CI=true`-style flags carry nothing sensitive, and
 * redacting them would corrupt ordinary prose in the message.
 */
const LOGGABLE_LOCATION_VARIABLES = new Set([
  'HOME',
  'INIT_CWD',
  'OLDPWD',
  'PWD',
  'TMPDIR',
]);

function redactEnvironmentValues(text) {
  let redacted = text;
  for (const [name, value] of Object.entries(process.env)) {
    if (typeof value !== 'string' || value.length < 8) continue;
    // The working directory and friends are not secrets, and blanking them turns every stack frame
    // into `<PWD>/scripts/...`, which is exactly the context a reader needs. `PATH` is deliberately
    // NOT in this set: it is the value this script walks to resolve Windows executables, and it is
    // the flow that put a resolved path into a logged stack in the first place.
    if (LOGGABLE_LOCATION_VARIABLES.has(name)) continue;
    if (!redacted.includes(value)) continue;
    redacted = redacted.split(value).join(`<${name}>`);
  }
  return redacted;
}

if (isMain) {
  main().catch((error) => {
    const detail = error instanceof Error ? error.stack ?? error.message : String(error);
    console.error(redactEnvironmentValues(detail));
    process.exitCode = 1;
  });
}
