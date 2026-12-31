/**
 * `toNodeListener`: serves a Fetch-API handler (such as `createLiveChatHandler`) from `node:http`
 * or `node:https`. The request body streams in (`duplex: 'half'`), the response body streams out
 * with backpressure so NDJSON lines reach the client as they are written, and a client that
 * disconnects aborts the request signal, which stops the turn and its provider call. The socket's
 * peer address and the `Host` header are available to every hook through `livePeerAddress(request)`
 * and `liveRequestHost(request)`.
 *
 * The parameter types are structural, so this module needs no Node type definitions; an
 * `IncomingMessage` and a `ServerResponse` satisfy them.
 */
import { createRequestExtensions, type LiveRequestExtensionsInput } from './request-extensions.js';
import type { LiveRequestContext } from './server-options.js';
import { withoutTrailingSlashes } from './url-path.js';
import { encodeUtf8 } from './utf8.js';

/** The parts of `http.IncomingMessage` the adapter reads. */
export interface NodeRequestLike extends AsyncIterable<Uint8Array | string> {
  method?: string | undefined;
  url?: string | undefined;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string | undefined } | null | undefined;
}

/** The parts of `http.ServerResponse` the adapter writes. */
export interface NodeResponseLike {
  readonly headersSent: boolean;
  readonly writableFinished: boolean;
  writeHead(statusCode: number, headers: Record<string, string | string[]>): unknown;
  write(chunk: Uint8Array): boolean;
  end(chunk?: string): unknown;
  destroy(error?: Error): unknown;
  on(event: 'close', listener: () => void): unknown;
  once(event: 'drain' | 'close', listener: () => void): unknown;
  off(event: 'drain' | 'close', listener: () => void): unknown;
}

/** Options for `toNodeListener`. */
export interface NodeListenerOptions {
  /** Origin the request URLs are built on; default `'http://localhost'`. Only the path and query reach the handler's routing. */
  origin?: string;
  /** Optional hook extracting trusted server-side request extensions from the incoming Node request (forwarded to the handler as `{ extensions }`). */
  extensions?(req: NodeRequestLike): LiveRequestExtensionsInput | undefined;
}

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'expect', 'proxy-connection']);
const peers = new WeakMap<Request, string>();
const hosts = new WeakMap<Request, string>();

/** The socket peer address of a request built by `toNodeListener`, for `authorize`, `identify` or `rateLimit`; undefined for any other request. */
export function livePeerAddress(request: Request): string | undefined {
  return peers.get(request);
}

/**
 * The `Host` header of a request built by `toNodeListener` (name and port as the client sent them,
 * so untrusted); undefined for any other request. The request's own URL and headers never carry it.
 */
export function liveRequestHost(request: Request): string | undefined {
  return hosts.get(request);
}

function requestHeaders(raw: NodeRequestLike['headers']): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined || HOP_BY_HOP.has(name.toLowerCase())) continue;
    for (const entry of Array.isArray(value) ? value : [value]) headers.append(name, entry);
  }
  return headers;
}

/** The incoming body as a web stream; cancelling it stops reading the socket. */
function requestBody(req: NodeRequestLike): ReadableStream<Uint8Array> {
  const iterator = req[Symbol.asyncIterator]();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done) controller.close();
      else controller.enqueue(typeof next.value === 'string' ? encodeUtf8(next.value) : next.value);
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}

function responseHeaders(response: Response): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  response.headers.forEach((value, name) => {
    if (name !== 'set-cookie') out[name] = value;
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) out['set-cookie'] = cookies;
  return out;
}

/** Resolve when the response can take more data, or when the client is gone. */
function drained(res: NodeResponseLike): Promise<void> {
  return new Promise(resolve => {
    const done = () => {
      res.off('drain', done);
      res.off('close', done);
      resolve();
    };
    res.once('drain', done);
    res.once('close', done);
  });
}

async function writeBody(res: NodeResponseLike, body: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<void> {
  const reader = body.getReader();
  const stop = () => void reader.cancel().catch(() => undefined);
  let completed = false;
  if (signal.aborted) {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
    return;
  }
  signal.addEventListener('abort', stop, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        completed = true;
        break;
      }
      if (signal.aborted) break;
      if (!res.write(value)) await drained(res);
    }
  } finally {
    signal.removeEventListener('abort', stop);
    if (!completed) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (!signal.aborted) res.end();
}

/**
 * Adapt a Fetch-API handler to a `node:http` request listener:
 * `createServer(toNodeListener(createLiveChatHandler(options)))`. Hop-by-hop request headers are
 * dropped, a handler that throws answers 500 `{ "error": "failed" }`, and a client that leaves
 * mid-stream aborts `request.signal`.
 */
export function toNodeListener(handler: (request: Request, context?: LiveRequestContext) => Promise<Response>, options: NodeListenerOptions = {}): (req: NodeRequestLike, res: NodeResponseLike) => Promise<void> {
  const origin = withoutTrailingSlashes((options.origin ?? 'http://localhost'));
  return async (req, res) => {
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) controller.abort();
    });
    try {
      const method = req.method ?? 'GET';
      const path = req.url?.startsWith('/') ? req.url : '/';
      const hasBody = method !== 'GET' && method !== 'HEAD';
      const init = { method, headers: requestHeaders(req.headers), signal: controller.signal, ...(hasBody ? { body: requestBody(req), duplex: 'half' } : {}) };
      const request = new Request(`${origin}${path}`, init as RequestInit);
      const peer = req.socket?.remoteAddress;
      if (peer) peers.set(request, peer);
      const { host } = req.headers;
      if (typeof host === 'string') hosts.set(request, host);
      const rawExtensions = options.extensions?.(req);
      const extensions = rawExtensions === undefined ? undefined : createRequestExtensions(rawExtensions);
      const response = await (extensions === undefined ? handler(request) : handler(request, { extensions }));
      if (controller.signal.aborted) {
        await response.body?.cancel().catch(() => undefined);
        return;
      }
      res.writeHead(response.status, responseHeaders(response));
      if (response.body) await writeBody(res, response.body, controller.signal);
      else res.end();
    } catch {
      if (controller.signal.aborted) return;
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end('{"error":"failed"}');
      } else res.destroy();
    }
  };
}
