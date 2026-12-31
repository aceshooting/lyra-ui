#!/usr/bin/env node
/**
 * Manual real-provider smoke test; never run in CI. Build the package first (`pnpm build`), then run
 * with a key in the environment only:
 *
 *   LYRA_LIVE_SMOKE_ANTHROPIC_KEY=... node scripts/provider-smoke.mjs
 *   LYRA_LIVE_SMOKE_MISTRAL_KEY=... node scripts/provider-smoke.mjs
 *   LYRA_LIVE_SMOKE_DEEPSEEK_KEY=... node scripts/provider-smoke.mjs
 *   LYRA_LIVE_SMOKE_KIMI_KEY=... node scripts/provider-smoke.mjs
 *   LYRA_LIVE_SMOKE_OPENAI_KEY=... node scripts/provider-smoke.mjs
 *
 * Optional: LYRA_LIVE_SMOKE_<PROVIDER>_MODEL
 * (otherwise the first listed model matching the provider's hint is picked) and
 * LYRA_LIVE_SMOKE_ANTHROPIC_VERSION (default '2023-06-01').
 *
 * For each provider with a key it runs three turns through `runAgentTurn`: a short text reply, a
 * turn that must call a trivial `add_numbers` tool, and a `render_dashboard` turn. It prints only the
 * provider, model id, check, pass/fail, error code, token counts and elapsed time: never request or
 * response bodies, headers or keys. Exit status 1 when any check fails.
 */
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { buildLiveSystemPrompt, renderDashboardTool } from '../dist/dashboard-tools.js';
import { runAgentTurn } from '../dist/loop.js';
import { createConnector } from '../dist/providers.js';
import { defineTool } from '../dist/tools.js';

const PROVIDERS = [
  { id: 'anthropic', keyVar: 'LYRA_LIVE_SMOKE_ANTHROPIC_KEY', modelVar: 'LYRA_LIVE_SMOKE_ANTHROPIC_MODEL', hint: 'haiku' },
  { id: 'mistral', keyVar: 'LYRA_LIVE_SMOKE_MISTRAL_KEY', modelVar: 'LYRA_LIVE_SMOKE_MISTRAL_MODEL', hint: 'small' },
  { id: 'deepseek', keyVar: 'LYRA_LIVE_SMOKE_DEEPSEEK_KEY', modelVar: 'LYRA_LIVE_SMOKE_DEEPSEEK_MODEL', hint: 'flash' },
  { id: 'kimi', keyVar: 'LYRA_LIVE_SMOKE_KIMI_KEY', modelVar: 'LYRA_LIVE_SMOKE_KIMI_MODEL', hint: 'flash' },
  { id: 'openai', keyVar: 'LYRA_LIVE_SMOKE_OPENAI_KEY', modelVar: 'LYRA_LIVE_SMOKE_OPENAI_MODEL', hint: 'mini' },
];
const TURN_TIMEOUT_MS = 120_000;

/** Reduce any thrown value to a short code; never its message, which could echo provider text. */
function codeOf(error) {
  if (error && typeof error === 'object' && typeof error.code === 'string' && /^[a-z-]{1,40}$/u.test(error.code)) return error.code;
  return error instanceof TypeError ? 'type-error' : 'exception';
}

function print(row) {
  const usage = row.usage ? `in=${row.usage.input ?? 0} out=${row.usage.output ?? 0}${row.usage.cacheRead ? ` cacheRead=${row.usage.cacheRead}` : ''}${row.usage.cacheWrite ? ` cacheWrite=${row.usage.cacheWrite}` : ''}` : '-';
  console.log([row.provider, row.model, row.check, row.pass ? 'PASS' : 'FAIL', row.code ?? '-', usage, `${row.ms}ms`, row.note ?? ''].join('\t').trimEnd());
}

async function pickModel(connector, provider) {
  const fromEnv = process.env[provider.modelVar];
  if (fromEnv) return fromEnv;
  if (!connector.listModels) throw Object.assign(new Error('no model list'), { code: 'no-list-models' });
  const models = await connector.listModels(AbortSignal.timeout(30_000));
  const matches = models.filter(model => model.id.includes(provider.hint));
  const chosen = matches.find(model => model.id.includes('latest')) ?? matches[0] ?? models[0];
  if (!chosen) throw Object.assign(new Error('empty model list'), { code: 'no-models' });
  return chosen.id;
}

function addNumbersTool(calls) {
  return defineTool({
    name: 'add_numbers',
    description: 'Add two numbers and return their sum.',
    inputSchema: {
      type: 'object',
      properties: { a: { type: 'number' }, b: { type: 'number' } },
      required: ['a', 'b'],
      additionalProperties: false,
    },
    async run(input) {
      calls.count += 1;
      return { sum: input.a + input.b };
    },
  });
}

