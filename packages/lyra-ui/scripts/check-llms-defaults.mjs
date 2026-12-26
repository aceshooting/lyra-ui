// Cross-checks every property default the AUTHORED llms/<family>/ reference states against the
// declaration recorded in custom-elements.json.
//
// Nothing else compares those two surfaces. The manifest is generated from source, and the family
// docs are hand-written, so a property can change from `foo = ''` to `foo?: string` (or back) with
// every existing gate staying green while the published reference keeps describing the old shape.
// That is not cosmetic: `label: string = ''` tells a consumer an unset property reads back `''`,
// so `el.label.trim()` is safe and `label ?? fallback` is dead code. The real readback is
// `undefined`, which throws. The 2026-08-25 review found this class twice (C56, C84) and a sweep
// of the same pairing then found eleven further instances nobody had reported -- the signature of
// a defect class with no gate rather than a handful of typos.
//
// Three rules, because each misleads:
//   documented-default-but-optional  -- `name: T = D` documented, declaration is optional
//   documented-optional-but-defaulted -- `name?: T` documented, declaration carries a real default
//
//   documented-default-differs       -- both state a literal, and the literals are not the same
//
// Claims are attributed to the `lr-*` tags named in the nearest preceding heading, and a claim is
// only reported when EVERY tag in that section that owns the member contradicts it -- a family
// section covering several tags routinely documents the shape they share.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandManifestInheritance } from './manifest-compact.mjs';
import { isMainModule } from './is-main-module.mjs';
import { hasFamilyDocs, locateFamilyDocLine, readAuthoredDoc, readFamilyDocFiles } from './lib/family-docs.mjs';

const packageDir = fileURLToPath(new URL('..', import.meta.url));

/** Generated under llms/; regenerating them is the fix, so auditing them would report the cause twice. */
export const GENERATED_LLMS_FILES = Object.freeze(['index.md', 'tokens.md', 'peers.md', 'migration.md']);

/**
 * Opt out one line with `<!-- llms-default-exempt: why -->` on it or on the line before. The
 * `(?!--!?>)` is load-bearing: without it `\S` matches the `-` of the comment's own terminator, so a
 * reasonless `<!-- llms-default-exempt: -->` would silence the line while explaining nothing.
 */
export const EXEMPTION_MARKER = /<!--\s*llms-default-exempt:\s*(?!--!?>)\S/;

