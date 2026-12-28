import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileSchemaPattern } from '@aceshooting/lyra-gen/schema.js';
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
      prompted.push(`${req.name}:${String((req.args as { dryRun?: boolean }).dryRun)}`);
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

test('mcpTools reads a paged tool list until it ends, repeats a cursor, fills maxTools or reaches the page limit', async () => {
  const { signal } = new AbortController();
  const cases: [next: (page: number) => string | undefined, options: { maxTools?: number; allow?: string[] }, names: string[], pages: number][] = [
    [page => (page < 2 ? `c${page + 1}` : undefined), {}, ['t0', 't1', 't2'], 3],
    [page => (page < 2 ? `c${page + 1}` : undefined), { allow: ['t2'] }, ['t2'], 3],
    [() => 'same', {}, ['t0', 't1'], 2],
    [page => `c${page + 1}`, { maxTools: 2 }, ['t0', 't1'], 2],
    [page => `c${page + 1}`, { allow: ['none'] }, [], 32],
  ];
  for (const [next, options, names, pages] of cases) {
    const asked: unknown[] = [];
    const client: McpClientLike = {
      async listTools(params, given) {
        assert.deepEqual(given, { signal });
        asked.push(params);
        return { tools: [{ name: `t${asked.length - 1}` }], nextCursor: next(asked.length - 1) };
      },
      callTool: async () => ({}),
    };
    assert.deepEqual((await mcpTools(client, { ...options, signal })).map(tool => tool.name), names);
    assert.deepEqual(asked, Array.from({ length: pages }, (_, page) => (page ? { cursor: next(page - 1) } : undefined)));
  }
});

test('mcpTools validates full JSON Schema constraints for both strict-subset and extended-keyword schemas', async () => {
  const { client, calls } = fakeMcpClient(
    [
      {
        name: 'query_table',
        inputSchema: {
          type: 'object',
          properties: {
            table: { type: 'string', enum: ['orders', 'users'] },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            tags: { type: 'array', items: { type: 'string', minLength: 2 } },
          },
          required: ['table'],
          additionalProperties: false,
        },
      },
      {
        name: 'extended_tool',
        inputSchema: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid', pattern: '^[a-z0-9-]+$', minLength: 3, maxLength: 16 },
            mode: { type: 'string', enum: ['fast', 'full'], default: 'fast' },
            limit: { type: 'integer', minimum: 1, maximum: 50 },
            nested: {
              type: 'object',
              properties: { flag: { type: 'boolean' } },
              required: ['flag'],
              additionalProperties: false,
            },
          },
          required: ['id'],
          additionalProperties: false,
        },
      },
      {
        name: 'unsafe_pattern',
        inputSchema: {
          type: 'object',
          properties: {
            code: { type: 'string', format: 'custom', pattern: '(a+)+' },
          },
          required: ['code'],
        },
      },
    ],
    (name, args) => ({ content: [{ type: 'text', text: `${name}:${JSON.stringify(args)}` }] }),
  );

  const tools = await mcpTools(client);
  const byName = new Map(tools.map(t => [t.name, t]));
  const ctx = { signal: new AbortController().signal, conversation: [] };

  // Strict-subset schema rejects bad types, bad enums, out-of-range numbers, bad array items, and extra keys.
  const strictTool = byName.get('query_table')!;
  for (const bad of [
    { table: null },
    { table: 'secrets' },
    { table: 'orders', limit: 1e9 },
    { table: 'orders', limit: 1.5 },
    { table: 'orders', injectedKey: true },
    { table: 'orders', tags: ['a'] },
  ]) {
    const res = await runTool(strictTool, bad, ctx, 2000);
    assert.equal(res.isError, true, `strict rejects ${JSON.stringify(bad)}`);
  }
  const strictOk = await runTool(strictTool, { table: 'orders', limit: 10, tags: ['eu'] }, ctx, 2000);
  assert.equal(strictOk.isError, false);

  // Extended-keyword schema (carrying `format` and `default`) still rejects all invalid inputs.
  const extTool = byName.get('extended_tool')!;
  for (const bad of [
    { id: 123 },
    { id: 'ab' },
    { id: 'BAD!' },
    { id: 'abc', mode: 'turbo' },
    { id: 'abc', limit: 100 },
    { id: 'abc', extra: 1 },
    { id: 'abc', nested: {} },
    { id: 'abc', nested: { flag: 'yes' } },
    { id: 'abc', nested: { flag: true, extra: 1 } },
  ]) {
    const res = await runTool(extTool, bad, ctx, 2000);
    assert.equal(res.isError, true, `extended rejects ${JSON.stringify(bad)}`);
  }
  const extOk = await runTool(extTool, { id: 'abc-1', mode: 'fast', limit: 5, nested: { flag: true } }, ctx, 2000);
  assert.equal(extOk.isError, false);

  // A pattern with nested repetition is never run and is left to the server.
  const unsafeTool = byName.get('unsafe_pattern')!;
  const code = `${'a'.repeat(60)}!`;
  assert.equal((await runTool(unsafeTool, { code }, ctx, 2000)).isError, false);
  assert.equal((await runTool(unsafeTool, { code: 1 }, ctx, 2000)).isError, true, 'the other keywords still apply');

  assert.equal(calls.length, 3, 'only the three valid calls reached the MCP client');
});

