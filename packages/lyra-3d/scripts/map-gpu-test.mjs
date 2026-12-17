// Source-only integration check. Neither the internal map modules nor this fixture ship in the 3D archive.
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';
import { checkHardwareRenderer, chromiumGpu } from '../test/browser/chromium-gpu.mjs';

const gpu = process.env.LYRA_3D_GPU;
const configuration = chromiumGpu(gpu);
const bundle = await build({
  configFile: false,
  root: fileURLToPath(new URL('../', import.meta.url)),
  logLevel: 'error',
  build: {
    target: 'es2022', write: false, minify: false,
    lib: { entry: fileURLToPath(new URL('../test/browser/map-gpu.mjs', import.meta.url)), name: 'mapGpu', formats: ['iife'] },
  },
});
const browser = await chromium.launch(configuration);
try {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const { output } = Array.isArray(bundle) ? bundle[0] : bundle;
  await page.addScriptTag({ content: output.find(chunk => chunk.isEntry).code });
  const result = await page.evaluate(() => window.mapGpu.run());
  if (errors.length) throw new Error(errors.join('\n'));
  if (gpu) checkHardwareRenderer(result.renderer);
  console.log(JSON.stringify({ chromium: browser.version(), gpu: gpu || null, ...result }));
} finally {
  await browser.close();
}
