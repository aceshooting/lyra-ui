// The lyra-live server: holds the provider keys, runs the agent loop and serves the lyra-live/1
// protocol on http://127.0.0.1:8787/api/live. The page (npm run dev) reaches it through the Vite
// proxy in vite.config.js. Configuration comes from .env (see .env.example) or the environment.
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { openDataTools } from '@aceshooting/lyra-live/open-data.js';
import { createConnector } from '@aceshooting/lyra-live/providers.js';
import { createLiveChatHandler, livePeerAddress, liveRequestHost, toNodeListener } from '@aceshooting/lyra-live/server.js';
import { jsonFileConversationStore } from './history-store.mjs';
import { sampleTool } from './sample-tool.mjs';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = name => (process.env[name] ?? '').trim();

const BASE_PATH = '/api/live';
const HOST = env('LYRA_LIVE_HOST') || '127.0.0.1';
const PORT = Number(env('LYRA_LIVE_PORT') || 8787);

// ---- Providers: one entry per configured key or local model server. ------------------------

/** `LYRA_LIVE_<ID>_MODELS=a,b` limits the picker; without it the provider's own model list is used. */
function models(id) {
  const list = env(`LYRA_LIVE_${id.toUpperCase()}_MODELS`).split(',').map(model => model.trim()).filter(Boolean);
  return list.length ? list : 'list';
}

const providers = {};
for (const id of ['anthropic', 'openai', 'mistral', 'gemini', 'ovh']) {
  const apiKey = env(`LYRA_LIVE_${id.toUpperCase()}_API_KEY`);
  if (!apiKey) continue;
  // The Anthropic API requires an explicit anthropic-version header value.
  const anthropicVersion = env('LYRA_LIVE_ANTHROPIC_VERSION') || '2023-06-01';
  providers[id] = { connector: createConnector(id, { apiKey, anthropicVersion }), preset: id, models: models(id) };
}
// Local OpenAI-compatible servers: no key needed, and data stays on this machine when the URL is loopback.
for (const [id, variable] of [['ollama', 'LYRA_LIVE_OLLAMA_URL'], ['vllm', 'LYRA_LIVE_VLLM_URL'], ['custom', 'LYRA_LIVE_CUSTOM_URL']]) {
  const baseUrl = env(variable);
  if (!baseUrl) continue;
  const apiKey = env(`LYRA_LIVE_${id.toUpperCase()}_API_KEY`);
  providers[id] = { connector: createConnector(id, { baseUrl, ...(apiKey ? { apiKey } : {}) }), preset: id, baseUrl, models: models(id) };
}
if (!Object.keys(providers).length) {
  console.error('No provider configured: set one LYRA_LIVE_<PROVIDER>_API_KEY or LYRA_LIVE_OLLAMA_URL / LYRA_LIVE_VLLM_URL (see .env.example).');
  process.exit(1);
}
const defaultProvider = Object.hasOwn(providers, env('LYRA_LIVE_DEFAULT_PROVIDER')) ? env('LYRA_LIVE_DEFAULT_PROVIDER') : undefined;

// ---- Who may call: loopback only by default. -------------------------------------------------

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/iu;
const FORWARDED = ['forwarded', 'via', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip'];

/**
 * Admits requests from this machine only (the Vite proxy included, so keep `vite` on localhost).
 * What a reverse proxy or tunnel passes on arrives from this machine too, so a request that names
 * another host or carries a forwarding header is refused; a proxy that hides both is not noticed.
 * Before exposing the server, replace this with your session check, or a shared password:
 *
 *   import { timingSafeEqual } from 'node:crypto';
 *   const expected = Buffer.from(`Bearer ${env('LYRA_LIVE_PASSWORD')}`);
 *   async function authorize(request) {
 *     const given = Buffer.from(request.headers.get('authorization') ?? '');
 *     return env('LYRA_LIVE_PASSWORD') !== '' && given.length === expected.length && timingSafeEqual(given, expected);
 *   }
 *
 * Only the exact value `true` admits a request; anything else answers 401 before the body is read.
 * Everyone it admits shares one history (`sharedHistory: true` below). With several users, replace
 * that line with `identify: request => userIdOf(request)`: each then sees only their own conversations.
 */
async function authorize(request) {
  return LOOPBACK.has(livePeerAddress(request) ?? '')
    && LOOPBACK_HOST.test(liveRequestHost(request) ?? '')
    && !FORWARDED.some(name => request.headers.has(name));
}

const handler = createLiveChatHandler({
  providers,
  defaultProvider,
  tools: [...openDataTools(), sampleTool],
  catalog: liveDashboardCatalog,
  authorize,
  store: jsonFileConversationStore({ directory: env('LYRA_LIVE_HISTORY_DIR') || '.lyra-live-history' }),
  // One person uses this machine. Everyone `authorize` admits can read and delete every conversation.
  sharedHistory: true,
  // The model and the page only learn that a tool failed, unless it throws a LiveToolError.
  onToolError: (error, tool) => console.error(`Tool ${tool} failed:`, error),
  basePath: BASE_PATH,
});

// toNodeListener streams NDJSON as it is written and aborts the turn when the browser disconnects.
const server = createServer(toNodeListener(handler));

server.listen(PORT, HOST, () => {
  const { port } = server.address();
  console.log(`lyra-live server on http://${HOST.includes(':') ? `[${HOST}]` : HOST}:${port}${BASE_PATH} (providers: ${Object.keys(providers).join(', ')})`);
});
