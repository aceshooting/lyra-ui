import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { reviewedSha256 } from './scripts/generate-shiki-wasm.mjs';

import { availableParallelism } from 'node:os';
import { defaultReporter } from '@web/test-runner';
import { sendKeysPlugin } from '@web/test-runner-commands/plugins';
import { playwrightLauncher } from '@web/test-runner-playwright';
import { esbuildPlugin } from '@web/dev-server-esbuild';
import { scaleReporter } from './scripts/wtr-scale-reporter.mjs';
import { timingReporter } from './scripts/wtr-timing-reporter.mjs';
import { failureReporter } from './scripts/wtr-failure-reporter.mjs';
import { mcpAppSdkFixturePlugin } from './scripts/mcp-app-sdk-fixture.mjs';
import { optionalLookBrowserFixturePlugin } from './scripts/optional-look-browser-fixture.mjs';
import { completeJunitReporter } from './scripts/wtr-junit-reporter.mjs';
import { waitUntilPollIntervalPlugin } from './scripts/wait-until-poll-interval.mjs';
import { fixtureSettlePlugin } from './scripts/wtr-fixture-settle.mjs';
import { ssrFixturePlugin } from './scripts/wtr-ssr-fixture-plugin.mjs';

const require = createRequire(import.meta.url);

// Read rather than `import ... with { type: 'json' }`: import attributes are
// still gated behind a Node version this repo does not pin (engines: >=20).
const coverageFloors = JSON.parse(
  readFileSync(new URL('./scripts/coverage-floors.json', import.meta.url), 'utf8'),
);

// Source tests run before dist exists. Resolve the two diagnostic facades to their source
// development modules; built/packed imports still exercise package.json's conditional mapping.
const sourceDiagnosticsPlugin = {
  name: 'lyra-source-development-diagnostics',
  transform(context) {
    if (!context.response.is('js')) return;
    if (context.path.endsWith('/src/internal/dev-warning.ts'))
      return context.body.replaceAll('#lyra-dev-warning', './dev-warning.development.js');
    if (context.path.endsWith('/src/internal/dev-mode-attribute-warning.ts'))
      return context.body.replaceAll('#lyra-dev-attributes', './dev-mode-attribute-warning.development.js');
  },
};

const papaparseEsmInteropPlugin = {
  name: 'papaparse-esm-interop',
  transform(context) {
    if (context.path.includes('/papaparse/') && context.path.includes('papaparse.js')) {
      return `${context.body.replaceAll('this, function moduleFactory()', 'window, function moduleFactory()')}\nexport default window.Papa;\n`;
    }
  },
};

/**
 * `mammoth` exposes its browser bundle as a UMD file rather than native ESM.
 * The browser test server does not add CJS/UMD interop, so export the global
 * populated by mammoth's documented browser entry point.
 */
const mammothEsmInteropPlugin = {
  name: 'mammoth-esm-interop',
  transform(context) {
    if (context.response.is('js') && context.path.endsWith('/mammoth/mammoth.browser.js')) {
      return `${context.body}\nexport default window.mammoth;\n`;
    }
  },
};

const jszipEsmInteropPlugin = {
  name: 'jszip-esm-interop',
  transform(context) {
    if (context.response.is('js') && context.path.endsWith('/jszip/lib/index.js')) {
      return "export { default } from 'jszip/dist/jszip.min.js';\n";
    }
    if (context.response.is('js') && context.path.endsWith('/jszip/dist/jszip.min.js')) {
      return `${context.body}\nexport default JSZip;\n`;
    }
    if (context.response.is('js') && context.path.endsWith('/jszip/dist/jszip.js')) {
      return `${context.body}\nexport default JSZip;\n`;
    }
  },
};

/**
 * `saxes` and the `xmlchars` tables it requires publish CommonJS only, and the browser test server
 * adds no CJS interop. Wrap each module and turn saxes' three `require()` calls into imports.
 */
const saxesEsmInteropPlugin = {
  name: 'saxes-esm-interop',
  transform(context) {
    if (!context.response.is('js')) return;
    const commonJs = (body) => `const exports = {};\nconst module = { exports };\n${body}\n`;
    if (/\/xmlchars\/xml(?:ns)?\/1\.[01]\/ed\d\.js$/.test(context.path)) {
      return `${commonJs(context.body)}export default module.exports;\n`;
    }
    if (context.path.endsWith('/saxes/saxes.js')) {
      const specifiers = [];
      const body = context.body.replace(/require\("(xmlchars\/[^"]+)"\)/g, (_match, specifier) => {
        specifiers.push(specifier);
        return `xmlchars${specifiers.length - 1}`;
      });
      const imports = specifiers.map((specifier, index) => `import xmlchars${index} from '${specifier}.js';\n`).join('');
      return `${imports}${commonJs(body)}const saxesExports = module.exports;\nexport default saxesExports;\nconst { SaxesParser: saxesParser, EVENTS: saxesEvents } = saxesExports;\nexport { saxesParser as SaxesParser, saxesEvents as EVENTS };\n`;
    }
  },
};

