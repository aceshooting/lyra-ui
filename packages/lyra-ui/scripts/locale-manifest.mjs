import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedPluralCategories, validatePluralCategoryPin } from './cldr-plural-categories.mjs';
import { readTranslationCatalogInventory } from './check-translations.mjs';
import { validateTranslationReviews } from './translation-review.mjs';
import { readCompanionTranslationReviews, readTranslationReviews } from './translation-review-source.mjs';
import { TRANSLATIONS_PACKAGE } from './translations-companion.mjs';

const defaultPackageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function sorted(values) {
  return [...values].sort((left, right) => left.localeCompare(right));
}

function canonicalLocale(locale) {
  let canonical;
  try {
    [canonical] = Intl.getCanonicalLocales(locale);
  } catch {
    throw new Error(`${JSON.stringify(locale)} is not a valid BCP 47 locale tag`);
  }
  return canonical;
}

function localeScript(locale) {
  const script = new Intl.Locale(locale).maximize().script;
  if (!script) throw new Error(`${locale} has no maximized script in the pinned Intl.Locale data`);
  return script;
}

/** Names and default region from the pinned ICU, so consumers read fixed data instead of the
 *  running browser's `Intl.DisplayNames`. `defaultRegion` is the likely-subtags region of the tag. */
const NAME_OVERRIDES = {
  // ICU 78.3 has no display names for lah (canonical pnb); the endonym is the Shahmukhi "Punjabi".
  lah: { nativeName: '\u067e\u0646\u062c\u0627\u0628\u06cc' },
};

function localeNames(locale) {
  const nativeName = NAME_OVERRIDES[locale]?.nativeName ?? new Intl.DisplayNames([locale], { type: 'language' }).of(locale);
  const englishName = NAME_OVERRIDES[locale]?.englishName ?? new Intl.DisplayNames(['en'], { type: 'language' }).of(locale);
  const defaultRegion = new Intl.Locale(locale).maximize().region;
  return {
    nativeName,
    englishName,
    ...(defaultRegion ? { defaultRegion } : {}),
  };
}

function packageSpecifier(relativeModulePath) {
  return `${TRANSLATIONS_PACKAGE}/${relativeModulePath.replace(/^\.\//u, '').replace(/^translations\//u, '')}`;
}

export function countCoverage({ locale, ownKeys, sourceKeys, parent, parentKeys }) {
  if (parent !== null && !Array.isArray(parentKeys))
    throw new Error(`${locale}: explicit parent coverage requires resolved parent keys`);
  const sourceSet = new Set(sourceKeys);
  const ownSet = new Set(ownKeys);
  const translatedOwnKeyCount = [...ownSet].filter((key) => sourceSet.has(key)).length;
  const inheritedKeyCount = [...new Set(parentKeys ?? [])].filter((key) => sourceSet.has(key) && !ownSet.has(key)).length;
  const missingKeyCount = sourceSet.size - translatedOwnKeyCount - inheritedKeyCount;
  if (missingKeyCount < 0) throw new Error(`${locale} contains more distinct keys than the English source`);
  return { translatedOwnKeyCount, inheritedKeyCount, missingKeyCount };
}

export function canonicalCatalogIdentities(sourceLocales) {
  const byCanonicalLocale = new Map();
  for (const sourceLocale of sourceLocales) {
    const locale = canonicalLocale(sourceLocale);
    const prior = byCanonicalLocale.get(locale);
    if (prior) throw new Error(`catalogs ${prior} and ${sourceLocale} both canonicalize to ${locale}`);
    byCanonicalLocale.set(locale, sourceLocale);
  }
  return byCanonicalLocale;
}

