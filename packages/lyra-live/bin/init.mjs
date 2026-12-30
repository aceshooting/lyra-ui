/** `lyra-live init`: scaffold a server, browser or scripted starter. Imported by lyra-live.mjs. */
import { mkdir, open, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MODES = ['server', 'browser', 'scripted'];
export const SMOKE_MODES = ['browser', 'scripted'];
// Each entry is [name written, template file read]; `.gitignore` ships as `gitignore` because npm drops dotfiles of that name.
const TEMPLATES = {
  server: [['.env.example'], ['.gitignore', 'gitignore'], ['README.md'], ['address.mjs'], ['check.mjs'], ['history-store.mjs'], ['index.html'], ['main.js'], ['package.json'], ['sample-tool.mjs'], ['server.mjs'], ['vite.config.js']],
  browser: [['.gitignore', 'gitignore'], ['README.md'], ['index.html'], ['main.js'], ['package.json'], ['style.css'], ['vite.config.js']],
  scripted: [['.gitignore', 'gitignore'], ['README.md'], ['demo.js'], ['index.html'], ['main.js'], ['package.json'], ['style.css'], ['vite.config.js']],
};
const SMOKE = [['playwright.config.ts'], ['tests/smoke.spec.ts']];
const NEXT = {
  server: 'cd into the directory, run npm install, copy .env.example to .env and fill in one provider, then run npm run server and npm run dev side by side.',
  browser: 'cd into the directory, run npm install, then npm run dev; each visitor enters their own key in the page.',
  scripted: 'cd into the directory, run npm install, then npm run dev; no model, key or backend is needed.',
};
const SMOKE_NEXT = ' Run npm run build, then npx playwright install chromium and npm test for the smoke test.';
const SEMVER = /^\d+\.\d+\.\d+$/u;
const PACKAGES = { ui: '@aceshooting/lyra-ui', gen: '@aceshooting/lyra-gen', live: '@aceshooting/lyra-live' };

const emit = value => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);

/** A valid npm package name from a directory name: lower case, `[a-z0-9._~-]`, no leading `.`, `_` or `-`. */
function packageNameFor(directory) {
  const name = basename(directory)
    .toLowerCase()
    .replace(/[^a-z0-9._~-]+/gu, '-')
    .replace(/^[._-]+/u, '')
    .replace(/-{2,}/gu, '-')
    .slice(0, 214)
    .replace(/[-.]+$/u, '');
  return name || 'lyra-live-app';
}

/**
 * The Lyra UI or Lyra Gen range a starter pins: a published manifest's concrete peer range, else the
 * version installed next to this package (a workspace link), else `latest`.
 */
export async function peerPin(metadata, name) {
  const range = String(metadata.peerDependencies?.[name] ?? '');
  if (/^[\^~]\d+\.\d+\.\d+$/u.test(range)) return range;
  if (SEMVER.test(range)) return `^${range}`;
  try {
    const installed = JSON.parse(await readFile(fileURLToPath(import.meta.resolve(`${name}/package.json`)), 'utf8'));
    if (SEMVER.test(installed.version)) return `^${installed.version}`;
  } catch {
    // Not resolvable from here; fall through.
  }
  return 'latest';
}

/** The version in a tarball name that `tarballPins` matched. */
const versionOf = file => file.match(/(\d+)\.(\d+)\.(\d+)/u).slice(1).map(Number);
const byVersion = (a, b) => versionOf(a).reduce((diff, part, i) => diff || part - versionOf(b)[i], 0);

/** `file:` pins from the `aceshooting-lyra-<ui|gen|live>-<version>.tgz` files in `directory` (newest wins). */
async function tarballPins(directory, fail) {
  const root = resolve(directory);
  let names;
  try {
    names = await readdir(root);
  } catch {
    throw fail('--local-tarballs needs an existing directory');
  }
  const pins = {};
  for (const key of Object.keys(PACKAGES)) {
    const prefix = `aceshooting-lyra-${key}-`;
    const found = names.filter(name => name.startsWith(prefix) && name.endsWith('.tgz') && /^\d+\.\d+\.\d+(?:-[\w.]+)?$/u.test(name.slice(prefix.length, -4))).sort(byVersion);
    if (!found.length) throw fail(`--local-tarballs: no ${prefix}<version>.tgz in the directory`);
    pins[key] = `file:${join(root, found.at(-1))}`;
  }
  return pins;
}

async function exists(path) {
  try {
    await (await open(path, 'r')).close();
    return true;
  } catch (error) {
    if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw error;
    return false;
  }
}

/** Scaffold `directory` (default ./lyra-live-app); never overwrites and prints `{ ok, directory, files, next }`. */
export async function init(directory, mode, { smoke = false, tarballs, fail }) {
  const target = resolve(directory ?? 'lyra-live-app');
  const entries = [...TEMPLATES[mode], ...(smoke ? SMOKE : [])];
  const files = entries.map(([name]) => name);
  const pins = tarballs === undefined ? undefined : await tarballPins(tarballs, fail);
  const existing = [];
  for (const name of files) if (await exists(join(target, name))) existing.push(name);
  if (existing.length) {
    emit({ ok: false, diagnostics: [{ code: 'init.exists', severity: 'error', path: '', message: `Refusing to overwrite: ${existing.join(', ')}` }] });
    process.exitCode = 1;
    return;
  }
  const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const replacements = [
    ['__PACKAGE_NAME__', packageNameFor(target)],
    ['__LYRA_LIVE_VERSION__', metadata.version],
    ['__LYRA_LIVE_PIN__', pins?.live ?? `^${metadata.version}`],
    ['__LYRA_UI_PIN__', pins?.ui ?? await peerPin(metadata, PACKAGES.ui)],
    ['__LYRA_GEN_PIN__', pins?.gen ?? await peerPin(metadata, PACKAGES.gen)],
  ];
  const texts = await Promise.all(entries.map(async ([name, source = name]) => {
    const isSmoke = smoke && SMOKE.some(([smokeName]) => smokeName === name);
    const directoryName = isSmoke ? (name === 'playwright.config.ts' ? 'browser-smoke' : `${mode}-smoke`) : mode;
    // A pin may hold a path with characters that JSON escapes, or `$`, which a replacement string would expand.
    const fill = to => (name === 'package.json' ? JSON.stringify(to).slice(1, -1) : to);
    const text = replacements.reduce((current, [from, to]) => current.replaceAll(from, () => fill(to)), await readFile(new URL(`./templates/${directoryName}/${source}`, import.meta.url), 'utf8'));
    return name === 'package.json' && smoke ? withSmokeScripts(text) : text;
  }));
  await mkdir(target, { recursive: true });
  // `wx` refuses a file created since the check above instead of overwriting it.
  for (const [index, name] of files.entries()) {
    await mkdir(dirname(join(target, name)), { recursive: true });
    await writeFile(join(target, name), texts[index], { flag: 'wx' });
  }
  emit({ ok: true, directory: target, files, next: NEXT[mode] + (smoke ? SMOKE_NEXT : '') });
}

function withSmokeScripts(text) {
  const pkg = JSON.parse(text);
  pkg.scripts.test = 'playwright test';
  pkg.devDependencies['@playwright/test'] = '^1.66.1';
  return `${JSON.stringify(pkg, null, 2)}\n`;
}