const echartsProcessInteropPlugin = {
  name: 'echarts-process-interop',
  transform(context) {
    if (context.response.is('js') && context.path.includes('/echarts/')) {
      return context.body.replaceAll('process.env.NODE_ENV', "'production'");
    }
  },
};

/** Source tests serve the reviewed peer binary without requiring production artifacts. */
const shikiOnigWasmAssetPlugin = {
  name: 'shiki-onig-wasm-asset',
  serve(context) {
    if (context.path.endsWith('/code-block/onig.wasm')) {
      const binary = readFileSync(require.resolve('shiki/onig.wasm'));
      assert.equal(createHash('sha256').update(binary).digest('hex'), reviewedSha256,
        'Shiki WASM changed: review engine compatibility and notices before serving source tests');
      context.status = 200;
      context.type = 'application/wasm';
      context.body = binary;
    }
  },
};

/** Serve only the installed modular worker graph; no companion build is needed by source tests. */
const mapWorkerAssetPlugin = {
  name: 'lyra-map-worker-assets',
  serve(context) {
    const match = /^\/__lyra-map-worker__\/(worker\.mjs|modules\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.mjs)$/.exec(context.path);
    if (!match) return;
    const workerEntry = require.resolve('@aceshooting/lyra-map/worker');
    context.status = 200;
    context.type = 'text/javascript';
    context.body = readFileSync(join(dirname(workerEntry), match[1]), 'utf8');
  },
  // The worker's modules import each other by relative URL, which the browser resolves itself. The served path does
  // not exist on disk, so the Node lookup of each import always failed, and the server repeated it for every map:
  // under load the worker then took over ten seconds to start.
  resolveImport({ source, context }) {
    if (context.path.startsWith('/__lyra-map-worker__/') && /^\.\.?\//.test(source)) return source;
  },
};

const mouseButtons = new Set(['left', 'middle', 'right']);
const mouseCommandTypes = new Set(['move', 'click', 'down', 'up']);

function validateMouseCommand(payload) {
  if (payload === null || typeof payload !== 'object' || !mouseCommandTypes.has(payload.type)) {
    throw new Error('The send-mouse command requires a move, click, down, or up payload.');
  }

  if (payload.type === 'move' || payload.type === 'click') {
    const position = payload.position;
    if (
      !Array.isArray(position) ||
      position.length !== 2 ||
      !position.every(Number.isInteger)
    ) {
      throw new Error('Mouse positions must be an [x, y] tuple of integers.');
    }
  }

  if (payload.button !== undefined && !mouseButtons.has(payload.button)) {
    throw new Error('Mouse buttons must be left, middle, or right.');
  }
}

function validateWheelCommand(payload) {
  if (
    payload === null ||
    typeof payload !== 'object' ||
    typeof payload.deltaX !== 'number' ||
    !Number.isFinite(payload.deltaX) ||
    typeof payload.deltaY !== 'number' ||
    !Number.isFinite(payload.deltaY)
  ) {
    throw new Error('The send-wheel command requires finite deltaX and deltaY values.');
  }
}

// Buttons each page may still hold. @web/test-runner-commands' own `resetMouse()` reaches this plugin
// too, and releasing an idle middle button pastes the Linux primary selection into a focused input.
const heldMouseButtons = new WeakMap();

const mouseCommandPlugin = {
  name: 'lyra-mouse-command',
  async executeCommand({ command, payload, session }) {
    if (
      command !== 'send-mouse' &&
      command !== 'reset-mouse' &&
      command !== 'send-wheel'
    )
      return;
    if (session.browser.type !== 'playwright') {
      throw new Error(`Mouse commands do not support browser type ${session.browser.type}.`);
    }

    const page = session.browser.getPage(session.id);
    // WebKit can indefinitely suspend a sibling page waiting on animation frames when another test
    // page steals foreground. Keep the established foreground behavior for Firefox/Chromium, but
    // leave WebKit under the concurrency cap without changing its foreground page.
    if (session.browser.product !== 'webkit') {
      await page.bringToFront();
    }
    let held = heldMouseButtons.get(page);
    if (!held) heldMouseButtons.set(page, (held = new Set()));
    if (command === 'reset-mouse') {
      for (const button of held) {
        await page.mouse.up({ button });
        held.delete(button);
      }
      await page.mouse.move(0, 0);
      return true;
    }

    if (command === 'send-wheel') {
      validateWheelCommand(payload);
      await page.mouse.wheel(payload.deltaX, payload.deltaY);
      return true;
    }

    validateMouseCommand(payload);
    const button = payload.button ?? 'left';
    // A press that fails partway may still hold the button, so only a completed release clears it.
    if (payload.type === 'down' || payload.type === 'click') held.add(button);
    switch (payload.type) {
      case 'move':
        await page.mouse.move(payload.position[0], payload.position[1]);
        return true;
      case 'click':
        await page.mouse.click(payload.position[0], payload.position[1], {
          button: payload.button,
        });
        held.delete(button);
        return true;
      case 'down':
        await page.mouse.down({ button: payload.button });
        return true;
      case 'up':
        await page.mouse.up({ button: payload.button });
        held.delete(button);
        return true;
    }
  },
};

const reducedMotionPreferences = new Set(['reduce', 'no-preference']);
const forcedColorsPreferences = new Set(['active', 'none']);
const colorSchemePreferences = new Set(['light', 'dark', 'no-preference']);
const contrastPreferences = new Set(['more', 'no-preference']);
const mediaCommandPlugin = {
  name: 'lyra-media-command',
  async executeCommand({ command, payload, session }) {
    if (command !== 'set-reduced-motion' && command !== 'set-forced-colors' && command !== 'set-color-scheme' && command !== 'set-contrast') return;
    if (session.browser.type !== 'playwright') {
      throw new Error(`Media commands do not support browser type ${session.browser.type}.`);
    }
    if (command === 'set-reduced-motion') {
      if (!reducedMotionPreferences.has(payload)) {
        throw new Error('Reduced motion must be "reduce" or "no-preference".');
      }
      await session.browser.getPage(session.id).emulateMedia({ reducedMotion: payload });
      return true;
    }
    if (command === 'set-color-scheme') {
      if (!colorSchemePreferences.has(payload)) {
        throw new Error('Color scheme must be "light", "dark" or "no-preference".');
      }
      await session.browser.getPage(session.id).emulateMedia({ colorScheme: payload });
      return true;
    }
    if (command === 'set-contrast') {
      if (!contrastPreferences.has(payload)) {
        throw new Error('Contrast must be "more" or "no-preference".');
      }
      await session.browser.getPage(session.id).emulateMedia({ contrast: payload });
      return true;
    }
    if (!forcedColorsPreferences.has(payload)) {
      throw new Error('Forced colors must be "active" or "none".');
    }
    await session.browser.getPage(session.id).emulateMedia({ forcedColors: payload });
    return true;
  },
};

function parseTestServerPort(value) {
  if (value === undefined) return undefined;
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(
      `WTR_PORT must be an integer from 1024 through 65535; received ${JSON.stringify(value)}.`,
    );
  }
  const port = Number(value);
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) {
    throw new Error(
      `WTR_PORT must be an integer from 1024 through 65535; received ${JSON.stringify(value)}.`,
    );
  }
  return port;
}

