#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { collectRepositoryEventContracts } from './check-event-contracts.mjs';
import {
  cemEventsByTagFromManifest,
  findUncontainedChildEvents,
  loadSharedContainmentConstants,
} from './event-contract-child-containment.mjs';
import { isMainModule } from './is-main-module.mjs';
import { parseCheckerCliOptions } from './lib/checker-cli.mjs';

const defaultPackageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function siblingRenderHelpers(componentSourceFile, packageDir) {
  const dir = path.dirname(componentSourceFile);
  if (!existsSync(dir)) return [];
  const helpers = [];
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith('.ts') || /\.(?:class|test|stories|styles|d)\.ts$/.test(entry)) continue;
    const full = path.join(dir, entry);
    if (full === componentSourceFile) continue;
    const source = readFileSync(full, 'utf8');
    if (!source.includes('html`') && !source.includes('staticHtml`')) continue;
    helpers.push({
      file: path.relative(packageDir, full).split(path.sep).join('/'),
      source,
    });
  }
  return helpers;
}

/**
 * Scan all custom elements in `packageDir` for uncontained composed child `<lr-*>` events.
 */
export function analyzeChildEventContainment({
  packageDir = defaultPackageDir,
  manifestPath = path.join(packageDir, 'custom-elements.json'),
  baselinePath,
} = {}) {
  const absolutePackageDir = path.resolve(packageDir);
  const manifest = JSON.parse(readFileSync(path.resolve(manifestPath), 'utf8'));
  const cemEventsByTag = cemEventsByTagFromManifest(manifest);
  const importedConstants = loadSharedContainmentConstants(absolutePackageDir);
  const { components } = collectRepositoryEventContracts(absolutePackageDir, manifest);

  const allFindings = [];
  for (const component of components) {
    const absFile = path.join(absolutePackageDir, component.sourceFile);
    if (!existsSync(absFile)) continue;
    const source = readFileSync(absFile, 'utf8');
    const helperSources = siblingRenderHelpers(absFile, absolutePackageDir);
    const findings = findUncontainedChildEvents({
      source,
      file: component.sourceFile,
      parentTag: component.tag,
      parentEventMapEvents: component.effectiveEventMapEvents,
      cemEventsByTag,
      importedConstants,
      helperSources,
    });
    allFindings.push(...findings);
  }

  const keyOf = (item) => `${item.code}:${item.file}:${item.childTag ?? ''}:${item.event}`;
  const baseline = baselinePath && existsSync(baselinePath)
    ? new Set(JSON.parse(readFileSync(baselinePath, 'utf8')))
    : null;
  const findings = baseline ? allFindings.filter((item) => !baseline.has(keyOf(item))) : allFindings;
  const presentKeys = new Set(allFindings.map(keyOf));
  const staleBaseline = baseline ? [...baseline].filter((key) => !presentKeys.has(key)).sort() : [];

  return {
    findings,
    allFindings,
    staleBaseline,
    stats: {
      components: components.length,
      findings: findings.length,
      totalFindings: allFindings.length,
    },
  };
}

function runCli() {
  const { packageDir, baselinePath, writeBaselinePath, reportOnly } = parseCheckerCliOptions(defaultPackageDir);
  const { findings, allFindings, staleBaseline, stats } = analyzeChildEventContainment({
    packageDir,
    baselinePath,
  });

  if (writeBaselinePath) {
    const keys = [...new Set(allFindings.map((item) => `${item.code}:${item.file}:${item.childTag ?? ''}:${item.event}`))].sort();
    writeFileSync(writeBaselinePath, `${JSON.stringify(keys, null, 2)}\n`);
    console.log(`Wrote ${keys.length} child-event-containment baseline entries to ${writeBaselinePath}.`);
    return;
  }

  if (findings.length > 0 || staleBaseline.length > 0) {
    const out = reportOnly ? console.log : console.error;
    if (findings.length > 0) {
      out(`Child event containment check found ${findings.length} finding(s):`);
      for (const finding of findings) out(`- [${finding.code}] ${finding.message}`);
    }
    if (staleBaseline.length > 0) {
      out(`Baseline has ${staleBaseline.length} stale entry(ies):`);
      for (const key of staleBaseline) out(`- ${key}`);
    }
    if (!reportOnly) process.exitCode = 1;
    return;
  }

  console.log(`Child event containment check passed across ${stats.components} component(s).`);
}

if (isMainModule(import.meta.url)) runCli();
