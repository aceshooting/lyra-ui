import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assembleTranslationReviews,
  readTranslationReviewSources,
  readTranslationReviews,
} from './translation-review-source.mjs';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function temporaryPackage() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lyra-review-source-'));
  const target = path.join(root, 'scripts/fixtures/translation-reviews');
  await mkdir(path.join(target, 'locales'), { recursive: true });
  return { root, target };
}

async function writeFixture(target, header, records) {
  await writeFile(path.join(target, 'index.json'), `${JSON.stringify(header, null, 2)}\n`);
  for (const record of records) {
    await writeFile(path.join(target, 'locales', `${record.locale}.json`), `${JSON.stringify(record, null, 2)}\n`);
  }
}

test('locale-owned sources assemble in source ID order', async () => {
  const assembled = assembleTranslationReviews(await readTranslationReviewSources({ packageDir }));
  const locales = assembled.catalogs.map(({ locale }) => locale);
  assert.equal(locales.length, 81);
  assert.deepEqual(locales, [...locales].sort());
  assert.ok(locales.includes('tl') && locales.includes('pnb'));
  assert.deepEqual(await readTranslationReviews({ packageDir }), assembled);
});

test('source reader rejects missing, unknown, duplicate, and mismatched locale slices', async (t) => {
  const original = await readTranslationReviewSources({ packageDir });
  const header = original.header;
  const fa = original.records.find(({ locale }) => locale === 'fa');

  await t.test('missing index', async () => {
    const { root } = await temporaryPackage();
    try {
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /index\.json.*missing/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await t.test('unknown source file', async () => {
    const { root, target } = await temporaryPackage();
    try {
      await writeFixture(target, header, [fa]);
      await writeFile(path.join(target, 'locales', 'unknown.json'), '{"locale":"unknown"}\n');
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /unknown=\[unknown\]/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await t.test('unknown source directory entry', async () => {
    const { root, target } = await temporaryPackage();
    try {
      await writeFixture(target, header, [fa]);
      await writeFile(path.join(target, 'README.md'), 'unowned file\n');
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /contain only index\.json and locales/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await t.test('missing locale source file', async () => {
    const { root, target } = await temporaryPackage();
    try {
      await writeFixture(target, header, [fa]);
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /missing=\[[^\]]+\]/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await t.test('file identity must match record identity', async () => {
    const { root, target } = await temporaryPackage();
    try {
      await writeFile(path.join(target, 'index.json'), `${JSON.stringify(header, null, 2)}\n`);
      await writeFile(path.join(target, 'locales', 'fa.json'), `${JSON.stringify({ ...fa, locale: 'fil' })}\n`);
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /record locale fil.*does not match source ID fa/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await t.test('locale source symlinks are rejected', async () => {
    const { root, target } = await temporaryPackage();
    try {
      await writeFile(path.join(target, 'index.json'), `${JSON.stringify(header, null, 2)}\n`);
      const outside = path.join(root, 'outside.json');
      await writeFile(outside, `${JSON.stringify(fa)}\n`);
      await symlink(outside, path.join(target, 'locales', 'fa.json'));
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /symlinks forbidden/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await t.test('duplicate nested JSON keys are rejected, including escaped duplicate names', async () => {
    const { root, target } = await temporaryPackage();
    try {
      await writeFixture(target, header, original.records);
      await writeFile(path.join(target, 'locales', 'fa.json'), '{"locale":"fa","reviewer":{"status":"approved","status":"pending-independent-review"}}\n');
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /duplicate JSON key.*status/u);
      await writeFile(path.join(target, 'locales', 'fa.json'), '{"locale":"fa","\\u006cocale":"different"}\n');
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /duplicate JSON key.*locale/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await t.test('source path rejects symlinked ancestors', async () => {
    const { root } = await temporaryPackage();
    const outside = path.join(root, 'outside');
    try {
      await mkdir(path.join(outside, 'fixtures', 'translation-reviews', 'locales'), { recursive: true });
      await writeFixture(path.join(outside, 'fixtures', 'translation-reviews'), header, original.records);
      await rm(path.join(root, 'scripts'), { recursive: true, force: true });
      await symlink(outside, path.join(root, 'scripts'));
      await assert.rejects(readTranslationReviewSources({ packageDir: root }), /symlink/u);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

test('assembler rejects malformed source data', async () => {
  const original = await readTranslationReviewSources({ packageDir });
  const fa = original.records.find(({ locale }) => locale === 'fa');

  assert.throws(
    () => assembleTranslationReviews({ ...original, records: [...original.records, fa] }),
    /duplicate locale source ID fa/u,
  );
  assert.throws(
    () => assembleTranslationReviews({ ...original, header: { ...original.header, schemaVersion: 3 } }),
    /schemaVersion must be 2/u,
  );
  assert.throws(
    () => assembleTranslationReviews({ ...original, records: original.records.slice(1) }),
    /do not match index localeIds/u,
  );
});

test('source records preserve locale IDs instead of deduplicating canonical aliases', async () => {
  const sources = await readTranslationReviewSources({ packageDir });
  const fixture = assembleTranslationReviews(sources);
  assert.deepEqual(
    fixture.catalogs.filter(({ locale }) => locale === 'tl' || locale === 'pnb').map(({ locale }) => locale),
    ['pnb', 'tl'],
  );
});

test('assembler rejects canonical identity collisions without rewriting source IDs', async () => {
  const original = await readTranslationReviewSources({ packageDir });
  const fil = { ...structuredClone(original.records.find(({ locale }) => locale === 'tl')), locale: 'fil' };
  const records = [...original.records, fil];
  const localeIds = [...original.header.localeIds, 'fil'].sort();
  assert.throws(
    () => assembleTranslationReviews({ header: { ...original.header, localeIds }, records }),
    /both canonicalize to fil/u,
  );
});