function parseTestConcurrency(value, name = 'WTR_CONCURRENCY') {
  if (value === undefined) return undefined;
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(
      `${name} must be a positive safe integer; received ${JSON.stringify(value)}.`,
    );
  }
  const concurrency = Number(value);
  if (!Number.isSafeInteger(concurrency)) {
    throw new Error(
      `${name} must be a positive safe integer; received ${JSON.stringify(value)}.`,
    );
  }
  return concurrency;
}

// Mocha retries per failed test (default 1). `WTR_RETRIES=0` exposes first-attempt failures that the
// retry hides, which is how the scheduled flake hunt (quality-tools.yml) finds tests that only pass
// on their second try; every ordinary lane leaves it unset.
function parseTestRetries(value) {
  if (value === undefined) return 1;
  const retries = Number(value);
  if (!/^(0|[1-9]\d*)$/.test(value) || !Number.isSafeInteger(retries)) {
    throw new Error(
      `WTR_RETRIES must be a non-negative safe integer; received ${JSON.stringify(value)}.`,
    );
  }
  return retries;
}

const defaultStrictConsole = process.env.WTR_STRICT_CONSOLE === '1';

// Headed browsers (such as Linux Firefox under xvfb-run for software WebGL2) open a real OS
// file-picker modal when a trusted pointer or keyboard gesture activates <input type="file">.
// That modal stays alive in the browser parent process across closed test contexts and stalls
// later pointer commands with exponentially growing delays. Subscribing to `filechooser` turns on
// Playwright's file-chooser interception so no native modal opens, while leaving the handle live
// whenever a caller registers its own `filechooser` listener (such as `waitForEvent`).
export async function createManagedPlaywrightPage({ context }) {
  const page = await context.newPage();
  page.on('filechooser', (chooser) => {
    if (page.listenerCount('filechooser') > 1) return;
    void chooser.element().dispose().catch(() => {});
  });
  return page;
}