/** Run one turn and collect only what the report needs: reply text length/content checks and tool states. */
async function turn(connector, model, setup) {
  let text = '';
  const toolStates = [];
  const started = Date.now();
  const result = await runAgentTurn({
    connector,
    model,
    system: setup.system,
    history: [],
    prompt: setup.prompt,
    tools: setup.tools,
    limits: setup.limits,
    signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
    onEvent(event) {
      if (event.type === 'text') text += event.text;
      else if (event.type === 'tool' && event.state !== 'running') toolStates.push(`${event.name}:${event.state}`);
    },
  });
  return { result, text, toolStates, ms: Date.now() - started };
}

const CHECKS = [
  {
    name: 'text',
    async run(connector, model) {
      const t = await turn(connector, model, {
        system: 'You are a concise assistant.',
        prompt: 'Reply with exactly one short sentence saying hello.',
        tools: [],
        limits: { maxTokens: 200, maxRounds: 1 },
      });
      return { ...t, pass: t.result.ok && t.text.trim().length > 0 };
    },
  },
  {
    name: 'tool-call',
    async run(connector, model) {
      const calls = { count: 0 };
      const t = await turn(connector, model, {
        system: 'You are a calculator assistant. Always use the add_numbers tool for additions, then state the result.',
        prompt: 'What is 17 plus 25? Use the add_numbers tool, then answer with the number.',
        tools: [addNumbersTool(calls)],
        limits: { maxTokens: 400, maxRounds: 3 },
      });
      const pass = t.result.ok && calls.count > 0 && t.text.includes('42');
      return { ...t, pass, note: `tools=${t.toolStates.join(',') || 'none'} answer42=${t.text.includes('42')}` };
    },
  },
  {
    name: 'dashboard',
    async run(connector, model) {
      let accepted = 0;
      let revision = 0;
      const tool = renderDashboardTool(liveDashboardCatalog, { surfaceId: 'smoke', onDashboard: () => { accepted += 1; }, nextRevision: () => ++revision });
      const t = await turn(connector, model, {
        system: buildLiveSystemPrompt(liveDashboardCatalog),
        prompt: 'Render a tiny dashboard titled "Smoke" with a single metric: Visitors, value 1234. Call render_dashboard once with the whole board, then reply in one sentence.',
        tools: [tool],
        limits: { maxTokens: 4000, maxRounds: 3 },
      });
      return { ...t, pass: t.result.ok && accepted > 0, note: `tools=${t.toolStates.join(',') || 'none'} accepted=${accepted}` };
    },
  },
];

async function smoke(provider, key) {
  let failed = false;
  let connector;
  let model = '-';
  const started = Date.now();
  try {
    connector = createConnector(provider.id, {
      apiKey: key,
      ...(provider.id === 'anthropic' ? { anthropicVersion: process.env.LYRA_LIVE_SMOKE_ANTHROPIC_VERSION || '2023-06-01' } : {}),
    });
    model = await pickModel(connector, provider);
  } catch (error) {
    print({ provider: provider.id, model, check: 'setup', pass: false, code: codeOf(error), ms: Date.now() - started });
    return false;
  }
  for (const check of CHECKS) {
    const checkStarted = Date.now();
    try {
      const outcome = await check.run(connector, model);
      if (!outcome.pass) failed = true;
      print({ provider: provider.id, model, check: check.name, pass: outcome.pass, code: outcome.result.error, usage: outcome.result.usage, ms: outcome.ms, note: outcome.note });
    } catch (error) {
      failed = true;
      print({ provider: provider.id, model, check: check.name, pass: false, code: codeOf(error), ms: Date.now() - checkStarted });
    }
  }
  return !failed;
}

async function main() {
  const selected = PROVIDERS.filter(provider => process.env[provider.keyVar]);
  if (!selected.length) {
    console.log(`No key set; export one of ${PROVIDERS.map(provider => provider.keyVar).join(', ')}.`);
    return 2;
  }
  console.log(['provider', 'model', 'check', 'result', 'error', 'usage', 'ms', 'note'].join('\t'));
  let ok = true;
  for (const provider of selected) {
    const key = process.env[provider.keyVar] ?? '';
    if (!(await smoke(provider, key))) ok = false;
  }
  return ok ? 0 : 1;
}

main().then(
  code => { process.exitCode = code; },
  error => { console.log(`smoke aborted: ${codeOf(error)}`); process.exitCode = 1; },
);
