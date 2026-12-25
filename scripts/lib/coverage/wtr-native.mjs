import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { servedOffsets } from './merged-v8.mjs';

/**
 * Makes a companion's Web Test Runner configuration collect raw Chromium coverage of the package's
 * own source. Its modules are served from the instrumented build that the Node tests also run, so
 * both collectors observe one text and their captures merge exactly; every other module keeps the
 * normal transformation. Each page writes a dump in the format of `NODE_V8_COVERAGE`.
 */
export function withNativeCoverage(config, { repoRoot, directory, build, output }) {
  const prefix = `/packages/${directory}/src/`;
  const builtFile = (path) => {
    if (!path.startsWith(prefix) || !path.endsWith('.ts')) return undefined;
    const file = resolve(repoRoot, 'packages', directory, build, `${path.slice(prefix.length, -3)}.js`);
    return existsSync(file) ? file : undefined;
  };
  for (const plugin of config.plugins.filter(({ name }) => name === 'esbuild')) {
    const transform = plugin.transform.bind(plugin);
    plugin.transform = (context) => builtFile(context.path) ? undefined : transform(context);
  }
  for (const launcher of config.browsers) {
    const { createPageFn, stopSession } = launcher;
    launcher.createPageFn = async (options) => {
      const page = await createPageFn(options);
      await page.coverage.startJSCoverage();
      return page;
    };
    launcher.stopSession = async (sessionId) => {
      const result = [];
      for (const entry of await launcher.getPage(sessionId).coverage.stopJSCoverage()) {
        const file = entry.url.startsWith('http') ? builtFile(new URL(entry.url).pathname) : undefined;
        if (!file) continue;
        const offset = servedOffsets(readFileSync(file, 'utf8'), entry.source);
        result.push({
          url: pathToFileURL(file).href,
          functions: entry.functions.map((block) => ({
            ...block,
            ranges: block.ranges.map((range) => ({ ...range, startOffset: offset(range.startOffset), endOffset: offset(range.endOffset) })),
          })),
        });
      }
      await mkdir(output, { recursive: true });
      await writeFile(join(output, `${randomUUID()}.json`), JSON.stringify({ result }));
      return stopSession.call(launcher, sessionId);
    };
  }
  return {
    ...config,
    plugins: [{
      name: 'lyra-instrumented-source',
      serve(context) {
        const file = builtFile(context.path);
        return file ? { body: readFileSync(file, 'utf8'), type: 'js' } : undefined;
      },
    }, ...config.plugins],
  };
}
