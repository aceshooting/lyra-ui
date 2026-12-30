import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { parseModule } from './lib/ast.mjs';

export const SSR_RENDER_COMMAND = 'lyra-ssr-render';
export const SSR_WARM_COMMAND = 'lyra-ssr-warm';

const builtPackage = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const staticImports = new Map();

function importsOf(file) {
  let found = staticImports.get(file);
  if (!found) {
    const { module } = parseModule(file, readFileSync(file, 'utf8'));
    const requests = [
      ...module.staticImports.map((entry) => entry.moduleRequest.value),
      ...module.staticExports.flatMap((entry) => entry.entries.map(({ moduleRequest }) => moduleRequest?.value)),
    ];
    found = [...new Set(requests)].filter((request) => request?.startsWith('.')).map((request) => resolve(dirname(file), request));
    staticImports.set(file, found);
  }
  return found;
}

/** URLs of the built modules that the elements named in a test's source import statically. */
export function fixtureModules(source, dist = builtPackage) {
  const root = resolve(dist);
  const queue = [...new Set(source.match(/\blr-[a-z][a-z0-9-]*/g))].map((tag) => join(root, 'components', `${tag}.js`));
  const files = new Set();
  for (let file = queue.pop(); file; file = queue.pop()) {
    const rel = relative(root, file);
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || files.has(file) || !existsSync(file)) continue;
    files.add(file);
    queue.push(...importsOf(file));
  }
  return [...files].map((file) => `/dist/${relative(root, file).replaceAll('\\', '/')}`).sort();
}

/**
 * Renders a serialized Lit template with @lit-labs/ssr and the built Lyra registrations, for the
 * browser-side `ssrFixture()` helper (test/wtr-ssr-fixture.ts). One worker serves the whole run:
 * loading the complete registration graph once costs seconds, each later render milliseconds.
 */
export function ssrFixturePlugin() {
  let worker;
  let ready;
  let nextId = 0;
  const pending = new Map();

  const failAll = (error) => {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };

  const start = () => {
    ready ??= new Promise((resolve, reject) => {
      worker = new Worker(new URL('./wtr-ssr-render-worker.mjs', import.meta.url));
      worker.unref();
      worker.on('message', (message) => {
        if (message.ready) return resolve();
        const request = pending.get(message.id);
        if (!request) return;
        pending.delete(message.id);
        if (message.error) request.reject(new Error(message.error));
        else request.resolve(message.result);
      });
      worker.on('error', (error) => {
        reject(error);
        failAll(error);
      });
      worker.on('exit', (code) => {
        const error = new Error(`SSR fixture worker exited with code ${code}`);
        reject(error);
        failAll(error);
        ready = undefined;
      });
    });
    return ready;
  };

  return {
    name: 'lyra-ssr-fixture',
    async executeCommand({ command, payload, session }) {
      if (command === SSR_WARM_COMMAND) {
        // The test runner gives up on a command after 20 seconds. Answer before that, so the browser can ask again.
        let timer;
        const waiting = new Promise((resolve) => { timer = setTimeout(resolve, 10_000, false); });
        try {
          const testFile = session?.testFile;
          return await Promise.race([
            start().then(() => (testFile && existsSync(testFile) ? fixtureModules(readFileSync(testFile, 'utf8')) : [])),
            waiting,
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
      if (command !== SSR_RENDER_COMMAND) return;
      if (!payload || typeof payload !== 'object' || payload.template?.kind !== 'template') {
        throw new Error(`${SSR_RENDER_COMMAND} expects a serialized template payload.`);
      }
      await start();
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({
          id,
          template: payload.template,
          locale: { catalogs: payload.catalogs ?? [], serverLocale: payload.serverLocale },
        });
      });
    },
    async serverStop() {
      await worker?.terminate();
    },
  };
}
