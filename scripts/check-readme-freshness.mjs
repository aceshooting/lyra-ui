import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';

// Cross-checks the root README's tag-count/version prose against the ground truth
// (custom-elements.json, component-families.json and the package manifests), so the drift this
// script exists to catch -- a stale count or version left behind after a release --
// fails CI instead of silently sitting in the README until the next audit.

// Indexed by value, so the position in this array IS the number it means. Extended past ten when
// the component families grew from six to eleven; keep going rather than switching the README to
// digits, since the cross-check against the family table's row count is what makes this gate useful.
const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
];

/** Every place the root README states the number of tags, with the digits captured. */
const TAG_COUNT_CLAIMS = [
  ['introduction', /provides (\d+) MIT-licensed custom elements/gu],
  ['screenshot caption', /\w+ of (\d+) custom elements\b/gu],
  ['"## Components" section', /(\d+) custom elements across \w+ component families/gu],
  ['"## Theming" section', /All (\d+) tags share\b/gu],
];

/** Tag names declared by a custom-elements manifest. */
export function manifestTags(manifest) {
  return new Set(
    (manifest.modules ?? []).flatMap((module) => module.declarations ?? []).map((declaration) => declaration.tagName).filter(Boolean),
  );
}

/**
 * Stale or missing README statements, as messages; empty when both READMEs are fresh.
 * @param {{ readme: string, packageReadme: string, tags: Set<string>, familyCount: number,
 *   uiVersion: string, flagsVersion: string }} input
 */
export function readmeFreshnessErrors({ readme, packageReadme, tags, familyCount, uiVersion, flagsVersion }) {
  const errors = [];

  for (const [place, pattern] of TAG_COUNT_CLAIMS) {
    const claims = [...readme.matchAll(pattern)];
    if (claims.length === 0) {
      errors.push(`README.md: could not find the custom-element count of the ${place} to check — restore it or update TAG_COUNT_CLAIMS in check-readme-freshness.mjs`);
    }
    for (const [text, claimed] of claims) {
      if (Number(claimed) !== tags.size) {
        errors.push(`README.md claims ${claimed} custom elements in the ${place} ("${text}"), but custom-elements.json currently has ${tags.size}`);
      }
    }
  }

  const familyClaim = readme.match(/\d+ custom elements across (\w+) component families/u)?.[1];
  const familyTable = readme.match(/\| Family \| Highlights \|\n\|---\|---\|\n((?:\|.+\|\n?)+)/u);
  if (!familyTable) {
    errors.push('README.md: could not find the "| Family | Highlights |" table under "## Components" to check');
  } else {
    const rows = familyTable[1].trim().split('\n').length;
    if (rows !== familyCount) {
      errors.push(`README.md: the "## Components" family table has ${rows} rows, but component-families.json lists ${familyCount} families`);
    }
  }
  if (familyClaim) {
    const claimed = NUMBER_WORDS.indexOf(familyClaim.toLowerCase());
    if (claimed === -1) {
      errors.push(`README.md: "${familyClaim} component families" is not a recognized number word — update check-readme-freshness.mjs's NUMBER_WORDS list or fix the README`);
    } else if (claimed !== familyCount) {
      errors.push(`README.md claims ${familyClaim} component families, but component-families.json lists ${familyCount}`);
    }
  }

  for (const [name, version] of [['lyra-ui', uiVersion], ['lyra-flags', flagsVersion]]) {
    const recorded = readme.match(new RegExp(`\`@aceshooting/${name}\` source(?: is versioned)? at \`([^\`]+)\``, 'u'))?.[1];
    if (!recorded) {
      errors.push(`README.md: could not find the source version of \`@aceshooting/${name}\` in the "## Status" section to check`);
    } else if (recorded !== version) {
      errors.push(`README.md records ${name} source at ${recorded}, but its package.json says ${version} — update the "## Status" section`);
    }
  }

  // Per-tag catalog coverage: packages/lyra-ui/README.md is the one README with an actual per-tag
  // table (the root README is a family-level summary by design, checked above via its aggregate
  // count and family table, not a per-tag catalog). A tag present in the manifest
  // but never mentioned here is a real, silent documentation gap -- catch it precisely, by tag,
  // rather than only via an aggregate count that a combined multi-tag row (e.g. `<lr-combobox>` +
  // `<lr-option>` sharing one row) could keep matching by coincidence even if a *different* tag
  // silently dropped out.
  const mentioned = new Set([...packageReadme.matchAll(/`<(lr-[a-z0-9-]+)>`/gu)].map((match) => match[1]));
  const missing = [...tags].filter((tag) => !mentioned.has(tag)).sort();
  if (missing.length > 0) {
    errors.push(
      `packages/lyra-ui/README.md: ${missing.length} manifest tag(s) have no \`<tag>\` mention anywhere in the component tables: ${missing.join(', ')}`,
    );
  }
  return errors;
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const read = (file) => readFileSync(join(root, file), 'utf8');
  const readJson = (file) => JSON.parse(read(file));
  const tags = manifestTags(readJson('packages/lyra-ui/custom-elements.json'));
  const uiVersion = readJson('packages/lyra-ui/package.json').version;
  const errors = readmeFreshnessErrors({
    readme: read('README.md'),
    packageReadme: read('packages/lyra-ui/README.md'),
    tags,
    familyCount: readJson('packages/lyra-ui/scripts/component-families.json').families.length,
    uiVersion,
    flagsVersion: readJson('packages/lyra-flags/package.json').version,
  });
  if (errors.length > 0) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`README freshness check passed (${tags.size} tags, v${uiVersion}, per-tag coverage in packages/lyra-ui/README.md verified).`);
  }
}

if (isMainModule(import.meta.url)) main();
