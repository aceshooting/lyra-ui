import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCurrentCompatibilityContextSync } from './check-published-compatibility.mjs';
import { buildMigrationRuntime } from './build-migration-runtime.mjs';
import { emptyRenameLedger } from './lyra-rename-ledger.mjs';
import { buildMigrationContract, createMigrationRuntimeInventory, migrateText } from './migrate-wa.mjs';

export const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const packageDir = path.dirname(scriptDir);
export const fixtureDir = path.join(scriptDir, 'fixtures', 'lyra-renames');

export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const fixture = (name) => fs.readFileSync(path.join(fixtureDir, name), 'utf8');

export function syntheticInventory() {
  const inventory = readJson(path.join(scriptDir, 'fixtures', 'migrate-wa', 'inventory.json'));
  inventory.components.push(...readJson(path.join(fixtureDir, 'components.json')).components);
  return inventory;
}

export function syntheticLedger() {
  return readJson(path.join(fixtureDir, 'ledger.json'));
}

export function sampleDetailFields() {
  return [
    { tag: 'lr-details', event: 'lr-toggle', module: 'layout/details/details.class.ts', detailType: 'LyraDetailsToggleDetail', field: 'open',
      relation: 'equal', replacement: 'expanded', role: 'settled', notice: '/** @deprecated Use `expanded`, which carries the same value; removal not before 23.0.0. */',
      removalNotBefore: '23.0.0', observedIn: '22.0.0' },
    { tag: 'lr-dock-panel', event: 'lr-collapse-request', module: 'layout/dock-panel/dock-panel.class.ts', detailType: 'LyraDockPanelCollapseChangeDetail', field: 'collapsed',
      relation: 'inverse', replacement: 'expanded', role: 'request', notice: '/** @deprecated Use `expanded`, its inverse; removal not before 23.0.0. */',
      removalNotBefore: '23.0.0', observedIn: '22.0.0' },
  ];
}

export const inventory = syntheticInventory();
export const ledger = syntheticLedger();
export const contract = buildMigrationContract(inventory, { renameLedger: ledger });

export const checkedInventory = readJson(path.join(scriptDir, 'fixtures', 'component-inventory.json'));
export const checkedCompatibilityContext = readCurrentCompatibilityContextSync(packageDir, checkedInventory);
export const sharedTokens = new Set(Object.keys(readJson(path.join(packageDir, 'tokens', 'canonical-tokens.json')).tokens));

export const describeChanges = (entries) => entries.map((entry) =>
  `${entry.line}:${entry.column} ${entry.action} ${entry.upstreamMember} -> ${entry.target}`);
export const describeWarnings = (entries) => entries.map((entry) =>
  `${entry.line}:${entry.column} ${entry.warningCode} ${entry.upstreamMember}`);
export const warningIdentity = (entries) => entries.map((entry) => `${entry.line} ${entry.warningCode} ${entry.upstreamMember}`);

export function templateListener({ tag, event }) {
  const handler = '${handler}';
  return `<${tag} @${event}=${handler}></${tag}>`;
}

export const run = (text, file = 'probe.ts', runContract = contract) => migrateText(text, runContract, { file, origin: 'lyra-v21' });
export const rename = (profile, kind, from) => profile.renames.find((entry) => entry.kind === kind && entry.from === from);
export const panelOf = (target) => target.components.find((component) => component.tag === 'lr-sample-panel');

export function moduleMigrationFixture() {
  // v24 removes several export surfaces. The installed migration profile must still be exercised
  // from each member's verified published retirement record, not only the current metadata list.
  const records = Object.values(checkedCompatibilityContext.records)
    .filter((entry) => entry.key.scope === 'export' && entry.policy?.removalNotBefore === '24.0.0')
    .map((entry) => entry.policy)
    .sort((left, right) => {
      const a = [left.kind, left.module ?? '', left.name].join('\0');
      const b = [right.kind, right.module ?? '', right.name].join('\0');
      return a < b ? -1 : a > b ? 1 : 0;
    });
  const renameLedger = emptyRenameLedger();
  renameLedger.profiles[1].moduleReviews = records.map(({ kind, module, name }) => ({ kind, ...(module ? { module } : {}), name }))
    .sort((left, right) => {
      const a = [left.kind, left.module ?? '', left.name].join('\0');
      const b = [right.kind, right.module ?? '', right.name].join('\0');
      return a < b ? -1 : a > b ? 1 : 0;
    });
  return { records, renameLedger };
}

export function assertFinding(findings, pattern) {
  assert.ok(findings.some((finding) => pattern.test(finding)), `${pattern}: ${JSON.stringify(findings)}`);
}

export function invertedDefaultFixture() {
  const target = syntheticInventory();
  for (const section of ['attributes', 'properties']) {
    panelOf(target).surface[section].find((member) => member.name === 'arrow').default = false;
  }
  const renames = syntheticLedger();
  renames.profiles[0].defaults.push({ tag: 'lr-sample-panel', attribute: 'without-arrow', value: true });
  return { target, renames };
}

export function packagedCli(runtimeLedger = ledger, runtimeInventory = inventory, exportDeprecations = [], compatibilityContext = null) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-renames-cli-'));
  const cliDir = path.join(scratch, 'cli');
  fs.mkdirSync(cliDir);
  buildMigrationRuntime(scriptDir, cliDir);
  fs.writeFileSync(
    path.join(cliDir, 'migration-contract.json'),
    `${JSON.stringify(createMigrationRuntimeInventory(runtimeInventory, { renameLedger: runtimeLedger, exportDeprecations, compatibilityContext }))}\n`,
  );
  const invoke = (...args) =>
    spawnSync(process.execPath, [path.join(cliDir, 'migrate-wa.mjs'), ...args], { cwd: scratch, encoding: 'utf8' });
  return { scratch, invoke };
}

export const PACKAGE = '@aceshooting/lyra-ui';
const moduleEntry = (from, to, extra = {}) => ({ kind: 'module', from, to, ...extra, summary: 'Moved.', since: '27.0.0' });

export function globalsLedger(patch = (profile) => profile) {
  const value = syntheticLedger();
  const profile = value.profiles.find((entry) => entry.origin === 'lyra-v26');
  profile.globals = [
    { kind: 'export', module: '.', from: 'OldStatus', to: 'NewStatus', summary: 'One union.', since: '27.0.0' },
    { kind: 'locale-key', from: 'oldLabel', to: 'newLabel', summary: 'Shared key.', since: '27.0.0' },
    moduleEntry(`${PACKAGE}/data.json`, '@aceshooting/lyra-ide/data.json'),
    moduleEntry(`${PACKAGE}/locales/`, '@aceshooting/lyra-translations/', { prefix: true, except: [`${PACKAGE}/locales/keep/`] }),
  ];
  profile.rules = ['theme-scopes'];
  patch(profile);
  return value;
}
