import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import axe from 'axe-core';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { FAMILY_LABELS } from '../.storybook/story-indexer.js';
import { findUnexpectedDiagnostics } from './docs-diagnostics.mjs';
import {
  buildStorybookDocsAuditPlan,
  collectStoryOwners,
  findStoryOwnershipFailures,
  manifestTagNames,
  resolveStoryOwnerDocs,
} from './storybook-contracts.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const staticRoot = resolve(root, process.env.STORYBOOK_STATIC_DIR ?? 'storybook-static');
const indexPath = join(staticRoot, 'index.json');
const manifestPath = join(root, 'packages/lyra-ui/custom-elements.json');
const requestedDocsAuditConcurrency = Number(process.env.STORYBOOK_DOCS_AUDIT_CONCURRENCY ?? 4);
const docsAuditConcurrency = Math.min(
  8,
  Math.max(
    1,
    Number.isFinite(requestedDocsAuditConcurrency) ? Math.trunc(requestedDocsAuditConcurrency) : 4,
  ),
);

// WCAG 2.2 SC 1.4.3 relative luminance, over the `rgb(r, g, b)` strings getComputedStyle returns.
// packages/lyra-ui/scripts/check-contrast.mjs has the same formula, but it reads hex out of the
// token sources and does not export it; this one measures what a browser actually painted.
const srgbToLinear = (channel) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

function relativeLuminance(color) {
  const channels = color.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number);
  if (channels?.length !== 3) return null;
  const [r, g, b] = channels.map((channel) => srgbToLinear(channel / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foreground, background) {
  const lf = relativeLuminance(foreground);
  const lb = relativeLuminance(background);
  if (lf === null || lb === null) return 0;
  return (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
}

const requiredStories = [
  'checkbox--default',
  'dialog--open-initially',
  'responsivepanel--forced-overlay-bottom-sheet',
  'apprail--forced-icon-only',
  'layout-page--desktop',
  'table--default',
  'toast--triggers',
  'codeblock--plain-fallback',
  'charts-litechart--default',
  'map--default',
  'graph--default',
  // Representative coverage for the new component families (flow canvas, KG-RAG/graph-explorer,
  // chat pickers/cards, and new document viewers) added since this list was last extended -- see
  // the dedicated checks below for what each one actually asserts.
  'emoji-picker--with-supplied-groups',
  'voice-picker--default',
  'source-picker--default',
  'entity-card--default',
  'flow-canvas--default',
  'graph-legend--default',
  'documentviewer-notebookviewer--default',
  'archiveviewer--default',
  'documentviewer-xmlviewer--default',
  'threadlist--default',
];

const storyChecks = new Map([
  ['checkbox--default', 'lr-checkbox'],
  ['dialog--open-initially', 'lr-dialog'],
  ['responsivepanel--forced-overlay-bottom-sheet', 'lr-responsive-panel'],
  ['apprail--forced-icon-only', 'lr-app-rail'],
  ['layout-page--desktop', 'lr-page'],
  ['table--default', 'lr-table'],
  ['toast--triggers', 'button'],
  ['codeblock--plain-fallback', 'lr-code-block'],
  ['charts-litechart--default', 'lr-lite-chart'],
  ['map--default', 'lr-map'],
  ['graph--default', 'lr-graph'],
  ['emoji-picker--with-supplied-groups', 'lr-emoji-picker'],
  ['voice-picker--default', 'lr-voice-picker'],
  ['source-picker--default', 'lr-source-picker'],
  ['entity-card--default', 'lr-entity-card'],
  ['flow-canvas--default', 'lr-flow-canvas'],
  ['graph-legend--default', 'lr-graph-legend'],
  ['documentviewer-notebookviewer--default', 'lr-notebook-viewer'],
  ['archiveviewer--default', 'lr-archive-viewer'],
  ['documentviewer-xmlviewer--default', 'lr-xml-viewer'],
  ['threadlist--default', 'lr-thread-list'],
]);

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const isHydrationWarning = (message) =>
  message.type() === 'warning' && /\bhydrat(?:e|ed|es|ing|ion)\b/i.test(message.text());

export async function serve(request, response, directory = staticRoot) {
  let requestPath;
  try {
    requestPath = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }
  const relativePath = requestPath === '/' ? 'index.html' : requestPath.slice(1);
  const filePath = normalize(join(directory, relativePath));
  if (filePath !== directory && !filePath.startsWith(`${directory}${sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) throw new Error('not a file');
    const body = await readFile(filePath);
    // Chromium must know a large bundle's size before deciding whether it fits its HTTP cache.
    // A cacheable chunked response can instead fail mid-stream with ERR_CACHE_WRITE_FAILURE.
    const headers = {
      'content-type': mimeTypes[extname(filePath)] ?? 'application/octet-stream',
      'content-length': body.byteLength,
    };
    if (relativePath.startsWith('assets/')) {
      headers['cache-control'] = 'public, max-age=31536000, immutable';
    }
    response.writeHead(200, headers);
    response.end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine Storybook server port');
  return `http://127.0.0.1:${address.port}`;
}

async function componentStoryFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const child = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await componentStoryFiles(child)));
    else if (entry.name.endsWith('.stories.ts')) files.push(child);
  }
  return files;
}

let currentStoryId;