// `=(?!>)` keeps a documented function type -- `(option: LyraOption) => unknown` -- from reading as
// a default of `> unknown`, which is what a naive `=` split produces.
const DEFAULT_CLAIM = /`([A-Za-z][A-Za-z0-9]*)\s*:\s*([^`]+?)\s*=(?!>)\s*([^`]+)`/g;
// Only a claim OPENING a property bullet counts as documenting the component's own property. Mid
// sentence, `status?: 'pending' | 'error'` is usually a field of a documented data-shape interface
// (`LyraPromptInputAttachment`) that happens to share a name with an unrelated component property.
const OPTIONAL_BULLET_CLAIM = /^\s*-\s+`([A-Za-z][A-Za-z0-9]*)\?\s*:\s*([^`=]+?)`/;
const HEADING = /^#{2,3}\s+(.*)$/;
const TAG = /lr-[a-z0-9-]+/g;

/** @returns {Map<string, Map<string, {type: string, default: string | null}>>} tag -> member -> declaration */
export function collectManifestMembers(manifest) {
  const tags = new Map();
  for (const module of manifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      const tag = declaration.tagName;
      if (!tag) continue;
      const members = tags.get(tag) ?? new Map();
      for (const member of declaration.members ?? []) {
        if (member.kind !== 'field') continue;
        members.set(member.name, { type: member.type?.text ?? '', default: member.default ?? null });
      }
      tags.set(tag, members);
    }
  }
  return tags;
}

/**
 * `accessor` is the getter/setter pair whose setter accepts `null | undefined` for convenience
 * while the getter still returns a canonical non-null value -- `lr-filter-bar`'s `filters`/`value`.
 * The manifest records the widened setter signature, so documenting `= []` there is correct and
 * only the union carrying BOTH `null` and `undefined` has that shape.
 */
/**
 * KNOWN COVERAGE BOUNDARY -- this gate validates roughly 82% of public fields, not all of them.
 *
 * A member reaches `'other'` when the manifest records a type but no `default`. That is the normal
 * shape for a property backed by a getter/setter pair: the analyzer sees the accessor signature,
 * not the initializer, so there is nothing to compare a documented `= x` against and the member is
 * skipped. At the time of writing that is 580 of 3,148 public fields across 285 tags -- including
 * `lr-compare-panel.disabled`, `lr-stack-trace.internalPatterns` and `lr-json-schema-viewer.schema`.
 *
 * The consequence is specific and worth stating rather than leaving for the next reviewer to
 * rediscover: a documented default on an accessor-backed property can drift from source
 * indefinitely and this check will stay green. Closing it means teaching the manifest pipeline to
 * record accessor initializers, not loosening the classification here -- widening `'other'` into a
 * validated bucket without that data would only produce false findings.
 */
export function classifyMember(entry) {
  if (!entry) return null;
  const parts = new Set(entry.type.split('|').map((part) => part.trim()));
  if (parts.has('null') && parts.has('undefined')) return 'accessor';
  if (parts.has('undefined') && (entry.default === null || entry.default === 'undefined')) return 'optional';
  if (entry.default !== null && entry.default !== 'undefined') return 'defaulted';
  return 'other';
}

/** A string, number or boolean literal in one spelling, or null for an expression that cannot be compared. */
export function literalDefault(text) {
  const value = text.trim().replace(/\s+as const$/, '');
  const quoted = /^(['"])((?:(?!\1)[^\\])*)\1$/.exec(value);
  if (quoted) return JSON.stringify(quoted[2]);
  if (/^-?[\d_]*\.?\d+(?:e[+-]?\d+)?$/i.test(value)) return String(Number(value.replaceAll('_', '')));
  return value === 'true' || value === 'false' ? value : null;
}

function authoredFamilyDocs(llmsDir) {
  return readdirSync(llmsDir)
    .filter((name) => name.endsWith('.md') && !GENERATED_LLMS_FILES.includes(name))
    .sort();
}

export function findLlmsDefaultMismatches(dir = packageDir) {
  const manifest = JSON.parse(readFileSync(join(dir, 'custom-elements.json'), 'utf8'));
  const tags = collectManifestMembers(expandManifestInheritance(manifest));
  const llmsDir = join(dir, 'llms');
  const findings = [];

  for (const name of authoredFamilyDocs(llmsDir)) {
    const family = name.slice(0, -'.md'.length);
    const sectionFiles = hasFamilyDocs(dir, family) ? readFamilyDocFiles(dir, family) : undefined;
    const at = (line) => sectionFiles ? locateFamilyDocLine(sectionFiles, line) : { path: `llms/${name}`, line };
    const lines = readAuthoredDoc(dir, `llms/${name}`).split('\n');
    let sectionTags = [];
    let propertiesList = false;
    lines.forEach((line, index) => {
      const heading = HEADING.exec(line);
      if (/^(?:#{2,6} |\*\*)/.test(line))
        propertiesList = /^(?:#{2,6} |\*\*)Properties(?:[: (]|$)/i.test(line);
      if (heading && !propertiesList) {
        sectionTags = heading[1].match(TAG) ?? [];
        return;
      }
      if (EXEMPTION_MARKER.test(line) || (index > 0 && EXEMPTION_MARKER.test(lines[index - 1]))) return;

      const owners = (member) =>
        sectionTags.filter((tag) => classifyMember(tags.get(tag)?.get(member)) !== null);
      const report = (member, rule, documented) => {
        const { path: file, line: fileLine } = at(index + 1);
        findings.push({ file, line: fileLine, member, rule, documented, tags: owners(member) });
      };

      // Only typed bullets in an explicit property list claim that its tag owns this field.
      // Data-shape fields and native HTML attributes are also documented elsewhere in a section.
      const property = propertiesList && /^- `([A-Za-z][A-Za-z0-9]*)\??\s*:/.exec(line);
      if (property && sectionTags.some(tag => tags.has(tag)) && owners(property[1]).length === 0) {
        findings.push({ file: `llms/${name}`, line: index + 1, member: property[1], rule: 'unknown-property',
          documented: property[1], tags: sectionTags });
      }
      for (const [, member, , documented] of line.matchAll(DEFAULT_CLAIM)) {
        const owning = owners(member);
        if (owning.length === 0) continue;
        if (owning.every((tag) => classifyMember(tags.get(tag).get(member)) === 'optional')) {
          report(member, 'documented-default-but-optional', `${member}: … = ${documented.trim()}`);
          continue;
        }
        const stated = literalDefault(documented);
        const declared = owning.map((tag) => literalDefault(tags.get(tag).get(member).default ?? ''));
        if (stated !== null && declared.every((value) => value !== null && value !== stated)) {
          report(member, 'documented-default-differs', `${member}: … = ${documented.trim()}`);
        }
      }

      const bullet = OPTIONAL_BULLET_CLAIM.exec(line);
      if (bullet) {
        const member = bullet[1];
        const owning = owners(member);
        if (
          owning.length > 0 &&
          owning.every((tag) => classifyMember(tags.get(tag).get(member)) === 'defaulted')
        ) {
          report(member, 'documented-optional-but-defaulted', `${member}?: ${bullet[2].trim()}`);
        }
      }
    });
  }
  return findings;
}

const EXPLANATION = Object.freeze({
  'unknown-property': 'the property list names a field absent from the component and its base classes',
  'documented-default-but-optional':
    'the reference states a default, but the property is declared optional and reads back `undefined`',
  'documented-default-differs': 'the reference states another default value than the declaration',
  'documented-optional-but-defaulted':
    'the reference states the property is optional, but the declaration carries a real default',
});

if (isMainModule(import.meta.url)) {
  const findings = findLlmsDefaultMismatches();
  if (findings.length > 0) {
    console.error(
      `Authored llms properties disagree with custom-elements.json (${findings.length}):\n`,
    );
    for (const finding of findings) {
      console.error(`  ${finding.file}:${finding.line}  \`${finding.documented}\``);
      console.error(`    ${finding.tags.join(', ')} — ${EXPLANATION[finding.rule]}`);
    }
    console.error(
      '\nFix the prose to match the declaration (or the declaration, if the docs describe the intent),\n' +
        'then rerun ./package.sh so the generated llms/components/ and packaged references agree.\n' +
        'A deliberate exception opts out with `<!-- llms-default-exempt: reason -->`.',
    );
    process.exitCode = 1;
  } else {
    console.log('llms property defaults verified against custom-elements.json.');
  }
}
