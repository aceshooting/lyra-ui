#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { isMainModule } from './is-main-module.mjs';

const KINDS = {
  tests: { file: 'test-file-costs.json', key: 'file', seconds: (record) => record.deltaMs / 1000 },
  lint: { file: 'lint-command-costs.json', key: 'command', seconds: (record) => record.seconds },
};
const tablePath = (kind) => new URL(`./fixtures/${KINDS[kind].file}`, import.meta.url);

const median = (values) => {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

// Files per coverage session (coverage-shard-runner.mjs), and the split it runs: even, so no session is a tiny remainder.
export const MAX_FILES_PER_COVERAGE_SESSION = 140;
export function coverageSessions(files) {
  const size = Math.ceil(files.length / Math.ceil(files.length / MAX_FILES_PER_COVERAGE_SESSION));
  return Array.from({ length: Math.ceil(files.length / size) }, (_unused, index) => files.slice(index * size, (index + 1) * size));
}

function parseReport(kind, text) {
  const { key, seconds } = KINDS[kind];
  const records = text.split('\n').filter((entry) => entry.trim()).map((line) => {
    const record = JSON.parse(line);
    const value = seconds(record);
    if (typeof record[key] !== 'string' || !record[key] || !Number.isFinite(value) || value < 0) {
      throw new TypeError(`Invalid ${kind} timing record: ${line}`);
    }
    return [record[key], value];
  });
  // The last file of a session also carries about ten seconds of session teardown.
  return kind === 'tests' && records.length > MAX_FILES_PER_COVERAGE_SESSION
    ? coverageSessions(records).flatMap((session) => session.slice(0, -1))
    : records;
}

const sum = (values) => values.reduce((total, value) => total + value, 0);

/**
 * Per-key seconds from WTR_TIMING_REPORT (`tests`) or LINT_TIMING_REPORT (`lint`) JSON lines. Pass every
 * shard's report of several runs. Hosted runners differ in speed by up to 40%, so each report is divided
 * by its runner's speed, estimated from the files it shares with other reports; a file then costs the
 * median of its observations, because one slow run would dominate a maximum.
 */
export function costsFromTimingReports(kind, texts) {
  const reports = texts.map((text) => parseReport(kind, text)).filter((report) => report.length > 0);
  if (reports.length === 0) throw new Error(`No ${kind} timing records.`);
  let speeds = reports.map(() => 1);
  let table;
  // Alternates between costs and speeds; it settles within a few rounds.
  for (let round = 0; round < 10; round += 1) {
    const observations = new Map();
    for (const [index, report] of reports.entries()) {
      for (const [name, value] of report) {
        if (!observations.has(name)) observations.set(name, []);
        observations.get(name).push(value / speeds[index]);
      }
    }
    table = new Map([...observations].map(([name, values]) => [name, median(values)]));
    const next = reports.map((report) => sum(report.map(([, value]) => value)) / (sum(report.map(([name]) => table.get(name))) || 1) || 1);
    const middle = median(next);
    speeds = next.map((speed) => speed / middle);
  }
  return Object.fromEntries([...table]
    .map(([name, value]) => [name, Math.max(0.1, Math.round(value * 10) / 10)])
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)));
}

// A table error of this size makes one shard visibly longer than the others.
const STALE_COST_SECONDS = 20;

/** Entries whose time in these reports, at the runner's usual speed, is far from the committed cost. */
export function staleCosts(kind, texts, { costs, fallback } = readCosts(kind)) {
  return texts.map((text) => parseReport(kind, text)).flatMap((report) => {
    const ratios = report.filter(([name]) => costs.get(name) >= 1).map(([name, value]) => value / costs.get(name));
    const speed = ratios.length > 0 ? median(ratios) : 1;
    return report.map(([name, value]) => ({
      name, measured: Math.round(value / speed), cost: costs.get(name) ?? fallback, listed: costs.has(name),
    }));
  }).filter(({ measured, cost }) => Math.abs(measured - cost) >= STALE_COST_SECONDS && Math.max(measured, cost) >= 2 * Math.min(measured, cost))
    .sort((left, right) => Math.abs(right.measured - right.cost) - Math.abs(left.measured - left.cost));
}

/** The committed table as a Map plus its median, the cost of anything it does not list. */
export function readCosts(kind, file = tablePath(kind)) {
  const entries = Object.entries(JSON.parse(readFileSync(file, 'utf8')));
  if (entries.length === 0 || entries.some(([, value]) => !Number.isFinite(value) || value <= 0)) {
    throw new TypeError(`${file} must map every entry to positive seconds.`);
  }
  const sorted = entries.map(([, value]) => value).sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return { costs: new Map(entries), fallback: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2 };
}

if (isMainModule(import.meta.url)) {
  const [first, ...rest] = process.argv.slice(2);
  const check = first === 'check';
  const [kind, ...reports] = check ? rest : [first, ...rest];
  if (!KINDS[kind] || reports.length === 0) throw new Error('Usage: ci-costs.mjs [check] <tests|lint> <timing.jsonl>...');
  const read = () => reports.map((report) => readFileSync(report, 'utf8'));
  if (check) {
    // Only warnings, also for a missing report: a wrong cost makes a shard longer, never wrong, and
    // the step that should have written the report has already failed on its own.
    try {
      const stale = staleCosts(kind, read());
      for (const { name, measured, cost, listed } of stale) {
        console.log(`::warning::${name} took ${measured} s; ${KINDS[kind].file} ${listed ? 'says' : 'does not list it and assumes'} ${cost} s. Regenerate the table with ci-costs.mjs from several runs.`);
      }
      console.log(`${stale.length} ${kind} costs are far from this run.`);
    } catch (error) {
      console.log(`::warning::The ${kind} costs could not be compared with this run: ${error.message.split('\n')[0]}`);
    }
  } else {
    const table = costsFromTimingReports(kind, read());
    writeFileSync(tablePath(kind), `${JSON.stringify(table, null, 2)}\n`);
    console.log(`Wrote ${Object.keys(table).length} ${kind} costs.`);
  }
}

export function positiveInteger(value, label) {
  if (!/^[1-9]\d*$/u.test(String(value ?? ''))) {
    throw new Error(`${label} must be a positive integer; received ${JSON.stringify(value)}.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${label} must be a safe positive integer; received ${JSON.stringify(value)}.`);
  }
  return parsed;
}

export function sameArray(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
