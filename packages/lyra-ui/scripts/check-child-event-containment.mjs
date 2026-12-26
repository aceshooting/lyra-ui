#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { collectRepositoryEventContracts } from './check-event-contracts.mjs';
import {
  cemEventsByTagFromManifest,
  eventListConstants,
  findUncontainedChildEvents,
  loadSharedContainmentConstants,
} from './event-contract-child-containment.mjs';
import { resolveImportFile } from './event-contract-graph.mjs';
import { isMainModule } from './is-main-module.mjs';
import { parseProgram } from './lib/ast.mjs';
import { parseCheckerCliOptions } from './lib/checker-cli.mjs';
import { runtimeModuleEdges } from './lib/runtime-module-edges.mjs';

const defaultPackageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The render helpers a component module reaches through value imports inside its own directory, and
 * the event-list constants its direct imports declare. Another component's `*.class.ts` is not a
 * helper, and a file nothing here imports belongs to a sibling component.
 */
function componentImports(componentSourceFile, packageDir, sharedConstants) {
  const dir = path.dirname(componentSourceFile);
  const helpers = [];
  const constants = new Map(sharedConstants);
  const seen = new Set([componentSourceFile]);
  const queue = [componentSourceFile];
  while (queue.length > 0) {
    const importer = queue.shift();
    const program = parseProgram(importer, readFileSync(importer, 'utf8'));
    for (const edge of runtimeModuleEdges(program)) {
      const file = edge.specifier.startsWith('.') ? resolveImportFile(importer, edge.specifier) : null;
      if (!file || !existsSync(file)) continue;
      const source = readFileSync(file, 'utf8');
      if (importer === componentSourceFile && edge.bindings.length > 0) {
        const declared = eventListConstants(file, source, sharedConstants);
        for (const name of edge.bindings) {
          if (declared.has(name)) constants.set(name, declared.get(name));
        }
      }
      if (seen.has(file) || path.dirname(file) !== dir || /\.(?:class|styles)\.ts$/.test(file)) continue;
      seen.add(file);
      queue.push(file);
      if (!source.includes('html`') && !source.includes('staticHtml`')) continue;
      helpers.push({ file: path.relative(packageDir, file).split(path.sep).join('/'), source });
    }
  }
  return { helpers, constants };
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
  const sharedConstants = loadSharedContainmentConstants(absolutePackageDir);
  const { components } = collectRepositoryEventContracts(absolutePackageDir, manifest);

  const allFindings = [];
  for (const component of components) {
    const absFile = path.join(absolutePackageDir, component.sourceFile);
    if (!existsSync(absFile)) continue;
    const source = readFileSync(absFile, 'utf8');
    const { helpers, constants } = componentImports(absFile, absolutePackageDir, sharedConstants);
    const findings = findUncontainedChildEvents({
      source,
      file: component.sourceFile,
      parentTag: component.tag,
      parentEventMapEvents: component.effectiveEventMapEvents,
      cemEventsByTag,
      importedConstants: constants,
      helperSources: helpers,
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