async function waitForStory(page, baseUrl, id, viewport, theme = 'light', presentationGlobals = '') {
  currentStoryId = id;
  try {
    await page.setViewportSize(viewport);
    const url = new URL(`${baseUrl}/iframe.html`);
    url.searchParams.set('id', id);
    url.searchParams.set('viewMode', 'story');
    url.searchParams.set('globals', [`theme:${theme}`, presentationGlobals].filter(Boolean).join(';'));
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.waitForFunction(
      () => Boolean(document.querySelector('#storybook-root')?.firstElementChild),
      undefined,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(150);
  } catch (error) {
    throw new Error(`${id} did not render: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function isAbortedStorybookServiceRequest(request, baseUrl) {
  if (request.failure()?.errorText !== 'net::ERR_ABORTED') return false;
  const url = new URL(request.url());
  return url.origin === new URL(baseUrl).origin && /^\/services\/core\/[a-z-]+\/[^/]+\.json$/u.test(url.pathname);
}

async function waitForDocs(page, baseUrl, id, theme = 'dark') {
  currentStoryId = `${id}/docs`;
  await page.setViewportSize({ width: 1280, height: 800 });

  const url = new URL(baseUrl);
  url.searchParams.set('path', `/docs/${id}`);
  url.searchParams.set('globals', `theme:${theme}`);
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 20_000 });

  const iframe = await page.waitForSelector('#storybook-preview-iframe', { timeout: 15_000 });
  const frame = await iframe.contentFrame();
  if (!frame) throw new Error(`${id} docs iframe was not available`);

  try {
    await frame.waitForSelector('.sbdocs-wrapper', { timeout: 15_000 });
  } catch (error) {
    throw new Error(`${id} docs iframe did not mount: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    await frame.waitForFunction(
      (expectedTheme) => document.documentElement.dataset.lrMode === expectedTheme,
      theme,
      { timeout: 15_000 },
    );
  } catch {
    const state = await frame.evaluate(() => ({
      dataset: document.documentElement.dataset.lrMode,
      url: location.href,
    }));
    throw new Error(`${id} Docs did not apply mode ${theme}: ${JSON.stringify(state)}`);
  }
  return frame;
}

async function chooseToolbarTheme(page, currentTheme, nextTheme) {
  const themeButton = page
    .getByRole('button')
    .filter({ hasText: new RegExp(`^${currentTheme}$`, 'i') })
    .first();
  await themeButton.waitFor({ state: 'visible', timeout: 10_000 });
  await themeButton.click();

  const option = page.getByRole('option').filter({ hasText: new RegExp(`^${nextTheme}$`, 'i') }).first();
  await option.waitFor({ state: 'visible', timeout: 10_000 });
  await option.click();
}

async function runA11y(page, id) {
  await page.addScriptTag({ content: axe.source });
  const result = await page.evaluate(async () => {
    const config = { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } };
    return globalThis.axe.run(document, config);
  });
  if (result.violations.length) {
    const summary = result.violations
      .map((violation) => `${violation.id}: ${violation.nodes.length} node(s)`)
      .join(', ');
    throw new Error(`${id} has accessibility violations: ${summary}`);
  }
}

async function expectSelector(page, id, selector) {
  const count = await page.locator(selector).count();
  if (count === 0) throw new Error(`${id} did not render ${selector}`);
}

async function waitForCheckedStory(page, baseUrl, id, viewport, theme = 'light') {
  await waitForStory(page, baseUrl, id, viewport, theme);
  await expectSelector(page, id, storyChecks.get(id));
}

// A few new-family viewers (notebook-viewer, thread-list) delegate row rendering to the internal
// `lr-virtual-list`, which needs a ResizeObserver-driven layout pass (beyond `waitForStory`'s own
// settle window) before the windowed row count is final. Poll instead of guessing a fixed delay.
async function waitForLocatorCount(locator, predicate, timeoutMs = 5000) {
  const start = Date.now();
  let last = -1;
  while (Date.now() - start < timeoutMs) {
    last = await locator.count();
    if (predicate(last)) return last;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out waiting for locator count (last seen: ${last})`);
}

export async function auditComponentDocs(context, baseUrl, entries) {
  const work = buildStorybookDocsAuditPlan(entries);
  const failures = [];
  let cursor = 0;

  async function worker() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= work.length) break;

      // Keep navigation/session state page-scoped. The surrounding BrowserContext still shares
      // immutable assets, but a preload-reload guard or late diagnostic cannot leak into the next
      // owner and be misattributed there.
      const auditPage = await context.newPage();
      const { entry: ownedDoc, matrices } = work[index];
      const { entry, expectedTag } = ownedDoc;
      const diagnostics = { console: [], pageErrors: [], requests: [], responses: [], navigations: [] };
      const onPageError = (error) => diagnostics.pageErrors.push(String(error));
      const onConsole = (message) => {
        if (message.type() === 'warning' || message.type() === 'error') {
          diagnostics.console.push({
            type: message.type(),
            text: message.text(),
            url: message.location().url,
          });
        }
      };
      const onRequestFailed = (request) =>
        diagnostics.requests.push({
          url: request.url(),
          error: request.failure()?.errorText ?? 'unknown error',
        });
      const onResponse = (response) => {
        if (response.status() >= 400) {
          diagnostics.responses.push({ url: response.url(), status: response.status() });
        }
      };
      auditPage.on('pageerror', onPageError);
      auditPage.on('console', onConsole);
      auditPage.on('requestfailed', onRequestFailed);
      auditPage.on('response', onResponse);

      try {
        await auditPage.setViewportSize({ width: matrices[0].width, height: matrices[0].height });
        await auditPage.goto(
          `${baseUrl}/iframe.html?id=${encodeURIComponent(entry.id)}&viewMode=docs&globals=theme:dark;direction:ltr`,
          { waitUntil: 'domcontentloaded', timeout: 20_000 },
        );
        try {
          await auditPage.waitForSelector('.sbdocs-wrapper', { timeout: 15_000 });
        } catch (error) {
          throw new Error(`${entry.id} docs iframe did not mount: ${error instanceof Error ? error.message : String(error)}`);
        }
        // The docs wrapper mounts before its lazy primary story.
        await auditPage.waitForFunction(
          (tag) => Boolean(document.querySelector('.docs-story')?.querySelector(tag)),
          expectedTag,
          { timeout: 15_000 },
        );

        for (const matrix of matrices) {
          await auditPage.setViewportSize({ width: matrix.width, height: matrix.height });
          await auditPage.evaluate((direction) => {
            document.documentElement.dir = direction;
            document.documentElement.dataset.lyraDirection = direction;
          }, matrix.direction);

          const layout = await auditPage.evaluate(async (ownedTag) => {
            // Let the root direction mutation and ResizeObserver delivery reach components before
            // collecting their update promises. The width-settle loop below then covers late Docs
            // table layout just as it did when every matrix used a separate navigation.
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const updatePromises = [...document.querySelectorAll('*')]
              .filter(
                (element) =>
                  element.localName.startsWith('lr-') &&
                  typeof element.updateComplete?.then === 'function',
              )
              .map((element) => element.updateComplete.catch(() => undefined));
            await Promise.all(updatePromises);

            // Storybook's Docs page applies some layout-affecting CSS -- notably the ArgsTable's
            // horizontal-scroll wrapper -- asynchronously, after custom elements finish updating.
            // A page whose ArgsTable is unusually wide relative to its scroller (little margin
            // before that wrapper's overflow-x is actually applied) can get measured mid-reflow
            // under CI's tighter CPU budget, producing a false "document width exceeds" failure
            // even though the wrapper ends up correctly scoped a frame or two later. Wait for
            // document.documentElement.scrollWidth to stop moving across consecutive animation
            // frames instead of trusting a snapshot taken at a fixed, content-agnostic delay.
            let lastScrollWidth = document.documentElement.scrollWidth;
            let stableFrames = 0;
            const settleDeadline = performance.now() + 1000;
            while (stableFrames < 3 && performance.now() < settleDeadline) {
              await new Promise((resolve) => requestAnimationFrame(resolve));
              const currentScrollWidth = document.documentElement.scrollWidth;
              if (currentScrollWidth === lastScrollWidth) {
                stableFrames += 1;
              } else {
                stableFrames = 0;
                lastScrollWidth = currentScrollWidth;
              }
            }

            const apiTables = [...document.querySelectorAll('table.docblock-argstable')].map((table) => {
              const scroller = table.parentElement;
              return {
                tableWidth: Math.round(table.getBoundingClientRect().width),
                scrollerClientWidth: scroller?.clientWidth ?? 0,
                scrollerScrollWidth: scroller?.scrollWidth ?? 0,
                scrollerOverflowX: scroller ? getComputedStyle(scroller).overflowX : '',
              };
            });
            const openFrames = [...document.querySelectorAll('.docs-story [open]')]
              .filter((element) => element.localName.startsWith('lr-'))
              .map((element) => {
                const canvas = element.closest('.docs-story');
                const preview = element.closest('.sbdocs-preview');
                const zoomWrapper = canvas?.querySelector(
                  ':scope > div:has(> .innerZoomElementWrapper)',
                );
                return {
                  tag: element.localName,
                  canvasOverflow: canvas ? getComputedStyle(canvas).overflow : '',
                  previewOverflow: preview ? getComputedStyle(preview).overflow : '',
                  zoomTransform: zoomWrapper ? getComputedStyle(zoomWrapper).transform : '',
                };
              });
            const visibleErrors = [
              ...document.querySelectorAll('.sb-errordisplay, [data-testid="storyError"]'),
            ]
              .filter((element) => {
                const style = getComputedStyle(element);
                const rect = element.getBoundingClientRect();
                return style.display !== 'none' && style.visibility !== 'hidden' && rect.height > 0;
              })
              .map((element) => element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 300) ?? '');
            const primaryCanvas = document.querySelector('.docs-story');

            return {
              documentClientWidth: document.documentElement.clientWidth,
              documentScrollWidth: document.documentElement.scrollWidth,
              apiTables,
              openFrames,
              visibleErrors,
              primaryCanvasOwnsTag: Boolean(primaryCanvas?.querySelector(ownedTag)),
              direction: getComputedStyle(document.documentElement).direction,
              directionDataset: document.documentElement.dataset.lyraDirection,
            };
          }, expectedTag);

          const pageFailures = [];
          if (layout.direction !== matrix.direction || layout.directionDataset !== matrix.direction) {
            pageFailures.push(
              `direction did not settle to ${matrix.direction}: ${JSON.stringify({
                direction: layout.direction,
                dataset: layout.directionDataset,
              })}`,
            );
          }
          if (layout.documentScrollWidth > layout.documentClientWidth + 1) {
            pageFailures.push(
              `document width ${layout.documentScrollWidth}px exceeds ${layout.documentClientWidth}px`,
            );
          }
          for (const table of layout.apiTables) {
            if (
              table.tableWidth > table.scrollerClientWidth + 1 &&
              (!['auto', 'scroll'].includes(table.scrollerOverflowX) ||
                table.scrollerScrollWidth <= table.scrollerClientWidth)
            ) {
              pageFailures.push(`wide API table is not locally scrollable: ${JSON.stringify(table)}`);
            }
          }
          for (const frame of layout.openFrames) {
            if (
              frame.canvasOverflow !== 'visible' ||
              frame.previewOverflow !== 'visible' ||
              frame.zoomTransform !== 'none'
            ) {
              pageFailures.push(`open ${frame.tag} is trapped by its Docs frame: ${JSON.stringify(frame)}`);
            }
          }
          pageFailures.push(...layout.visibleErrors.map((error) => `Storybook error display: ${error}`));
          if (!layout.primaryCanvasOwnsTag) {
            pageFailures.push(`primary canvas did not render ${expectedTag}`);
          }
          if (pageFailures.length) {
            failures.push(`${entry.id} [${matrix.name}]: ${pageFailures.join('; ')}`);
          }
        }
      } catch (error) {
        failures.push(`${entry.id}: ${error instanceof Error ? error.message : error}`);
      } finally {
        // A failed runtime import can leave only the loading skeleton. Preserve its network or
        // console cause even when readiness fails before the layout checks can start.
        const diagnosticFailures = findUnexpectedDiagnostics({ id: entry.id, diagnostics });
        if (diagnosticFailures.length) {
          failures.push(
            `${entry.id} [diagnostics]: ${diagnosticFailures
              .map((diagnostic) => `${diagnostic.kind}: ${JSON.stringify(diagnostic.value)}`)
              .join('; ')}`,
          );
        }
        auditPage.off('pageerror', onPageError);
        auditPage.off('console', onConsole);
        auditPage.off('requestfailed', onRequestFailed);
        auditPage.off('response', onResponse);
        await auditPage.close().catch(() => {});
      }
    }
  }

  await Promise.all(Array.from({ length: docsAuditConcurrency }, () => worker()));
  if (failures.length) {
    throw new Error(
      `Docs layout audit failed with ${failures.length} issue(s) across ${work.length * 3} page/viewport checks:\n${failures.join('\n')}`,
    );
  }

  return { pages: entries.length, checks: work.length * 3 };
}

async function main() {
  let index;
  try {
    index = JSON.parse(await readFile(indexPath, 'utf8'));
  } catch {
    throw new Error('storybook-static/index.json is missing; run `pnpm docs:build` first');
  }

  const entries = new Set(Object.keys(index.entries ?? {}));
  for (const id of requiredStories) {
    if (!entries.has(id)) throw new Error(`Storybook catalog is missing required story ${id}`);
  }

  const familyLabels = new Set(Object.values(FAMILY_LABELS));
  const componentEntries = Object.values(index.entries ?? {}).filter((entry) =>
    entry.importPath?.includes('/src/components/'),
  );
  const ungroupedEntries = componentEntries.filter((entry) => !familyLabels.has(entry.title?.split('/')[0]));
  if (ungroupedEntries.length) {
    throw new Error(
      `Storybook component entries are not grouped by family: ${ungroupedEntries
        .slice(0, 5)
        .map((entry) => `${entry.id} (${entry.title})`)
        .join(', ')}`,
    );
  }

  const storyRoot = join(root, 'packages/lyra-ui/src/components');
  const storyPaths = (await componentStoryFiles(storyRoot)).map(
    (file) => `./${relative(root, file).split(sep).join('/')}`,
  );
  const storyOwners = await collectStoryOwners(storyPaths, (importPath) =>
    readFile(join(root, importPath.slice(2)), 'utf8'),
  );
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const ownershipFailures = findStoryOwnershipFailures(manifestTagNames(manifest), storyOwners);
  const { docs: componentDocs, failures: docsOwnershipFailures } = resolveStoryOwnerDocs(
    componentEntries,
    storyOwners,
  );
  if (ownershipFailures.length || docsOwnershipFailures.length) {
    throw new Error(
      `Storybook component ownership is incomplete:\n${[
        ...ownershipFailures,
        ...docsOwnershipFailures,
      ].join('\n')}`,
    );
  }
  const assetNames = await readdir(join(staticRoot, 'assets'));
  if (!assetNames.some((name) => name.startsWith('maplibre-gl-worker-'))) {
    throw new Error(
      'Storybook is missing the MapLibre module worker; configure its Vite worker URL before rendering map stories',
    );
  }

  const server = createServer(serve);
  let browser;
  let smokeContext;
  let page;
  let docsContext;

  // Everything that can fail after the server exists runs inside this block: a listening server or a
  // launched browser left behind would keep the process alive after the failure.
  try {
    const baseUrl = await listen(server);
    browser = await chromium.launch({ headless: true });
    smokeContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
    });
    page = await smokeContext.newPage();
    const browserErrors = [];
    page.on('pageerror', (error) => {
      browserErrors.push(`${currentStoryId}: pageerror: ${String(error)}`);
    });
    page.on('console', (message) => {
      if (message.type() === 'error' || isHydrationWarning(message)) {
        browserErrors.push(`${currentStoryId}: console: ${message.text()}`);
      }
    });
    page.on('requestfailed', (request) => {
      // Storybook 11's manager fetches static docgen/story-docs service payloads for the current
      // component; navigating to the next page cancels the in-flight ones. A missing payload still
      // fails through the HTTP status check below.
      if (isAbortedStorybookServiceRequest(request, baseUrl)) return;
      browserErrors.push(
        `${currentStoryId}: request failed: ${request.url()} (${request.failure()?.errorText ?? 'unknown error'})`,
      );
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        browserErrors.push(`${currentStoryId}: HTTP ${response.status()}: ${response.url()}`);
      }
    });
    const docsIdForTag = (tag) => {
      const match = componentDocs.find(({ expectedTag }) => expectedTag === tag);
      if (!match) throw new Error(`Storybook has no docs entry for ${tag}`);
      return match.entry.id;
    };

    const docsFrame = await waitForDocs(page, baseUrl, docsIdForTag('lr-checkbox'), 'dark');
    await docsFrame.waitForSelector('lr-checkbox', { timeout: 15_000 });
    const darkDocsTheme = await docsFrame.evaluate(() => {
      const wrapper = document.querySelector('.sbdocs-wrapper');
      const heading = document.querySelector('.sbdocs-title');
      const checkbox = document.querySelector('lr-checkbox');
      const checkboxLabel = checkbox?.shadowRoot?.querySelector('[part="label"]');
      return {
        dataset: document.documentElement.dataset.lrMode,
        look: document.documentElement.dataset.lrLook,
        surface: document.documentElement.dataset.lrSurface,
        accent: document.documentElement.dataset.lrAccent,
        accentColor: getComputedStyle(document.documentElement).getPropertyValue('--lr-theme-accent').trim(),
        wrapperBackground: wrapper ? getComputedStyle(wrapper).backgroundColor : '',
        headingColor: heading ? getComputedStyle(heading).color : '',
        checkboxColor: checkboxLabel ? getComputedStyle(checkboxLabel).color : '',
      };
    });
    // The heading is Storybook's own React chrome, so its colour is pinned exactly. Since 8.0.0
    // Storybook's chrome reads the same production theme tokens as the checkbox label (see
    // .storybook/theme-contract.js), so the two currently resolve to the same colour -- but that's
    // an implementation detail of the checkbox's own token wiring, not something this check should
    // assume. What this check is named for is legibility, so measure that directly: the component's
    // text must actually carry WCAG AA contrast against the surface it is drawn on.
    const checkboxContrast = contrastRatio(darkDocsTheme.checkboxColor, darkDocsTheme.wrapperBackground);
    if (
      darkDocsTheme.dataset !== 'dark' ||
      darkDocsTheme.look !== 'shadcn' || darkDocsTheme.surface !== 'glass' || darkDocsTheme.accent !== 'emerald' ||
      darkDocsTheme.accentColor !== '#34d399' ||
      darkDocsTheme.wrapperBackground !== 'rgb(10, 10, 10)' ||
      darkDocsTheme.headingColor !== 'rgb(250, 250, 250)' ||
      !(checkboxContrast >= 4.5)
    ) {
      throw new Error(
        `dark Docs theme is not consistently legible: ${JSON.stringify({ ...darkDocsTheme, checkboxContrast })}`,
      );
    }

    for (const privateMember of ['_checked', 'deferredLoad', 'effectiveLocale']) {
      if ((await docsFrame.getByText(privateMember, { exact: true }).count()) > 0) {
        throw new Error(`Checkbox Docs exposes non-public API member ${privateMember}`);
      }
    }
    if ((await docsFrame.getByText('checked', { exact: true }).count()) === 0) {
      throw new Error('Checkbox Docs did not render its public checked API');
    }

    await chooseToolbarTheme(page, 'Dark', 'Light');
    await docsFrame.waitForFunction(() => document.documentElement.dataset.lrMode === 'light');
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(255, 255, 255)');
    const lightDocsTheme = await docsFrame.evaluate(() => {
      const wrapper = document.querySelector('.sbdocs-wrapper');
      const heading = document.querySelector('.sbdocs-title');
      return {
        wrapperBackground: wrapper ? getComputedStyle(wrapper).backgroundColor : '',
        headingColor: heading ? getComputedStyle(heading).color : '',
        look: document.documentElement.dataset.lrLook,
        surface: document.documentElement.dataset.lrSurface,
        accent: document.documentElement.dataset.lrAccent,
      };
    });
    if (
      lightDocsTheme.wrapperBackground !== 'rgb(255, 255, 255)' ||
      lightDocsTheme.headingColor !== 'rgb(10, 10, 10)' ||
      lightDocsTheme.look !== 'shadcn' || lightDocsTheme.surface !== 'glass' || lightDocsTheme.accent !== 'emerald'
    ) {
      throw new Error(`light Docs theme did not follow the toolbar: ${JSON.stringify(lightDocsTheme)}`);
    }

    // No high-contrast pass here: `LyraMode` is `'light' | 'dark' | 'system' | 'unset'` and theme.css
    // declares no high-contrast block, so the mode this used to select existed only in Storybook's
    // former hand-maintained preview palette. Storybook now renders the production theme. The
    // unit tests cover the structural forced-color-adjust/encoding contract; the visual manifest's
    // real Chromium forced-colors axis separately checks the resulting painted pixels.

    const landingFrame = await waitForDocs(page, baseUrl, 'introduction--docs', 'light');
    const lightLanding = await landingFrame.evaluate(() => {
      const landing = document.querySelector('.lr-landing');
      const heading = document.querySelector('.lr-landing h1');
      const primaryButtonText = document.querySelector('.lr-landing__button--primary p');
      return {
        dataset: document.documentElement.dataset.lrMode,
        backgroundImage: landing ? getComputedStyle(landing).backgroundImage : '',
        headingBackground: heading ? getComputedStyle(heading).backgroundImage : '',
        primaryButtonColor: primaryButtonText ? getComputedStyle(primaryButtonText).color : '',
      };
    });
    if (
      lightLanding.dataset !== 'light' ||
      lightLanding.backgroundImage === 'none' ||
      lightLanding.headingBackground === 'none' ||
      lightLanding.primaryButtonColor !== 'rgb(255, 255, 255)'
    ) {
      throw new Error(`Introduction did not render its light theme: ${JSON.stringify(lightLanding)}`);
    }

    const dropdownDocsFrame = await waitForDocs(page, baseUrl, docsIdForTag('lr-dropdown'), 'dark');
    const dropdownDocs = dropdownDocsFrame.locator('lr-dropdown').first();
    await dropdownDocs.evaluate((element) => {
      // A realistically tall action list proves both failure modes that a one-row popup can hide:
      // the Docs canvas must not cap Floating UI's available height, and the opened surface must
      // paint above the controls table that follows the story.
      for (let index = 1; index <= 8; index += 1) {
        const item = document.createElement('button');
        item.type = 'button';
        item.role = 'menuitem';
        item.textContent = `Additional menu action ${index}`;
        item.style.display = 'block';
        element.append(item);
      }
    });
    await dropdownDocs.locator('button[slot="trigger"]').click();
    await dropdownDocsFrame.waitForTimeout(150);
    const dropdownDocsLayout = await dropdownDocs.evaluate(async (element) => {
      // `popup` is one token in the mapped multi-alias part list (`popup base base__popup panel`).
      // Match the token rather than requiring it to be the part attribute's only value; every
      // clipping, available-size, overflow, transform, and hit-test assertion below stays intact.
      const popup = element.shadowRoot?.querySelector('[part~="popup"]');
      const content = popup?.querySelector('[part~="content"]');
      const menuList = element.getMenu()?.shadowRoot?.querySelector('[part~="list"]');
      const lastAction = element.lastElementChild;
      const canvas = element.closest('.docs-story');
      const preview = element.closest('.sbdocs-preview');
      const zoomWrapper = canvas?.querySelector(':scope > div:has(> .innerZoomElementWrapper)');
      if (!(popup instanceof HTMLElement) || !(content instanceof HTMLElement) ||
          !(menuList instanceof HTMLElement) || !(lastAction instanceof HTMLElement) ||
          !(canvas instanceof HTMLElement) || !(preview instanceof HTMLElement)) {
        return { error: 'Dropdown Docs did not render its expected popup/canvas structure' };
      }
      const rect = popup.getBoundingClientRect();
      const containsRect = (outer, inner) => inner.width > 0 && inner.height > 0 &&
        inner.top >= outer.top && inner.bottom <= outer.bottom &&
        inner.left >= outer.left && inner.right <= outer.right;
      const contentRect = content.getBoundingClientRect();
      const sampleYs = [rect.top + 4, rect.top + rect.height / 2, rect.bottom - 4];
      const samplesBelongToDropdown = sampleYs.map((y) => {
        const hit = document.elementFromPoint(rect.left + 8, y);
        return hit === element || (hit instanceof Node && element.contains(hit));
      });
      // The outward arrow contributes to the shell's scrollHeight on top placement. Measure the
      // actual content instead, and exercise the contained menu's intentional scrolling separately.
      const previousScrollTop = menuList.scrollTop;
      let lastActionReachable;
      try {
        menuList.scrollTop = menuList.scrollHeight;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const lastRect = lastAction.getBoundingClientRect();
        const hit = document.elementFromPoint(lastRect.left + lastRect.width / 2, lastRect.top + lastRect.height / 2);
        lastActionReachable = containsRect(menuList.getBoundingClientRect(), lastRect) &&
          containsRect(content.getBoundingClientRect(), lastRect) &&
          containsRect(popup.getBoundingClientRect(), lastRect) &&
          (hit === lastAction || (hit instanceof Node && lastAction.contains(hit)));
      } finally {
        menuList.scrollTop = previousScrollTop;
      }
      return {
        availableBlockSize: Number.parseFloat(
          getComputedStyle(popup).getPropertyValue('--lr-positioner-available-block-size'),
        ),
        clientHeight: content.clientHeight,
        scrollHeight: content.scrollHeight,
        contentContained: containsRect(rect, contentRect),
        menuOverflowY: getComputedStyle(menuList).overflowY,
        lastActionReachable,
        canvasOverflow: getComputedStyle(canvas).overflow,
        previewOverflow: getComputedStyle(preview).overflow,
        zoomTransform: zoomWrapper ? getComputedStyle(zoomWrapper).transform : '',
        samplesBelongToDropdown,
      };
    });
    if (
      dropdownDocsLayout.error ||
      dropdownDocsLayout.clientHeight !== dropdownDocsLayout.scrollHeight ||
      !dropdownDocsLayout.contentContained ||
      !['auto', 'scroll'].includes(dropdownDocsLayout.menuOverflowY) ||
      !dropdownDocsLayout.lastActionReachable ||
      dropdownDocsLayout.availableBlockSize < 200 ||
      dropdownDocsLayout.canvasOverflow !== 'visible' ||
      dropdownDocsLayout.previewOverflow !== 'visible' ||
      dropdownDocsLayout.zoomTransform !== 'none' ||
      !dropdownDocsLayout.samplesBelongToDropdown?.every(Boolean)
    ) {
      throw new Error(
        `Dropdown is clipped or stacked below surrounding Docs content: ${JSON.stringify(dropdownDocsLayout)}`,
      );
    }

    const narrowDocsPage = await smokeContext.newPage();
    try {
      await narrowDocsPage.setViewportSize({ width: 390, height: 800 });
      await narrowDocsPage.goto(
        `${baseUrl}/iframe.html?id=${encodeURIComponent(docsIdForTag('lr-dropdown'))}&viewMode=docs&globals=theme:dark`,
        { waitUntil: 'domcontentloaded', timeout: 20_000 },
      );
      await narrowDocsPage.waitForSelector('.docblock-argstable', { timeout: 15_000 });
      const narrowArgsLayout = await narrowDocsPage.evaluate(() => {
        const table = document.querySelector('.docblock-argstable');
        const scroller = table?.parentElement;
        return {
          documentClientWidth: document.documentElement.clientWidth,
          documentScrollWidth: document.documentElement.scrollWidth,
          scrollerClientWidth: scroller?.clientWidth ?? 0,
          scrollerScrollWidth: scroller?.scrollWidth ?? 0,
          scrollerOverflowX: scroller ? getComputedStyle(scroller).overflowX : '',
        };
      });
      if (
        narrowArgsLayout.documentScrollWidth > narrowArgsLayout.documentClientWidth + 1 ||
        narrowArgsLayout.scrollerScrollWidth <= narrowArgsLayout.scrollerClientWidth ||
        !['auto', 'scroll'].includes(narrowArgsLayout.scrollerOverflowX)
      ) {
        throw new Error(
          `Narrow Docs API table is not locally contained: ${JSON.stringify(narrowArgsLayout)}`,
        );
      }
    } finally {
      await narrowDocsPage.close();
    }

    // Every other required story is loaded immediately below for its deeper interaction/a11y
    // contract. Keep the one selector-only smoke story here instead of rendering all 21 twice.
    await waitForCheckedStory(page, baseUrl, 'layout-page--desktop', { width: 1280, height: 800 });

    // Read the RESOLVED values, not `documentElement.style`. Storybook used to write the theme as
    // inline custom properties from its own preview palette; it now calls the production
    // `setLyraStyle()`, which selects the style axes and lets theme.css supply the tokens. Asserting
    // the inline style therefore tested the harness rather than the shipped theme.
    await waitForCheckedStory(page, baseUrl, 'checkbox--default', { width: 1280, height: 800 }, 'dark');
    const darkTheme = await page.evaluate(() => {
      const styles = getComputedStyle(document.documentElement);
      return {
        mode: document.documentElement.dataset.lrMode,
        look: document.documentElement.dataset.lrLook,
        treatment: document.documentElement.dataset.lrSurface,
        accent: document.documentElement.dataset.lrAccent,
        accentColor: styles.getPropertyValue('--lr-theme-accent').trim(),
        lookInstalled: styles.getPropertyValue('--_lr-look-installed').trim(),
        glassEnabled: styles.getPropertyValue('--_lr-surface-enabled').trim(),
        scheme: styles.colorScheme,
        surface: styles.getPropertyValue('--lr-theme-color-surface-default').trim(),
      };
    });
    if (darkTheme.mode !== 'dark' || !darkTheme.scheme.includes('dark') || darkTheme.surface !== '#0a0a0a' ||
        darkTheme.look !== 'shadcn' || darkTheme.treatment !== 'glass' || darkTheme.accent !== 'emerald' ||
        darkTheme.accentColor !== '#34d399' || darkTheme.lookInstalled !== 'shadcn-1' || darkTheme.glassEnabled !== '1') {
      throw new Error(`dark Storybook theme did not apply semantic tokens: ${JSON.stringify(darkTheme)}`);
    }
    await runA11y(page, 'checkbox--default/dark');

    await waitForStory(page, baseUrl, 'checkbox--default', { width: 1280, height: 800 }, 'dark',
      'look:lyra;surface:solid;accent:none');
    const referenceTheme = await page.evaluate(() => {
      const root = document.documentElement;
      const styles = getComputedStyle(root);
      return {
        look: root.dataset.lrLook, surface: root.dataset.lrSurface, accent: root.dataset.lrAccent,
        background: styles.getPropertyValue('--lr-theme-color-surface-default').trim(),
        glassEnabled: styles.getPropertyValue('--_lr-surface-enabled').trim(),
      };
    });
    if (referenceTheme.look !== 'lyra' || referenceTheme.surface !== 'solid' || referenceTheme.accent !== 'none' ||
        referenceTheme.background !== '#1a1a1a' || referenceTheme.glassEnabled !== '0') {
      throw new Error(`Explicit Storybook reference profile was lost: ${JSON.stringify(referenceTheme)}`);
    }

    await waitForCheckedStory(page, baseUrl, 'dialog--open-initially', { width: 1280, height: 800 });
    await runA11y(page, 'dialog--open-initially');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('lr-dialog')?.hasAttribute('open'));

    await waitForCheckedStory(page, baseUrl, 'toast--triggers', { width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Neutral' }).click();
    await page.waitForSelector('lr-toast', { state: 'attached', timeout: 3000 });

    await waitForCheckedStory(page, baseUrl, 'codeblock--plain-fallback', { width: 1280, height: 800 });
    const codeFallback = await page.locator('lr-code-block').evaluate((element) => ({
      pre: Boolean(element.shadowRoot?.querySelector('[part="pre"]')),
      code: element.shadowRoot?.querySelector('[part="code"]')?.textContent ?? '',
    }));
    if (!codeFallback.pre || !codeFallback.code.includes('Just plain text')) {
      throw new Error(`plain code fallback did not render as expected: ${JSON.stringify(codeFallback)}`);
    }

    await waitForCheckedStory(page, baseUrl, 'responsivepanel--forced-overlay-bottom-sheet', { width: 390, height: 800 });
    if (await page.locator('lr-responsive-panel').evaluate((element) => element.hasAttribute('open'))) {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('lr-responsive-panel')?.hasAttribute('open'));
    }
    await page.getByRole('button', { name: 'Open panel' }).click();
    await page.waitForFunction(() => document.querySelector('lr-responsive-panel')?.hasAttribute('open'));
    const panelBox = await page.locator('lr-responsive-panel').locator('[part="panel"]').boundingBox();
    if (!panelBox || panelBox.width <= 0 || panelBox.height <= 0) {
      throw new Error('bottom-sheet story has no visible layout box at mobile width');
    }

    for (const id of ['apprail--forced-icon-only', 'table--default', 'charts-litechart--default', 'map--default', 'graph--default']) {
      await waitForCheckedStory(page, baseUrl, id, { width: 1280, height: 800 });
      await runA11y(page, id);
    }

    // -- New component families ------------------------------------------------------------
    // Each check below exercises a real interaction/rendering contract for its component (not just
    // "did it render without throwing"), mirroring the depth of the checks above: pickers/cards
    // commit a selection through a click and a11y-check the interactive surface; flow-canvas asserts
    // its SVG surface renders (like graph--default/map--default); the document viewers assert their
    // actually-rendered content.

    await waitForCheckedStory(page, baseUrl, 'emoji-picker--with-supplied-groups', { width: 1280, height: 800 });
    await runA11y(page, 'emoji-picker--with-supplied-groups');
    await page.locator('lr-emoji-picker').locator('[part="emoji"]').first().click();
    const pickedEmoji = await page.locator('lr-emoji-picker').evaluate((element) => element.value);
    if (pickedEmoji !== '😀') {
      throw new Error(`emoji-picker did not commit the clicked emoji: got ${JSON.stringify(pickedEmoji)}`);
    }

    await waitForCheckedStory(page, baseUrl, 'voice-picker--default', { width: 1280, height: 800 });
    await runA11y(page, 'voice-picker--default');
    await page.locator('lr-voice-picker').locator('[part="trigger"]').click();
    await page.locator('lr-voice-picker').locator('[part="option"]').first().click();
    const pickedVoice = await page.locator('lr-voice-picker').evaluate((element) => element.value);
    if (pickedVoice !== 'aria') {
      throw new Error(`voice-picker did not commit the selected option: got ${JSON.stringify(pickedVoice)}`);
    }

    await waitForCheckedStory(page, baseUrl, 'source-picker--default', { width: 1280, height: 800 });
    await runA11y(page, 'source-picker--default');
    await page.locator('lr-source-picker').locator('[part="item"]').last().click();
    const selectedSourceIds = await page.locator('lr-source-picker').evaluate((element) => element.selectedSourceIds);
    if (!selectedSourceIds.includes('doc3')) {
      throw new Error(`source-picker did not toggle the clicked leaf into selectedSourceIds: got ${JSON.stringify(selectedSourceIds)}`);
    }

    await waitForCheckedStory(page, baseUrl, 'entity-card--default', { width: 1280, height: 800 });
    await runA11y(page, 'entity-card--default');
    await page.evaluate(() => {
      window.__lyraEntityActivations = [];
      document.addEventListener('lr-entity-select', (event) => {
        window.__lyraEntityActivations.push(event.detail);
      });
    });
    await page.locator('lr-entity-card').locator('[part="focus-button"]').click();
    const entityActivations = await page.evaluate(() => window.__lyraEntityActivations);
    if (entityActivations.length !== 1 || entityActivations[0]?.entityId !== 'e1') {
      throw new Error(`entity-card focus button did not emit lr-entity-select for e1: got ${JSON.stringify(entityActivations)}`);
    }

    await waitForCheckedStory(page, baseUrl, 'flow-canvas--default', { width: 1280, height: 800 });
    const flowEdgesSurface = await page.locator('lr-flow-canvas').locator('[part="edges"]').count();
    const flowNodeCount = await page.locator('lr-flow-canvas').locator('[part="node"]').count();
    if (flowEdgesSurface === 0 || flowNodeCount !== 3) {
      throw new Error(`flow-canvas did not render its SVG surface/nodes as expected: edges=${flowEdgesSurface} nodes=${flowNodeCount}`);
    }
    await runA11y(page, 'flow-canvas--default');

    await waitForCheckedStory(page, baseUrl, 'graph-legend--default', { width: 1280, height: 800 });
    await runA11y(page, 'graph-legend--default');
    await page.locator('lr-graph-legend').locator('[part="item"]').first().click();
    const hiddenTypes = await page.locator('lr-graph-legend').evaluate((element) => element.hiddenTypes);
    if (!hiddenTypes.includes('person')) {
      throw new Error(`graph-legend did not toggle the clicked type into hiddenTypes: got ${JSON.stringify(hiddenTypes)}`);
    }

    await waitForCheckedStory(page, baseUrl, 'documentviewer-notebookviewer--default', { width: 1280, height: 800 });
    const notebookCellCount = await waitForLocatorCount(
      page.locator('lr-notebook-viewer').locator('[part="cell"]'),
      (count) => count === 2,
    );
    const notebookOutputText = await page.locator('lr-notebook-viewer').locator('[part="output"]').first().textContent();
    if (notebookCellCount !== 2 || !notebookOutputText?.includes('count')) {
      throw new Error(
        `notebook-viewer did not render its cells/outputs as expected: cells=${notebookCellCount} output=${JSON.stringify(notebookOutputText)}`,
      );
    }
    await runA11y(page, 'documentviewer-notebookviewer--default');

    await waitForCheckedStory(page, baseUrl, 'archiveviewer--default', { width: 1280, height: 800 });
    await page.locator('lr-archive-viewer').locator('[part="entry-name"], [part="error"]').first().waitFor({ timeout: 10_000 });
    const archiveErrorCount = await page.locator('lr-archive-viewer').locator('[part="error"]').count();
    if (archiveErrorCount > 0) {
      const archiveErrorText = await page.locator('lr-archive-viewer').locator('[part="error"]').textContent();
      throw new Error(`archive-viewer failed to load its fixture archive: ${archiveErrorText}`);
    }
    const archiveEntryNames = await page.locator('lr-archive-viewer').locator('[part="entry-name"]').allTextContents();
    if (!archiveEntryNames.some((name) => name.includes('README.txt'))) {
      throw new Error(`archive-viewer did not list the archive's entries as expected: ${JSON.stringify(archiveEntryNames)}`);
    }
    await runA11y(page, 'archiveviewer--default');

    await waitForCheckedStory(page, baseUrl, 'documentviewer-xmlviewer--default', { width: 1280, height: 800 });
    const xmlRootTag = await page.locator('lr-xml-viewer').locator('[part="tag"]').first().textContent();
    if (xmlRootTag !== 'rss') {
      throw new Error(`xml-viewer did not render the parsed document's root tag: got ${JSON.stringify(xmlRootTag)}`);
    }
    await runA11y(page, 'documentviewer-xmlviewer--default');

    await waitForCheckedStory(page, baseUrl, 'threadlist--default', { width: 1280, height: 800 });
    await runA11y(page, 'threadlist--default');
    const threadItemsLocator = page.locator('lr-thread-list').locator('lr-conversation-item');
    const threadCountBeforeSearch = await waitForLocatorCount(threadItemsLocator, (count) => count === 5);
    await page.locator('lr-thread-list').locator('[part="search-input"]').fill('Refactor');
    const threadCountAfterSearch = await waitForLocatorCount(threadItemsLocator, (count) => count === 1);
    const filteredThreadTitle = await threadItemsLocator.first().getAttribute('label');
    if (threadCountBeforeSearch !== 5 || threadCountAfterSearch !== 1 || filteredThreadTitle !== 'Refactor the auth module') {
      throw new Error(
        `thread-list search did not filter to the matching thread: before=${threadCountBeforeSearch} after=${threadCountAfterSearch} title=${JSON.stringify(filteredThreadTitle)}`,
      );
    }

    // Release the smoke story and its manager iframe before loading hundreds of complete autodocs
    // pages. It otherwise keeps observers, animations, and remote-content work alive throughout
    // the audit and can emit a late error attributed to whichever docs page happens to be current.
    await page.close();
    await smokeContext.close();
    if (browserErrors.length) throw new Error(`Storybook browser errors:\n${browserErrors.join('\n')}`);

    // One dedicated context preserves page isolation while sharing the HTTP cache across workers.
    // The old browser.newPage() workers each had a private context and reloaded the multi-megabyte
    // Storybook runtime for every lane.
    docsContext = await browser.newContext();
    const docsAudit = await auditComponentDocs(docsContext, baseUrl, componentDocs);
    await docsContext.close();
    docsContext = undefined;

    console.log(
      `Docs layout audit passed for ${docsAudit.pages} component pages across ${docsAudit.checks} desktop, narrow, and RTL checks.`,
    );
  } finally {
    await page?.close().catch(() => {});
    await smokeContext?.close().catch(() => {});
    await docsContext?.close().catch(() => {});
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`Storybook smoke/a11y checks passed for ${requiredStories.length} representative stories.`);
}

if (isMainModule(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
