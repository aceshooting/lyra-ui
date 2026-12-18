#!/usr/bin/env node
/**
 * The lyra-live command line.
 *
 *   lyra-live init [directory] [--mode server|browser]
 *     Scaffold a starter (no prompts, never overwrites; prints `{ ok, directory, files, next }`).
 *   lyra-live check-server <url> [--chat] [--provider id] [--model id] [--header 'name: value']... [--json]
 *     Probe a lyra-live/1 backend; exit 0 when every check passes, 1 otherwise.
 *
 * Bad arguments exit 2 with the usage on stderr.
 */
import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = `lyra-live init [directory] [--mode server|browser]
  Scaffold a starter in directory (default ./lyra-live-app). server (default): a Vite page with
  <lr-live-chat mode="server"> and a Node server holding the provider keys. browser: a static page
  where each user brings their own key.
lyra-live check-server <url> [--chat] [--provider id] [--model id] [--header 'name: value']... [--json]
  Check a lyra-live/1 backend at its base URL (the element's endpoint). Read-only unless --chat,
  which sends one short prompt. --header adds a request header (for example a session or token);
  its value is never printed. Exits 0 when every check passes, 1 otherwise.
`;

const TEMPLATES = {
  server: ['.env.example', 'README.md', 'history-store.mjs', 'index.html', 'main.js', 'package.json', 'sample-tool.mjs', 'server.mjs', 'vite.config.js'],
  browser: ['README.md', 'index.html', 'main.js', 'package.json', 'vite.config.js'],
};
const NEXT = {
  server: 'cd into the directory, run npm install, copy .env.example to .env and fill in one provider, then run npm run server and npm run dev side by side.',
  browser: 'cd into the directory, run npm install, then npm run dev; each visitor enters their own key in the page.',
};
const SEMVER = /^\d+\.\d+\.\d+$/u;
const HEADER_NAME = /^[!#$%&'*+.^`|~\w-]+$/u;

class UsageError extends Error {}
const emit = value => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);

/** Parse `args` against the flags a command accepts; `booleans` take no value, `repeated` collect values. */
function parse(args, { values = [], booleans = [], repeated = [] }) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (booleans.includes(key)) {
      if (flags[key]) throw new UsageError(`--${key} given twice`);
      flags[key] = true;
      continue;
    }
    const value = args[i + 1];
    if (![...values, ...repeated].includes(key)) throw new UsageError(`unknown option --${key}`);
    if (value === undefined || value.startsWith('--')) throw new UsageError(`--${key} needs a value`);
    i++;
    if (repeated.includes(key)) (flags[key] ??= []).push(value);
    else if (Object.hasOwn(flags, key)) throw new UsageError(`--${key} given twice`);
    else flags[key] = value;
  }
  return { flags, positional };
}

/**
 * The Lyra UI or Lyra Gen range a starter pins: a published manifest's concrete peer range, else the
 * version installed next to this package (a workspace link), else `latest`.
 */
async function peerPin(metadata, name) {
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

async function init(directory, mode) {
  const target = resolve(directory ?? 'lyra-live-app');
  const files = TEMPLATES[mode];
  const existing = [];
  for (const name of files) {
    try {
      await (await open(join(target, name), 'r')).close();
      existing.push(name);
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw error;
    }
  }
  if (existing.length) {
    emit({ ok: false, diagnostics: [{ code: 'init.exists', severity: 'error', path: '', message: `Refusing to overwrite: ${existing.join(', ')}` }] });
    process.exitCode = 1;
    return;
  }
  const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const replacements = [
    ['__LYRA_LIVE_VERSION__', metadata.version],
    ['__LYRA_UI_PIN__', await peerPin(metadata, '@aceshooting/lyra-ui')],
    ['__LYRA_GEN_PIN__', await peerPin(metadata, '@aceshooting/lyra-gen')],
  ];
  const templates = new URL(`./templates/${mode}/`, import.meta.url);
  const texts = await Promise.all(files.map(async name => replacements.reduce((text, [from, to]) => text.replaceAll(from, to), await readFile(new URL(name, templates), 'utf8'))));
  await mkdir(target, { recursive: true });
  // `wx` refuses a file created since the check above instead of overwriting it.
  for (const [index, name] of files.entries()) await writeFile(join(target, name), texts[index], { flag: 'wx' });
  emit({ ok: true, directory: target, files, next: NEXT[mode] });
}

function headerFlags(list = []) {
  const headers = {};
  for (const entry of list) {
    const colon = entry.indexOf(':');
    const name = entry.slice(0, colon).trim().toLowerCase();
    if (colon < 1 || !HEADER_NAME.test(name)) throw new UsageError('--header takes "name: value"');
    headers[name] = entry.slice(colon + 1).trim();
  }
  return headers;
}

function serverUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new UsageError('check-server needs an http or https URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new UsageError('check-server needs an http or https URL');
  if (url.username || url.password) throw new UsageError('put credentials in --header, not in the URL');
  if (url.search || url.hash) throw new UsageError('the URL is a base path, without query or fragment');
  return url.href;
}

async function checkServerCommand(args) {
  const { flags, positional } = parse(args, { values: ['provider', 'model'], booleans: ['chat', 'json'], repeated: ['header'] });
  if (positional.length !== 1) throw new UsageError('check-server takes one URL');
  const options = { url: serverUrl(positional[0]), chat: flags.chat === true, provider: flags.provider, model: flags.model, headers: headerFlags(flags.header) };
  const { checkServer, formatReport } = await import('./check-server.mjs');
  const report = await checkServer(options);
  if (flags.json) emit(report);
  else process.stdout.write(formatReport(report));
  if (!report.ok) process.exitCode = 1;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(USAGE);
    return;
  }
  if (command === 'init') {
    const { flags, positional } = parse(args, { values: ['mode'] });
    const mode = flags.mode ?? 'server';
    if (!Object.hasOwn(TEMPLATES, mode)) throw new UsageError('--mode is server or browser');
    if (positional.length > 1) throw new UsageError('init takes one directory');
    await init(positional[0], mode);
    return;
  }
  if (command === 'check-server') {
    await checkServerCommand(args);
    return;
  }
  throw new UsageError(command ? `unknown command ${command}` : 'a command is required');
}

main().catch(error => {
  if (error instanceof UsageError) {
    process.stderr.write(`lyra-live: ${error.message}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  emit({ ok: false, diagnostics: [{ code: 'cli.failed', severity: 'error', path: '', message: 'Command failed. Check the arguments and the target directory. Run lyra-live help for usage.' }] });
  process.exitCode = 1;
});
