import { expect } from '@open-wc/testing';
import { boundedMcpValue, McpAppSession, type McpAppRequestDetail } from './mcp-app-protocol.js';

function readySession(capabilities: object | null = { serverTools: {} }): { session: McpAppSession; sent: Record<string, unknown>[]; requests: McpAppRequestDetail[] } {
  const sent: Record<string, unknown>[] = [];
  const requests: McpAppRequestDetail[] = [];
  const session = new McpAppSession({ generation: 1, capabilities: capabilities as never, context: {},
    send: (message) => { sent.push(message); }, request: (detail) => { requests.push(detail); },
    initialized: () => {}, resize: () => {}, log: () => {} });
  session.receive({ jsonrpc: '2.0', id: 'init', method: 'ui/initialize',
    params: { protocolVersion: '2026-01-26', appInfo: { name: 'A', version: '1' }, appCapabilities: {} } });
  session.receive({ jsonrpc: '2.0', method: 'ui/notifications/initialized' });
  return { session, sent, requests };
}

describe('MCP app wire envelopes', () => {
  it('copies symbol-keyed records but refuses arrays with extra, missing or accessor entries', () => {
    expect(boundedMcpValue({ a: 1, [Symbol('private')]: () => {} })).to.equal(true);
    expect(boundedMcpValue(['a', 'b'])).to.equal(true);
    const named = ['a'];
    Reflect.set(named, 'extra', 1);
    expect(boundedMcpValue(named)).to.equal(false);
    const swapped = ['a', 'b'];
    delete (swapped as unknown[])[1];
    Reflect.set(swapped, 'extra', 1);
    expect(boundedMcpValue(swapped)).to.equal(false);
    const accessor = ['a'];
    Object.defineProperty(accessor, 0, { get: () => 'a' });
    expect(boundedMcpValue(accessor)).to.equal(false);
    expect(boundedMcpValue(Object.fromEntries(Array.from({ length: 10_001 }, (_, index) => [`k${index}`, 0])))).to.equal(false);
  });

  it('offers nothing when the host declares no capability record', () => {
    const { session, sent, requests } = readySession(null);
    expect(sent[0]!['result']).to.deep.include({ hostCapabilities: {} });
    session.receive({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'lookup' } });
    expect(requests.length).to.equal(0);
    expect((sent.at(-1)!['error'] as { code: number }).code).to.equal(-32601);
    session.close();
  });

  it('refuses ambiguous, malformed or oversized responses and still accepts the correct one', () => {
    const { session, sent, requests } = readySession();
    session.receive({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'lookup' } });
    const token = { frameGeneration: 1, requestToken: requests[0]!.requestToken };
    const before = sent.length;
    const refused: object[] = [
      token,
      { ...token, result: {}, error: { code: 1, message: 'x' } },
      { ...token, error: { code: 1.5, message: 'x' } },
      { ...token, error: { code: 1 } },
      { ...token, error: 'failed' },
      { ...token, result: { text: 'x'.repeat(1_048_576) } },
    ];
    for (const response of refused) expect(session.respond(1, response as never)).to.equal(false);
    expect(sent.length).to.equal(before);
    expect(session.respond(1, { ...token, error: { code: 4, message: 'No such tool' } } as never)).to.equal(true);
    expect(sent.at(-1)).to.deep.equal({ jsonrpc: '2.0', id: 1, error: { code: 4, message: 'No such tool' } });
    session.close();
    expect(session.respond(1, { ...token, result: {} } as never)).to.equal(false);
  });
});