function translationEntries({ review, module, ownKeys, parentKeys, sourceKeys, pluralPin, standaloneFamilies, companionReviews }) {
  const locale = canonicalLocale(review.locale);
  const coverage = countCoverage({ locale, ownKeys, sourceKeys, parent: module.parent, parentKeys });
  const standaloneCoverage = Object.fromEntries([...standaloneFamilies].map(([family, keys]) => [
    family,
    {
      ...countCoverage({ locale, ownKeys, sourceKeys: keys, parent: module.parent, parentKeys }),
      aiReview: companionReviews[family].locales[review.locale].aiReview.status,
    },
  ]));
  if (review.direction !== 'ltr' && review.direction !== 'rtl') {
    throw new Error(`${locale} review metadata has an invalid direction`);
  }
  const families = Object.fromEntries(
    Object.entries(module.familyPaths)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([family, relativePath]) => [family, packageSpecifier(`translations/${relativePath.replace(/^\.\//u, '')}`)]),
  );
  const missingFamilyPaths = Object.keys(module.familyPaths).filter((family) => !families[family]);
  if (missingFamilyPaths.length > 0) {
    throw new Error(`${locale} has a stale family import path: ${missingFamilyPaths.join(', ')}`);
  }
  return {
    locale,
    ...(review.locale === locale ? {} : { sourceLocale: review.locale }),
    kind: 'translated',
    direction: review.direction,
    script: localeScript(locale),
    ...localeNames(locale),
    parent: module.parent,
    aggregateImport: packageSpecifier(`translations/${module.aggregatePath.replace(/^\.\//u, '')}`),
    familyImports: families,
    sourceKeyCount: sourceKeys.length,
    ...coverage,
    ...(standaloneFamilies.size > 0 ? { standaloneCoverage } : {}),
    reviewTier: review.reviewTier,
    reviewStatus: review.reviewer.status,
    pluralCategories: pinnedPluralCategories(pluralPin, locale),
  };
}

function sourceEntry(sourceKeys, pluralPin) {
  return {
    locale: 'en',
    kind: 'source',
    direction: 'ltr',
    script: localeScript('en'),
    ...localeNames('en'),
    parent: null,
    aggregateImport: null,
    familyImports: {},
    sourceKeyCount: sourceKeys.length,
    translatedOwnKeyCount: 0,
    inheritedKeyCount: 0,
    missingKeyCount: 0,
    reviewTier: null,
    reviewStatus: 'source',
    pluralCategories: pinnedPluralCategories(pluralPin, 'en'),
  };
}

function pseudoEntry({ module, sourceKeys, pluralPin }) {
  const locale = canonicalLocale(module.locale);
  return {
    locale,
    kind: 'testing-only',
    direction: module.direction,
    script: localeScript(locale),
    parent: 'en',
    aggregateImport: `@aceshooting/lyra-ui/translations/${module.aggregatePath.replace(/^\.\//u, '')}`,
    familyImports: {},
    sourceKeyCount: sourceKeys.length,
    translatedOwnKeyCount: 0,
    inheritedKeyCount: 0,
    missingKeyCount: 0,
    syntheticKeyCount: sourceKeys.length,
    reviewTier: null,
    reviewStatus: 'testing-only',
    pluralCategories: pinnedPluralCategories(pluralPin, locale),
  };
}

function validateRuntimePin(pin, runtime) {
  for (const key of ['node', 'icu', 'cldr', 'unicode']) {
    if (runtime[key] !== pin.runtime?.[key]) {
      throw new Error(
        `locale generation requires pinned ${key} ${String(pin.runtime?.[key])}; ` +
          `current runtime reports ${String(runtime[key])}`,
      );
    }
  }
}