// Persist violations until the launcher closes the session: Mocha can swallow an async
// rejection or pass a retry after the one-shot throw has already disarmed itself.
export function enforceStrictConsole(launcher, strict = defaultStrictConsole) {
  if (!strict) return launcher;
  const stopSession = launcher.stopSession.bind(launcher);
  launcher.stopSession = async (sessionId) => {
    let violation;
    try {
      violation = await launcher.getPage(sessionId).evaluate(
        () => globalThis.__LYRA_WTR_CONSOLE_FAILURE__ ??
          globalThis.__LYRA_WTR_PENDING_CONSOLE_FAILURES__?.find(({ event }) => !event.defaultPrevented)?.failure,
      );
    } catch (error) {
      // Still close the page when inspection fails, and never turn that failure into a pass.
      violation = { message: 'Could not inspect strict browser console: ' + error.message };
    }
    const result = await stopSession(sessionId);
    // WTR displays returned errors without marking the session failed; a rejected stop
    // explicitly marks it failed. Close first so the rejection never leaks a browser page.
    if (violation) throw Object.assign(new Error(violation.message), violation);
    return result;
  };
  return launcher;
}

export function createWebTestRunnerConfig(
  env = process.env,
  { availableParallelism: getParallelism = availableParallelism, argv = process.argv } = {},
) {
  const nativeScrollbarVerification = env.WTR_NATIVE_SCROLLBAR === '1';
  const testServerPort = parseTestServerPort(env.WTR_PORT);
  const testConcurrency = parseTestConcurrency(env.WTR_CONCURRENCY);
  const testRetries = parseTestRetries(env.WTR_RETRIES);
  // Pages per runner process under coverage (default 1).
  const coverageConcurrency =
    env.WTR_COVERAGE_CONCURRENCY === undefined
      ? 1
      : parseTestConcurrency(env.WTR_COVERAGE_CONCURRENCY, 'WTR_COVERAGE_CONCURRENCY');
  // Per-file timing lines for scripts/fixtures/test-file-costs.json.
  const timingReportPath = env.WTR_TIMING_REPORT || undefined;
  // Per-failure lines for the scheduled flake hunt (scripts/flake-hunt.mjs).
  const failureReportPath = env.WTR_FAILURE_REPORT || undefined;
  const browserProduct = (env.WTR_BROWSER ?? 'chromium').toLowerCase();
  const isPointerTimingSensitiveBrowser =
    browserProduct === 'firefox' || browserProduct === 'webkit' || browserProduct === 'safari';
  // Size ordinary sessions from the CPUs available to this process, including affinity limits.
  // Web Test Runner's machine-wide CPU count can oversubscribe a constrained runner.
  const defaultTestConcurrency = Math.max(1, Math.floor(getParallelism() / 2));
  // WebKit/Safari additionally need a four-page ceiling for reliable pointer/paint state.
  const pointerSafeDefaultConcurrency = Math.min(4, defaultTestConcurrency);
  // Firefox shares native pointer capture across pages, even in separate browser contexts. A
  // sibling reset can release another page's active drag; explicit overrides must not bypass isolation.
  const effectiveTestConcurrency = browserProduct === 'firefox'
    ? 1
    : testConcurrency ?? (isPointerTimingSensitiveBrowser ? pointerSafeDefaultConcurrency : defaultTestConcurrency);
  // Headless Linux CI/dev runners expose no GPU. Recent WebKit (WPE) builds probe Vulkan-backed
  // Zink for GL before falling back to software rendering, and on a driverless host that probe
  // itself fails hard (`MESA: error: ZINK: vkCreateInstance failed (VK_ERROR_INCOMPATIBLE_DRIVER)`),
  // wedging the browser so every subsequent test in the session times out waiting for a page.
  // Forcing classic softpipe/llvmpipe via LIBGL_ALWAYS_SOFTWARE skips the Zink/Vulkan probe
  // entirely. Chromium/Firefox are unaffected by this env var and already run software-rendered
  // here regardless.
  const webkitLaunchOptions = { env: { ...env, LIBGL_ALWAYS_SOFTWARE: '1' } };
  // GitHub Actions runners mount a 64MB /dev/shm by default. Chromium uses shared memory for its
  // tile/compositor buffers, and this suite's single coverage session keeps one page alive across
  // hundreds of files, several of which mount large canvas/DOM surfaces (lr-graph's 30k-node a11y
  // layer, flow-canvas's 1,000 nodes, table/heatmap/spreadsheet-viewer). /dev/shm pressure
  // accumulates across that one long-lived page in a way no individual file reproduces, and a full
  // shm exhaustion kills the renderer with no CDP error. --disable-dev-shm-usage makes Chromium fall back to
  // /tmp instead, which is unconstrained on both this CI runner and this repo's own dev machines.
  // Playwright hides Chromium scrollbars in ordinary headless runs. The dedicated
  // native-scrollbar verification test needs a real physical thumb, but changing
  // that default changes layout metrics for the rest of the suite. Keep the
  // exceptional browser setup behind its one-file runner mode.
  const chromiumLaunchOptions = {
    args: ['--disable-dev-shm-usage'],
    ...(nativeScrollbarVerification ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}),
  };
  const nativeWebkitLaunchOptions = nativeScrollbarVerification
    ? {
        ...webkitLaunchOptions,
        headless: false,
      }
    : webkitLaunchOptions;
  const browserLaunchers = {
    chromium: { product: 'chromium', launchOptions: chromiumLaunchOptions },
    chrome: { product: 'chromium', launchOptions: { ...chromiumLaunchOptions, channel: 'chrome' } },
    edge: { product: 'chromium', launchOptions: { ...chromiumLaunchOptions, channel: 'msedge' } },
    safari: { product: 'webkit', launchOptions: nativeWebkitLaunchOptions },
    firefox: {
      product: 'firefox',
      launchOptions: {
        firefoxUserPrefs: {
          'webgl.force-enabled': true,
          ...(nativeScrollbarVerification ? { 'widget.gtk.overlay-scrollbars.enabled': false } : {}),
        },
        ...(nativeScrollbarVerification ? { headless: false } : {}),
      },
    },
    webkit: { product: 'webkit', launchOptions: nativeWebkitLaunchOptions },
  };
  const launcherConfig = browserLaunchers[browserProduct];
  if (!launcherConfig) {
    throw new Error(`Unsupported WTR_BROWSER value: ${browserProduct}`);
  }
  if (env.WTR_HEADED === '1') {
    launcherConfig.launchOptions = { ...launcherConfig.launchOptions, headless: false };
  }

  const strictConsole = env.WTR_STRICT_CONSOLE === '1';
  // Runs whose engine is known to provide WebGL2 set this, so WebGL2-dependent cases
  // (test/webgl2.ts) fail instead of skipping when the context is missing.
  const requireWebgl2 = env.WTR_REQUIRE_WEBGL2 === '1';
  const scaleRun = argv.some((arg, index, args) => arg === '--group=scale' || (arg === '--group' && args[index + 1] === 'scale'));
  if (scaleRun && (env.WTR_COVERAGE === '1' || browserProduct !== 'chromium')) throw new Error('Scale measurements require non-instrumented Chromium');
  const hydrationFixtureRun = argv.some((arg, index, args) => arg === '--group=hydration' || (arg === '--group' && args[index + 1] === 'hydration'));
  const collectCoverage = env.WTR_COVERAGE === '1';
  // Set only by scripts/coverage-shard-runner.mjs, one distinct value per shard sub-run, so each
  // shard's report lands in its own scratch directory instead of overwriting the others. Its
  // presence also distinguishes a shard sub-run (partial file list, no meaningful threshold to
  // enforce) from an ordinary full `WTR_COVERAGE=1 wtr ...` invocation (unset, current behavior).
  const coverageReportDir = env.WTR_COVERAGE_REPORT_DIR;
  const isCoverageShard = collectCoverage && coverageReportDir !== undefined;
  const testRunnerHtml = (testRunnerImport) => `
<!doctype html>
<html>
  <head></head>
  <body>
    <script>
      // Seeded with 'dev-mode' only. 'no-override-get-property-descriptor' used to be seeded
      // here too, because LyraElement overrode ReactiveElement.getPropertyDescriptor() and every
      // component built on it tripped that Lit deprecation notice once per page load (under
      // WTR_STRICT_CONSOLE the resulting console.warn throw was observed to cascade into a
      // multi-GB-per-minute WebKit (WPEWebProcess) memory leak and OOM-kill the browser).
      // LyraElement no longer overrides any deprecated property hook -- the clone-owned
      // collection boundary installs its own accessors instead -- so the suppression is gone and
      // this page load is the regression detector: reintroducing the override makes the warning
      // real again, which src/internal/lyra-element.test.ts asserts against.
      globalThis.litIssuedWarnings = new Set(['dev-mode']);
      // Record every module fetch: the default 250-entry resource-timing buffer silently drops
      // later fetches, which would let a "module was not fetched" check (test/resource-entries.ts)
      // pass without examining anything. Set before the test module graph starts loading.
      globalThis.performance?.setResourceTimingBufferSize?.(10000);
      globalThis.__LYRA_WTR_COVERAGE__ = ${collectCoverage};
      globalThis.__LYRA_WTR_STRICT_CONSOLE__ = ${strictConsole};
      globalThis.__LYRA_WTR_REQUIRE_WEBGL2__ = ${requireWebgl2};
      globalThis.__LYRA_WTR_NATIVE_SCROLLBAR__ = ${nativeScrollbarVerification};
      ${strictConsole ? `
      // Trip once, then fall back to the real console methods for the rest of this page's life.
      // WTR's own client-side error reporting re-logs a caught exception via console.error; with
      // no guard that hits this same wrapper and throws again, and so on without bound -- observed
      // to run away into a multi-GB-per-minute WebKit memory leak before it OOM-kills the browser.
      // The launcher retains the first violation as a session error even if Mocha passes.
      let strictConsoleTripped = false;
      const pendingConsoleFailures = globalThis.__LYRA_WTR_PENDING_CONSOLE_FAILURES__ = [];
      // WTR logs ErrorEvent.error before later listeners can cancel a ResizeObserver notice.
      // Retain its identity through dispatch; only a file's explicit cancellation can ignore it.
      let resizeObserverNotice;
      globalThis.addEventListener('error', (event) => {
        if (event.error === null && (
          event.message === 'ResizeObserver loop completed with undelivered notifications.' ||
          event.message === 'ResizeObserver loop limit exceeded'
        )) resizeObserverNotice = event;
        else resizeObserverNotice = undefined;
      });
      // Never throws: a value without a string conversion (Object.create(null)) must not spend the
      // one-shot trip before the failure below is recorded.
      const formatArg = (value) => {
        try { return String(value); } catch {
          try { return Object.prototype.toString.call(value); } catch { return '[unprintable value]'; }
        }
      };
      const failStrictConsole = (method, args) => {
        const error = new Error('Unexpected browser console.' + method + ': ' + args.map(formatArg).join(' '));
        globalThis.__LYRA_WTR_CONSOLE_FAILURE__ = {
          name: error.name, message: error.message, stack: error.stack,
        };
        throw error;
      };
      const originalWarn = console.warn;
      const originalError = console.error;
      console.warn = (...args) => {
        originalWarn(...args);
        // Shiki's own module-level highlighter-count tracker persists for the whole browser
        // session (one page load here), so a run instantiating many isolated <lr-code-block>
        // fixtures -- each intentionally WeakMap-cached per distinct \`languages\` object, so
        // instances stay collectible rather than accumulating forever in a real app -- can
        // legitimately cross its "10 instances" advisory threshold. That's an artifact of the
        // test session's fixture count, not a real per-instance leak; never let it trip strict
        // console (or spend the one-shot trip on it before a real violation).
        if (typeof args[0] === 'string' && args[0].startsWith('[Shiki]')) return;
        if (strictConsoleTripped) return;
        strictConsoleTripped = true;
        failStrictConsole('warn', args);
      };
      console.error = (...args) => {
        originalError(...args);
        if (strictConsoleTripped) return;
        const notice = resizeObserverNotice;
        if (args.length === 1 && args[0] === null && notice && notice.eventPhase !== 0) {
          const pending = { event: notice, failure: { message: 'Unexpected browser console.error: null' } };
          pendingConsoleFailures.push(pending);
          // Browsers can drain microtasks between native listeners. A task observes the
          // complete dispatch, after the fixture's listener has had its chance to cancel.
          // Keep it inspectable at teardown even if the session ends before this task runs.
          setTimeout(() => {
            pendingConsoleFailures.splice(pendingConsoleFailures.indexOf(pending), 1);
            if (notice.defaultPrevented || strictConsoleTripped) return;
            strictConsoleTripped = true;
            failStrictConsole('error', args);
          });
          return;
        }
        strictConsoleTripped = true;
        failStrictConsole('error', args);
      };
      ` : ''}
    </script>
    <script type="module" src=${JSON.stringify(testRunnerImport)}></script>
  </body>
</html>`;

  return {
    groups: [
      ...(scaleRun ? [{ name: 'scale', files: 'src/**/*-scale.test.ts' }] : []),
      // Server-rendered, hydrated fixtures over the built package (test/wtr-ssr-fixture.ts). Outside
      // the default `files`, so ordinary and coverage runs never need dist; `--group hydration`.
      ...(hydrationFixtureRun ? [{ name: 'hydration', files: 'test/hydration/*.hydration.test.ts' }] : []),
    ],
    files: ['src/**/*.test.ts', '!src/**/*.native-scrollbar.test.ts'],
    // Parallel aggregate runs assign a port per lane. Without an explicit port, WTR's portfinder
    // probe releases the candidate before the server binds it, so two processes can select the
    // same port and one then fails with EADDRINUSE. Ordinary standalone runs retain auto-discovery.
    ...(testServerPort === undefined ? {} : { port: testServerPort }),
    // The dev server serves every imported module without tree shaking. Skip the package's large
    // sideEffects filter here: reparsing its globs on every resolution can stall the root import.
    // Export resolution stays enabled; packed-consumer gates verify tree-shaking metadata.
    nodeResolve: { ignoreSideEffectsForRoot: true, exportConditions: ['development'] },
    browsers: [
      enforceStrictConsole(
        playwrightLauncher({ ...launcherConfig, createPage: createManagedPlaywrightPage }),
        strictConsole,
      ),
    ],
    // Ordinary concurrency respects process CPU availability; WebKit retains a bounded default.
    // Firefox uses one page per process because native pointer capture crosses browser contexts.
    // Aggregate overrides preserve the Firefox isolation ceiling; shards provide parallelism.
    // Coverage: one runner process for a deterministic combined report, WTR_COVERAGE_CONCURRENCY pages.
    concurrency: collectCoverage ? coverageConcurrency : effectiveTestConcurrency,
    // Keep the complete browser-session watchdog high enough for a slow worker to report the actual
    // result while still failing resource leaks and unresolved tests within a bounded five minutes.
    testsFinishTimeout: 300000,
    // Default is 30s (@web/test-runner-core's DEFAULT_CONFIG.browserStartTimeout). Unlike
    // chromium/firefox/webkit -- which restore from the ~/.cache/ms-playwright binary cache --
    // Playwright's msedge/chrome "channel" browsers install via a real OS package manager
    // (`playwright install msedge` runs an apt-get of microsoft-edge-stable) with no equivalent
    // cache hit, so the first browser-session launch right after that install is measurably
    // slower on a loaded shared CI runner and can exceed the 30s default before the channel browser
    // is warm. Applies to every browser, not just edge, but only matters when a launch is actually
    // slow.
    browserStartTimeout: 90000,
    plugins: [
      mcpAppSdkFixturePlugin(),
      optionalLookBrowserFixturePlugin(),
      esbuildPlugin({ ts: true, json: true, target: 'es2022', tsconfig: 'tsconfig.json' }),
      sourceDiagnosticsPlugin,
      waitUntilPollIntervalPlugin,
      fixtureSettlePlugin,
      papaparseEsmInteropPlugin,
      mammothEsmInteropPlugin,
      jszipEsmInteropPlugin,
      saxesEsmInteropPlugin,
      echartsProcessInteropPlugin,
      shikiOnigWasmAssetPlugin,
      mapWorkerAssetPlugin,
      sendKeysPlugin(),
      mouseCommandPlugin,
      mediaCommandPlugin,
      ssrFixturePlugin(),
    ],
    testFramework: {
      // Mocha's default 2000ms per-test timeout is shorter than the wait
      // budgets some tests already declare on purpose (e.g. lr-graph's
      // NODE_COUNT_TIMEOUT = 5000ms, for d3-force's rAF-driven tick under
      // Chromium's background-tab throttling when many test files run
      // concurrently). Raise the default so those budgets can actually work.
      config: {
        timeout: '6000',
        // Retry a failed test once before reporting it red: a red result is
        // therefore reproducible, not scheduler noise. Tests that stay flaky
        // under a retry get fixed or explicitly quarantined, never ignored.
        // WTR_RETRIES=0 (the scheduled flake hunt only) reports first-attempt failures instead.
        retries: testRetries,
      },
    },
    testRunnerHtml,
    coverage: collectCoverage,
    // Only swap in JUnit output during the coverage run (same WTR_COVERAGE gate
    // as everything else in this file) -- keep defaultReporter() alongside it so
    // local/CI console output during a normal `wtr` run is unaffected. Leaving
    // `reporters` unset when collectCoverage is false preserves wtr's own
    // built-in default reporter behavior exactly as today. outputPath follows
    // the same per-shard reportDir as coverageConfig below, so parallel/sequential
    // shard sub-runs never clobber each other's JUnit output.
    reporters: collectCoverage || timingReportPath || failureReportPath || scaleRun
      ? [
          defaultReporter(),
          ...(scaleRun ? [scaleReporter()] : []),
          ...(collectCoverage
            ? [completeJunitReporter({ outputPath: `${coverageReportDir ?? 'coverage'}/junit.xml` })]
            : []),
          ...(timingReportPath ? [timingReporter(timingReportPath)] : []),
          ...(failureReportPath ? [failureReporter(failureReportPath)] : []),
        ]
      : undefined,
    // Chromium reports ResizeObserver loop notifications as ErrorEvents whose
    // `error` payload is null. The runner's uncaught-error bridge logs that
    // payload before the performance suite can suppress the benign notification.
    // Keep all other browser logs visible.
    filterBrowserLogs: (log) => !(log.type === 'error' && log.args.length === 1 && log.args[0] === null),
    coverageConfig: {
      // Broad glob over the real source tree, not a curated allowlist -- Codecov
      // (see codecov.yml) is the intended place to look at real numbers per
      // component family now, not this file.
      include: ['src/**/*.ts'],
      exclude: [
        '**/node_modules/**/*',
        '**/web_modules/**/*',
        'src/**/*.test.ts',
        'src/**/*.stories.ts',
        'src/**/*.d.ts',
      ],
      // Blocking gate: fails `pnpm test:coverage` (and CI's build-and-coverage
      // job with it) if overall coverage drops below these floors. Codecov's
      // pull-request delta reporting stays `informational: true` in
      // codecov.yml (a third-party service outage must not block a release), so
      // this in-repo, CI-native floor is the only thing that actually fails a
      // build on a coverage regression.
      //
      // The floors therefore live in scripts/coverage-floors.json, generated by
      // `node scripts/write-coverage-floors.mjs --write-floors` as
      // floor(measured - 1.5) after a coverage run. Generated floors stay close to the measured
      // baseline; broad hand-written thresholds can sit far below real coverage and allow large
      // regressions before the gate fires. Refreshing produces an explicit diff, and lowering a
      // floor needs an explicit `--allow-lower`.
      // Measured when the current floors were written (see that file's
      // `measured` block): statements 99.19%, branches 94.55%, functions 99.09%,
      // lines 99.19%.
      //
      // A shard sub-run only executes a slice of the test suite, so it can never meet a whole-repo
      // floor -- scripts/coverage-shard-runner.mjs merges every shard into one full-repo report, and
      // the downstream check:coverage-floors step (write-coverage-floors.mjs) enforces the real
      // floors against that merged output, so this per-invocation gate is both redundant and wrong
      // for a shard.
      threshold: isCoverageShard
        ? undefined
        : {
            statements: coverageFloors.statements,
            branches: coverageFloors.branches,
            functions: coverageFloors.functions,
            lines: coverageFloors.lines,
          },
      report: true,
      reportDir: coverageReportDir ?? 'coverage',
      // Codecov only consumes lcov.info. html/text were fine at 8 files;
      // at ~800 they mean writing a large multi-page report and dumping an
      // 800+ row table to stdout on every CI run for no consumer.
      // json-summary is one small totals file, and the only report carrying
      // real statement totals (lcov's DA/LF/LH records are line coverage, i.e.
      // statements collapsed onto their starting line) -- it is what
      // scripts/write-coverage-floors.mjs prefers when refreshing the floors.
      // A shard sub-run additionally needs 'json' -- the only reporter that writes the full raw
      // per-file coverage map (coverage-final.json) -- so coverage-shard-runner.mjs can merge every
      // shard's data before producing the real lcovonly/json-summary output at the top level.
      reporters: isCoverageShard ? ['lcovonly', 'json-summary', 'json'] : ['lcovonly', 'json-summary'],
    },
  };
}

export default createWebTestRunnerConfig(process.env);
