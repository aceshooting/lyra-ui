import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeConnector } from '../test/fake-connector.js';
import { runAgentTurn } from './loop.js';
import { mcpTools, type McpClientLike, type McpToolCallResult, type McpToolDefinition } from './mcp-tools.js';
import { runTool } from './tools.js';
import { utf8Bytes } from './utf8.js';

function fakeMcpClient(
  tools: McpToolDefinition[],
  handler: (name: string, args: Record<string, unknown>, signal?: AbortSignal) => Promise<McpToolCallResult> | McpToolCallResult,
): { client: McpClientLike; calls: Array<{ name: string; args: Record<string, unknown> }> } {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  return {
    calls,
    client: {
      async listTools() {
        return { tools };
      },
      async callTool(params, options) {
        const args = params.arguments ?? {};
        calls.push({ name: params.name, args });
        return await handler(params.name, args, options?.signal);
      },
    },
  };
}

test('mcpTools adapts MCP tools with allow/deny, prefix, reserved/invalid skipping, maxTools, and required validation', async () => {
  const { client, calls } = fakeMcpClient(
    [
      {
        name: 'get_orders',
        description: 'Fetch orders.',
        inputSchema: { type: 'object', properties: { region: { type: 'string', format: 'alpha' } }, required: ['region'] },
      },
      { name: 'delete_orders', description: 'Delete orders.' },
      { name: 'render_dashboard', description: 'Reserved name.' },
      { name: 'read_element_docs', description: 'Reserved docs.' },
      { name: 'bad name!', description: 'Invalid chars.' },
      { name: 'get_orders', description: 'Duplicate.' },
      { name: 'extra_tool', description: 'Over allowlist.' },
    ],
    (name, args) => ({ content: [{ type: 'text', text: `${name}:${String(args['region'])}` }] }),
  );

  // Without a prefix, reserved dashboard/docs names and invalid/duplicate names are skipped.
  const unprefixed = await mcpTools(client);
  assert.deepEqual(unprefixed.map(t => t.name), ['get_orders', 'delete_orders', 'extra_tool']);

  // With allow, deny and prefix, only admitted remote tools are exposed under the prefix.
  const tools = await mcpTools(client, {
    allow: ['get_orders', 'delete_orders', 'bad name!'],
    deny: ['delete_orders'],
    prefix: 'erp_',
  });
  assert.deepEqual(tools.map(t => t.name), ['erp_get_orders']);

  // Missing required property is refused before calling MCP server.
  const ctx = { signal: new AbortController().signal, conversation: [] };
  const bad = await runTool(tools[0]!, {}, ctx, 5000);
  assert.equal(bad.isError, true);
  assert.match(String(bad.output), /region/u);
  assert.equal(calls.length, 0);

  // Valid call forwards remote (unprefixed) name and arguments.
  const ok = await runTool(tools[0]!, { region: 'EU' }, ctx, 5000);
  assert.equal(ok.isError, false);
  assert.equal(ok.output, 'get_orders:EU');
  assert.deepEqual(calls, [{ name: 'get_orders', args: { region: 'EU' } }]);
});

test('mcpTools rejects invalid client or prefix and enforces maxTools cap', async () => {
  await assert.rejects(() => mcpTools(null as unknown as McpClientLike), TypeError);
  const { client } = fakeMcpClient(
    Array.from({ length: 10 }, (_, i) => ({ name: `tool_${i}` })),
    () => ({ content: [{ type: 'text', text: 'ok' }] }),
  );
  await assert.rejects(() => mcpTools(client, { prefix: 'bad prefix!' }), TypeError);
  const capped = await mcpTools(client, { maxTools: 3 });
  assert.deepEqual(capped.map(t => t.name), ['tool_0', 'tool_1', 'tool_2']);
});

test('mcpTools handles structuredContent, resource/binary blocks, isError, and UTF-8 output byte truncation', async () => {
  const { client } = fakeMcpClient(
    [
      { name: 'structured' },
      { name: 'resources' },
      { name: 'failing' },
      { name: 'huge' },
    ],
    (name) => {
      if (name === 'structured') return { structuredContent: { total: 42, ok: true } };
      if (name === 'resources') {
        return {
          content: [
            { type: 'text', text: 'line1' },
            { type: 'resource', resource: { uri: 'file:///report.txt', text: 'report body' } },
            { type: 'image', mimeType: 'image/png', data: 'AAAA' },
          ],
        };
      }
      if (name === 'failing') return { isError: true, content: [{ type: 'text', text: 'permission denied' }] };
      return { content: [{ type: 'text', text: '🚀'.repeat(2000) }] };
    },
  );

  const tools = await mcpTools(client, { maxOutputBytes: 1024 });
  const byName = new Map(tools.map(t => [t.name, t]));
  const ctx = { signal: new AbortController().signal, conversation: [] };

  const structured = await runTool(byName.get('structured')!, {}, ctx, 5000);
  assert.equal(structured.isError, false);
  assert.deepEqual(structured.output, { total: 42, ok: true });

  const resources = await runTool(byName.get('resources')!, {}, ctx, 5000);
  assert.equal(resources.isError, false);
  assert.equal(resources.output, 'line1\nreport body\n[image: image/png]');

  const failing = await runTool(byName.get('failing')!, {}, ctx, 5000);
  assert.equal(failing.isError, true);
  assert.equal(failing.output, 'permission denied');

  const huge = await runTool(byName.get('huge')!, {}, ctx, 5000);
  assert.equal(huge.isError, false);
  assert.equal(typeof huge.output, 'string');
  assert.ok(utf8Bytes(huge.output as string) <= 1024);
  assert.ok((huge.output as string).endsWith('…[truncated]'));
  // Ensure no broken UTF-16 surrogate pair after truncation.
  assert.equal(Buffer.from(huge.output as string, 'utf8').toString('utf8'), huge.output);
});

