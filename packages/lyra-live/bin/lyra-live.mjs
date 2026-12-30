#!/usr/bin/env node
/**
 * The lyra-live command line.
 *
 *   lyra-live init [directory] [--mode server|browser|scripted] [--smoke] [--local-tarballs dir]
 *     Scaffold a starter (no prompts, never overwrites; prints `{ ok, directory, files, next }`).
 *   lyra-live check-server <url> [--chat] [--provider id] [--model id] [--header 'name: value']... [--json]
 *     Probe a lyra-live/1 backend; exit 0 when every check passes, 1 when one fails, 3 when the
 *     server wants credentials first.
 *
 * Bad arguments exit 2 with the usage on stderr.
 */
import { MODES, SMOKE_MODES, init } from './init.mjs';

const USAGE = `lyra-live init [directory] [--mode server|browser|scripted] [--smoke] [--local-tarballs <dir>]
  Scaffold a starter in directory (default ./lyra-live-app). server (default): a Vite page with
  <lr-live-chat mode="server"> and a Node server holding the provider keys. browser: a static page
  where each user brings their own key. scripted: a static choice-tree page with no model, no key
  and no backend. --smoke (browser or scripted) adds a Playwright smoke test. --local-tarballs pins
  lyra-ui, lyra-gen and lyra-live to the .tgz files found in dir. The package name comes from the
  directory name.
lyra-live check-server <url> [--chat] [--provider id] [--model id] [--header 'name: value']... [--json]
  Check a lyra-live/1 backend at its base URL (the element's endpoint). Read-only unless --chat,
  which sends one short prompt. --header adds a request header (for example a session or token);
  its value is never printed. Exits 0 when every check passes, 1 when one fails and 3 when the
  server wants credentials first (rerun with --header).
`;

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
  if (!report.ok) process.exitCode = report.checks.some(c => c.status === 'fail') ? 1 : 3;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(USAGE);
    return;
  }
  if (command === 'init') {
    const { flags, positional } = parse(args, { values: ['mode', 'local-tarballs'], booleans: ['smoke'] });
    const mode = flags.mode ?? 'server';
    if (!MODES.includes(mode)) throw new UsageError('--mode is server, browser or scripted');
    if (positional.length > 1) throw new UsageError('init takes one directory');
    if (flags.smoke && !SMOKE_MODES.includes(mode)) throw new UsageError('--smoke needs --mode browser or scripted');
    await init(positional[0], mode, { smoke: flags.smoke === true, tarballs: flags['local-tarballs'], fail: message => new UsageError(message) });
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
