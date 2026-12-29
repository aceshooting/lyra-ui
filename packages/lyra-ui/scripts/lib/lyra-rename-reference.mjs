import { projectRenameLedger } from '../lyra-rename-ledger.mjs';

/** Hand-written guides for what the CLI cannot do, by profile origin; each file is a sibling route in llms/shared/. */
const UPGRADE_GUIDES = { 'lyra-v38': 'v38-to-v39-migration' };

export const escapeCell = (value) => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');

/**
 * Consumer reference for the Lyra-to-Lyra rename profiles, generated from the same ledger the CLI
 * embeds, so a documented rename can never differ from the one the codemod performs. Ledger
 * completeness is gated by check-migration-coverage.mjs, not here, so docs still build while a
 * deprecation waits for its entry.
 */
export function buildLyraRenameReference(renameLedger, inventory, { exportDeprecations = [], compatibilityContext = null } = {}) {
  const projection = projectRenameLedger(renameLedger, inventory, { exportDeprecations, compatibilityContext });
  const lines = [];
  for (const profile of projection.profiles) {
    const from = `Lyra ${profile.fromMajor}`;
    const to = `Lyra ${profile.toMajor}`;
    const hasRetired = [...profile.reviews, ...profile.moduleReviews].some(entry => entry.removedIn) || Object.values(compatibilityContext?.records ?? {}).some(entry => entry.state === 'retired' && Number(entry.policy.removalNotBefore.split('.')[0]) === profile.aliasRemovalMajor);
    // Names that the major removed without a deprecation cycle; its aliases still work.
    const removesDirectly = !hasRetired && Boolean(profile.retiredEvents?.length || profile.globals?.length);
    const structuralOnly = Boolean(profile.globals?.length) && [profile.renames, profile.defaults, profile.detailChanges, profile.propertyChanges ?? [], profile.retiredEvents ?? [], profile.reviews, profile.slotContent, profile.moduleReviews]
      .every((entries) => entries.length === 0);
    if (structuralOnly) {
      lines.push(
        `## Migrating from ${from} to ${to} (\`--origin=${profile.origin}\`)`,
        '',
        `${to} relocates package entry points and types and removes some localization keys, and its token layer`,
        'changes which elements re-derive theme inputs. No component member is renamed. Run the CLI of the installed',
        `package after upgrading to ${to}; the profile applies only the entries that release ships:`,
        '',
        '```bash',
        `npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=${profile.origin} --diff src > ${profile.origin}.patch`,
        `npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=${profile.origin} --check --report=${profile.origin}-migration.json src`,
        '```',
        '',
        '`--diff` prints a patch and writes nothing. After reviewing a report, add a comment containing',
        '`lyra-migrate-reviewed: CODE:name` on the reported line, alone on the line above it, or directly before the',
        'element\'s opening tag. Re-running the profile is idempotent.',
        '',
      );
    } else lines.push(
      `## Migrating from ${from} to ${to} (\`--origin=${profile.origin}\`)`,
      '',
      `${from} minor releases and ${to} rename some Lyra-only attributes, properties, events, CSS parts,`,
      hasRetired ? 'custom properties and slots. Published names retired in this installed release remain migration inputs.' : removesDirectly ? `custom properties and slots. Old names that ${to} replaced with an alias still work and are deprecated.` : 'custom properties and slots. Previous names still supported by the installed release are deprecated aliases.',
      `${hasRetired ? 'Removed aliases no longer work at runtime.' : removesDirectly ? `Removed events, exports and keys, listed below, do not work in ${to}.` : 'A removal floor is not an automatic removal date.'} Names and defaults in the pinned upstream's current, nondeprecated API remain mirrored.`,
      hasRetired ? 'Run the CLI of the installed package after upgrading; historical profiles remain available. It' : removesDirectly ? `Run the CLI of ${to} after upgrading; an earlier version may not know this origin. It` : `Run the CLI of the installed package after upgrading, within ${from} or to ${to}. It`,
      'applies only the entries the installed release ships, so running it again after a later upgrade',
      'picks up the rest:',
      '',
      '```bash',
      `npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=${profile.origin} --diff src > ${profile.origin}.patch`,
      `npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=${profile.origin} --check --report=${profile.origin}-migration.json src`,
      '```',
      '',
      '`--diff` prints a patch and writes nothing. The profile rewrites a name only where the rewrite',
      'cannot change what the site reaches: attribute, property and slot bindings on the component in',
      'HTML, Lit, JSX, Vue, Svelte and Angular templates; `exportparts` and `::part()` or attribute',
      'selectors that name the component; and calls rooted at `querySelector(\'lr-…\')`, `closest()` or',
      '`createElement()`. Events bubble and custom properties inherit, so a listener moves only when no',
      'other component already dispatches the new name, and an unowned listener or any custom-property',
      'use only when, in addition, every component with the old name renamed it the same way and the',
      'scanned code never dispatches the old name itself. Everything else is reported with a location;',
      hasRetired ? 'review removed names before running the migrated application.' : removesDirectly ? 'an alias keeps working meanwhile, a removed event or export does not.' : 'the old name keeps working meanwhile.',
      '',
      '| Code | Reported when |',
      '|---|---|',
      '| `RENAME_REVIEW` | An old name at a site that does not prove its component, or where another component keeps the name. |',
      '| `RENAME_TARGET_SHARED_REVIEW` | The new name is already used by another component, so renaming would widen the site. |',
      '| `NAME_GAINED_OWNER_REVIEW` | A listener, `::part()` selector or declaration of a name that more components use after the upgrade. |',
      '| `POLARITY_REVIEW` | A boolean replaced by its inverse is bound, assigned or selected, or set statically where a framework assigns properties. |',
      '| `DETAIL_SHAPE_REVIEW` | A listener may receive an event whose detail changed; details cannot be aliased. |',
      '| `RETIRED_EVENT_REVIEW` | A listener or event-name string may use an alias already removed in the target release; review its replacement and listener reach. |',
      '| `PROPERTY_CHANGE_REVIEW` | A property keeps its name but changes its accepted values or behavior; review the assignment without rewriting an ambiguous runtime value. |',
      '| `DEPRECATED_MEMBER_REVIEW`, `DEPRECATED_CONTENT_REVIEW` | A deprecated member, tag or kind of slotted content without a mechanical replacement. |',
      '| `DEPRECATED_MODULE_REVIEW` | A deprecated module, stylesheet, named export, window event or root attribute. Its replacement needs a semantic review. |',
      '| `GLOBAL_REVIEW` | A moved package specifier, removed root export or removed localization key that cannot be rewritten safely. |',
      '| `THEME_SCOPE_CSS_INPUT_REVIEW`, `THEME_SCOPE_OUTPUT_REVIEW`, `THEME_SCOPE_DYNAMIC_INPUT_REVIEW`, `THEME_SCOPE_REPEATED_REVIEW`, `THEME_SCOPE_DOUBLE_LAYER_REVIEW` | The `theme-scopes` rule found an input, shared output or marker that needs a theme scope by hand, or `tokens-root.css` imported next to `theme.css`, which already carries the layer. |',
      '| `MODULE_NAMESPACE_REVIEW` | A namespace, dynamic import or CommonJS module access whose exported bindings need review. |',
      '| `RENAME_CONFLICT_REVIEW` | The element already binds the new name, or the same receiver already listens to it with the same handler. |',
      '| `UNUSED_ACKNOWLEDGEMENT` | An acknowledgement comment matches no report. |',
      '| `FILE_ENCODING_REVIEW` | The file is not UTF-8 and stays unchanged. Convert it to UTF-8, then run the tool again. |',
      '',
      'After reviewing a site, add a comment containing `lyra-migrate-reviewed: CODE:name` (for example',
      '`DETAIL_SHAPE_REVIEW:lr-close`) on the reported line, alone on the line above it, or directly before',
      'the element\'s opening tag. Acknowledged reports no longer fail `--check`. Re-running the profile',
      'is idempotent. Templates rendered on the server must be re-rendered after migrating, because Lit',
      'hydration compares template strings.',
      '',
      ...UPGRADE_GUIDES[profile.origin] ? [
        `The [upgrade guide](./shared/${UPGRADE_GUIDES[profile.origin]}.md) covers what the CLI cannot do, such as inner`,
        'elements that you must now import yourself, with code before and after.',
        '',
      ] : [],
    );
    const total = [profile.renames, profile.defaults, profile.detailChanges, profile.propertyChanges ?? [], profile.retiredEvents ?? [], profile.reviews, profile.slotContent, profile.moduleReviews, profile.globals ?? [], profile.rules ?? []]
      .reduce((sum, entries) => sum + entries.length, 0);
    if (total === 0) {
      lines.push(`No ${from} names are scheduled to change yet.`, '');
      continue;
    }
    if (profile.origin === 'lyra-v38') {
      lines.push(
        'The tool also renames the old options of `lr-live-chat` (`hide-history`, `hide-usage`, `show-metrics`) and',
        '`read-only` of `lr-docx-editor` where the code proves the element, and reports their other uses. It only',
        'reports removed names of `lr-gen-view` and `@aceshooting/lyra-gen`, removed imports from',
        '`@aceshooting/lyra-3d/graph-gl2` and the removed keypad size token of `lr-recurrence-input`. For a change',
        'that no line of code shows, it prints one note when the project uses the component. A note does not fail `--check`.',
        '',
      );
    }
    if (profile.renames.length) {
      lines.push(
        '| Component | Kind | Deprecated name | New name | Handling |',
        '|---|---|---|---|---|',
        ...profile.renames.map((entry) => {
          const handling = entry.polarity === 'inverted'
            ? 'Inverted boolean: static HTML and Lit attributes rewritten, everything else reported'
            : entry.kind === 'css-property' || entry.kind === 'event'
              ? 'Rewritten where the reach is unchanged, otherwise reported'
              : entry.kind === 'attribute' && !entry.reflects
                ? 'Rewritten on the component; selectors reported (not reflected)'
                : 'Rewritten where the component is proven';
          return `| \`<${entry.tag}>\` | ${entry.kind} | \`${escapeCell(entry.from)}\` | \`${escapeCell(entry.to)}\` | ${handling} |`;
        }),
        '',
      );
    }
    const reportedDefaults = profile.defaults.filter((entry) => entry.summary);
    if (reportedDefaults.length) {
      lines.push(
        `| Component | Attribute | Default changed in ${to} (reported where the attribute is absent, never inserted) |`,
        '|---|---|---|',
        ...reportedDefaults.map((entry) => `| \`<${entry.tag}>\` | \`${entry.attribute}\` | ${escapeCell(entry.summary)} |`),
        '',
      );
    }
    if (profile.defaults.length > reportedDefaults.length) {
      lines.push(
        `| Component | Attribute | Inserted when absent to keep the ${from} default |`,
        '|---|---|---|',
        ...profile.defaults.filter((entry) => !entry.summary).map((entry) =>
          `| \`<${entry.tag}>\` | \`${entry.attribute}\` | ${entry.value === true ? `presence \`${entry.attribute}\`` : `\`${entry.attribute}="${escapeCell(entry.value)}"\``}${entry.when ? ` where \`${entry.when}\` is set` : ''} |`),
        '',
      );
    }
    if (profile.detailChanges.length) {
      lines.push(
        `| Component | Event | Detail change in ${to} (reported, never rewritten) |`,
        '|---|---|---|',
        ...profile.detailChanges.map((entry) => `| \`<${entry.tag}>\` | \`${entry.event}\` | ${escapeCell(entry.summary)} |`),
        '',
      );
    }
    if (profile.retiredEvents?.length) {
      const renamed = profile.retiredEvents.filter((entry) => entry.sameDetail).map((entry) => `\`${entry.event}\``);
      lines.push(
        ...(renamed.length ? [
          `The following events were still published in ${from} and are removed in ${to}. Only the name of`,
          `${renamed.join(', ')} changed, so`,
          'their listeners are renamed where the code proves the element. All other uses are',
        ] : [`The following aliases were still published in ${from} and are removed in ${to}. They are`]),
        'reported without rewriting: move listeners and matching removals together, preserve unrelated',
        'events with the same name, and check nested event targets and existing canonical handlers.',
        '',
        `| Component | Removed event | Replacement | Migration review |`,
        '|---|---|---|---|',
        ...profile.retiredEvents.map((entry) => `| \`<${entry.tag}>\` | \`${entry.event}\` | \`${entry.replacement}\` | ${escapeCell(entry.summary)} |`),
        '',
      );
    }
    if (profile.propertyChanges?.length) {
      lines.push(
        ...(profile.propertyChanges.some((entry) => entry.reads || entry.reliesOn) ? [
          'A change that most code cannot notice is reported only where it matters: at reads of the property, or',
          'at each use of the names given in parentheses. A change with such names also gets one note for the whole',
          'project when the project uses the component.',
          '',
        ] : []),
        `| Component | Property | Semantic change in ${to} (reported, never rewritten) |`,
        '|---|---|---|',
        ...profile.propertyChanges.map((entry) => `| \`<${entry.tag}>\` | \`${entry.property}${entry.method ? '()' : ''}\` | ${escapeCell(entry.summary)}${entry.reads ? ' (reads)' : entry.reliesOn ? ` (${entry.reliesOn.map((name) => `\`${name}\``).join(', ')})` : ''} |`),
        '',
      );
    }
    if (profile.reviews.length) {
      lines.push(
        `| Component | Kind | Deprecated name | Replacement (manual) |`,
        '|---|---|---|---|',
        ...profile.reviews.map((entry) => {
          const replacement = entry.replacement;
          const name = entry.kind === 'slot' && entry.name === '' ? '(default slot)' : `\`${escapeCell(entry.name)}\``;
          return `| \`<${entry.tag}>\` | ${entry.kind} | ${name} | \`${escapeCell(replacement)}\` |`;
        }),
        '',
      );
    }
    if (profile.slotContent.length) {
      lines.push(
        '| Component | Slot | Reported content | Change |',
        '|---|---|---|---|',
        ...profile.slotContent.map((entry) =>
          `| \`<${entry.tag}>\` | ${entry.slot === '' ? 'default' : `\`${escapeCell(entry.slot)}\``} | ` +
          `${entry.report ? entry.report.map((element) => `\`<${element}>\``).join(', ') : `anything but ${entry.allow.map((element) => `\`<${element}>\``).join(', ')}`} | ` +
          `${escapeCell(entry.summary)} |`),
        '',
      );
    }
    if (profile.moduleReviews.length) {
      lines.push(
        ...(profile.moduleReviews.some((entry) => entry.alias) ? [
          'A type that only got a new name is renamed in named imports and re-exports, as `New as Old`, so your code',
          'keeps its local name. Other module migrations are report-only. Named imports and re-exports establish export ownership;',
        ] : ['Module migrations are report-only. Named imports and re-exports establish export ownership;']),
        'namespace, dynamic and CommonJS imports require a module-level review. Window event listeners,',
        'root attribute bindings and selectors are reported without requiring a local module import.',
        'Computed module paths, computed event/attribute names and application re-export chains still',
        'need manual inspection. Review event detail, saved preferences and selector scope before updating.',
        '',
        '| Kind | Deprecated module or name | Replacement (manual) | Removal no earlier than |',
        '|---|---|---|---|',
        ...profile.moduleReviews.map((entry) => {
          return `| ${entry.kind} | \`${escapeCell(entry.module ? `${entry.module}#${entry.name}` : entry.name)}\`${(entry.reexportedBy ?? []).map((module) => `, \`${escapeCell(module)}\``).join('')} | ${escapeCell(entry.replacement)} | ${entry.removedIn ? `Removed in ${entry.removedIn}` : entry.removalNotBefore} |`;
        }),
        '',
      );
    }
    if (profile.globals?.length) {
      lines.push(
        `Entries no component owns. A module specifier is rewritten where it is provably an import, re-export,`,
        'dynamic import, `require()`, CSS `@import`, `<link href>`/`<script src>` or a `node_modules/` path, and in any',
        'string of a JSON file such as `.vscode/settings.json` (pass it as an explicit target); anywhere else it is',
        'reported. A removed root or barrel export is re-bound as `New as Old` in the import clause, so local references keep',
        'working. A removed custom property whose replacement is one custom property is rewritten to it. Other uses (a',
        'deep import, a namespace member), prefix or prose custom-property guidance and removed localization keys are',
        'reported as `GLOBAL_REVIEW`, acknowledged as `lyra-migrate-reviewed: GLOBAL_REVIEW:<name>`.',
        ...(profile.globals.some((entry) => ['retired-export', 'retired-member'].includes(entry.kind) || (entry.kind === 'module' && entry.to === undefined))
          ? ['A subpath, export or base-class member marked Removed has no one-to-one successor, so its uses are only reported.'] : []),
        '',
        '| Kind | From | To | Handling |',
        '|---|---|---|---|',
        ...profile.globals.map((entry) => {
          const from = ['export', 'retired-export', 'changed-export'].includes(entry.kind) ? `${entry.from} (${entry.module === '.' ? 'package root' : entry.module})`
            : ['retired-member', 'deprecated-member'].includes(entry.kind) ? `LyraElement.${entry.from}`
              : entry.kind === 'part' ? `<${entry.tag}> ::part(${entry.from})`
                : entry.kind === 'attribute-selector' ? `${entry.tag}[${entry.from}]`
                : entry.kind === 'slot' ? `<${entry.tag}> slot="${entry.from}"`
                : entry.kind === 'locale-key' && entry.tag ? `<${entry.tag}> ${entry.from}` : entry.prefix ? `${entry.from}*` : entry.from;
          const removed = ['retired-export', 'retired-member'].includes(entry.kind) || (entry.kind === 'module' && entry.to === undefined);
          const changed = entry.kind === 'changed-export';
          const deprecated = entry.kind === 'deprecated-member';
          const handling = removed || changed || deprecated ? `Reported only. ${entry.summary}` : entry.kind === 'module'
            ? `Rewritten${entry.except ? ` except ${entry.except.map((prefix) => `\`${escapeCell(prefix)}\``).join(', ')}` : ''}. ${entry.summary}`
            : entry.kind === 'export' ? `Import clause re-bound; other uses reported. ${entry.summary}`
              : entry.kind === 'css-property' && !entry.prefix && /^--[\w-]+$/.test(entry.to) ? `Rewritten; custom properties inherit, so the reach is unchanged. ${entry.summary}`
                : `Reported only. ${entry.summary}`;
          const to = removed ? 'Removed' : changed ? 'Changed' : deprecated ? 'Deprecated' : ['part', 'slot', 'css-property', 'attribute-selector'].includes(entry.kind) ? escapeCell(entry.to) : entry.to === undefined ? 'No replacement' : `\`${escapeCell(entry.to)}${entry.prefix ? '*' : ''}\``;
          return `| ${entry.kind} | \`${escapeCell(from)}\` | ${to} | ${escapeCell(handling)} |`;
        }),
        '',
      );
    }
    if (profile.rules?.length) {
      lines.push(
        `This profile also runs the structural ${profile.rules.length === 1 ? 'rule' : 'rules'} ${profile.rules.map((rule) => `\`${rule}\``).join(', ')}, the same implementation as \`--rule=<name>\`.`,
        'It adds `data-lr-theme-scope` to elements whose inline style sets a token-layer input, and reports dynamic inputs,',
        'markers inside loops, and stylesheet rules that set an input or a shared output outside a theme scope',
        '(`THEME_SCOPE_*_REVIEW`, acknowledged like any other code).',
        '',
      );
    }
  }
  return lines;
}