/** Analyze checked-in source once for both the discovery manifest and optional literal loader map. */
export async function analyzeLocaleInventory({ packageDir = defaultPackageDir, runtime = process.versions } = {}) {
  const pluralPinPath = path.join(packageDir, 'scripts/fixtures/cldr-plural-categories.json');
  const upstreamPath = path.join(packageDir, 'scripts/fixtures/upstream-tags.json');
  const [reviews, pluralPin, upstream, inventory] = await Promise.all([
    readTranslationReviews({ packageDir }),
    readFile(pluralPinPath, 'utf8').then(JSON.parse),
    readFile(upstreamPath, 'utf8').then(JSON.parse),
    readTranslationCatalogInventory({ packageDir }),
  ]);
  const pinErrors = validatePluralCategoryPin(pluralPin);
  if (pinErrors.length > 0) throw new Error(pinErrors.join('\n'));
  validateRuntimePin(pluralPin, runtime);

  // Preserve core key counts and the scope of the existing review fields for manifest consumers.
  const sourceKeys = inventory.coreEnglishEntries.map(([key]) => key);
  const allSourceKeys = inventory.englishEntries.map(([key]) => key);
  const catalogLocales = sorted(inventory.catalogs.keys());
  const reviewedLocales = reviews.catalogs.map((record) => record.locale);
  if (JSON.stringify(catalogLocales) !== JSON.stringify(reviewedLocales)) {
    throw new Error(
      `review records must cover exactly the discovered catalog modules; source=[${catalogLocales.join(', ')}], ` +
        `reviews=[${reviewedLocales.join(', ')}]`,
    );
  }
  const reviewErrors = validateTranslationReviews(reviews, {
    englishEntries: inventory.coreEnglishEntries,
    catalogs: inventory.coreCatalogs,
    upstreamPins: { webawesome: upstream.webawesome, shoelace: upstream.shoelace },
    requireApproved: false,
    englishRootLocales: inventory.englishRootLocales,
  });
  if (reviewErrors.length > 0) throw new Error(reviewErrors.join('\n'));

  const companionReviews = await readCompanionTranslationReviews({ packageDir, inventory });
  const modules = new Map(inventory.modules.map((module) => [module.locale, module]));
  const reviewByLocale = new Map(reviews.catalogs.map((record) => [record.locale, record]));
  const localeTags = ['en', ...catalogLocales, ...inventory.pseudoModules.map(({ locale }) => locale)];
  for (const locale of localeTags) pinnedPluralCategories(pluralPin, canonicalLocale(locale));

  canonicalCatalogIdentities(catalogLocales);

  const translatedEntries = catalogLocales.map((locale) => {
    const review = reviewByLocale.get(locale);
    const module = modules.get(locale);
    if (!review || !module) throw new Error(`${locale} has stale review or aggregate module metadata`);
    return translationEntries({
      review,
      module,
      ownKeys: inventory.authoredCatalogs.get(locale).map(([key]) => key),
      parentKeys: module.parent === 'en' ? allSourceKeys : module.parent ? inventory.catalogs.get(module.parent).map(([key]) => key) : undefined,
      sourceKeys,
      pluralPin,
      standaloneFamilies: inventory.standaloneFamilies,
      companionReviews,
    });
  });
  const pseudoEntries = inventory.pseudoModules.map((module) => pseudoEntry({ module, sourceKeys, pluralPin }));
  const standaloneFamilies = Object.fromEntries(Object.entries(companionReviews).map(([family, record]) => {
    const locales = Object.values(record.locales);
    const spotCheckedLocaleCount = locales.filter(({ aiReview }) => aiReview.status === 'spot-checked').length;
    return [family, {
      sourceKeyCount: record.source.keyCount,
      spotCheckedLocaleCount,
      humanReviewedLocaleCount: locales.filter(({ humanReview }) => humanReview !== 'not-reviewed').length,
      nativeSpeakerReviewedLocaleCount: locales.filter(({ nativeSpeakerReview }) => nativeSpeakerReview !== 'not-reviewed').length,
    }];
  }));
  const manifest = {
    schemaVersion: 1,
    pluralRules: {
      cldr: pluralPin.runtime.cldr,
      icu: pluralPin.runtime.icu,
      unicode: pluralPin.runtime.unicode,
    },
    runtimeFallbacks: pluralPin.runtimeFallbacks ?? {},
    ...(inventory.standaloneFamilies.size > 0 ? { standaloneFamilies } : {}),
    sourceKeyCount: sourceKeys.length,
    locales: [sourceEntry(sourceKeys, pluralPin), ...translatedEntries, ...pseudoEntries]
      .sort((left, right) => left.locale.localeCompare(right.locale)),
  };
  const loaderLocales = [];
  for (const [sourceLocale, module] of modules) {
    const locale = canonicalLocale(sourceLocale);
    if (locale === 'en') throw new Error('English source must not be included in the optional loader map');
    if (locale.startsWith('en-XA') || locale === 'ar-XB') {
      throw new Error('pseudo locales must not be included in the optional loader map');
    }
    loaderLocales.push({
      locale,
      sourceLocale,
      importPath: `../translations/${module.aggregatePath.replace(/^\.\//u, '')}`,
    });
  }
  loaderLocales.sort((left, right) => left.locale.localeCompare(right.locale));
  for (let index = 1; index < loaderLocales.length; index += 1) {
    if (loaderLocales[index - 1].locale === loaderLocales[index].locale) {
      throw new Error(`loader map has duplicate canonical locale ${loaderLocales[index].locale}`);
    }
  }
  return { packageDir, manifest, loaderLocales, inventory, pluralPin };
}

