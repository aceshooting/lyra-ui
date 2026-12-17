#!/usr/bin/env node
// Validates the authored review evidence under scripts/fixtures/translation-reviews/ against the shipped catalogs.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTranslationCatalogInventory } from './check-translations.mjs';
import { validateTranslationReviews } from './translation-review.mjs';
import { readTranslationReviews } from './translation-review-source.mjs';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
async function validationContext() {
  const inventory = await readTranslationCatalogInventory({ packageDir });
  const upstream = JSON.parse(await readFile(path.join(packageDir, 'scripts/fixtures/upstream-tags.json'), 'utf8'));
  return {
    englishEntries: inventory.coreEnglishEntries,
    catalogs: inventory.coreCatalogs,
    englishRootLocales: inventory.englishRootLocales,
    upstreamPins: { webawesome: upstream.webawesome, shoelace: upstream.shoelace },
  };
}

const errors = validateTranslationReviews(await readTranslationReviews({ packageDir }), await validationContext());
if (errors.length > 0) throw new Error(errors.join('\n'));