test('mcpTools integrates requiresApproval predicates end-to-end with runAgentTurn', async () => {
  const { client, calls } = fakeMcpClient(
    [{ name: 'mutate', inputSchema: { type: 'object', properties: { dryRun: { type: 'boolean' } } } }],
    (_name, args) => ({ content: [{ type: 'text', text: `ran:${String(args['dryRun'])}` }] }),
  );
  const tools = await mcpTools(client, {
    prefix: 'db_',
    requiresApproval: (name, args) => name === 'db_mutate' && args['dryRun'] !== true,
  });

  const connector = fakeConnector([
    [{ type: 'tool-call', id: 'c1', name: 'db_mutate', input: { dryRun: true } }, { type: 'tool-call', id: 'c2', name: 'db_mutate', input: { dryRun: false } }, { type: 'stop', reason: 'tool-use' }],
    [{ type: 'text-delta', text: 'Finished.' }, { type: 'stop', reason: 'end' }],
  ]);
  const prompted: string[] = [];
  const result = await runAgentTurn({
    connector,
    model: 'm',
    system: 's',
    history: [],
    prompt: 'Run mutations',
    tools,
    signal: new AbortController().signal,
    onEvent: () => undefined,
    approveTool: async (req) => {
      prompted.push(`${req.name}:${String(req.args['dryRun'])}`);
      return false;
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(prompted, ['db_mutate:false']);
  assert.deepEqual(calls, [{ name: 'mutate', args: { dryRun: true } }]);
});

test('untrusted MCP definitions and results are reduced to plain bounded JSON', async () => {
  const signal = new AbortController().signal;
  let options: unknown;
  const deep = (depth: number): unknown => (depth ? { a: deep(depth - 1) } : 1);
  const replies: McpToolCallResult[] = [
    { structuredContent: { ok: true, n: Number.NaN, list: [Symbol('s'), null], run: () => 1, constructor: 'x', deep: deep(30) } },
    { structuredContent: { text: 'x'.repeat(4000) } },
    { isError: true },
    { content: ['text', { type: 'resource', resource: { uri: 'file:///a' } }, { type: 'resource', resource: {} }, { type: 'audio' }, { type: 7 }] },
  ] as unknown as McpToolCallResult[];
  const client: McpClientLike = {
    async listTools(_params, given) {
      options = given;
      return { tools: [null, { name: '' }, { name: 'hidden' }, { name: 'read', inputSchema: { type: 'object', properties: 'none' } }] as unknown as McpToolDefinition[] };
    },
    async callTool() { return replies.shift()!; },
  };
  const [read, ...rest] = await mcpTools(client, { signal, deny: ['mcp_hidden'], prefix: 'mcp_', requiresApproval: true, maxOutputBytes: 1024 });
  assert.deepEqual([options, rest, read!.name, read!.requiresApproval, read!.inputSchema], [{ signal }, [], 'mcp_read', true, { type: 'object', properties: {} }]);

  const ctx = { signal, conversation: [] };
  assert.match(String((await runTool(read!, 'text', ctx, 1000)).output), /expected a JSON object/u);
  const plain = (await runTool(read!, {}, ctx, 1000)).output as Record<string, unknown>;
  assert.deepEqual({ ...plain, deep: undefined }, { ok: true, n: null, list: [null, null], deep: undefined });
  assert.match(JSON.stringify(plain['deep']), /null/u, 'nesting is cut at a fixed depth');
  assert.match(String((await runTool(read!, {}, ctx, 1000)).output), /\[truncated\]$/u);
  assert.deepEqual(await runTool(read!, {}, ctx, 1000), { output: 'MCP tool failed', isError: true });
  assert.equal((await runTool(read!, {}, ctx, 1000)).output, '[resource: file:///a]\n[resource]\n[audio]');
  const none = { listTools: async () => ({}), callTool: client.callTool } as unknown as McpClientLike;
  assert.deepEqual(await mcpTools(none), []);
  const { client: echo, calls } = fakeMcpClient([{ name: 'ping' }], () => ({ content: [{ type: 'text', text: 'pong' }] }));
  assert.equal(await (await mcpTools(echo))[0]!.run(undefined as never, ctx), 'pong');
  assert.deepEqual(calls, [{ name: 'ping', args: {} }], 'a host that runs the tool without input sends empty arguments');
});