export function renderLocaleLoaderMap(locales) {
  const entries = [...locales].sort((left, right) => left.locale.localeCompare(right.locale)).map(({ locale, importPath }) => {
    if (canonicalLocale(locale) !== locale) throw new Error(`${locale} loader key is not canonical`);
    if (!/^\.\.\/translations\/[\w-]+\.js$/u.test(importPath)) {
      throw new Error(`${locale} loader import path is invalid: ${importPath}`);
    }
    return `  '${locale}': () => import('${importPath}'),`;
  });
  return [
    '// GENERATED by scripts/generate-locale-manifest.mjs -- do not edit by hand.',
    '// This optional literal-import map is consumed only by the locale-loader entry point.',
    'export const localeLoaders: Readonly<Record<string, () => Promise<unknown>>> = Object.freeze({',
    ...entries,
    '});',
    '',
  ].join('\n');
}

/** Name tables behind `<lr-locale-picker>`'s fallback and the `locale-names.js` helpers; every real shipped locale has one row. */
export function renderLocaleNames(manifest) {
  const quote = (value) => `'${String(value).replace(/\\/gu, '\\\\').replace(/'/gu, "\\'")}'`;
  const rowsOf = (field) => manifest.locales
    .filter((entry) => typeof entry[field] === 'string')
    .map((entry) => `  '${entry.locale}': ${quote(entry[field])},`);
  const table = (name, field) => [`export const ${name}: Readonly<Record<string, string>> = /* @__PURE__ */ Object.freeze({`, ...rowsOf(field), '});'];
  return [
    '// GENERATED by scripts/generate-locale-manifest.mjs -- do not edit by hand.',
    '// Names from the pinned ICU: endonyms (also the picker fallback when the running Intl has no display name),',
    '// English names and the likely-subtags region of each shipped locale.',
    ...table('LOCALE_ENDONYMS', 'nativeName'),
    ...table('LOCALE_ENGLISH_NAMES', 'englishName'),
    ...table('LOCALE_DEFAULT_REGIONS', 'defaultRegion'),
    '',
  ].join('\n');
}

export function renderLocaleArtifacts({ packageDir = defaultPackageDir, manifest, loaderLocales }) {
  return new Map([
    [
      path.join(packageDir, 'locales.json'),
      `${JSON.stringify(manifest)}\n`,
    ],
    [
      path.join(packageDir, 'src/internal/locale-loaders.generated.ts'),
      renderLocaleLoaderMap(loaderLocales),
    ],
    [path.join(packageDir, 'src/internal/locale-names.generated.ts'), renderLocaleNames(manifest)],
  ]);
}

export async function artifactProblems(artifacts, { read = readFile } = {}) {
  const problems = [];
  for (const [file, expected] of artifacts) {
    let actual;
    try {
      actual = await read(file, 'utf8');
    } catch {
      problems.push(`${file} is missing`);
      continue;
    }
    if (actual !== expected) problems.push(`${file} is stale`);
  }
  return problems;
}