test('mcpTools checks a pattern of a remote schema that would backtrack for hours at once', async () => {
  const hostile = [`^${'(?:a|aa)?'.repeat(20)}$`, `${'a+'.repeat(6)}!`];
  for (const pattern of hostile) assert.ok(compileSchemaPattern(pattern), 'lyra-gen checks this pattern and does not leave it to the server');
  const { client, calls } = fakeMcpClient(
    hostile.map((pattern, index) => ({
      name: `tool_${index}`,
      inputSchema: { type: 'object', properties: { code: { type: 'string', format: 'custom', pattern } }, required: ['code'] },
    })),
    () => ({ content: [{ type: 'text', text: 'ok' }] }),
  );
  const ctx = { signal: new AbortController().signal, conversation: [] };
  for (const tool of await mcpTools(client)) {
    // Processor time of this process: a busy machine does not count, a backtracking match does.
    const start = process.cpuUsage();
    assert.equal((await runTool(tool, { code: `${'a'.repeat(400)}?` }, ctx, 2000)).isError, true, tool.name);
    const { user, system } = process.cpuUsage(start);
    assert.ok(user + system < 1_000_000, tool.name);
  }
  assert.equal(calls.length, 0);
});

test('mcpTools admits what JSON Schema admits: open objects, unsupported patterns and patternProperties', async () => {
  const email = "^(?:[A-Za-z0-9_'+\\-]+\\.)*[A-Za-z0-9_'+\\-]+@(?:[A-Za-z0-9-]+\\.)+[A-Za-z]{2,}$";
  const { client, calls } = fakeMcpClient(
    [
      { name: 'no_schema' },
      { name: 'open', inputSchema: { type: 'object' } },
      { name: 'partly_open', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
      { name: 'nested_open', inputSchema: { type: 'object', properties: { filter: { type: 'object', properties: {} } }, additionalProperties: false } },
      { name: 'email', inputSchema: { type: 'object', properties: { to: { type: 'string', pattern: email } }, required: ['to'], additionalProperties: false } },
      { name: 'headers', inputSchema: { type: 'object', patternProperties: { '^x-': { type: 'string' } }, additionalProperties: false } },
      { name: 'unsafe_keys', inputSchema: { type: 'object', patternProperties: { '^(a+)+$': { type: 'string' } }, additionalProperties: false } },
    ],
    () => ({ content: [{ type: 'text', text: 'ok' }] }),
  );
  const byName = new Map((await mcpTools(client)).map(tool => [tool.name, tool]));
  const ctx = { signal: new AbortController().signal, conversation: [] };
  const cases: [name: string, input: Record<string, unknown>, admitted: boolean][] = [
    ['no_schema', { q: 'x' }, true],
    ['open', { q: 'x' }, true],
    ['partly_open', { id: 'a', extra: 1 }, true],
    ['partly_open', { extra: 1 }, false],
    ['partly_open', { id: 1 }, false],
    ['nested_open', { filter: { any: 1 } }, true],
    ['nested_open', { other: 1 }, false],
    ['email', { to: 'a@b.co' }, true],
    ['email', { to: 7 }, false],
    ['email', { to: 'a@b.co', cc: 'x' }, false],
    ['headers', { 'x-id': 'a' }, true],
    ['headers', { 'x-id': 1 }, false],
    ['headers', { other: 'a' }, false],
    ['unsafe_keys', { [`${'a'.repeat(60)}!`]: 'v' }, true],
  ];
  for (const [name, input, admitted] of cases) {
    calls.length = 0;
    const result = await runTool(byName.get(name)!, input, ctx, 2000);
    assert.equal(result.isError, !admitted, `${name} ${JSON.stringify(input)}: ${String(result.output)}`);
    assert.deepEqual(calls, admitted ? [{ name, args: input }] : []);
  }
});

test('mcpTools checks more patterns than it keeps compiled, and an anyOf branch or a list does not close an open object', async () => {
  const names = Array.from({ length: 300 }, (_, index) => `p${index}`);
  const open = { type: 'object', properties: { id: { type: 'string' } } };
  const { client } = fakeMcpClient([
    { name: 'many', inputSchema: { type: 'object', properties: Object.fromEntries(names.map(name => [name, { type: 'string', format: 'custom', pattern: `^${name}$` }])) } },
    { name: 'nested', inputSchema: { type: 'object', properties: { filter: { anyOf: [{ type: 'string' }, open] } }, additionalProperties: false } },
    { name: 'closed', inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'], additionalProperties: false } },
  ], () => ({ content: [] }));
  const [many, nested, closed] = await mcpTools(client);
  // Twice: the second pass meets patterns that were dropped after the first.
  for (let pass = 0; pass < 2; pass += 1) {
    for (const name of names) assert.deepEqual([many!.validate!({ [name]: name }).ok, many!.validate!({ [name]: `${name}!` }).ok], [true, false], name);
  }
  assert.equal(nested!.validate!({ filter: { id: 'a', extra: 1 } }).ok, true);
  assert.equal(nested!.validate!({ filter: { id: 1 } }).ok, false);
  const refusals = [['a'], {}, { ids: ['a', 1] }].map(input => closed!.validate!(input as never));
  assert.deepEqual(refusals.map(entry => !entry.ok && /^invalid input(?: at [^:]+)?: ./u.test(entry.message ?? '')), [true, true, true]);
  assert.equal(closed!.validate!({ ids: ['a'] }).ok, true);
});

test('truncateUtf8 handles mixed 1-, 2-, 3-, and 4-byte UTF-8 boundaries cleanly', async () => {
  const sample = 'aé€🚀'.repeat(400);
  const { client } = fakeMcpClient([{ name: 'mix' }], () => ({ content: [{ type: 'text', text: sample }] }));
  const [tool] = await mcpTools(client, { maxOutputBytes: 1024 });
  const res = await runTool(tool!, {}, { signal: new AbortController().signal, conversation: [] }, 2000);
  assert.equal(res.isError, false);
  const out = String(res.output);
  assert.ok(utf8Bytes(out) <= 1024);
  assert.ok(out.endsWith('\n…[truncated]'));
  assert.equal(Buffer.from(out, 'utf8').toString('utf8'), out);
});

test('mcpTools extended validator enforces union types, const, anyOf, oneOf, bounds, arrays, objects, depth and prototype guards', async () => {
  const deepSchema = (depth: number): Record<string, unknown> =>
    depth === 0 ? { type: 'string', format: 'x' } : { type: 'object', format: 'x', additionalProperties: deepSchema(depth - 1) };
  const deepValue = (depth: number): Record<string, unknown> =>
    depth === 0 ? { next: 'leaf' } : { next: deepValue(depth - 1) };

  const { client } = fakeMcpClient(
    [
      {
        name: 'rich',
        inputSchema: {
          type: 'object',
          format: 'custom-root',
          minProperties: 1,
          maxProperties: 12,
          required: [123 as unknown as string, 'tag'],
          properties: {
            tag: { type: ['string', 'null'] },
            fixed: { const: { k: 1 } },
            anyVal: { anyOf: [{ type: 'number', minimum: 10, exclusiveMinimum: true }, { type: 'boolean' }] },
            oneVal: { oneOf: [{ type: 'number', maximum: 10 }, { type: 'number', minimum: 5 }] },
            exNum: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 10 },
            exDraft4Max: { type: 'number', maximum: 5, exclusiveMaximum: true },
            minMaxStr: { type: 'string', minLength: 2, maxLength: 4 },
            maxOnlyStr: { type: 'string', maxLength: 3 },
            untypedNum: { minimum: 0 },
            minPropsObj: { type: 'object', minProperties: 1 },
            list: { type: 'array', minItems: 1, maxItems: 2, items: { type: 'integer' } },
            unknownType: { type: 'custom-unknown' },
          },
          additionalProperties: { type: 'number' },
        },
      },
      {
        name: 'deep',
        inputSchema: deepSchema(22),
      },
      {
        name: 'strict_root',
        inputSchema: {
          type: 'object',
          enum: [{ a: 'ok' }],
          properties: { a: { type: 'string' } },
        },
      },
      {
        name: 'strict_subset',
        inputSchema: {
          type: 'object',
          properties: { a: { type: 'string' } },
        },
      },
    ],
    () => ({ content: [{ type: 'text', text: 'ok' }] }),
  );

  const tools = await mcpTools(client);
  const byName = new Map(tools.map(t => [t.name, t]));
  const rich = byName.get('rich')!;
  const deep = byName.get('deep')!;
  const strictRoot = byName.get('strict_root')!;
  const strictSubset = byName.get('strict_subset')!;
  const ctx = { signal: new AbortController().signal, conversation: [] };

  // Non-object rejected by extended validator.
  assert.equal(rich.validate!('nope').ok, false);
  // Undefined value in property rejected.
  assert.equal(rich.validate!({ tag: undefined }).ok, false);
  assert.equal(rich.validate!({ tag: 'ok', exNum: undefined }).ok, false);
  // minProperties / maxProperties.
  assert.equal(rich.validate!({}).ok, false);
  assert.equal(rich.validate!({ tag: 'a', a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9, j: 10, k: 11, l: 12 }).ok, false);
  // Union types (`['string', 'null']`): null accepted, number rejected.
  assert.equal(rich.validate!({ tag: null }).ok, true);
  assert.equal(rich.validate!({ tag: 42 }).ok, false);
  // const matching and mismatching.
  assert.equal(rich.validate!({ tag: 'x', fixed: { k: 1 } }).ok, true);
  assert.equal(rich.validate!({ tag: 'x', fixed: { k: 2 } }).ok, false);
  // anyOf matching and mismatching (including draft-4 exclusiveMinimum: true).
  assert.equal(rich.validate!({ tag: 'x', anyVal: true }).ok, true);
  assert.equal(rich.validate!({ tag: 'x', anyVal: 11 }).ok, true);
  assert.equal(rich.validate!({ tag: 'x', anyVal: 10 }).ok, false);
  // oneOf: 0 matches (string), 2 matches (7 is <=10 and >=5), 1 match (2 is <=10 only).
  assert.equal(rich.validate!({ tag: 'x', oneVal: 'bad' }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', oneVal: 7 }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', oneVal: 2 }).ok, true);
  // Non-finite number, numeric exclusiveMinimum / exclusiveMaximum, draft-4 exclusiveMaximum.
  assert.equal(rich.validate!({ tag: 'x', exNum: Number.NaN }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', exNum: 0 }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', exNum: 10 }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', exNum: 5.5 }).ok, true);
  assert.equal(rich.validate!({ tag: 'x', exDraft4Max: 5 }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', exDraft4Max: 4.9 }).ok, true);
  // String maxLength exceeded.
  assert.equal(rich.validate!({ tag: 'x', minMaxStr: 'abcde' }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', minMaxStr: 'abc' }).ok, true);
  // Array minItems, maxItems, item validation, valid array.
  assert.equal(rich.validate!({ tag: 'x', list: [] }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', list: [1, 2, 3] }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', list: [1.5] }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', list: [1, 2] }).ok, true);
  // Unknown JSON Schema type fails closed.
  assert.equal(rich.validate!({ tag: 'x', unknownType: 'anything' }).ok, false);
  // Prototype-pollution keys rejected.
  const withCtor = Object.assign(Object.create(null) as Record<string, unknown>, { tag: 'x', constructor: 1 });
  assert.equal(rich.validate!(withCtor).ok, false);
  // Schema-valued additionalProperties allows numbers and rejects strings.
  assert.equal(rich.validate!({ tag: 'x', extraNum: 3.14 }).ok, true);
  assert.equal(rich.validate!({ tag: 'x', extraNum: 'bad' }).ok, false);
  // Non-finite number on untyped property, maxLength-only string, and minProperties without required.
  assert.equal(rich.validate!({ tag: 'x', untypedNum: Number.NaN }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', maxOnlyStr: 'abcd' }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', maxOnlyStr: 'ab' }).ok, true);
  assert.equal(rich.validate!({ tag: 'x', minPropsObj: {} }).ok, false);
  assert.equal(rich.validate!({ tag: 'x', minPropsObj: { k: 1 } }).ok, true);
  // Nesting depth limit >= MAX_SCHEMA_DEPTH (20).
  assert.equal(deep.validate!(deepValue(20)).ok, false);
  // Strict-subset root diagnostic (empty diagnostic path on non-plain object prototype in admitJson).
  const strictRes = await runTool(strictRoot, { a: 'wrong' }, ctx, 2000);
  assert.equal(strictRes.isError, true);
  assert.match(String(strictRes.output), /^invalid input: /u);
  const subsetRoot = strictSubset.validate!(new Map());
  assert.equal(subsetRoot.ok, false);
  assert.match(subsetRoot.ok ? '' : subsetRoot.message, /^invalid input: /u);
});

test('object constants match whatever order their members come in', async () => {
  const { client } = fakeMcpClient([{ name: 'pick', inputSchema: { type: 'object', properties: { pair: { const: { a: 1, b: [{ c: 2, d: 3 }, 4] } }, one: { enum: [{ x: 1, y: 2 }] } } } }], () => ({ content: [] }));
  const [pick] = await mcpTools(client);
  const ok = (input: unknown): boolean => pick!.validate!(input).ok;
  assert.deepEqual([ok({ pair: { b: [{ d: 3, c: 2 }, 4], a: 1 } }), ok({ one: { y: 2, x: 1 } })], [true, true]);
  for (const pair of [{ a: 1 }, { a: 1, b: [4, { c: 2, d: 3 }] }, { a: 1, b: [{ c: 2, d: 3 }, 4], e: 5 }, { a: 1, z: 2 }, null, [1]]) assert.equal(ok({ pair }), false, JSON.stringify(pair));
});
